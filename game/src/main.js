// Harbor Lights Cup — entry point. Owns the canvas, the game loop, the
// screens (title, play, goal, full-time) and the ?shot= staging hook; the
// rules live in world.js, the team brains in ai.js, the drawing in render.js.
import { STEP } from './config.js';
import { createInput, humanIntent } from './input.js';
import { createAudio } from './audio.js';
import { decideTeamIntents } from './ai.js';
import {
  EVENT_FULLTIME,
  EVENT_GOAL,
  EVENT_KICK,
  EVENT_STEAL,
  PHASE_FULLTIME,
  PHASE_GOAL,
  PHASE_KICKOFF,
  createMatch,
  nearestPlayerToBall,
  stepMatch,
} from './world.js';
import {
  SCREEN_FULLTIME,
  SCREEN_GOAL,
  SCREEN_PLAY,
  SCREEN_TITLE,
  computeView,
  renderFrame,
} from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '20261208', 10) || 20261208;
const shotName = params.get('shot');

const input = createInput(canvas);
const audio = createAudio();

let state = createMatch(seed);
let screen = SCREEN_TITLE;
let time = 0;
let humanIndex = -1;
let shotStaged = false;

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
  ctx.setTransform(canvas.width / 1280, 0, 0, canvas.height / 800, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function setStatus(text) {
  statusEl.textContent = text;
}

function startMatch() {
  state = createMatch(seed);
  screen = SCREEN_PLAY;
  humanIndex = -1;
  audio.resume();
  audio.whistle(1);
  audio.startMusic();
  setStatus('Kick-off! Harbor Gulls against Ember Foxes.');
}

function restartMatch() {
  startMatch();
}

function updateHumanControl() {
  // The human controls the Gulls player nearest the ball; when the Gulls
  // have it, that is the carrier.
  const carrier = state.ball.owner;
  if (carrier >= 0 && state.players[carrier].team === 0) {
    humanIndex = carrier;
  } else {
    humanIndex = nearestPlayerToBall(state, 0);
  }
  for (const p of state.players) p.isActive = false;
  if (humanIndex >= 0) state.players[humanIndex].isActive = true;
}

function handleEvents(events) {
  if (events & EVENT_KICK) audio.kick(1);
  if (events & EVENT_STEAL) audio.kick(0.5);
  if (events & EVENT_GOAL) {
    audio.cheer();
    audio.goalHorn();
    audio.whistle(1);
    screen = SCREEN_GOAL;
    setStatus(`Goal! ${state.score[0]} - ${state.score[1]}.`);
  }
  if (events & EVENT_FULLTIME) {
    audio.whistle(3);
    audio.stopMusic();
    screen = SCREEN_FULLTIME;
    const [a, b] = state.score;
    setStatus(`Full time: Harbor Gulls ${a}, Ember Foxes ${b}.`);
  }
}

function tick() {
  time += STEP;
  if (screen === SCREEN_TITLE) {
    if (input.anyKeyPressed || input.mousePass) {
      input.anyKeyPressed = false;
      input.mousePass = false;
      startMatch();
    }
  } else if (screen === SCREEN_FULLTIME) {
    if (input.keys.has('KeyR') || input.mousePass) {
      input.mousePass = false;
      restartMatch();
    }
  } else {
    updateHumanControl();
    const intents = decideTeamIntents(state, humanIndex);
    intents[humanIndex] = humanIntent(input, computeView());
    const events = stepMatch(state, intents, STEP);
    handleEvents(events);
    if (state.phase === PHASE_GOAL && screen !== SCREEN_GOAL) screen = SCREEN_GOAL;
    if (state.phase === PHASE_KICKOFF && screen === SCREEN_GOAL) screen = SCREEN_PLAY;
    if (state.phase === PHASE_FULLTIME) screen = SCREEN_FULLTIME;
  }
  renderFrame(ctx, state, screen, time);
  requestAnimationFrame(tick);
}

if (shotName) {
  // Staged screenshot mode: jump straight to the named scene, draw one
  // frame, and tell the screenshot driver the frame is ready.
  const staged = stageShot(shotName, seed);
  state = staged.state;
  screen = staged.screen;
  updateHumanControl();
  renderFrame(ctx, state, screen, 1.2);
  shotStaged = true;
  window.__shotReady = true;
} else {
  setStatus('Harbor Lights Cup. Press Enter or click to kick off.');
  requestAnimationFrame(tick);
}

export { shotStaged };
