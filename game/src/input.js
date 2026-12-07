// Keyboard and mouse input, turned into one intent for the human player:
// move with WASD or arrows, sprint with Shift, pass with Space/J, shoot with
// K/L, and click the pitch to pass or shoot toward the cursor.
import { PITCH } from './config.js';

const MOVE_KEYS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
};

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    mouseX: 0,
    mouseY: 0,
    mouseWorldX: 0,
    mouseWorldY: 0,
    mousePass: false,
    mouseShoot: false,
    passQueued: false,
    shootQueued: false,
    anyKeyPressed: false,
  };

  function toWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 1280,
      y: ((clientY - rect.top) / rect.height) * 800,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) {
      input.anyKeyPressed = true;
      if (event.code === 'Space' || event.code === 'KeyJ') input.passQueued = true;
      if (event.code === 'KeyK' || event.code === 'KeyL') input.shootQueued = true;
    }
    input.keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => input.keys.delete(event.code));
  window.addEventListener('blur', () => input.keys.clear());

  canvas.addEventListener('mousemove', (event) => {
    const p = toWorld(event.clientX, event.clientY);
    input.mouseX = p.x;
    input.mouseY = p.y;
  });
  canvas.addEventListener('mousedown', (event) => {
    const p = toWorld(event.clientX, event.clientY);
    input.mouseX = p.x;
    input.mouseY = p.y;
    if (event.button === 0) input.mousePass = true;
    if (event.button === 2) input.mouseShoot = true;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  return input;
}

/**
 * Build the human player's intent from the current input state. `view` maps
 * canvas pixels to pitch coordinates: { offsetX, offsetY, scale }.
 * Consumes queued pass/shoot presses and mouse clicks.
 */
export function humanIntent(input, view) {
  let mx = 0;
  let my = 0;
  for (const code of input.keys) {
    const dir = MOVE_KEYS[code];
    if (dir) {
      mx += dir[0];
      my += dir[1];
    }
  }
  const len = Math.hypot(mx, my);
  if (len > 0) {
    mx /= len;
    my /= len;
  }
  const sprint = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
  const intent = { mx, my, sprint, pass: false, shoot: false };

  // Mouse: convert the cursor from canvas pixels into pitch coordinates.
  const worldX = (input.mouseX - view.offsetX) / view.scale;
  const worldY = (input.mouseY - view.offsetY) / view.scale;
  intent.aimX = worldX;
  intent.aimY = worldY;
  if (input.mousePass) {
    input.mousePass = false;
    // Clicking near the opponent's goal shoots; anywhere else passes that way.
    const goalX = PITCH.width;
    if (worldX > PITCH.width - 190) intent.shoot = true;
    else intent.pass = true;
  }
  if (input.mouseShoot) {
    input.mouseShoot = false;
    intent.shoot = true;
  }
  if (input.passQueued) {
    input.passQueued = false;
    intent.pass = true;
  }
  if (input.shootQueued) {
    input.shootQueued = false;
    intent.shoot = true;
  }
  return intent;
}

/** True while the human is holding a movement key. */
export function isMoving(input) {
  for (const code of input.keys) if (MOVE_KEYS[code]) return true;
  return false;
}
