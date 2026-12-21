import * as THREE from 'three';
import { clamp } from './random.js';

export function createEffects(scene) {
  function makePoints(count, size, color, additive) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const material = new THREE.PointsMaterial({
      size,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    return { points, geo, pos, col, count, color: new THREE.Color(color) };
  }

  const group = new THREE.Group();
  group.name = 'effects';
  scene.add(group);

  const trails = [];
  const trailState = [];
  for (let side = 0; side < 2; side += 1) {
    const trail = makePoints(48, 1.7, 0xffffff, false);
    trail.points.material.opacity = 0.55;
    group.add(trail.points);
    trails.push(trail);
    trailState.push({ idx: 0, timer: 0 });
  }

  const bursts = [];

  function spawnBurst(position, color, count = 46, speed = 14, life = 0.9, additive = true) {
    const b = makePoints(count, 1.3, color, additive);
    const vel = new Float32Array(count * 3);
    const base = new THREE.Color(color);

    for (let i = 0; i < count; i += 1) {
      b.pos[i * 3] = position.x;
      b.pos[i * 3 + 1] = position.y;
      b.pos[i * 3 + 2] = position.z;

      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.max(0, 1 - u * u));
      const mag = speed * (0.35 + Math.random() * 0.9);
      vel[i * 3] = r * Math.cos(theta) * mag;
      vel[i * 3 + 1] = u * mag;
      vel[i * 3 + 2] = r * Math.sin(theta) * mag;

      b.col[i * 3] = base.r;
      b.col[i * 3 + 1] = base.g;
      b.col[i * 3 + 2] = base.b;
    }

    b.geo.attributes.position.needsUpdate = true;
    b.geo.attributes.color.needsUpdate = true;
    group.add(b.points);
    bursts.push({ b, vel, life, age: 0 });
    return b;
  }

  const RAIN_COUNT = 1400;
  const rainPos = new Float32Array(RAIN_COUNT * 6);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xbfd4ea,
    transparent: true,
    opacity: 0.38
  });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.visible = false;
  group.add(rain);

  const rainOffsets = [];
  for (let i = 0; i < RAIN_COUNT; i += 1) {
    rainOffsets.push({
      x: (Math.random() - 0.5) * 260,
      y: Math.random() * 160,
      z: (Math.random() - 0.5) * 260,
      len: 4 + Math.random() * 5
    });
  }

  function updateTrails(dt, state) {
    for (let side = 0; side < 2; side += 1) {
      const st = trailState[side];
      st.timer += dt;
      if (st.timer > 0.035) {
        st.timer = 0;
        const trail = trails[side];
        const offset = side === 0 ? -6.2 : 6.2;
        const i = st.idx;
        trail.pos[i * 3] = state.pos.x + offset * Math.cos(state.yaw);
        trail.pos[i * 3 + 1] = state.pos.y + 1.0;
        trail.pos[i * 3 + 2] = state.pos.z + offset * Math.sin(state.yaw);
        const shade = clamp(state.throttle * 0.8 + 0.2, 0, 1);
        trail.col[i * 3] = shade;
        trail.col[i * 3 + 1] = shade;
        trail.col[i * 3 + 2] = shade;
        st.idx = (st.idx + 1) % trail.count;
        trail.geo.attributes.position.needsUpdate = true;
        trail.geo.attributes.color.needsUpdate = true;
      }
    }
  }

  function updateBursts(dt) {
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const burst = bursts[i];
      burst.age += dt;
      const k = burst.age / burst.life;
      if (k >= 1) {
        group.remove(burst.b.points);
        burst.b.geo.dispose();
        burst.b.points.material.dispose();
        bursts.splice(i, 1);
        continue;
      }

      const fade = 1 - k;
      for (let p = 0; p < burst.b.count; p += 1) {
        const vi = p * 3;
        burst.vel[vi + 1] -= 9 * dt;
        burst.b.pos[vi] += burst.vel[vi] * dt;
        burst.b.pos[vi + 1] += burst.vel[vi + 1] * dt;
        burst.b.pos[vi + 2] += burst.vel[vi + 2] * dt;
        burst.b.col[vi] *= fade;
        burst.b.col[vi + 1] *= fade;
        burst.b.col[vi + 2] *= fade;
      }

      burst.b.points.material.opacity = fade;
      burst.b.geo.attributes.position.needsUpdate = true;
      burst.b.geo.attributes.color.needsUpdate = true;
    }
  }

  function updateRain(camera, weather) {
    const stormMode = !!(weather && weather.storm);
    rain.visible = stormMode;
    if (!stormMode || !camera) return;

    const t = performance.now() * 0.001;
    for (let i = 0; i < RAIN_COUNT; i += 1) {
      const o = rainOffsets[i];
      const fall = (t * 46 + o.y * 3) % 160;
      const y = camera.position.y + 70 - fall;
      const x = camera.position.x + o.x + Math.sin(t * 0.4 + i) * 4;
      const z = camera.position.z + o.z;
      const base = i * 6;
      rainPos[base] = x;
      rainPos[base + 1] = y;
      rainPos[base + 2] = z;
      rainPos[base + 3] = x - 0.5;
      rainPos[base + 4] = y - o.len;
      rainPos[base + 5] = z + 0.8;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  function update(dt, camera, state, weather) {
    if (state) updateTrails(dt, state);
    updateBursts(dt);
    updateRain(camera, weather);
  }

  function spawnExplosion(position) {
    spawnBurst(position, new THREE.Color(0xffb23a), 70, 22, 1.2, true);
    spawnBurst(position, new THREE.Color(0x555b60), 60, 11, 2.2, false);
  }

  return { spawnBurst, update, group, spawnExplosion };
}
