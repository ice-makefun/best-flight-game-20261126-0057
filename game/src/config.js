// Skylark Courier — shared constants, the seeded random source and the
// mission definitions. Everything the other modules need to agree on lives
// here, so the world, the physics and the screenshots all see the same
// numbers. No browser APIs in this file: it is pure data and arithmetic.

export const GAME_NAME = 'Skylark Courier';
export const WORLD_SEED = 20261126;

// The valley the game flies over, in metres. The home airfield sits at the
// origin; Alderford town is north-east of it.
export const WORLD_HALF = 3000;
export const FIELD_SIZE = 250;

// Flight tuning: speeds in metres per second, angles in radians.
export const FLIGHT = {
  stallSpeed: 26,
  stallSpeedFlaps: 21,
  minSpeed: 18,
  maxSpeed: 82,
  cruiseThrottle: 0.62,
  accel: 7,
  drag: 0.35,
  maxBank: 0.70,
  bankRate: 1.4,
  maxPitch: 0.42,
  pitchRate: 0.9,
  turnFactor: 9.81,
  flapDrag: 6,
  fuelDrainBase: 0.10,
  fuelDrainThrottle: 0.25,
};

// Scoring.
export const SCORE = {
  ring: 250,
  drop: 400,
  landingBase: 500,
  fuelPerPercent: 5,
  timeBonusPerSecond: 2,
};

// A small deterministic random source (mulberry32). The terrain, the clouds
// and the screenshots all draw from seeds, never from Math.random, so a
// ?shot= URL renders the same picture every time it is opened.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The field patchwork's palette: greens, wheat and ploughed brown, one
// colour per cell, picked by a hash of the cell so it never changes.
export const FIELD_COLORS = [
  '#7da95c', '#8fb36a', '#6b9a4e', '#a8b45e', '#c2b25e',
  '#9aa860', '#7fae5f', '#b59a55', '#86a854', '#cbb26a',
  '#6f9e58', '#a3b968',
];

// The three sorties. Each is a list of objectives in order: fly through a
// ring, drop a parcel low over a marker, then land on the home runway.
export const MISSIONS = [
  {
    name: 'Ring Run',
    blurb: 'Thread five rings over the valley, then bring her home to Meadowfield.',
    fuel: 100,
    wind: 0,
    dusk: false,
    parTime: 150,
    objectives: [
      { type: 'ring', x: 0, z: -650, alt: 130, radius: 38 },
      { type: 'ring', x: 420, z: -1250, alt: 160, radius: 38 },
      { type: 'ring', x: -350, z: -1850, alt: 130, radius: 38 },
      { type: 'ring', x: 320, z: -2450, alt: 180, radius: 38 },
      { type: 'ring', x: 0, z: -2950, alt: 140, radius: 38 },
      { type: 'land' },
    ],
  },
  {
    name: 'Parcel Hop',
    blurb: 'One ring to warm up, a parcel for Alderford, then home. Gusty wind.',
    fuel: 100,
    wind: 5,
    dusk: false,
    parTime: 190,
    objectives: [
      { type: 'ring', x: 650, z: -750, alt: 150, radius: 38 },
      { type: 'drop', x: 1450, z: -1650, alt: 60, radius: 70 },
      { type: 'land' },
    ],
  },
  {
    name: 'Dusk Delivery',
    blurb: 'Two farm drops at sunset on a tight tank. Mind the fuel gauge.',
    fuel: 72,
    wind: 3,
    dusk: true,
    parTime: 230,
    objectives: [
      { type: 'ring', x: -500, z: -900, alt: 150, radius: 38 },
      { type: 'drop', x: -1150, z: -1750, alt: 60, radius: 70 },
      { type: 'ring', x: 900, z: -2100, alt: 170, radius: 38 },
      { type: 'drop', x: 1750, z: -2400, alt: 60, radius: 70 },
      { type: 'land' },
    ],
  },
];

// The home runway: a north-south strip centred on the origin.
export const RUNWAY = {
  x: 0,
  zStart: -350,
  zEnd: 350,
  width: 36,
  heading: 0,
};

// Alderford town centre, the river's path and the road network, in metres.
export const TOWN = { x: 1450, z: -1650, radius: 260 };
export const RIVER_POINTS = [
  [-3000, 950], [-2200, 820], [-1500, 980], [-800, 760],
  [-100, 900], [650, 700], [1400, 880], [2200, 720], [3000, 900],
];
export const ROADS = [
  [[0, 350], [0, 3000]],
  [[0, -350], [500, -900], [1100, -1300], [1450, -1650]],
  [[-3000, 900], [-1500, 880], [0, 900], [1450, 880], [3000, 900]],
];
