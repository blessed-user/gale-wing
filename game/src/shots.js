// Deterministic screenshot scenes for ?shot=chase|cockpit|landing|storm (with &seed=N). Each one
// stages the real flight model, mission and renderer at a chosen moment of a real sortie, steps
// the simulation forward a fixed number of frames and flags window.__shotReady for the shooter.
import * as THREE from 'three';
import { createFlightState, stepFlight, applyFlightTransform } from './flight.js';
import { updateMission, animateMission } from './missions.js';

export const WEATHERS = {
  day: {
    name: 'day',
    skyTop: 0x1f5fd0,
    skyHorizon: 0xcfe6ff,
    sunColor: 0xfff4dc,
    sunDir: new THREE.Vector3(-0.48, 0.62, -0.5),
    fogColor: 0xcfe6ff,
    fogDensity: 0.0005,
    ambientSky: 0xbfd9ff,
    ambientGround: 0x5a6a5a,
    ambientI: 0.85,
    sunI: 3.1,
    waterDeep: 0x0a3b52,
    waterShallow: 0x2ba3b4,
    storm: false,
  },
  golden: {
    name: 'golden',
    skyTop: 0x274b8f,
    skyHorizon: 0xffbd7d,
    sunColor: 0xffd9a0,
    sunDir: new THREE.Vector3(0.64, 0.16, 0.42),
    fogColor: 0xf2b585,
    fogDensity: 0.00058,
    ambientSky: 0xffcfa0,
    ambientGround: 0x5a4640,
    ambientI: 0.8,
    sunI: 3.4,
    waterDeep: 0x16304a,
    waterShallow: 0x3f7f96,
    storm: false,
  },
  storm: {
    name: 'storm',
    skyTop: 0x121a26,
    skyHorizon: 0x3a465a,
    sunColor: 0x9fb0c8,
    sunDir: new THREE.Vector3(0.25, 0.5, -0.55),
    fogColor: 0x2c3849,
    fogDensity: 0.00125,
    ambientSky: 0x6b7c96,
    ambientGround: 0x2c333c,
    ambientI: 0.8,
    sunI: 1.15,
    waterDeep: 0x0a1c2a,
    waterShallow: 0x1d4256,
    storm: true,
  },
};

/** Look-at yaw (three.js: yaw 0 faces -Z) from a point toward a target in x/z. */
export function yawTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

const SHOTS = {
  chase: {
    weather: 'day',
    missionKey: 'rings',
    cameraMode: 'chase',
    prePassed: 1,
    seconds: 1.0,
    controls: { throttle: 0.5, pitch: 0.04, roll: 0.26, yaw: 0 },
    build() {
      const from = { x: -150, y: 102, z: -40 };
      const ring = { x: -240, y: 118, z: -120 };
      return {
        x: from.x, y: from.y, z: from.z,
        yaw: yawTo(from.x, from.z, ring.x, ring.z),
        pitch: 0.04, roll: 0.26, speed: 54, throttle: 0.8, fuel: 86, hull: 100,
      };
    },
  },
  cockpit: {
    weather: 'day',
    missionKey: 'rings',
    cameraMode: 'cockpit',
    prePassed: 2,
    seconds: 0.9,
    controls: { throttle: 0.3, pitch: 0.03, roll: 0.14, yaw: 0 },
    build() {
      const from = { x: -290, y: 150, z: -180 };
      const ring = { x: -420, y: 178, z: -330 };
      return {
        x: from.x, y: from.y, z: from.z,
        yaw: yawTo(from.x, from.z, ring.x, ring.z),
        pitch: 0.03, roll: 0.14, speed: 52, throttle: 0.72, fuel: 74, hull: 100,
      };
    },
  },
  landing: {
    weather: 'golden',
    missionKey: 'landing',
    cameraMode: 'chase',
    prePassed: 0,
    seconds: 1.6,
    controls: { throttle: 0.15, pitch: -0.035, roll: 0.03, yaw: 0 },
    build() {
      return { x: 0, y: 46, z: 520, yaw: 0, pitch: -0.05, roll: 0.04, speed: 34, throttle: 0.30, fuel: 58, hull: 92, gearDown: true };
    },
  },
  storm: {
    weather: 'storm',
    missionKey: 'storm',
    cameraMode: 'chase',
    prePassed: 1,
    seconds: 1.1,
    controls: { throttle: 0.6, pitch: 0.06, roll: -0.30, yaw: 0 },
    build() {
      const from = { x: -276, y: 130, z: -178 };
      const ring = { x: -380, y: 179, z: -300 };
      return {
        x: from.x, y: from.y, z: from.z,
        yaw: yawTo(from.x, from.z, ring.x, ring.z),
        pitch: 0.06, roll: -0.3, speed: 50, throttle: 0.85, fuel: 44, hull: 46, gearDown: false,
      };
    },
  },
};

export function shotConfig(name) {
  return SHOTS[name] || null;
}

/** Stage a shot: returns { weather, missionKey, cameraMode, state }. Caller owns the scene. */
export function stageShot(name, probe, placeAircraft, placeCamera) {
  const cfg = shotConfig(name);
  if (!cfg) return null;
  const spawn = cfg.build();
  const state = createFlightState(spawn);
  state.gearDown = spawn.gearDown !== false;
  state.gearAngle = state.gearDown ? 1 : 0;
  const mission = stageShot.mission;
  if (mission) {
    mission.rings.forEach((ring, i) => {
      if (i < cfg.prePassed) ring.passed = true;
    });
    mission.progress = Math.min(cfg.prePassed, mission.rings.length);
    mission.currentRing = Math.min(cfg.prePassed, mission.rings.length);
    mission.score = cfg.prePassed * 200 + (cfg.missionKey === 'landing' ? 0 : 0);
    mission.timeLeft = Math.max(12, mission.timeLimit - 34 - cfg.prePassed * 9);
    mission.elapsed = 30 + cfg.prePassed * 9;
  }
  const dt = 1 / 60;
  const frames = Math.round(cfg.seconds / dt);
  const controls = { ...cfg.controls, drop: false };
  for (let i = 0; i < frames; i += 1) {
    stepFlight(state, controls, dt, probe);
    if (mission && mission.status === 'active') updateMission(mission, state, controls, dt);
    state.headingDeg = 0;
  }
  return { cfg, state, mission };
}

export { animateMission };
