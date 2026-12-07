// Deterministic staged scenes for ?shot=<name>&seed=<n>. Each scene plays the
// real rules forward from a fresh match with the autopilot driving both
// sides, so every frame is something a short game really looks like, and the
// same seed always stages the same frame.
import { STEP } from './config.js';
import { autopilotIntents } from './ai.js';
import { EVENT_FULLTIME, EVENT_GOAL, PHASE_FULLTIME, createMatch, stepMatch } from './world.js';
import { SCREEN_FULLTIME, SCREEN_GOAL, SCREEN_PLAY } from './render.js';

const KICKOFF_STEPS = 0; // the pure kickoff line-up: ball on the centre spot
const PLAY_STEPS = 60 * 24; // 24 seconds of open play
const GOAL_LIMIT_STEPS = 60 * 110; // keep attacking until a goal falls
const FULLTIME_LIMIT_STEPS = 60 * 400; // play the whole match out (celebrations freeze the clock)

function runAutopilot(state, steps, stopOn) {
  for (let i = 0; i < steps; i += 1) {
    const events = stepMatch(state, autopilotIntents(state), STEP);
    if (stopOn && (events & stopOn)) return events;
    if (state.phase === PHASE_FULLTIME) return EVENT_FULLTIME;
  }
  return 0;
}

/**
 * Stage `name` on a fresh match and return the screen to draw over it.
 * kickoff: title screen over the kickoff line-up. play: open play mid-attack.
 * goal: frozen at the peak of a goal celebration, crowd up and confetti
 * falling. fulltime: the full-time result screen after a whole match.
 */
export function stageShot(name, seed) {
  const state = createMatch(seed);
  if (name === 'play') {
    runAutopilot(state, PLAY_STEPS, 0);
    // If the frame landed in a goal celebration, play on until the match is
    // open again, so this shot shows open play, not another goal.
    let guard = 0;
    while (state.phase !== 'play' && guard < 60 * 10) {
      stepMatch(state, autopilotIntents(state), STEP);
      guard += 1;
    }
    runAutopilot(state, 60 * 3, 0);
    return { state, screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    const events = runAutopilot(state, GOAL_LIMIT_STEPS, EVENT_GOAL);
    if (!(events & EVENT_GOAL)) {
      // The autopilot never scored: nudge the ball into the net by hand so
      // the staged frame still shows a real goal celebration.
      state.ball.owner = -1;
      state.ball.x = state.ball.x > 525 ? 1080 : -30;
      state.ball.y = 340;
      state.ball.z = 10;
      state.ball.vx = 0;
      state.ball.vy = 0;
      stepMatch(state, autopilotIntents(state), STEP);
    }
    // Let the celebration run a beat so the crowd is mid-jump.
    for (let i = 0; i < 40; i += 1) stepMatch(state, autopilotIntents(state), STEP);
    return { state, screen: SCREEN_GOAL };
  }
  if (name === 'fulltime') {
    runAutopilot(state, FULLTIME_LIMIT_STEPS, EVENT_FULLTIME);
    return { state, screen: SCREEN_FULLTIME };
  }
  runAutopilot(state, KICKOFF_STEPS, 0);
  // The cover: the kickoff line-up itself, pitch, both goals, both teams,
  // ball at the centre spot, scoreboard 0-0 — no panel over the pitch.
  // (The title panel still greets a live player who opens the game.)
  return { state, screen: SCREEN_PLAY };
}
