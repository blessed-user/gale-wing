// Core tuning for Gale Wing: world size, aircraft physics, palette, camera rigs and mission table.
export const WORLD = {
  size: 2600,
  seaLevel: 0,
  runway: { x: 0, z: 120, halfWidth: 18, halfLength: 220, heading: 0, elevation: 14 },
};

export const PALETTE = {
  sun: 0xfff4dc,
  waterShallow: 0x2ba3b4,
  waterDeep: 0x0a3b52,
  foam: 0xf0fbff,
  aircraftBody: 0xf4f6f8,
  aircraftStripe: 0xc7372f,
  aircraftBottom: 0x2a5d8f,
  aircraftTrim: 0x1c2430,
  ring: 0xffb42e,
  ringHot: 0xff6a1f,
};

export const FLIGHT = {
  maxThrottle: 1,
  minSpeed: 0,
  stallSpeed: 23,
  cruiseSpeed: 52,
  maxSpeed: 88,
  thrustAccel: 24,
  drag: 0.0102,
  gravity: 9.81,
  pitchRate: 0.9,
  rollRate: 1.85,
  yawFromBank: 0.82,
  throttleRate: 0.7,
  fuelBurnIdle: 0.17,
  fuelBurnFull: 1.02,
  groundClearance: 1.7,
  landingSinkRate: 6.0,
  landingRollSpeed: 34,
  maxHull: 100,
  touchdownDamage: 24,
};

export const CAMERA = {
  fovChase: 58,
  fovCockpit: 68,
  chaseDistance: 21,
  chaseHeight: 6.2,
  chaseLookAhead: 20,
  chaseStiffness: 4.6,
  cockpitEye: { x: -0.28, y: 0.62, z: -0.86 },
};

export const MISSIONS = {
  rings: {
    key: 'rings',
    name: 'Island Ring Run',
    brief: 'Thread all 8 sky rings around Kestrel Isle before the clock runs out.',
    target: 8,
    timeLimit: 170,
    reward: 2500,
  },
  landing: {
    key: 'landing',
    name: 'Runway Home',
    brief: 'Line up on the island strip, ease the throttle back and set her down softly.',
    target: 1,
    timeLimit: 190,
    reward: 1800,
  },
  cargo: {
    key: 'cargo',
    name: 'Cliffside Drop',
    brief: 'Hug the ridge and drop both aid crates on the beacon pads without crashing.',
    target: 2,
    timeLimit: 170,
    reward: 2200,
  },
  storm: {
    key: 'storm',
    name: 'Squall Runner',
    brief: 'Outfly the squall and thread the storm rings before the hull gives in.',
    target: 5,
    timeLimit: 140,
    reward: 3000,
  },
};

export const MISSION_ORDER = ['rings', 'landing', 'cargo', 'storm'];

export const RING_LAYOUT = [
  { x: -60, y: 78, z: 20, r: 16 },
  { x: -240, y: 118, z: -120, r: 16 },
  { x: -420, y: 96, z: -330, r: 15 },
  { x: -260, y: 150, z: -560, r: 15 },
  { x: 40, y: 132, z: -640, r: 15 },
  { x: 320, y: 110, z: -470, r: 15 },
  { x: 420, y: 86, z: -180, r: 16 },
  { x: 220, y: 68, z: 60, r: 16 },
];

export const STORM_RINGS = [
  { x: -180, y: 92, z: -80, r: 15 },
  { x: -380, y: 128, z: -300, r: 16 },
  { x: -300, y: 108, z: -560, r: 16 },
  { x: 60, y: 138, z: -700, r: 15 },
  { x: 380, y: 98, z: -420, r: 16 },
];

export const DROP_ZONES = [
  { x: -330, y: 0, z: -350, radius: 34, label: 'Lighthouse Point' },
  { x: 240, y: 0, z: -560, radius: 34, label: 'Old Signal Hill' },
];

export const ISLANDS = [
  { x: 0, z: 60, r: 300, h: 118, name: 'Kestrel Isle' },
  { x: -360, z: -360, r: 250, h: 188, name: 'Lighthouse Point' },
  { x: 280, z: -560, r: 300, h: 246, name: 'Old Signal Hill' },
  { x: 520, z: -120, r: 190, h: 108, name: 'Gull Rock' },
  { x: -180, z: 420, r: 170, h: 68, name: 'Harbour Cay' },
  { x: -620, z: 180, r: 210, h: 138, name: 'Westwatch' },
];

export const LIGHTHOUSE = { x: -420, y: 0, z: -420 };
export const STORAGE_KEYS = { best: 'galewing.best.v1', mission: 'galewing.mission.v1' };
