// Team AI: what every player who is not the human does — chase, mark, pass,
// shoot, and keep goal. Each function returns one intent { mx, my, sprint,
// pass, shoot, aimY } for a player, the same shape the human input builds.
import { PITCH, TEAMS } from './config.js';
import { clamp, distance } from './random.js';
import { choosePassTarget } from './world.js';

function steerToward(p, tx, ty, sprint) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 6) return { mx: 0, my: 0, sprint: false };
  return { mx: dx / d, my: dy / d, sprint: !!sprint && d > 90 };
}

/** Where a player without the ball should stand: home spot shifted toward the ball. */
export function supportPosition(state, p) {
  const attackDir = TEAMS[p.team].attacksRight ? 1 : -1;
  const ballPull = 0.32;
  const x = clamp(
    p.homeX + (state.ball.x - PITCH.width / 2) * ballPull * 0.6 + attackDir * 40,
    30,
    PITCH.width - 30,
  );
  const y = clamp(p.homeY + (state.ball.y - PITCH.height / 2) * ballPull, 30, PITCH.height - 30);
  return { x, y };
}

/** The goalkeeper shuffles along his line, tracking the ball and cutting the angle. */
export function goalkeeperIntent(state, p) {
  const ownGoalX = TEAMS[p.team].attacksRight ? 0 : PITCH.width;
  const dir = TEAMS[p.team].attacksRight ? 1 : -1;
  const ball = state.ball;
  // A shot is coming at our goal: dive for where it crosses the line. The
  // read is not perfect — a well-placed far-post shot beats the dive.
  const incoming = ball.owner < 0 && Math.abs(ball.vx) > 240
    && ((dir === 1 && ball.vx < 0) || (dir === -1 && ball.vx > 0));
  if (incoming) {
    const timeToLine = Math.abs((ownGoalX - ball.x) / ball.vx);
    const crossY = clamp(ball.y + ball.vy * timeToLine, 120, PITCH.height - 120);
    const misread = (state.rng() - 0.5) * 70;
    return steerToward(p, ownGoalX + dir * 18, clamp(crossY + misread, 120, PITCH.height - 120), true);
  }
  const rush = ball.owner < 0 && distance(p.x, p.y, ball.x, ball.y) < 150;
  const targetX = ownGoalX + dir * (rush ? 52 : 30);
  const targetY = clamp(PITCH.height / 2 + (ball.y - PITCH.height / 2) * 0.8, 200, PITCH.height - 200);
  return steerToward(p, targetX, targetY, false);
}

/** Decisions for the player carrying the ball: dribble, pass or shoot. */
export function carrierIntent(state, p) {
  const goalX = TEAMS[p.team].attacksRight ? PITCH.width : 0;
  const distToGoal = Math.abs(goalX - p.x);
  // Nearest opponent pressing the carrier.
  let nearestFoe = Infinity;
  for (const other of state.players) {
    if (other.team !== p.team) nearestFoe = Math.min(nearestFoe, distance(p.x, p.y, other.x, other.y));
  }
  const intent = steerToward(p, goalX, PITCH.height / 2, distToGoal > 260);
  // Shoot only when close and roughly central, and even then with error:
  // a rushed long shot should miss or find the keeper, not fly in.
  if (distToGoal < 170 && Math.abs(p.y - PITCH.height / 2) < 120) {
    intent.shoot = true;
    const error = (state.rng() - 0.5) * (distToGoal > 120 ? 120 : 60);
    intent.aimY = PITCH.height / 2 + (p.y > PITCH.height / 2 ? -70 : 70) + error;
    return intent;
  }
  // Pass when pressed, or when a mate is clearly better placed.
  if (nearestFoe < 70) {
    const target = choosePassTarget(state, p);
    if (target) {
      intent.pass = true;
      return intent;
    }
  }
  // Otherwise dribble toward goal, veering away from the nearest defender.
  let foeX = 0;
  let foeY = 0;
  for (const other of state.players) {
    if (other.team !== p.team && distance(p.x, p.y, other.x, other.y) === nearestFoe) {
      foeX = other.x;
      foeY = other.y;
    }
  }
  if (nearestFoe < 120) {
    const awayX = p.x - foeX;
    const awayY = p.y - foeY;
    const len = Math.hypot(awayX, awayY) || 1;
    intent.mx = clamp(intent.mx + (awayX / len) * 0.7, -1, 1);
    intent.my = clamp(intent.my + (awayY / len) * 0.7, -1, 1);
  }
  return intent;
}

/** One intent per player for the whole team, given the human-controlled index (-1 = none). */
export function decideTeamIntents(state, humanIndex) {
  const intents = new Array(state.players.length);
  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    if (i === humanIndex) {
      intents[i] = null; // filled in by the human input
      continue;
    }
    if (p.role === 'GK') {
      // A keeper who has caught the ball distributes it upfield at once —
      // he never holds it and stalls the match.
      if (state.ball.owner === i) {
        intents[i] = { mx: 0, my: 0, sprint: false, pass: true };
      } else {
        intents[i] = goalkeeperIntent(state, p);
      }
      continue;
    }
    const carrierIndex = state.ball.owner;
    if (carrierIndex === i) {
      intents[i] = carrierIntent(state, p);
      continue;
    }
    const ballTeam = carrierIndex >= 0 ? state.players[carrierIndex].team : -1;
    if (ballTeam === p.team) {
      // Our team has it: spread out and offer a passing lane.
      const spot = supportPosition(state, p);
      intents[i] = steerToward(p, spot.x, spot.y, false);
    } else {
      // They have it: the two nearest outfielders press, not counting the
      // human-controlled player — the human is the nearest defender, so the
      // AI must still send two pressers or the defence collapses whenever
      // the human is out of position. The rest hold shape.
      const pressers = twoNearestToBallExcluding(state, p.team, humanIndex);
      if (pressers.includes(i)) {
        const lead = 0.35;
        intents[i] = steerToward(
          p,
          state.ball.x + state.ball.vx * lead,
          state.ball.y + state.ball.vy * lead,
          true,
        );
      } else {
        const spot = supportPosition(state, p);
        intents[i] = steerToward(p, spot.x, spot.y, false);
      }
    }
  }
  return intents;
}

/** The two outfielders of `team` nearest the ball, skipping `exclude`
 *  (the human-controlled player) and the goalkeeper. */
function twoNearestToBallExcluding(state, team, exclude) {
  const ranked = [];
  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    if (p.team !== team || i === exclude || p.role === 'GK') continue;
    ranked.push({ i, d: distance(p.x, p.y, state.ball.x, state.ball.y) });
  }
  ranked.sort((a, b) => a.d - b.d);
  return ranked.slice(0, 2).map((r) => r.i);
}

/** A simple autopilot for staged screenshots and the live demo: plays both
 *  sides with the same team brains, so a staged frame is real play. */
export function autopilotIntents(state) {
  return decideTeamIntents(state, -1);
}
