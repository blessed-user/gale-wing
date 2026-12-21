import * as THREE from 'three';
import { MISSIONS, RING_LAYOUT, STORM_RINGS, DROP_ZONES, PALETTE, WORLD } from './config.js';
import { clamp } from './random.js';
import { heightAt } from './terrain.js';

function buildRingMesh(ring, index) {
  const group = new THREE.Group();

  const torusMat = new THREE.MeshStandardMaterial({
    color: 0xf07f12,
    roughness: 0.42,
    metalness: 0.25,
    emissive: 0x5a2200,
    emissiveIntensity: 0.45,
    envMapIntensity: 0.8
  });
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(ring.r, 0.62, 14, 56),
    torusMat
  );
  group.add(torus);

  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf4f6f8,
    roughness: 0.3,
    metalness: 0.1,
    emissive: 0xffffff,
    emissiveIntensity: 0.4
  });
  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(ring.r + 0.46, 0.14, 8, 56),
    stripeMat
  );
  group.add(stripe);

  const innerMat = new THREE.MeshStandardMaterial({
    color: 0x2a2f36,
    roughness: 0.5,
    metalness: 0.7
  });
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(ring.r - 0.5, 0.06, 6, 56),
    innerMat
  );
  group.add(inner);

  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  const lamps = [];
  const lampGeo = new THREE.SphereGeometry(0.26, 8, 6);
  const lampRadius = ring.r + 0.78;
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(Math.cos(a) * lampRadius, Math.sin(a) * lampRadius, 0);
    group.add(lamp);
    lamps.push(lamp);
  }

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x2b3138,
    roughness: 0.55,
    metalness: 0.65
  });

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6),
    darkMetal
  );
  mast.position.set(0, ring.r + 1.9, 0);
  group.add(mast);

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.7, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0xc7372f,
      roughness: 0.6,
      metalness: 0.1
    })
  );
  flag.position.set(0.8, ring.r + 2.7, 0);
  group.add(flag);

  group.position.set(ring.x, ring.y, ring.z);
  group.userData = {
    torus,
    stripe,
    lamps,
    lampMat,
    mast,
    flag,
    baseColor: new THREE.Color(0xf07f12),
    hotColor: new THREE.Color(0xff8a1f),
    dimColor: new THREE.Color(0x7a6a5c),
    index
  };
  return group;
}

function orientRingToward(group, from, to) {
  const direction = new THREE.Vector3().subVectors(to, from).normalize();
  group.lookAt(group.position.clone().add(direction));
}

function buildBeacon(zone) {
  const group = new THREE.Group();
  const groundY = Math.max(0, heightAt(zone.x, zone.z));
  group.position.set(zone.x, groundY, zone.z);

  const padMat = new THREE.MeshBasicMaterial({
    color: 0xffd24a,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85
  });
  const pad = new THREE.Mesh(
    new THREE.RingGeometry(zone.radius * 0.55, zone.radius, 36),
    padMat
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 1.2;
  group.add(pad);

  const discMat = new THREE.MeshBasicMaterial({
    color: 0xff7a2e,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.25
  });
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(zone.radius * 0.5, 28),
    discMat
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 1.3;
  group.add(disc);

  const pillarMat = new THREE.MeshBasicMaterial({
    color: 0xffe27a,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide
  });
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 5.5, 120, 12, 1, true),
    pillarMat
  );
  pillar.position.y = 62;
  group.add(pillar);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, 16, 6),
    new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.5, metalness: 0.2 })
  );
  pole.position.y = 8;
  group.add(pole);

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(5, 3, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xc7372f, roughness: 0.6, metalness: 0.1 })
  );
  flag.position.set(2.6, 14.4, 0);
  group.add(flag);

  group.userData = { pad, pillar, delivered: false };
  return group;
}

export function createMission(key, scene) {
  const def = MISSIONS[key] ?? MISSIONS.rings;
  const mission = {
    key: def.key,
    name: def.name,
    brief: def.brief,
    target: def.target,
    reward: def.reward,
    timeLimit: def.timeLimit,
    timeLeft: def.timeLimit,
    progress: 0,
    score: 0,
    status: 'active',
    reason: '',
    rings: [],
    dropZones: [],
    crates: [],
    objects: new THREE.Group(),
    elapsed: 0,
    currentRing: 0,
    landedSoft: false
  };

  mission.objects.name = 'mission-' + def.key;
  scene.add(mission.objects);

  const layout = key === 'storm' ? STORM_RINGS : key === 'rings' ? RING_LAYOUT : [];
  const from = new THREE.Vector3(0, 150, 620);

  layout.forEach((r, i) => {
    const ground = Math.max(0, heightAt(r.x, r.z));
    const y = Math.max(r.y, ground + 38);
    const mesh = buildRingMesh(Object.assign({}, r, { y }), i);
    orientRingToward(mesh, from, new THREE.Vector3(r.x, y, r.z));
    mission.objects.add(mesh);
    mission.rings.push({ ...r, y, mesh, passed: false });
    from.set(r.x, y, r.z);
  });

  if (key === 'cargo') {
    for (const zone of DROP_ZONES) {
      const mesh = buildBeacon(zone);
      mission.objects.add(mesh);
      mission.dropZones.push({ ...zone, mesh, delivered: false });
    }
  }

  return mission;
}

export function disposeMission(mission, scene) {
  if (!mission) return;
  scene.remove(mission.objects);
  mission.objects.traverse((obj) => {
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
}

function completeMission(mission, won, reason) {
  if (mission.status !== 'active') return;
  mission.status = won ? 'won' : 'lost';
  mission.reason = reason;
  if (won) {
    mission.score += mission.reward + Math.round(mission.timeLeft * 12);
  }
}

export function updateMission(mission, state, controls, dt) {
  if (mission.status !== 'active') return null;

  mission.elapsed += dt;
  mission.timeLeft = Math.max(0, mission.timeLeft - dt);
  let event = null;

  for (let i = 0; i < mission.rings.length; i += 1) {
    const ring = mission.rings[i];
    if (ring.passed) continue;
    const dx = state.pos.x - ring.x;
    const dy = state.pos.y - ring.y;
    const dz = state.pos.z - ring.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < ring.r * 0.96) {
      ring.passed = true;
      mission.progress += 1;
      mission.score += 200;
      mission.currentRing = i + 1;
      event = 'ring';
    }
  }

  if (mission.key === 'landing' && (state.landed || state.onGround)) {
    mission.progress = 1;
    mission.landedSoft = state.lastEvent === 'landed';
    completeMission(
      mission,
      true,
      mission.landedSoft
        ? 'Smooth touchdown on the island strip.'
        : 'Down in one piece, if a little firm.'
    );
    return 'won';
  }

  if (mission.key === 'cargo' && controls.drop) {
    for (const zone of mission.dropZones) {
      if (zone.delivered) continue;
      const dx = state.pos.x - zone.x;
      const dz = state.pos.z - zone.z;
      const horizontal = Math.sqrt(dx * dx + dz * dz);
      const ground = Math.max(0, heightAt(state.pos.x, state.pos.z));
      if (
        horizontal < zone.radius * 1.15 &&
        state.pos.y - ground < 110 &&
        state.pos.y > 25
      ) {
        zone.delivered = true;
        zone.mesh.userData.delivered = true;
        mission.progress += 1;
        mission.score += 350;

        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 3.2, 3.2),
          new THREE.MeshLambertMaterial({ color: 0xb5651d })
        );
        const strap = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 0.6, 3.4),
          new THREE.MeshLambertMaterial({ color: 0xf4f6f8 })
        );
        crate.add(strap);
        crate.position.copy(state.pos);
        crate.position.y -= 2.5;
        mission.objects.add(crate);
        mission.crates.push({
          mesh: crate,
          vx: -Math.sin(state.yaw) * state.speed * 0.35,
          vz: -Math.cos(state.yaw) * state.speed * 0.35,
          vy: state.vs * 0.4,
          target: zone
        });
        event = 'drop';
        break;
      }
    }
    if (mission.progress >= mission.target) {
      completeMission(mission, true, 'Both aid crates are on the pads.');
      return 'won';
    }
  }

  for (const crate of mission.crates) {
    if (crate.done) continue;
    crate.vy -= 14 * dt;
    crate.mesh.position.x += crate.vx * dt;
    crate.mesh.position.z += crate.vz * dt;
    crate.mesh.position.y += crate.vy * dt;
    crate.mesh.rotation.x += dt * 1.8;
    crate.mesh.rotation.y += dt * 1.1;
    const ground = Math.max(
      0,
      heightAt(crate.mesh.position.x, crate.mesh.position.z)
    );
    if (crate.mesh.position.y <= ground + 1.6) {
      crate.mesh.position.y = ground + 1.6;
      crate.done = true;
    }
  }

  if (state.crashed) {
    completeMission(mission, false, 'Crashed into the island.');
    return 'crashed';
  }

  const ringGoals = mission.key === 'rings' || mission.key === 'storm';
  if (ringGoals && mission.progress >= mission.target) {
    completeMission(
      mission,
      true,
      mission.key === 'storm'
        ? 'Outflew the squall through every ring.'
        : 'Every sky ring threaded.'
    );
    return 'won';
  }

  if (mission.key !== 'landing' && mission.timeLeft <= 0) {
    completeMission(mission, false, 'Out of time.');
    return 'lost';
  }

  return event;
}

export function animateMission(mission, time) {
  for (let i = 0; i < mission.rings.length; i += 1) {
    const ring = mission.rings[i];
    const ud = ring.mesh.userData;
    const blink = 0.55 + 0.45 * Math.sin(time * 5.0 + i * 0.9);

    if (ring.passed) {
      ud.torus.material.color.copy(ud.baseColor).lerp(ud.dimColor, 0.75);
      ud.torus.material.emissiveIntensity = 0.08;
      ud.stripe.material.emissiveIntensity = 0.1;
      ud.lampMat.color.setRGB(0.35, 0.36, 0.38);
      ring.mesh.scale.setScalar(1.0);
    } else {
      const isNext = i === mission.currentRing;
      const pulse = isNext ? 1 + Math.sin(time * 2.2 + i) * 0.02 : 1.0;
      ring.mesh.scale.setScalar(pulse);
      ud.torus.material.color.copy(isNext ? ud.hotColor : ud.baseColor);
      ud.torus.material.emissiveIntensity = isNext ? 0.55 + 0.25 * blink : 0.35;
      ud.stripe.material.emissiveIntensity = isNext ? 0.55 + 0.35 * blink : 0.35;
      ud.lampMat.color.setRGB(
        1.0,
        isNext ? 0.72 + 0.25 * blink : 0.85,
        0.55 + 0.3 * blink
      );
    }
  }

  for (const zone of mission.dropZones) {
    const ud = zone.mesh.userData;
    ud.pad.rotation.z = time * 0.5;
    ud.pillar.material.opacity = zone.delivered
      ? 0.05
      : 0.14 + 0.05 * Math.sin(time * 3);
  }
}

export function missionHudLines(mission) {
  const lines = [mission.name];
  if (mission.key === 'rings' || mission.key === 'storm') {
    lines.push(`Rings ${mission.progress} / ${mission.target}`);
  } else if (mission.key === 'cargo') {
    lines.push(`Crates ${mission.progress} / ${mission.target}`);
  } else if (mission.key === 'landing') {
    lines.push('Land on the runway');
  }
  return lines;
}

export { WORLD };
