// Harbor Lights Cup — pitch, teams and match constants.
// Everything the other modules share lives here, so tuning the game means
// editing numbers in one place.
export const STEP = 1 / 60;
export const MATCH_SECONDS = 120; // one match lasts 120 real seconds = 90 match minutes
export const MATCH_MINUTES = 90;

export const PITCH = {
  width: 1050,
  height: 680,
  goalWidth: 176,
  goalDepth: 44,
  centreCircle: 92,
  penaltyDepth: 132,
  penaltyWidth: 340,
  sixYardDepth: 52,
  sixYardWidth: 190,
};

export const TEAMS = [
  {
    id: 0,
    name: 'Harbor Gulls',
    short: 'GUL',
    shirt: '#12b5a5',
    shirtDark: '#0a7f74',
    trim: '#ffffff',
    shorts: '#0b3d4a',
    attacksRight: true,
  },
  {
    id: 1,
    name: 'Ember Foxes',
    short: 'FOX',
    shirt: '#e8641c',
    shirtDark: '#b34a10',
    trim: '#ffe9c9',
    shorts: '#3a1f0d',
    attacksRight: false,
  },
];

// Starting formation for each side, as fractions of the pitch (x from the
// team's own goal, y across the width). Index 0 is the goalkeeper.
export const FORMATION = [
  { x: 0.045, y: 0.5, role: 'GK' },
  { x: 0.24, y: 0.22, role: 'DF' },
  { x: 0.24, y: 0.78, role: 'DF' },
  { x: 0.52, y: 0.5, role: 'MF' },
  { x: 0.72, y: 0.5, role: 'FW' },
];

export const PLAYER = {
  radius: 15,
  walkSpeed: 205,
  sprintSpeed: 305,
  accel: 2200,
  friction: 0.86,
  staminaDrain: 26, // per second of sprinting
  staminaRegen: 13, // per second while not sprinting
  staminaActionCost: 4, // a pass or a shot costs this much
  tackleRange: 30,
  tackleCooldown: 0.6,
  stealChance: 0.7,
};

export const BALL = {
  radius: 9,
  friction: 0.985, // per step at 60 Hz
  airFriction: 0.992,
  gravity: 900, // z units per second squared
  passSpeed: 520,
  shootSpeed: 780,
  maxShotHeight: 150,
  crossbarHeight: 64,
};

export const SHOT_NAMES = ['kickoff', 'play', 'goal', 'fulltime'];
