// Entry point for Gale Wing: builds the world and runs the fixed-step game loop. Screens: title
// (live attract flyby), playing, paused, and the sortie result. ?shot=chase|cockpit|landing|storm
// stages a deterministic frame for the screenshot shooter and sets window.__shotReady.
import * as THREE from 'three';
import { WORLD, PALETTE, MISSIONS, MISSION_ORDER, STORAGE_KEYS, CAMERA } from './config.js';
import { clamp, wrapAngle, damp } from './random.js';
import {
  buildTerrain, buildTrees, buildRunway, buildStructures, buildClouds, buildSky, heightAt, runwayInset, whenTexturesReady,
} from './terrain.js';
import { buildAircraft } from './aircraft.js';
import { createFlightState, stepFlight, applyFlightTransform, headingDegrees } from './flight.js';
import { createMission, updateMission, animateMission, missionHudLines } from './missions.js';
import { createCameraRig, updateCamera, toggleCameraMode } from './camera.js';
import { createEffects } from './effects.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { drawHud, drawTitleScreen, drawEndScreen } from './hud.js';
import { WEATHERS, shotConfig, yawTo } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const isShot = !!shotName && !!shotConfig(shotName);

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const statusEl = document.getElementById('status');
const hudCtx = hudCanvas.getContext('2d');

const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.setPixelRatio(isShot ? 1 : Math.min(window.devicePixelRatio || 1, 2));

const camera = new THREE.PerspectiveCamera(CAMERA.fovChase, 16 / 9, 0.3, 12000);
const rig = createCameraRig();
const aircraft = buildAircraft();
const effects = createEffects(new THREE.Scene()); // moved into the live scene by buildWorld
const audio = createAudio();
const input = createInput(window, hudCanvas);

let scene = null;
let world = null;
let mission = null;
let state = null;
let screen = 'title'; // title | playing | paused | end
let selectedMission = 0;
let bestScore = 0;
let hudView = { state: null, mission: null, warnings: [], best: 0, target: null };
let titleTime = 0;
let attractState = null;
let pendingDrop = false;
let flashTimer = 0;
const stormLightning = { next: 2.2, flash: 0 };

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(STORAGE_KEYS.best) || '0', 10) || 0;
  } catch { return 0; }
}
function saveBest(v) {
  try { window.localStorage.setItem(STORAGE_KEYS.best, String(v)); } catch { /* private mode */ }
}
bestScore = readBest();

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  glCanvas.style.width = `${w}px`;
  glCanvas.style.height = `${h}px`;
  hudCanvas.width = isShot ? 1280 : w;
  hudCanvas.height = isShot ? 720 : h;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

/** Build a fresh scene for a weather preset and mission key. */
function buildWorld(weatherName, missionKey) {
  const previous = scene;
  scene = new THREE.Scene();
  const weather = WEATHERS[weatherName] || WEATHERS.day;
  const skyInfo = buildSky(scene, weather, renderer);
  const terrain = buildTerrain(renderer, weather);
  scene.add(terrain.group);
  scene.add(buildTrees());
  scene.add(buildRunway());
  scene.add(buildStructures());
  const clouds = buildClouds(weather);
  scene.add(clouds.group);
  scene.add(aircraft.group);
  scene.add(effects.group);
  mission = createMission(missionKey, scene);
  if (previous) {
    previous.traverse((obj) => {
      if (obj === aircraft.group || obj === effects.group) return;
      if (obj.geometry) obj.geometry.dispose();
    });
  }
  world = { scene, weather, skyInfo, terrain, clouds, water: terrain.waterUniforms };
  return world;
}

function missionWeather(key) {
  if (key === 'landing') return 'golden';
  if (key === 'storm') return 'storm';
  return 'day';
}

function spawnFor(key) {
  if (key === 'rings') {
    return { x: 70, y: 96, z: 210, yaw: yawTo(70, 210, -60, 20), pitch: 0.02, roll: 0, speed: 50, throttle: 0.62, fuel: 100, hull: 100 };
  }
  if (key === 'landing') {
    return { x: 0, y: 78, z: 640, yaw: 0, pitch: -0.02, roll: 0, speed: 38, throttle: 0.5, fuel: 100, hull: 100, gearDown: true };
  }
  if (key === 'cargo') {
    return { x: 70, y: 118, z: 240, yaw: yawTo(70, 240, -330, -350), pitch: 0.01, roll: 0, speed: 52, throttle: 0.68, fuel: 100, hull: 100 };
  }
  return { x: -30, y: 108, z: 150, yaw: yawTo(-30, 150, -180, -80), pitch: 0.03, roll: 0, speed: 52, throttle: 0.8, fuel: 100, hull: 70, gearDown: false };
}

function startMission(index) {
  selectedMission = index;
  const key = MISSION_ORDER[index];
  buildWorld(missionWeather(key), key);
  const spawn = spawnFor(key);
  state = createFlightState(spawn);
  state.gearDown = spawn.gearDown !== false;
  state.gearAngle = state.gearDown ? 1 : 0;
  rig.mode = 'chase';
  rig.initialized = false;
  aircraft.setCockpitVisible(false);
  screen = 'playing';
  audio.resume();
  statusEl.textContent = `Flying ${MISSIONS[key].name}`;
}

function startAttract() {
  buildWorld('day', 'rings');
  attractState = createFlightState({ x: 420, y: 168, z: 420, yaw: 0.9, pitch: 0.03, roll: 0.08, speed: 50, throttle: 0.6 });
  attractState.gearDown = false;
  attractState.gearAngle = 0;
  rig.mode = 'chase';
  rig.initialized = false;
  aircraft.setCockpitVisible(false);
  screen = 'title';
}

/** Simple autopilot used for the title-screen flyby and screenshots. */
function autopilotControls(st, miss, dt) {
  let tx = 0;
  let ty = 140;
  let tz = -800;
  if (miss && miss.rings.length > 0 && miss.currentRing < miss.rings.length) {
    const ring = miss.rings[miss.currentRing];
    tx = ring.x; ty = ring.y; tz = ring.z;
  }
  const desiredYaw = yawTo(st.pos.x, st.pos.z, tx, tz);
  const yawErr = wrapAngle(desiredYaw - st.yaw);
  const rollCmd = clamp(-yawErr * 1.8 - st.roll * 0.9, -1, 1);
  const desiredPitch = clamp((ty - st.pos.y) * 0.004 + Math.sin(st.time * 0.4) * 0.02, -0.25, 0.3);
  const pitchCmd = clamp((desiredPitch - st.pitch) * 2.4, -1, 1);
  const targetSpeed = 52;
  const thrCmd = clamp((targetSpeed - st.speed) * 0.12 + 0.05, -0.6, 0.8);
  return { throttle: thrCmd, pitch: pitchCmd, roll: rollCmd, yaw: 0, drop: false };
}

function computeWarnings(st, miss) {
  const list = [];
  const ground = Math.max(0, heightAt(st.pos.x, st.pos.z));
  st.groundY = ground;
  if (st.stalling) list.push('STALL');
  if (!st.onGround && !st.crashed && st.pos.y - ground < 22 && st.vs < -2) list.push('PULL UP');
  if (st.fuel < 20) list.push('LOW FUEL');
  if (st.hull < 40 && !st.crashed) list.push('LOW HULL');
  return list;
}

function nextTargetScreen(st, miss) {
  if (!miss) return null;
  let tx = null;
  let ty = 0;
  let tz = null;
  let dist = 0;
  if ((miss.key === 'rings' || miss.key === 'storm') && miss.rings.length > 0) {
    const ring = miss.rings[Math.min(miss.currentRing, miss.rings.length - 1)];
    if (ring && !ring.passed) {
      tx = ring.x; ty = ring.y; tz = ring.z;
      dist = st.pos.distanceTo(new THREE.Vector3(tx, ty, tz));
    }
  } else if (miss.key === 'landing') {
    tx = WORLD.runway.x; ty = WORLD.runway.elevation + 4; tz = WORLD.runway.z - WORLD.runway.halfLength + 20;
    dist = Math.hypot(tx - st.pos.x, ty - st.pos.y, tz - st.pos.z);
  } else if (miss.key === 'cargo') {
    const zone = miss.dropZones.find((z) => !z.delivered);
    if (zone) {
      tx = zone.x; ty = heightAt(zone.x, zone.z) + 6; tz = zone.z;
      dist = Math.hypot(tx - st.pos.x, tz - st.pos.z);
    }
  }
  if (tx === null) return null;
  const v = new THREE.Vector3(tx, ty, tz).project(camera);
  const visible = v.z < 1.2 && v.z > -1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
  return { x: (v.x * 0.5 + 0.5) * hudCanvas.width, y: (-v.y * 0.5 + 0.5) * hudCanvas.height, visible, dist };
}

function resetVisuals() {
  for (const c of world.clouds.clouds) c.userData.startX = c.position.x;
}

function animateWorld(dt, elapsed) {
  if (!world) return;
  world.water.uTime.value = elapsed;
  for (const cloud of world.clouds.clouds) {
    cloud.position.x += cloud.userData.drift * dt;
    if (cloud.position.x - cloud.userData.startX > 1500) {
      cloud.position.x = cloud.userData.startX - 1400 - Math.random() * 100;
    }
  }
  // lightning in storms
  if (world.weather.storm) {
    stormLightning.next -= dt;
    if (stormLightning.next <= 0) {
      stormLightning.flash = 0.22;
      stormLightning.next = 1.4 + Math.random() * 3.2;
    }
    if (stormLightning.flash > 0) {
      stormLightning.flash -= dt;
      world.skyInfo.sun.intensity = world.weather.sunI + (stormLightning.flash > 0 ? 9 * (stormLightning.flash / 0.22) : 0);
    } else {
      world.skyInfo.sun.intensity = world.weather.sunI;
    }
  }
}

function drawFrame() {
  const w = hudCanvas.width;
  const h = hudCanvas.height;
  if (screen === 'title') {
    drawTitleScreen(hudCtx, w, h, { selected: selectedMission, best: bestScore });
  } else if (screen === 'playing' || screen === 'paused') {
    hudView.state = state;
    hudView.mission = mission;
    hudView.warnings = computeWarnings(state, mission);
    hudView.best = bestScore;
    hudView.target = nextTargetScreen(state, mission);
    drawHud(hudCtx, w, h, hudView);
    if (screen === 'paused') {
      hudCtx.fillStyle = 'rgba(4,12,22,0.55)';
      hudCtx.fillRect(0, 0, w, h);
      hudCtx.fillStyle = '#ffd76a';
      hudCtx.font = '900 54px "Segoe UI", Arial, sans-serif';
      hudCtx.textAlign = 'center';
      hudCtx.fillText('PAUSED', w / 2, h / 2);
      hudCtx.fillStyle = '#e8f4ff';
      hudCtx.font = 'bold 20px "Segoe UI", Arial, sans-serif';
      hudCtx.fillText('P to resume · ESC to hangar', w / 2, h / 2 + 44);
    }
  } else if (screen === 'end') {
    drawHud(hudCtx, w, h, hudView);
    drawEndScreen(hudCtx, w, h, { mission, best: bestScore });
  }
}

function handleEvents(events) {
  for (const ev of events) {
    if (!ev) continue;
    if (ev === 'ring') {
      audio.ring();
      effects.spawnBurst(state.pos.clone().add(new THREE.Vector3(0, 0, -4)), new THREE.Color(0xffc04a), 54, 18, 0.9);
    } else if (ev === 'drop') {
      audio.drop();
    } else if (ev === 'landed') {
      audio.thud();
      audio.win();
    } else if (ev === 'touchdown') {
      audio.thud();
    } else if (ev === 'crashed') {
      audio.crash();
      effects.spawnExplosion(state.pos.clone());
      rig.shake = 1.2;
    } else if (ev === 'won') {
      audio.win();
    } else if (ev === 'lost') {
      audio.lose();
    }
  }
}

function finishMissionIfNeeded() {
  if (screen === 'playing' && mission && mission.status !== 'active') {
    if (mission.score > bestScore) {
      bestScore = mission.score;
      saveBest(bestScore);
    }
    screen = 'end';
    statusEl.textContent = mission.status === 'won' ? `Mission complete: ${mission.name}` : `Sortie over: ${mission.name}`;
  }
}

/* ------------------------------------------------------------- interactive loop */

const STEP = 1 / 60;
let accumulator = 0;
let lastTime = performance.now();
let elapsed = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const dtRaw = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += dtRaw;

  if (screen === 'title') {
    // left/right select mission, enter/click start, live attract flyby behind the menu
    for (const code of ['ArrowLeft', 'KeyA']) if (input.wasPressed(code)) selectMission(-1);
    for (const code of ['ArrowRight', 'KeyD']) if (input.wasPressed(code)) selectMission(1);
    for (const code of ['Enter', 'NumpadEnter', 'Space']) if (input.wasPressed(code)) startMission(selectedMission);
    if (input.mouse.clicked) {
      startMission(selectedMission);
      input.mouse.clicked = false;
    }
    if (attractState && mission) {
      const c = autopilotControls(attractState, mission, STEP);
      stepFlight(attractState, c, dtRaw, heightAt);
      updateMission(mission, attractState, c, dtRaw);
      applyFlightTransform(aircraft.group, attractState);
      aircraft.setPropeller(attractState, false);
      aircraft.setGear(attractState);
      updateCamera(rig, camera, attractState, dtRaw);
      effects.update(dtRaw, camera, attractState, world.weather);
    }
    animateWorld(dtRaw, elapsed);
    renderer.render(scene, camera);
    drawFrame();
    input.endFrame();
    return;
  }

  if (screen === 'end') {
    if (input.wasPressed('Enter') || input.wasPressed('NumpadEnter') || input.mouse.clicked) {
      input.mouse.clicked = false;
      startMission(selectedMission);
    } else if (input.wasPressed('Escape')) {
      startAttract();
    }
    animateWorld(dtRaw, elapsed);
    renderer.render(scene, camera);
    drawFrame();
    input.endFrame();
    return;
  }

  if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
    if (screen === 'playing') screen = 'paused';
    else { screen = 'playing'; rig.initialized = false; }
  }
  if (input.wasPressed('KeyC') || input.mouse.clicked) {
    toggleCameraMode(rig);
    aircraft.setCockpitVisible(rig.mode === 'cockpit');
    input.mouse.clicked = false;
  }

  if (screen === 'playing') {
    accumulator += dtRaw;
    let guard = 0;
    while (accumulator >= STEP && guard < 8) {
      guard += 1;
      accumulator -= STEP;
      const axes = input.readAxes();
      if (input.wasPressed('KeyG')) {
        state.gearDown = !state.gearDown;
      }
      const controls = { ...axes, drop: input.wasPressed('Space') };
      const events = [];
      const ev = stepFlight(state, controls, STEP, heightAt);
      if (ev) events.push(ev);
      const mev = updateMission(mission, state, controls, STEP);
      if (mev && mev !== ev) events.push(mev);
      handleEvents(events);
      finishMissionIfNeeded();
      if (screen !== 'playing') break;
    }
    applyFlightTransform(aircraft.group, state);
    aircraft.setPropeller(state, rig.mode === 'cockpit');
    aircraft.setGear(state);
    aircraft.updateInstruments(state, dtRaw);
    updateCamera(rig, camera, state, dtRaw);
    effects.update(dtRaw, camera, state, world.weather);
    animateWorld(dtRaw, elapsed);
    audio.update(state, true);
    if (mission) animateMission(mission, elapsed);
    renderer.render(scene, camera);
    drawFrame();
    input.endFrame();
  } else if (screen === 'paused') {
    renderer.render(scene, camera);
    drawFrame();
    input.endFrame();
  }
}

function selectMission(dir) {
  selectedMission = (selectedMission + dir + MISSION_ORDER.length) % MISSION_ORDER.length;
  audio.resume();
  statusEl.textContent = `Selected mission: ${MISSIONS[MISSION_ORDER[selectedMission]].name}`;
}

/* ------------------------------------------------------------- screenshot staging */

async function stageShotMode(name) {
  const cfg = shotConfig(name);
  const weatherName = cfg.weather;
  buildWorld(weatherName, cfg.missionKey);
  const spawn = cfg.build();
  state = createFlightState(spawn);
  state.gearDown = spawn.gearDown !== false;
  state.gearAngle = state.gearDown ? 1 : 0;
  rig.mode = cfg.cameraMode;
  aircraft.setCockpitVisible(cfg.cameraMode === 'cockpit');
  if (params.get('hide')) {
    for (const n of params.get('hide').split(',')) {
      if (aircraft.parts[n]) aircraft.parts[n].visible = false;
    }
  }
  rig.initialized = false;
  mission.rings.forEach((ring, i) => {
    if (i < cfg.prePassed) ring.passed = true;
  });
  mission.progress = Math.min(cfg.prePassed, mission.rings.length);
  mission.currentRing = Math.min(cfg.prePassed, mission.rings.length);
  mission.score = cfg.prePassed * 200;
  mission.timeLeft = Math.max(14, mission.timeLimit - 32 - cfg.prePassed * 9);
  mission.elapsed = 32 + cfg.prePassed * 9;
  const dt = 1 / 60;
  const frames = Math.round(cfg.seconds / dt);
  const controls = { ...cfg.controls, drop: false };
  for (let i = 0; i < frames; i += 1) {
    stepFlight(state, controls, dt, heightAt);
    if (mission.status === 'active') updateMission(mission, state, controls, dt);
  }
  applyFlightTransform(aircraft.group, state);
  aircraft.setPropeller(state, cfg.cameraMode === 'cockpit');
  aircraft.setGear(state);
  aircraft.updateInstruments(state, 1);
  for (let i = 0; i < 90; i += 1) updateCamera(rig, camera, state, 1 / 60);
  window.__dbg = {
    cam: camera.position.toArray().map((v) => +v.toFixed(2)),
    pos: state.pos.toArray().map((v) => +v.toFixed(2)),
    yaw: +state.yaw.toFixed(3), pitch: +state.pitch.toFixed(3), roll: +state.roll.toFixed(3),
    fov: +camera.fov.toFixed(1), aspect: +camera.aspect.toFixed(2),
    look: rig.look.toArray().map((v) => +v.toFixed(2)),
    mode: rig.mode,
  };
  effects.update(1 / 30, camera, state, world.weather);
  animateWorld(1 / 30, 12.0);
  animateMission(mission, 3.0);
  if (world.weather.storm) {
    // steady flash for the storm shot so the rain and cloud deck read
    world.skyInfo.sun.intensity = world.weather.sunI + 2.5;
  }
  await whenTexturesReady();
  renderer.render(scene, camera);
  screen = 'playing';
  drawFrame();
  window.__shotReady = true;
  statusEl.textContent = `Shot ${name} ready: ${cfg.missionKey} (${weatherName})`;
}

/* ------------------------------------------------------------- boot */

if (isShot) {
  resize();
  setTimeout(() => {
    stageShotMode(shotName).catch((err) => {
      window.__shotError = String(err && err.stack ? err.stack : err);
      statusEl.textContent = `shot error: ${err}`;
    });
  }, 30);
} else {
  resize();
  startAttract();
  requestAnimationFrame(tick);
}
