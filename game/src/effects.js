// Lightweight effects: wingtip vapour trails, ring-pass sparkles, crash fireball, storm rain and
// lightning flashes. All particles are plain THREE.Points buffers updated on the CPU.
import * as THREE from 'three';
import { clamp } from './random.js';

function makePoints(count, size, color, additive) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    sizeAttenuation: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, geo, pos, col, count, color: new THREE.Color(color) };
}

export function createEffects(scene) {
  const group = new THREE.Group();
  group.name = 'effects';
  scene.add(group);

  // vapour trails: two buffers of 48 particles each, recycled from the wingtips
  const trails = [makePoints(48, 1.7, 0xffffff, false), makePoints(48, 1.7, 0xffffff, false)];
  const trailState = [{ idx: 0, timer: 0 }, { idx: 0, timer: 0 }];
  for (const t of trails) {
    t.points.material.opacity = 0.55;
    group.add(t.points);
  }

  // spark bursts
  const bursts = [];
  function spawnBurst(position, color, count = 46, speed = 14, life = 0.9, additive = true) {
    const b = makePoints(count, 1.3, color, additive);
    const vel = [];
    for (let i = 0; i < count; i += 1) {
      b.pos[i * 3] = position.x;
      b.pos[i * 3 + 1] = position.y;
      b.pos[i * 3 + 2] = position.z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.35 + Math.random() * 0.9);
      vel.push({ x: Math.sin(phi) * Math.cos(theta) * s, y: Math.cos(phi) * s, z: Math.sin(phi) * Math.sin(theta) * s });
      b.col[i * 3] = b.color.r;
      b.col[i * 3 + 1] = b.color.g;
      b.col[i * 3 + 2] = b.color.b;
    }
    b.points.material.opacity = 1;
    group.add(b.points);
    bursts.push({ b, vel, life, age: 0 });
  }

  // rain for storm weather: streaks in a box that follows the camera
  const RAIN = 1400;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(RAIN * 6);
  const rainOffsets = [];
  for (let i = 0; i < RAIN; i += 1) {
    rainOffsets.push({
      x: (Math.random() - 0.5) * 260,
      y: Math.random() * 160,
      z: (Math.random() - 0.5) * 260,
      len: 4 + Math.random() * 5,
    });
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xbfd4ea, transparent: true, opacity: 0.38 });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.visible = false;
  rain.frustumCulled = false;
  group.add(rain);

  let stormMode = false;

  function update(dt, camera, state, weather) {
    stormMode = !!(weather && weather.storm);
    // vapour trails
    for (let side = 0; side < 2; side += 1) {
      const t = trails[side];
      trailState[side].timer += dt;
      if (trailState[side].timer > 0.035) {
        trailState[side].timer = 0;
        const idx = trailState[side].idx;
        const sx = state.pos.x + (side === 0 ? -6.2 : 6.2) * Math.cos(state.yaw) + (side === 0 ? 1.0 : -1.0) * 0;
        const sz = state.pos.z + (side === 0 ? -6.2 : 6.2) * Math.sin(state.yaw) * -1;
        t.pos[idx * 3] = state.pos.x + (side === 0 ? -6.2 : 6.2) * Math.cos(state.yaw) * 1;
        t.pos[idx * 3 + 1] = state.pos.y + 1.0;
        t.pos[idx * 3 + 2] = sz;
        const strength = clamp(state.throttle * 0.8 + 0.2, 0, 1);
        t.col[idx * 3] = strength;
        t.col[idx * 3 + 1] = strength;
        t.col[idx * 3 + 2] = strength;
        trailState[side].idx = (idx + 1) % t.count;
        t.geo.attributes.position.needsUpdate = true;
        t.geo.attributes.color.needsUpdate = true;
      }
    }
    // spark bursts
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const b = bursts[i];
      b.age += dt;
      const k = b.age / b.life;
      if (k >= 1) {
        group.remove(b.b.points);
        b.b.geo.dispose();
        b.b.points.material.dispose();
        bursts.splice(i, 1);
        continue;
      }
      for (let j = 0; j < b.vel.length; j += 1) {
        const v = b.vel[j];
        b.b.pos[j * 3] += v.x * dt;
        b.b.pos[j * 3 + 1] += v.y * dt;
        b.b.pos[j * 3 + 2] += v.z * dt;
        v.y -= 9 * dt;
        const fade = 1 - k;
        b.b.col[j * 3] = b.b.color.r * fade;
        b.b.col[j * 3 + 1] = b.b.color.g * fade;
        b.b.col[j * 3 + 2] = b.b.color.b * fade;
      }
      b.b.points.material.opacity = 1 - k;
      b.b.geo.attributes.position.needsUpdate = true;
      b.b.geo.attributes.color.needsUpdate = true;
    }
    // storm rain streaks around the camera
    rain.visible = stormMode;
    if (stormMode && camera) {
      const cx = camera.position.x;
      const cy = camera.position.y;
      const cz = camera.position.z;
      const t = performance.now() * 0.001;
      for (let i = 0; i < RAIN; i += 1) {
        const o = rainOffsets[i];
        const fall = (t * 46 + o.y * 3) % 160;
        const y = cy + 70 - fall;
        const x = cx + o.x + Math.sin(t * 0.4 + i) * 4;
        const zz = cz + o.z;
        rainPos[i * 6] = x;
        rainPos[i * 6 + 1] = y;
        rainPos[i * 6 + 2] = zz;
        rainPos[i * 6 + 3] = x - 0.5;
        rainPos[i * 6 + 4] = y - o.len;
        rainPos[i * 6 + 5] = zz + 0.8;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
  }

  return { spawnBurst, update, group, spawnExplosion(position) {
    spawnBurst(position, new THREE.Color(0xffb23a), 70, 22, 1.2, true);
    spawnBurst(position, new THREE.Color(0x555b60), 60, 11, 2.2, false);
  } };
}
