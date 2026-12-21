// A Cessna-style high-wing single: lathe-turned fuselage, painted wings with struts, swept tail,
// spinning propeller disc, spatted landing gear, nav lights, and a lit six-pack instrument panel
// drawn live on a canvas texture for the cockpit camera.
import * as THREE from 'three';
import { PALETTE } from './config.js';
import { clamp } from './random.js';
import { GLTFLoader } from '../vendor/GLTFLoader.min.js';
import { texManager } from './terrain.js';

/* ---------------------------------------------------------------- instrument panel drawing */

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function gaugeBezel(ctx, cx, cy, r) {
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, '#5b6572');
  g.addColorStop(0.5, '#232b36');
  g.addColorStop(1, '#0e1319');
  ctx.beginPath();
  ctx.arc(cx, cy, r + r * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  const face = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.3, r * 0.1, cx, cy, r);
  face.addColorStop(0, '#1d2833');
  face.addColorStop(0.7, '#0c1218');
  face.addColorStop(1, '#060a0f');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = face;
  ctx.fill();
}

function dialTicks(ctx, cx, cy, r, count, majorEvery) {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    const major = i % majorEvery === 0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * (major ? 0.74 : 0.82), cy + Math.sin(a) * r * (major ? 0.74 : 0.82));
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.strokeStyle = major ? '#f2f7ff' : '#93a4b8';
    ctx.lineWidth = major ? r * 0.05 : r * 0.025;
    ctx.stroke();
  }
}

function needle(ctx, cx, cy, angle, length, width, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-length * 0.16, -width);
  ctx.lineTo(length, 0);
  ctx.lineTo(-length * 0.16, width);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, width * 1.4, 0, Math.PI * 2);
  ctx.fillStyle = '#d7dee7';
  ctx.fill();
}

function label(ctx, text, cx, cy, r, color, size) {
  ctx.fillStyle = color || '#b9c7d6';
  ctx.font = `bold ${Math.round(size || r * 0.2)}px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(text, cx, cy);
}

/** Draw the whole cockpit panel: six-pack flight instruments, engine gauges, annunciators, placard. */
export function drawInstrumentPanel(ctx, state) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const kt = state.speed * 1.944;
  const altFt = state.pos.y * 3.28084;
  const hdg = ((state.headingDeg + 360) % 360);

  // matte panel texture with sub-panel seams
  ctx.fillStyle = '#141a21';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#232d38';
  ctx.lineWidth = 3;
  roundRectPath(ctx, 6, 6, w - 12, h - 12, 22);
  ctx.stroke();

  const r = h * 0.185;

  // 1. AIRSPEED (left top)
  let cx = w * 0.09;
  let cy = h * 0.32;
  gaugeBezel(ctx, cx, cy, r);
  dialTicks(ctx, cx, cy, r, 15, 3);
  ctx.strokeStyle = '#3ddc84';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, -Math.PI / 2 + (45 / 180) * Math.PI * 2, -Math.PI / 2 + (130 / 180) * Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ff4d4d';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, -Math.PI / 2 + (130 / 180) * Math.PI * 2, -Math.PI / 2 + (160 / 180) * Math.PI * 2);
  ctx.stroke();
  needle(ctx, cx, cy, -Math.PI / 2 + (clamp(kt, 0, 180) / 180) * Math.PI * 2, r * 0.8, r * 0.045, '#f4f8ff');
  label(ctx, 'AIRSPEED', cx, cy + r * 1.28, r, '#aebfd2', h * 0.058);
  label(ctx, `${Math.round(kt)} KT`, cx, cy + r * 0.3, r, '#7fd3ff', h * 0.05);

  // 2. ATTITUDE indicator (centre left top)
  cx = w * 0.235;
  cy = h * 0.32;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  ctx.translate(0, clamp(state.pitch, -0.9, 0.9) * r * 2.4);
  const skyG = ctx.createLinearGradient(0, -r * 2, 0, 0);
  skyG.addColorStop(0, '#0d4fa8');
  skyG.addColorStop(1, '#5fb3ff');
  ctx.fillStyle = skyG;
  ctx.fillRect(-r * 2, -r * 3, r * 4, r * 3);
  const gndG = ctx.createLinearGradient(0, 0, 0, r * 2);
  gndG.addColorStop(0, '#8a5a2a');
  gndG.addColorStop(1, '#4a2f14');
  ctx.fillStyle = gndG;
  ctx.fillRect(-r * 2, 0, r * 4, r * 3);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = r * 0.05;
  ctx.beginPath();
  ctx.moveTo(-r * 2, 0);
  ctx.lineTo(r * 2, 0);
  ctx.stroke();
  for (let p = -30; p <= 30; p += 10) {
    if (p === 0) continue;
    const y = -p * r * 0.04;
    ctx.beginPath();
    ctx.moveTo(-r * 0.28, y);
    ctx.lineTo(r * 0.28, y);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = r * 0.025;
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = '#f2b134';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.42, cy);
  ctx.lineTo(cx - r * 0.1, cy);
  ctx.lineTo(cx, cy + r * 0.12);
  ctx.lineTo(cx + r * 0.1, cy);
  ctx.lineTo(cx + r * 0.42, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r + r * 0.12, 0, Math.PI * 2);
  ctx.strokeStyle = '#4a5563';
  ctx.lineWidth = r * 0.14;
  ctx.stroke();
  label(ctx, 'ATTITUDE', cx, cy + r * 1.28, r, '#aebfd2', h * 0.058);

  // 3. ALTIMETER (centre right top)
  cx = w * 0.385;
  cy = h * 0.32;
  gaugeBezel(ctx, cx, cy, r);
  dialTicks(ctx, cx, cy, r, 50, 5);
  const altAngle = -Math.PI / 2 + ((altFt % 10000) / 10000) * Math.PI * 2;
  needle(ctx, cx, cy, -Math.PI / 2 + ((altFt % 1000) / 1000) * Math.PI * 2, r * 0.72, r * 0.055, '#d9e2ec');
  needle(ctx, cx, cy, altAngle, r * 0.5, r * 0.045, '#f4f8ff');
  ctx.fillStyle = '#0a1016';
  ctx.fillRect(cx - r * 0.36, cy + r * 0.22, r * 0.72, r * 0.24);
  ctx.strokeStyle = '#5b6572';
  ctx.lineWidth = 2;
  ctx.strokeRect(cx - r * 0.36, cy + r * 0.22, r * 0.72, r * 0.24);
  label(ctx, String(Math.round(altFt)), cx, cy + r * 0.4, r, '#ffd76a', h * 0.045);
  label(ctx, 'ALTIMETER FT', cx, cy + r * 1.28, r, '#aebfd2', h * 0.058);

  // 4. TURN + SLIP (left bottom)
  cx = w * 0.09;
  cy = h * 0.75;
  gaugeBezel(ctx, cx, cy, r);
  dialTicks(ctx, cx, cy, r, 12, 3);
  needle(ctx, cx, cy, clamp(-state.roll * 0.9 + Math.sin(state.time * 0.3) * 0.02, -0.8, 0.8), r * 0.72, r * 0.045, '#f4f8ff');
  label(ctx, 'TURN', cx, cy + r * 1.28, r, '#aebfd2', h * 0.058);

  // 5. HEADING indicator (centre left bottom) – rotating compass card
  cx = w * 0.235;
  cy = h * 0.75;
  gaugeBezel(ctx, cx, cy, r);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.95, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate((-hdg * Math.PI) / 180);
  for (let d = 0; d < 360; d += 10) {
    const a = (d * Math.PI) / 180;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = d % 90 === 0 ? '#ffd76a' : '#e8f1fa';
    ctx.font = `bold ${d % 90 === 0 ? Math.round(r * 0.26) : Math.round(r * 0.17)}px Arial`;
    ctx.textAlign = 'center';
    if (d % 30 === 0) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      ctx.fillText(names[d] || String(d / 10), 0, -r * 0.66);
    }
    ctx.restore();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.12, cy - r * 0.86);
  ctx.lineTo(cx + r * 0.12, cy - r * 0.86);
  ctx.lineTo(cx, cy - r * 0.66);
  ctx.closePath();
  ctx.fillStyle = '#ff9b3c';
  ctx.fill();
  label(ctx, `HDG ${String(Math.round(hdg)).padStart(3, '0')}°`, cx, cy + r * 1.28, r, '#aebfd2', h * 0.055);

  // 6. VERTICAL SPEED (centre right bottom)
  cx = w * 0.385;
  cy = h * 0.75;
  gaugeBezel(ctx, cx, cy, r);
  dialTicks(ctx, cx, cy, r, 9, 1);
  needle(ctx, cx, cy, clamp((state.vs / 12) * 0.95, -0.95, 0.95) * Math.PI, r * 0.74, r * 0.045, '#f4f8ff');
  label(ctx, 'VERT SPEED', cx, cy + r * 1.28, r, '#aebfd2', h * 0.058);

  // right side: engine cluster
  const ex = w * 0.56;
  const er = r * 0.86;
  gaugeBezel(ctx, ex, h * 0.27, er);
  dialTicks(ctx, ex, h * 0.27, er, 10, 2);
  needle(ctx, ex, h * 0.27, -Math.PI / 2 + (0.2 + state.throttle * 0.72) * Math.PI * 2, er * 0.72, er * 0.05, '#ff8a4a');
  label(ctx, 'RPM', ex, h * 0.27 + er * 0.3, er, '#ffb27a', h * 0.05);
  label(ctx, `ENGINE ${state.fuel > 0 ? 'RUN' : 'STOP'}`, ex, h * 0.27 + er * 1.3, er, '#aebfd2', h * 0.05);

  gaugeBezel(ctx, w * 0.645, h * 0.27, er);
  dialTicks(ctx, w * 0.645, h * 0.27, er, 8, 2);
  needle(ctx, w * 0.645, h * 0.27, -Math.PI / 2 + (state.fuel / 100) * Math.PI * 2, er * 0.72, er * 0.05, state.fuel < 20 ? '#ff5a4a' : '#8ef0b0');
  label(ctx, 'FUEL', w * 0.645, h * 0.27 + er * 1.3, er, '#aebfd2', h * 0.05);

  gaugeBezel(ctx, w * 0.56, h * 0.75, er);
  dialTicks(ctx, w * 0.56, h * 0.75, er, 8, 2);
  needle(ctx, w * 0.56, h * 0.75, -Math.PI / 2 + (state.hull / 100) * Math.PI * 2, er * 0.72, er * 0.05, state.hull < 40 ? '#ff5a4a' : '#7fd3ff');
  label(ctx, 'HULL', w * 0.56, h * 0.75 + er * 1.3, er, '#aebfd2', h * 0.05);

  // throttle quadrant
  const tx = w * 0.645;
  ctx.fillStyle = '#0b1118';
  roundRectPath(ctx, tx - 22, h * 0.42, 44, h * 0.5, 10);
  ctx.fill();
  ctx.strokeStyle = '#5b6572';
  ctx.lineWidth = 3;
  ctx.stroke();
  const knobY = h * 0.9 - state.throttle * (h * 0.44);
  ctx.fillStyle = '#e8b23a';
  roundRectPath(ctx, tx - 28, knobY - 14, 56, 28, 8);
  ctx.fill();
  label(ctx, 'THR', tx, h * 0.41, 30, '#aebfd2', h * 0.05);

  // annunciator strip: gear, stall, low fuel, drop armed
  const lights = [
    { text: 'GEAR', on: state.gearDown, color: '#3ddc84' },
    { text: 'STALL', on: state.stalling, color: '#ff5a4a' },
    { text: 'LOW FUEL', on: state.fuel < 20, color: '#ffb23a' },
    { text: 'MASTER', on: state.fuel > 0, color: '#3ddc84' },
  ];
  const lx0 = w * 0.725;
  const lw = w * 0.055;
  lights.forEach((l, i) => {
    const ly = h * 0.22 + i * h * 0.19;
    ctx.fillStyle = l.on ? l.color : '#1a232c';
    roundRectPath(ctx, lx0, ly, lw, h * 0.105, 8);
    ctx.fill();
    ctx.strokeStyle = '#39434f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = l.on ? '#08110a' : '#56636f';
    ctx.font = `bold ${Math.round(h * 0.052)}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText(l.text, lx0 + lw / 2, ly + h * 0.065);
  });

  // small glass MFD: moving map + flight data strip
  const mx = w * 0.81;
  const mw = w * 0.175;
  ctx.fillStyle = '#05090e';
  roundRectPath(ctx, mx, h * 0.06, mw, h * 0.34, 10);
  ctx.fill();
  ctx.strokeStyle = '#4a5866';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  roundRectPath(ctx, mx + 6, h * 0.06 + 6, mw - 12, h * 0.34 - 12, 6);
  ctx.clip();
  ctx.fillStyle = '#0a2530';
  ctx.fillRect(mx, 0, mw, h * 0.4);
  // moving map dots (rings ahead)
  ctx.strokeStyle = '#38b6ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mx + mw * 0.5, h * 0.28);
  ctx.lineTo(mx + mw * 0.5, h * 0.06);
  ctx.stroke();
  ctx.fillStyle = '#ffb43c';
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.arc(mx + mw * (0.5 + Math.sin(i * 1.7) * 0.22), h * 0.1 + i * h * 0.045, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(mx + mw * 0.5, h * 0.285);
  ctx.lineTo(mx + mw * 0.46, h * 0.32);
  ctx.lineTo(mx + mw * 0.54, h * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#a9f0c4';
  ctx.font = `bold ${Math.round(h * 0.06)}px monospace`;
  ctx.textAlign = 'left';
  ctx.fillText(`GND ${Math.round(state.speed * 1.944)}`, mx + 4, h * 0.52);
  ctx.fillText(`ALT ${Math.round(altFt)}`, mx + 4, h * 0.61);
  ctx.fillStyle = '#ffd76a';
  ctx.fillText(`HDG ${String(Math.round(hdg)).padStart(3, '0')}`, mx + 4, h * 0.70);
  ctx.fillStyle = '#9fb6cc';
  ctx.font = `bold ${Math.round(h * 0.045)}px Arial`;
  ctx.fillText('G-WING  ·  ISLE COURIER', mx + 4, h * 0.86);
  ctx.fillText('N172GW', mx + 4, h * 0.94);
}

/* ---------------------------------------------------------------- airframe model */

function stripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#c7372f';
  ctx.fillRect(0, 30, 512, 12);
  ctx.fillStyle = '#2a5d8f';
  ctx.fillRect(0, 44, 512, 8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function buildAircraft() {
  const group = new THREE.Group();
  group.name = 'aircraft';
  const paint = new THREE.MeshStandardMaterial({ color: PALETTE.aircraftBody, roughness: 0.32, metalness: 0.35, envMapIntensity: 1.1 });
  const stripeMat = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.35, metalness: 0.3, envMapIntensity: 1.0 });
  const underMat = new THREE.MeshStandardMaterial({ color: PALETTE.aircraftBottom, roughness: 0.4, metalness: 0.3 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a2027, roughness: 0.7, metalness: 0.4 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.15, metalness: 0.95, envMapIntensity: 1.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0a1622, roughness: 0.08, metalness: 0.55, opacity: 0.86, transparent: true, envMapIntensity: 1.8 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.95 });
  const redLight = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
  const greenLight = new THREE.MeshBasicMaterial({ color: 0x3dff7a });
  const whiteLight = new THREE.MeshBasicMaterial({ color: 0xfff4c8 });

  // fuselage profile: lathe around Y then rotated so the nose points down -Z
  const profile = [
    [0.0, -4.15], [0.26, -3.95], [0.62, -3.55], [0.74, -3.0], [0.78, -2.3],
    [0.82, -1.9], [0.84, -0.6], [0.8, 0.6], [0.66, 1.5], [0.48, 2.5], [0.28, 3.5], [0.12, 4.35], [0.04, 4.6],
  ].map(([r, y]) => new THREE.Vector2(Math.max(r, 0.001), -y));
  const fuseGeo = new THREE.LatheGeometry(profile.slice().reverse(), 28);
  fuseGeo.rotateX(-Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, stripeMat);
  group.add(fuselage);

  // belly paint
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 10), underMat);
  belly.scale.set(1.05, 0.62, 4.2);
  belly.position.set(0, -0.42, -0.4);
  group.add(belly);

  // cabin windows (dark glass with sky reflections) and cockpit windshield
  const winLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.95), glassMat);
  winLeft.position.set(-0.72, 0.42, -0.55);
  const winRight = winLeft.clone();
  winRight.position.x = 0.72;
  group.add(winLeft, winRight);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.5, 0.5), glassMat);
  windshield.position.set(0, 0.62, -1.72);
  windshield.rotation.x = -0.75;
  group.add(windshield);
  const rearWinL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.7), glassMat);
  rearWinL.position.set(-0.64, 0.4, 0.55);
  const rearWinR = rearWinL.clone();
  rearWinR.position.x = 0.64;
  group.add(rearWinL, rearWinR);

  // roof fairing toward the wing
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 1.9), paint);
  roof.position.set(0, 0.86, -0.7);
  group.add(roof);

  // nose cowling hood seen over the instrument panel in cockpit view
  const hood = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), paint);
  hood.scale.set(0.78, 0.40, 1.3);
  hood.position.set(0, -0.25, -2.6);
  group.add(hood);

  // wings: high wing, slight dihedral, red tips
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.2, 2.05), paint);
    wing.position.set(side * 3.35, 1.04, -0.42);
    wing.rotation.z = side * 0.035;
    group.add(wing);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 2.1), new THREE.MeshStandardMaterial({ color: PALETTE.aircraftStripe, roughness: 0.35, metalness: 0.3 }));
    tip.position.set(side * 6.36, 1.15, -0.42);
    group.add(tip);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.1, 0.5), underMat);
    flap.position.set(side * 3.2, 0.97, 0.58);
    group.add(flap);
    // wing strut
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.45, 8), paint);
    strut.position.set(side * 2.72, 0.2, -0.45);
    strut.rotation.z = side * 0.66;
    group.add(strut);
    // aileron hinge line
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.03, 0.05), darkMat);
    hinge.position.set(side * 4.9, 0.93, 0.6);
    group.add(hinge);
    // nav lights on the tips
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), side < 0 ? redLight : greenLight);
    nav.position.set(side * 6.52, 1.15, -0.42);
    group.add(nav);
  }

  // tail: swept fin, rudder, stabiliser with elevator line
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(2.1, 0);
  finShape.lineTo(2.7, 2.05);
  finShape.lineTo(1.9, 2.15);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.11, bevelEnabled: false });
  finGeo.rotateY(-Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, paint);
  fin.position.set(0.055, 0.55, 2.35);
  group.add(fin);
  const finStripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.95), new THREE.MeshStandardMaterial({ color: PALETTE.aircraftStripe, roughness: 0.35 }));
  finStripe.position.set(0, 1.86, 4.72);
  finStripe.rotation.x = -0.28;
  group.add(finStripe);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.12, 1.1), paint);
  stab.position.set(0, 0.62, 4.05);
  group.add(stab);
  const stabTipL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 1.12), new THREE.MeshStandardMaterial({ color: PALETTE.aircraftStripe, roughness: 0.35 }));
  stabTipL.position.set(-1.95, 0.62, 4.05);
  const stabTipR = stabTipL.clone();
  stabTipR.position.x = 1.95;
  group.add(stabTipL, stabTipR);
  const tailLight = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), whiteLight);
  tailLight.position.set(0, 1.0, 4.72);
  group.add(tailLight);

  // landing gear: two main wheels with spats + nose wheel
  const gear = new THREE.Group();
  for (const side of [-1, 1]) {
    const strutL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8), darkMat);
    strutL.position.set(side * 1.2, -0.82, -1.25);
    strutL.rotation.z = side * 0.32;
    const spat = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), paint);
    spat.scale.set(0.72, 0.82, 1.7);
    spat.position.set(side * 1.42, -1.36, -1.25);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 16), tireMat);
    tyre.rotation.z = Math.PI / 2;
    tyre.position.set(side * 1.42, -1.52, -1.25);
    gear.add(strutL, spat, tyre);
  }
  const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.95, 8), darkMat);
  noseStrut.position.set(0, -0.98, -2.75);
  const noseTyre = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 16), tireMat);
  noseTyre.rotation.z = Math.PI / 2;
  noseTyre.position.set(0, -1.42, -2.75);
  const noseSpat = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), paint);
  noseSpat.scale.set(0.7, 0.8, 1.6);
  noseSpat.position.set(0, -1.3, -2.75);
  gear.add(noseStrut, noseTyre, noseSpat);
  group.add(gear);

  // propeller: spinner, two blurred blades and a translucent disc
  const propeller = new THREE.Group();
  propeller.position.set(0, 0, -4.2);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.62, 20), chromeMat);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.2;
  propeller.add(spinner);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.15, 0.05), darkMat);
  const blade2 = blade.clone();
  blade2.rotation.z = Math.PI / 2;
  propeller.add(blade, blade2);
  const discCanvas = document.createElement('canvas');
  discCanvas.width = 256;
  discCanvas.height = 256;
  const dctx = discCanvas.getContext('2d');
  const dg = dctx.createRadialGradient(128, 128, 10, 128, 128, 126);
  dg.addColorStop(0, 'rgba(220,230,240,0.0)');
  dg.addColorStop(0.25, 'rgba(220,230,240,0.16)');
  dg.addColorStop(0.8, 'rgba(235,242,248,0.22)');
  dg.addColorStop(0.97, 'rgba(255,255,255,0.38)');
  dg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  dctx.fillStyle = dg;
  dctx.fillRect(0, 0, 256, 256);
  const discTex = new THREE.CanvasTexture(discCanvas);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.15, 40), new THREE.MeshBasicMaterial({ map: discTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.95 }));
  disc.position.z = -0.02;
  propeller.add(disc);
  group.add(propeller);

  // wing-mounted landing light
  const landingLight = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), whiteLight);
  landingLight.position.set(-2.2, 0.9, -1.42);
  group.add(landingLight);

  // registration decal on the fuselage sides
  const regCanvas = document.createElement('canvas');
  regCanvas.width = 512;
  regCanvas.height = 96;
  const rctx = regCanvas.getContext('2d');
  rctx.clearRect(0, 0, 512, 96);
  rctx.fillStyle = '#1c2430';
  rctx.font = 'bold 74px Arial';
  rctx.textAlign = 'center';
  rctx.textBaseline = 'middle';
  rctx.fillText('G-WING', 256, 52);
  const regTex = new THREE.CanvasTexture(regCanvas);
  regTex.colorSpace = THREE.SRGBColorSpace;
  const regMat = new THREE.MeshBasicMaterial({ map: regTex, transparent: true });
  for (const side of [-1, 1]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.42), regMat);
    decal.position.set(side * 0.75, 0.06, 1.6);
    decal.rotation.y = side * Math.PI / 2;
    decal.rotation.z = side * -0.08;
    group.add(decal);
  }

  const proceduralExterior = group.children.slice();

  const glbPlane = new THREE.Group();
  group.add(glbPlane);
  let glbLoaded = false;
  let propPivot = null;
  const propNodes = [];

  new GLTFLoader(texManager).load('/assets/models/plane.glb', (gltf) => {
    const model = gltf.scene;
    model.traverse((o) => {
      if (o.isLight || o.isCamera) o.visible = false;
      if (o.isMesh && o.material) {
        o.material.envMapIntensity = 0.9;
      }
    });
    glbPlane.add(model);

    propPivot = new THREE.Group();
    propPivot.position.set(0, 0, -3.95);
    glbPlane.add(propPivot);

    const found = [];
    model.traverse((o) => {
      if (o.name && o.name.indexOf('prop_') === 0) found.push(o);
    });
    for (const node of found) {
      propPivot.attach(node);
      propNodes.push(node);
    }

    glbLoaded = true;
    for (const o of proceduralExterior) o.visible = false;
  });

  // cockpit instrument panel (cockpit camera only)
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 2048;
  panelCanvas.height = 640;
  const panelCtx = panelCanvas.getContext('2d');
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.anisotropy = 8;
  panelTex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.37), new THREE.MeshBasicMaterial({ map: panelTex }));
  panel.position.set(0, 0.32, -1.42);
  panel.rotation.x = -0.49;
  panel.visible = false;
  group.add(panel);
  const glareshield = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.06, 0.32), new THREE.MeshStandardMaterial({ color: 0x20262e, roughness: 0.9 }));
  glareshield.position.set(0, 0.55, -1.44);
  glareshield.visible = false;
  group.add(glareshield);
  // thin A-pillar / window frame lines seen in cockpit view
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.6 });
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.9), frameMat);
    pillar.position.set(side * 0.56, 0.82, -1.5);
    pillar.rotation.set(0.1, side * 0.35, side * 0.55);
    pillar.visible = false;
    group.add(pillar);
    panel.userData['pillar' + side] = pillar;
  }

  let panelClock = 0;
  function updateInstruments(state, dt) {
    panelClock += dt;
    if (panelClock < 0.05) return;
    panelClock = 0;
    drawInstrumentPanel(panelCtx, state);
    panelTex.needsUpdate = true;
  }

  function setCockpitVisible(visible) {
    panel.visible = visible;
    glareshield.visible = visible;
    windshield.visible = !visible;
    roof.visible = !visible;
    winLeft.visible = !visible;
    winRight.visible = !visible;
    rearWinL.visible = !visible;
    rearWinR.visible = !visible;
    panel.userData.pillar1.visible = false;
    panel.userData['pillar-1'].visible = false;
    hood.visible = visible || !glbLoaded;
    glbPlane.visible = !visible;
  }

  function setGear(state) {
    gear.position.y = (1 - state.gearAngle) * 0.95;
    gear.visible = state.gearAngle > 0.25;
  }

  function setPropeller(state, cockpit) {
    propeller.rotation.z = state.propAngle;
    if (propPivot) propPivot.rotation.z = state.propAngle;
    const spinning = state.fuel > 0 ? clamp(0.35 + state.throttle * 0.65, 0.2, 1) : 0.05;
    blade.visible = !cockpit;
    blade2.visible = !cockpit;
    disc.material.opacity = cockpit ? 0.08 + spinning * 0.22 : 0.2 + spinning * 0.75;
  }

  return { group, propeller, gear, panel, parts: { panel, glareshield, hood, windshield }, updateInstruments, setCockpitVisible, setGear, setPropeller };
}
