// Everything drawn on the canvas: the stands and crowd, the striped pitch
// with its marked areas, the goals, the players in their kits, the ball with
// its shadow, the scoreboard and clock, and the title / goal / full-time
// screens. Pure drawing — it never changes the match state.
import { MATCH_MINUTES, MATCH_SECONDS, PITCH, PLAYER, TEAMS } from './config.js';
import { clamp, makeRng } from './random.js';
import { matchMinutes } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_GOAL = 'goal';
export const SCREEN_FULLTIME = 'fulltime';

const VIEW_W = 1280;
const VIEW_H = 800;
const HUD_H = 64;
const STAND = 46; // crowd band around the pitch

/** Where the pitch sits on the 1280x800 canvas. */
export function computeView() {
  const areaW = PITCH.width + STAND * 2;
  const areaH = PITCH.height + STAND * 2;
  const scale = Math.min(VIEW_W / areaW, (VIEW_H - HUD_H) / areaH);
  const offsetX = (VIEW_W - areaW * scale) / 2 + STAND * scale;
  const offsetY = HUD_H + ((VIEW_H - HUD_H) - areaH * scale) / 2 + STAND * scale;
  return { offsetX, offsetY, scale, width: VIEW_W, height: VIEW_H };
}

// The crowd: fixed seats with a colour and a jump phase, so the same frame
// always shows the same crowd and a goal makes them all leap together.
const crowdRng = makeRng(20261208);
const CROWD = [];
for (let i = 0; i < 520; i += 1) {
  const side = i % 4;
  let x;
  let y;
  if (side === 0) { x = crowdRng() * (PITCH.width + STAND * 2) - STAND; y = -STAND + 6 + crowdRng() * (STAND - 12); }
  else if (side === 1) { x = crowdRng() * (PITCH.width + STAND * 2) - STAND; y = PITCH.height + 6 + crowdRng() * (STAND - 12); }
  else if (side === 2) { x = -STAND + 6 + crowdRng() * (STAND - 12); y = crowdRng() * PITCH.height; }
  else { x = PITCH.width + 6 + crowdRng() * (STAND - 12); y = crowdRng() * PITCH.height; }
  CROWD.push({
    x, y,
    color: ['#f2f2f2', '#ffd23f', '#ff5d8f', '#7ec8ff', '#ff9a3d', '#b8e986'][i % 6],
    phase: crowdRng() * Math.PI * 2,
    size: 3 + crowdRng() * 2.5,
  });
}

function px(view, x) { return view.offsetX + x * view.scale; }
function py(view, y) { return view.offsetY + y * view.scale; }

function drawStands(ctx, view, state, time) {
  ctx.fillStyle = '#1d2a3a';
  ctx.fillRect(px(view, -STAND), py(view, -STAND), (PITCH.width + STAND * 2) * view.scale, (PITCH.height + STAND * 2) * view.scale);
  ctx.fillStyle = '#24344a';
  ctx.fillRect(px(view, -STAND + 4), py(view, -STAND + 4), (PITCH.width + STAND * 2 - 8) * view.scale, (PITCH.height + STAND * 2 - 8) * view.scale);
  const excitement = state.crowdExcitement;
  for (const fan of CROWD) {
    const jump = excitement * Math.max(0, Math.sin(time * 9 + fan.phase)) * 9;
    ctx.fillStyle = fan.color;
    ctx.beginPath();
    ctx.arc(px(view, fan.x), py(view, fan.y) - jump * view.scale, fan.size * view.scale, 0, Math.PI * 2);
    ctx.fill();
  }
  // Advertising boards between the stands and the pitch.
  const boards = ['HARBOR LIGHTS CUP', 'GULLS • FOXES', 'MAKE.FUN', 'SEASIDE COLA', 'EMBER ENERGY'];
  ctx.font = `bold ${Math.round(13 * view.scale)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < boards.length; i += 1) {
    const bx = px(view, 60 + i * 200);
    ctx.fillStyle = i % 2 ? '#f5f0e1' : '#0b3d4a';
    ctx.fillRect(bx - 88 * view.scale, py(view, PITCH.height + STAND - 16), 176 * view.scale, 13 * view.scale);
    ctx.fillStyle = i % 2 ? '#0b3d4a' : '#f5f0e1';
    ctx.fillText(boards[i], bx, py(view, PITCH.height + STAND - 9.5));
  }
}

function drawPitch(ctx, view) {
  // Mown stripes.
  for (let i = 0; i < 10; i += 1) {
    ctx.fillStyle = i % 2 ? '#3da33d' : '#359436';
    ctx.fillRect(px(view, (i * PITCH.width) / 10), py(view, 0), (PITCH.width / 10 + 1) * view.scale, PITCH.height * view.scale);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.5 * view.scale;
  ctx.strokeRect(px(view, 0), py(view, 0), PITCH.width * view.scale, PITCH.height * view.scale);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(px(view, PITCH.width / 2), py(view, 0));
  ctx.lineTo(px(view, PITCH.width / 2), py(view, PITCH.height));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px(view, PITCH.width / 2), py(view, PITCH.height / 2), PITCH.centreCircle * view.scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px(view, PITCH.width / 2), py(view, PITCH.height / 2), 4 * view.scale, 0, Math.PI * 2);
  ctx.fill();
  // Penalty areas, six-yard boxes and penalty spots, both ends.
  for (const left of [true, false]) {
    const x0 = left ? 0 : PITCH.width;
    const dir = left ? 1 : -1;
    const box = (depth, width) => {
      ctx.strokeRect(
        px(view, Math.min(x0, x0 + dir * depth)),
        py(view, (PITCH.height - width) / 2),
        depth * view.scale,
        width * view.scale,
      );
    };
    box(PITCH.penaltyDepth, PITCH.penaltyWidth);
    box(PITCH.sixYardDepth, PITCH.sixYardWidth);
    ctx.beginPath();
    ctx.arc(px(view, x0 + dir * 92), py(view, PITCH.height / 2), 4 * view.scale, 0, Math.PI * 2);
    ctx.fill();
    // The D arc outside the box.
    ctx.beginPath();
    ctx.arc(
      px(view, x0 + dir * 92),
      py(view, PITCH.height / 2),
      62 * view.scale,
      left ? -Math.PI / 3.2 : Math.PI - Math.PI / 3.2,
      left ? Math.PI / 3.2 : Math.PI + Math.PI / 3.2,
    );
    ctx.stroke();
  }
  // Corner arcs.
  for (const [cx, cy, a0, a1] of [
    [0, 0, 0, Math.PI / 2],
    [PITCH.width, 0, Math.PI / 2, Math.PI],
    [PITCH.width, PITCH.height, Math.PI, Math.PI * 1.5],
    [0, PITCH.height, Math.PI * 1.5, Math.PI * 2],
  ]) {
    ctx.beginPath();
    ctx.arc(px(view, cx), py(view, cy), 14 * view.scale, a0, a1);
    ctx.stroke();
  }
}

function drawGoals(ctx, view) {
  const top = (PITCH.height - PITCH.goalWidth) / 2;
  for (const left of [true, false]) {
    const x0 = left ? -PITCH.goalDepth : PITCH.width;
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(px(view, Math.min(x0, PITCH.width)), py(view, top), PITCH.goalDepth * view.scale, PITCH.goalWidth * view.scale);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3 * view.scale;
    ctx.strokeRect(px(view, Math.min(x0, PITCH.width)), py(view, top), PITCH.goalDepth * view.scale, PITCH.goalWidth * view.scale);
    // Net mesh.
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1 * view.scale;
    for (let i = 1; i < 6; i += 1) {
      const gx = px(view, Math.min(x0, PITCH.width)) + (i * PITCH.goalDepth * view.scale) / 6;
      ctx.beginPath();
      ctx.moveTo(gx, py(view, top));
      ctx.lineTo(gx, py(view, top + PITCH.goalWidth));
      ctx.stroke();
    }
    for (let i = 1; i < 8; i += 1) {
      const gy = py(view, top) + (i * PITCH.goalWidth * view.scale) / 8;
      ctx.beginPath();
      ctx.moveTo(px(view, Math.min(x0, PITCH.width)), gy);
      ctx.lineTo(px(view, Math.min(x0, PITCH.width)) + PITCH.goalDepth * view.scale, gy);
      ctx.stroke();
    }
  }
}

function drawBall(ctx, view, state) {
  const ball = state.ball;
  const bx = px(view, ball.x);
  const by = py(view, ball.y);
  const r = BALL_RADIUS * view.scale;
  // Shadow stays on the grass; the ball rises above it.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(bx, by + 2, r * (1 - clamp(ball.z / 300, 0, 0.5)), r * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  const lift = ball.z * view.scale * 0.55;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(bx, by - lift, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.2 * view.scale;
  ctx.stroke();
  // Pentagon patches so the ball reads while it moves.
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(bx, by - lift, r * 0.35, 0, Math.PI * 2);
  ctx.fill();
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 240) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2 * view.scale;
    ctx.beginPath();
    ctx.moveTo(bx - (ball.vx / speed) * r * 3, by - lift - (ball.vy / speed) * r * 3);
    ctx.lineTo(bx - (ball.vx / speed) * r * 1.2, by - lift - (ball.vy / speed) * r * 1.2);
    ctx.stroke();
  }
}
const BALL_RADIUS = 9;

function drawPlayers(ctx, view, state, time) {
  for (const p of state.players) {
    const team = TEAMS[p.team];
    const x = px(view, p.x);
    const y = py(view, p.y);
    const r = PLAYER.radius * view.scale;
    // Active-player ring and direction marker.
    if (p.isActive) {
      const pulse = 1 + Math.sin(time * 6) * 0.08;
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3 * view.scale;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.55 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.moveTo(x, y - r * 2.1);
      ctx.lineTo(x - 6 * view.scale, y - r * 2.1 - 9 * view.scale);
      ctx.lineTo(x + 6 * view.scale, y - r * 2.1 - 9 * view.scale);
      ctx.closePath();
      ctx.fill();
    }
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.8, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body: shirt circle with a trim ring.
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2.5 * view.scale;
    ctx.stroke();
    // Face direction tick.
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2 * view.scale;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + p.faceX * r * 0.9, y + p.faceY * r * 0.9);
    ctx.stroke();
    // Shirt number.
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(13 * view.scale)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), x, y + 0.5);
    // Tired players sag: a stamina arc under the active player.
    if (p.isActive && p.stamina < 40) {
      ctx.strokeStyle = p.stamina < 20 ? '#ff5d5d' : '#ffd23f';
      ctx.lineWidth = 3 * view.scale;
      ctx.beginPath();
      ctx.arc(x, y, r + 6 * view.scale, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * (p.stamina / 100));
      ctx.stroke();
    }
  }
}

function drawConfetti(ctx, view, state) {
  for (const c of state.confetti) {
    ctx.save();
    ctx.translate(px(view, c.x), py(view, c.y));
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
}

function formatClock(state) {
  const minutes = matchMinutes(state);
  const seconds = Math.floor(((state.clock / MATCH_SECONDS) * MATCH_MINUTES - minutes) * 60);
  return `${String(minutes).padStart(2, '0')}:${String(clamp(seconds, 0, 59)).padStart(2, '0')}`;
}

function drawScoreboard(ctx, view, state, screen) {
  const cx = VIEW_W / 2;
  const w = 560;
  const h = 48;
  const y = 8;
  ctx.fillStyle = 'rgba(8,20,32,0.92)';
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.fillText(TEAMS[0].name.toUpperCase(), cx - 90, y + h / 2 + 1);
  ctx.textAlign = 'left';
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.fillText(TEAMS[1].name.toUpperCase(), cx + 90, y + h / 2 + 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`${state.score[0]}  -  ${state.score[1]}`, cx, y + h / 2 + 1);
  // Clock chip.
  ctx.fillStyle = '#0b3d4a';
  ctx.beginPath();
  ctx.roundRect(cx - w / 2 - 108, y, 96, h, 10);
  ctx.fill();
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(state.phase === 'fulltime' ? 'FT 90:00' : formatClock(state), cx - w / 2 - 60, y + h / 2 + 1);
  // Match label chip.
  ctx.fillStyle = '#0b3d4a';
  ctx.beginPath();
  ctx.roundRect(cx + w / 2 + 12, y, 96, h, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(state.phase === 'fulltime' ? 'FULL-TIME' : screen === SCREEN_TITLE ? 'KICK-OFF' : state.phase === 'goal' ? 'GOAL!' : 'LIVE', cx + w / 2 + 60, y + h / 2 + 1);
}

function drawHudHints(ctx, state) {
  const hint = 'WASD / arrows — move    Shift — sprint    Space / J — pass    K — shoot    Click — pass toward cursor, click near goal — shoot';
  ctx.font = '15px system-ui, sans-serif';
  const hintW = ctx.measureText(hint).width;
  ctx.fillStyle = 'rgba(6,14,24,0.78)';
  ctx.beginPath();
  ctx.roundRect(10, VIEW_H - 32, hintW + 16, 24, 8);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText(hint, 18, VIEW_H - 14);
  // Stamina bar for the active player.
  const active = state.players.find((p) => p.isActive);
  if (active) {
    const x = VIEW_W - 236;
    const y = VIEW_H - 30;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(x - 8, y - 4, 220, 22, 8);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.fillRect(x, y, 140, 10);
    ctx.fillStyle = active.stamina > 40 ? '#7ed957' : active.stamina > 20 ? '#ffd23f' : '#ff5d5d';
    ctx.fillRect(x, y, 140 * (active.stamina / 100), 10);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STAMINA', x + 148, y + 10);
  }
}

function overlayPanel(ctx, title, lines, accent) {
  ctx.fillStyle = 'rgba(6,14,24,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 640;
  const h = 300;
  const x = (VIEW_W - w) / 2;
  const y = (VIEW_H - h) / 2;
  ctx.fillStyle = '#0e2233';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(title, VIEW_W / 2, y + 78);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px system-ui, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 132 + i * 34));
}

export function drawTitleScreen(ctx, view, state) {
  drawScoreboard(ctx, view, state, SCREEN_TITLE);
  overlayPanel(ctx, 'HARBOR LIGHTS CUP', [
    `${TEAMS[0].name}  vs  ${TEAMS[1].name}`,
    'You are the Gulls — teal shirts, attacking right.',
    'Press Enter or click to kick off. First to the final whistle wins.',
    'WASD move · Shift sprint · Space pass · K shoot · Click to pass',
  ], '#ffd23f');
}

export function drawGoalBanner(ctx, view, state) {
  const team = TEAMS[state.lastGoalTeam];
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(6,14,24,0.45)';
  ctx.fillRect(0, VIEW_H / 2 - 92, VIEW_W, 150);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText('GOAL!', VIEW_W / 2, VIEW_H / 2 - 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText(`${team.name} score — ${state.score[0]} - ${state.score[1]}`, VIEW_W / 2, VIEW_H / 2 + 38);
}

export function drawFullTimeScreen(ctx, view, state) {
  const [a, b] = state.score;
  const title = a > b ? 'GULLS WIN!' : b > a ? 'FOXES WIN!' : 'A DRAW';
  const accent = a > b ? '#12b5a5' : b > a ? '#e8641c' : '#ffd23f';
  overlayPanel(ctx, title, [
    `Full time: ${TEAMS[0].name} ${a} - ${b} ${TEAMS[1].name}`,
    a === b ? 'Honours even at the Harbor Lights Cup.' : 'The crowd is on its feet at the Harbor Lights Cup.',
    'Press R or click to play again.',
  ], accent);
}

/** Draw one frame. `screen` is one of the SCREEN_* constants. */
export function renderFrame(ctx, state, screen, time) {
  const view = computeView();
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#0d1b29';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawStands(ctx, view, state, time);
  drawPitch(ctx, view);
  drawGoals(ctx, view);
  drawPlayers(ctx, view, state, time);
  drawBall(ctx, view, state);
  drawConfetti(ctx, view, state);
  drawScoreboard(ctx, view, state, screen);
  if (screen === SCREEN_TITLE) drawTitleScreen(ctx, view, state);
  else if (screen === SCREEN_GOAL) drawGoalBanner(ctx, view, state);
  else if (screen === SCREEN_FULLTIME) drawFullTimeScreen(ctx, view, state);
  else drawHudHints(ctx, state);
  return view;
}
