// The match itself: players, ball, clock, goals and stamina. No drawing and
// no input here — stepMatch takes one intent per player (human or AI) and
// advances the physics by one fixed step.
import { BALL, FORMATION, MATCH_SECONDS, PITCH, PLAYER, STEP, TEAMS } from './config.js';
import { clamp, distance, makeRng } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL = 1;
export const EVENT_FULLTIME = 2;
export const EVENT_KICK = 4;
export const EVENT_STEAL = 8;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

const GOAL_TOP = (PITCH.height - PITCH.goalWidth) / 2;
const GOAL_BOTTOM = (PITCH.height + PITCH.goalWidth) / 2;

/** Build a fresh match. `seed` drives kickoff jitter only. */
export function createMatch(seed) {
  const rng = makeRng(seed);
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let slot = 0; slot < FORMATION.length; slot += 1) {
      const spot = FORMATION[slot];
      const x = TEAMS[team].attacksRight
        ? spot.x * PITCH.width
        : PITCH.width - spot.x * PITCH.width;
      players.push({
        team,
        slot,
        role: spot.role,
        number: slot === 0 ? 1 : slot + 1,
        homeX: x,
        homeY: spot.y * PITCH.height,
        x,
        y: spot.y * PITCH.height,
        vx: 0,
        vy: 0,
        faceX: TEAMS[team].attacksRight ? 1 : -1,
        faceY: 0,
        stamina: 100,
        tackleTimer: 0,
        isActive: false,
      });
    }
  }
  const state = {
    rng,
    players,
    ball: { x: PITCH.width / 2, y: PITCH.height / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, spin: 0 },
    score: [0, 0],
    clock: 0,
    phase: PHASE_KICKOFF,
    phaseTimer: 0,
    kickoffTeam: 0,
    lastGoalTeam: -1,
    goalScorer: -1,
    crowdExcitement: 0.15,
    confetti: [],
    events: EVENT_NONE,
    kickoffJitter: (rng() - 0.5) * 40,
  };
  resetKickoff(state, 0);
  return state;
}

/** Line everyone up and give the ball to `team`'s striker for the restart. */
export function resetKickoff(state, team) {
  state.kickoffTeam = team;
  for (const p of state.players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.faceX = TEAMS[p.team].attacksRight ? 1 : -1;
    p.faceY = 0;
    p.tackleTimer = 0;
  }
  const striker = state.players[team * FORMATION.length + 4];
  state.ball.x = PITCH.width / 2;
  state.ball.y = PITCH.height / 2 + state.kickoffJitter;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
  state.ball.spin = 0;
  state.ball.owner = team * FORMATION.length + 4;
  state.phase = PHASE_KICKOFF;
  state.phaseTimer = 0.8;
  void striker;
}

/** The player on `team` closest to the ball (goalkeeper excluded unless nearest by far). */
export function nearestPlayerToBall(state, team) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    if (p.team !== team) continue;
    const d = distance(p.x, p.y, state.ball.x, state.ball.y) + (p.role === 'GK' ? 60 : 0);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Match minutes shown on the clock (90 minutes over MATCH_SECONDS real seconds). */
export function matchMinutes(state) {
  return Math.min(90, Math.floor((state.clock / MATCH_SECONDS) * 90));
}

/** Pick the teammate a pass should go to: best in the aim direction, else the most forward. */
export function choosePassTarget(state, from) {
  const mates = state.players.filter((p) => p.team === from.team && p !== from);
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - from.x;
    const dy = m.y - from.y;
    const d = Math.hypot(dx, dy) || 1;
    const forward = TEAMS[from.team].attacksRight ? dx / d : -dx / d;
    const score = forward * 2 - d / 600 + (m.role === 'FW' ? 0.4 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

function kickBall(state, from, targetX, targetY, speed, lift, spin) {
  const ball = state.ball;
  const dx = targetX - ball.x;
  const dy = targetY - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = lift;
  ball.spin = spin;
  ball.owner = -1;
  from.stamina = Math.max(0, from.stamina - PLAYER.staminaActionCost);
}

function tryPass(state, from, intent) {
  const target = choosePassTarget(state, from);
  if (!target) return;
  const lead = 0.35;
  const tx = target.x + target.vx * lead;
  const ty = target.y + target.vy * lead;
  kickBall(state, from, tx, ty, BALL.passSpeed, 26, 0);
  state.events |= EVENT_KICK;
}

function tryShoot(state, from, intent) {
  const goalX = TEAMS[from.team].attacksRight ? PITCH.width : 0;
  const aimY = intent.aimY !== undefined
    ? clamp(intent.aimY, GOAL_TOP + 14, GOAL_BOTTOM - 14)
    : PITCH.height / 2 + (state.rng() - 0.5) * (PITCH.goalWidth - 60);
  // Aim slightly inside the far post, with a little curl away from the keeper.
  // The curl's sign flips for a team attacking left, because the spin bends
  // the ball sideways to its travel, and travel runs the other way.
  const keeper = state.players[(1 - from.team) * FORMATION.length];
  const curl = clamp((aimY - keeper.y) / 100, -1, 1) * 90 * (TEAMS[from.team].attacksRight ? 1 : -1);
  kickBall(state, from, goalX, aimY, BALL.shootSpeed, 120 + state.rng() * 60, curl);
  state.events |= EVENT_KICK;
}

function movePlayer(state, p, intent, dt, carrying) {
  const sprinting = intent.sprint && p.stamina > 5;
  let speed = sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  if (carrying) speed *= 0.82; // dribbling slows you down: chasers can catch up
  if (p.stamina < 25) speed *= 0.78; // tired legs: shaping a move beats chasing
  const wantX = intent.mx * speed;
  const wantY = intent.my * speed;
  p.vx += (wantX - p.vx) * Math.min(1, (PLAYER.accel / speed) * dt);
  p.vy += (wantY - p.vy) * Math.min(1, (PLAYER.accel / speed) * dt);
  p.x = clamp(p.x + p.vx * dt, PLAYER.radius, PITCH.width - PLAYER.radius);
  p.y = clamp(p.y + p.vy * dt, PLAYER.radius, PITCH.height - PLAYER.radius);
  if (Math.hypot(p.vx, p.vy) > 20) {
    const len = Math.hypot(p.vx, p.vy);
    p.faceX = p.vx / len;
    p.faceY = p.vy / len;
  }
  if (sprinting && Math.hypot(p.vx, p.vy) > 60) {
    p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
  } else {
    p.stamina = Math.min(100, p.stamina + PLAYER.staminaRegen * dt);
  }
  if (p.tackleTimer > 0) p.tackleTimer -= dt;
}

function stealBall(state, defender, carrier) {
  if (defender.tackleTimer > 0) return;
  defender.tackleTimer = PLAYER.tackleCooldown;
  const range = defender.role === 'GK' ? PLAYER.tackleRange + 14 : PLAYER.tackleRange;
  if (distance(defender.x, defender.y, carrier.x, carrier.y) > range) return;
  if (state.rng() < PLAYER.stealChance) {
    state.ball.owner = state.players.indexOf(defender);
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    state.events |= EVENT_STEAL;
  }
}

function updateBall(state, dt) {
  const ball = state.ball;
  if (ball.owner >= 0) {
    const owner = state.players[ball.owner];
    ball.x = owner.x + owner.faceX * (PLAYER.radius + BALL.radius - 2);
    ball.y = owner.y + owner.faceY * (PLAYER.radius + BALL.radius - 2);
    ball.z = 0;
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    return;
  }
  // Curve: spin bends a shot in flight.
  if (ball.spin !== 0) {
    const speed = Math.hypot(ball.vx, ball.vy) || 1;
    const px = -ball.vy / speed;
    const py = ball.vx / speed;
    ball.vx += px * ball.spin * dt;
    ball.vy += py * ball.spin * dt;
    ball.spin *= 0.985;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z > 0) {
    ball.vz -= BALL.gravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) > 120 ? -ball.vz * 0.45 : 0; // bounce, then settle
    }
  }
  const groundFriction = ball.z > 0 ? BALL.airFriction : BALL.friction;
  ball.vx *= Math.pow(groundFriction, dt / STEP);
  ball.vy *= Math.pow(groundFriction, dt / STEP);

  // Walls keep the ball in play; only the goal mouths are open.
  const inMouth = ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM && ball.z < BALL.crossbarHeight;
  if (ball.x < BALL.radius && !inMouth) {
    ball.x = BALL.radius;
    ball.vx = Math.abs(ball.vx) * 0.6;
  } else if (ball.x > PITCH.width - BALL.radius && !inMouth) {
    ball.x = PITCH.width - BALL.radius;
    ball.vx = -Math.abs(ball.vx) * 0.6;
  }
  if (ball.y < BALL.radius) {
    ball.y = BALL.radius;
    ball.vy = Math.abs(ball.vy) * 0.6;
  } else if (ball.y > PITCH.height - BALL.radius) {
    ball.y = PITCH.height - BALL.radius;
    ball.vy = -Math.abs(ball.vy) * 0.6;
  }

  // A loose ball is picked up by the nearest player who reaches it — the
  // nearest wins, never the lowest index, so neither team has a built-in
  // edge on contested balls. The goalkeeper has a much bigger catch radius:
  // a shot on target is his to save, so goals have to beat him rather than
  // fly past a statue.
  let bestPlayer = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    const reach = p.role === 'GK' ? 46 : PLAYER.radius + BALL.radius + 2;
    const heightLimit = p.role === 'GK' ? 50 : 26;
    if (ball.z >= heightLimit) continue;
    const d = distance(p.x, p.y, ball.x, ball.y);
    if (d < reach && d < bestDistance) {
      bestDistance = d;
      bestPlayer = i;
    }
  }
  if (bestPlayer >= 0) {
    ball.owner = bestPlayer;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.spin = 0;
  }
}

function checkGoal(state) {
  const ball = state.ball;
  if (ball.owner >= 0) return;
  const inMouth = ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM && ball.z < BALL.crossbarHeight;
  if (!inMouth) return;
  // The Gulls attack right, so the right goal is theirs to score in and the
  // left goal is the Foxes': a ball crossing a line credits the team
  // attacking that end.
  if (ball.x < -6) {
    awardGoal(state, 1);
  } else if (ball.x > PITCH.width + 6) {
    awardGoal(state, 0);
  }
}

function awardGoal(state, scoringTeam) {
  state.score[scoringTeam] += 1;
  state.lastGoalTeam = scoringTeam;
  state.goalScorer = state.ball.owner;
  state.phase = PHASE_GOAL;
  state.phaseTimer = 3.2;
  state.crowdExcitement = 1;
  state.events |= EVENT_GOAL;
  // Confetti bursts from both ends of the stands.
  for (let i = 0; i < 160; i += 1) {
    state.confetti.push({
      x: state.rng() * PITCH.width,
      y: -20 - state.rng() * 120,
      vy: 120 + state.rng() * 180,
      sway: (state.rng() - 0.5) * 90,
      color: ['#ffd23f', '#12b5a5', '#e8641c', '#ffffff', '#ff5d8f'][i % 5],
      size: 4 + state.rng() * 5,
      rot: state.rng() * Math.PI * 2,
    });
  }
}

function updateConfetti(state, dt) {
  for (const c of state.confetti) {
    c.y += c.vy * dt;
    c.x += Math.sin(c.y / 60) * c.sway * dt;
    c.rot += dt * 3;
  }
  state.confetti = state.confetti.filter((c) => c.y < PITCH.height + 40);
}

/**
 * Advance the match one fixed step. `intents` is an array with one entry per
 * player: { mx, my, sprint, pass, shoot, aimY }. Returns the event flags
 * raised this step (EVENT_GOAL, EVENT_FULLTIME, ...).
 */
export function stepMatch(state, intents, dt = STEP) {
  state.events = EVENT_NONE;
  if (state.phase === PHASE_FULLTIME) return state.events;

  if (state.phase === PHASE_GOAL) {
    state.phaseTimer -= dt;
    updateConfetti(state, dt);
    state.crowdExcitement = Math.max(0.15, state.crowdExcitement - dt * 0.25);
    if (state.phaseTimer <= 0) {
      resetKickoff(state, 1 - state.lastGoalTeam);
    }
    return state.events;
  }

  state.clock += dt;
  if (state.clock >= MATCH_SECONDS) {
    state.clock = MATCH_SECONDS;
    state.phase = PHASE_FULLTIME;
    state.events |= EVENT_FULLTIME;
    return state.events;
  }

  if (state.phase === PHASE_KICKOFF) {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) state.phase = PHASE_PLAY;
  }

  for (let i = 0; i < state.players.length; i += 1) {
    movePlayer(state, state.players[i], intents[i] || { mx: 0, my: 0 }, dt, i === state.ball.owner);
  }

  // The ball carrier acts on pass / shoot intents.
  if (state.ball.owner >= 0) {
    const carrier = state.players[state.ball.owner];
    const intent = intents[state.ball.owner] || {};
    if (intent.pass) tryPass(state, carrier, intent);
    else if (intent.shoot) tryShoot(state, carrier, intent);
    // Defenders press the carrier.
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i];
      if (p.team !== carrier.team) stealBall(state, p, carrier);
    }
  }

  updateBall(state, dt);
  checkGoal(state);
  state.crowdExcitement = Math.max(0.15, state.crowdExcitement - dt * 0.05);
  return state.events;
}
