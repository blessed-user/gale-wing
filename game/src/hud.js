// Glass-cockpit style HUD drawn over the WebGL view: compass ribbon, scrolling airspeed and
// altitude tapes, VSI, engine strip, flight-plan message window, moving map, flight-path marker
// and crew alert flags. One layout grid (24 px margins) keeps every panel aligned and clear.
import { ISLANDS, WORLD, MISSION_ORDER, MISSIONS, RING_LAYOUT, STORM_RINGS, DROP_ZONES, LIGHTHOUSE } from './config.js';
import { headingDegrees } from './flight.js';
import { missionHudLines } from './missions.js';
import { clamp } from './random.js';

const FONT = '"Segoe UI", "Trebuchet MS", Arial, sans-serif';
const MONO = '"Consolas", "Courier New", monospace';
const M = 24;
const BORDER = 'rgba(140, 196, 240, 0.36)';
const LABEL = '#9fc4e6';
const VALUE = '#f2f8ff';
const AMBER = '#ffc24a';
const GREEN = '#7fe6a8';
const CYAN = '#7fd3ff';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.62, r = 8) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, `rgba(12, 22, 34, ${alpha + 0.06})`);
  g.addColorStop(1, `rgba(7, 14, 22, ${alpha})`);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = BORDER;
  ctx.stroke();
  ctx.restore();
}

function titleBar(ctx, x, y, w, text) {
  ctx.fillStyle = 'rgba(52, 92, 128, 0.55)';
  roundRect(ctx, x, y, w, 22, 5);
  ctx.fill();
  ctx.fillStyle = '#d6ecff';
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 8, y + 12);
}

/* ------------------------------------------------------------------ compass ribbon */

function drawCompass(ctx, w, heading) {
  const pw = 600;
  const px = Math.round((w - pw) / 2);
  const py = 18;
  const ph = 76;
  panel(ctx, px, py, pw, ph, 0.58);
  const tx = px + 14;
  const ty = py + 8;
  const tw = pw - 28;
  const th = 40;
  ctx.save();
  ctx.beginPath();
  ctx.rect(tx, ty, tw, th);
  ctx.clip();
  const pxPerDeg = tw / 96;
  const first = Math.floor((heading - 50) / 5) * 5;
  for (let deg = first; deg <= heading + 50; deg += 5) {
    const x = tx + tw / 2 + (deg - heading) * pxPerDeg;
    const norm = ((deg % 360) + 360) % 360;
    const major = norm % 30 === 0;
    const mid = norm % 10 === 0;
    ctx.strokeStyle = major ? '#f2f8ff' : mid ? 'rgba(220,236,255,0.85)' : 'rgba(180,212,240,0.55)';
    ctx.lineWidth = major ? 2.2 : mid ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(x, ty + th);
    ctx.lineTo(x, ty + th - (major ? 15 : mid ? 10 : 6));
    ctx.stroke();
    if (mid) {
      const names = { 0: 'N', 30: '3', 60: '6', 90: 'E', 120: '12', 150: '15', 180: 'S', 210: '21', 240: '24', 270: 'W', 300: '30', 330: '33' };
      const cardinal = norm % 90 === 0;
      ctx.fillStyle = cardinal ? AMBER : '#cfe6ff';
      ctx.font = `bold ${cardinal ? 17 : 13}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(names[norm] || String(norm), x, ty + 11);
    }
  }
  // faded edges
  const fadeL = ctx.createLinearGradient(tx, 0, tx + 40, 0);
  fadeL.addColorStop(0, 'rgba(9,17,27,0.9)');
  fadeL.addColorStop(1, 'rgba(9,17,27,0)');
  ctx.fillStyle = fadeL;
  ctx.fillRect(tx, ty, 40, th);
  const fadeR = ctx.createLinearGradient(tx + tw - 40, 0, tx + tw, 0);
  fadeR.addColorStop(0, 'rgba(9,17,27,0)');
  fadeR.addColorStop(1, 'rgba(9,17,27,0.9)');
  ctx.fillStyle = fadeR;
  ctx.fillRect(tx + tw - 40, ty, 40, th);
  ctx.restore();
  // lubber line triangle
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(px + pw / 2 - 6, py + ph - 21);
  ctx.lineTo(px + pw / 2 + 6, py + ph - 21);
  ctx.lineTo(px + pw / 2, py + ph - 31);
  ctx.closePath();
  ctx.fill();
  // heading readout box
  const hd = Math.round((heading + 360) % 360) % 360;
  const bw = 72;
  const bh = 20;
  roundRect(ctx, px + pw / 2 - bw / 2, py + ph - 21, bw, bh, 4);
  ctx.fillStyle = 'rgba(8, 14, 22, 0.92)';
  ctx.fill();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.font = `bold 15px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${String(hd).padStart(3, '0')}°`, px + pw / 2, py + ph - 10);
}

/* ------------------------------------------------------------------ scrolling tapes */

function drawSpeedTape(ctx, x, y, w, h, kt) {
  panel(ctx, x, y, w, h, 0.56);
  ctx.save();
  roundRect(ctx, x + 1, y + 1, w - 2, h - 2, 7);
  ctx.clip();
  const midY = y + h / 2;
  const pxPerKt = h / 90; // 90 kt visible
  // coloured arcs strip behind ticks
  const band = (from, to, col) => {
    const y1 = midY - (from - kt) * pxPerKt;
    const y2 = midY - (to - kt) * pxPerKt;
    ctx.fillStyle = col;
    ctx.fillRect(x + 5, Math.min(y1, y2), 4, Math.abs(y2 - y1));
  };
  band(43, 85, 'rgba(240,246,252,0.75)');   // white arc (landing speed)
  band(85, 132, 'rgba(90,220,130,0.8)');    // green arc (normal)
  band(132, 162, 'rgba(255,205,74,0.85)');  // amber arc (caution)
  band(30, 43, 'rgba(255,90,74,0.9)');      // red low-speed
  for (let v = Math.floor((kt - 46) / 5) * 5; v <= kt + 46; v += 5) {
    if (v < 0 || v > 200) continue;
    const ty = midY - (v - kt) * pxPerKt;
    if (ty < y + 4 || ty > y + h - 4) continue;
    const major = v % 10 === 0;
    ctx.strokeStyle = major ? 'rgba(226,240,255,0.9)' : 'rgba(180,212,240,0.5)';
    ctx.lineWidth = major ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, ty);
    ctx.lineTo(x + w - (major ? 30 : 24), ty);
    ctx.stroke();
    if (major) {
      ctx.fillStyle = '#cfe6ff';
      ctx.font = `bold 12px ${MONO}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(v), x + w - 34, ty);
    }
  }
  ctx.restore();
  // current value box
  const v = Math.round(kt);
  const by = midY - 15;
  roundRect(ctx, x + w - 50, by, 50, 30, 4);
  ctx.fillStyle = 'rgba(6, 12, 18, 0.94)';
  ctx.fill();
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#f2f8ff';
  ctx.font = `bold 19px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(v), x + w - 25, midY);
  // labels
  ctx.fillStyle = LABEL;
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('AIRSPEED', x + w / 2, y + 14);
  ctx.fillStyle = '#cfe6ff';
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText('KT', x + w - 25, y + h - 14);
}

function drawAltTape(ctx, x, y, w, h, altFt, fpm) {
  panel(ctx, x, y, w, h, 0.56);
  ctx.save();
  roundRect(ctx, x + 1, y + 1, w - 2, h - 2, 7);
  ctx.clip();
  const midY = y + h / 2;
  const pxPerFt = h / 1000; // 1000 ft visible
  for (let a = Math.floor((altFt - 520) / 100) * 100; a <= altFt + 520; a += 100) {
    if (a < -100) continue;
    const ty = midY - (a - altFt) * pxPerFt;
    if (ty < y + 4 || ty > y + h - 4) continue;
    const major = a % 500 === 0;
    ctx.strokeStyle = major ? 'rgba(226,240,255,0.9)' : 'rgba(180,212,240,0.5)';
    ctx.lineWidth = major ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(x + 10, ty);
    ctx.lineTo(x + (major ? 26 : 18), ty);
    ctx.stroke();
    if (major) {
      ctx.fillStyle = '#cfe6ff';
      ctx.font = `bold 11px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(a / 100), x + 30, ty);
    }
  }
  ctx.restore();
  const v = Math.round(altFt / 10) * 10;
  roundRect(ctx, x + 46, midY - 15, w - 50, 30, 4);
  ctx.fillStyle = 'rgba(6, 12, 18, 0.94)';
  ctx.fill();
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#f2f8ff';
  ctx.font = `bold 17px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(v), x + 46 + (w - 50) / 2, midY);
  ctx.fillStyle = LABEL;
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('ALTITUDE', x + w / 2, y + 14);
  ctx.fillStyle = '#cfe6ff';
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText('FT', x + 46 + (w - 50) / 2, y + h - 14);
  // VSI bar inset on the left edge of the tape
  const vsiH = h - 70;
  const vsiY = y + 35;
  ctx.fillStyle = 'rgba(6,12,18,0.7)';
  ctx.fillRect(x + 8, vsiY, 6, vsiH);
  ctx.fillStyle = 'rgba(200,226,250,0.35)';
  ctx.fillRect(x + 4, vsiY + vsiH / 2, 14, 1.2);
  const frac = clamp(fpm / 2000, -1, 1);
  const my = vsiY + vsiH / 2 - frac * (vsiH / 2);
  ctx.fillStyle = fpm >= 0 ? GREEN : '#ffb27a';
  ctx.fillRect(x + 3, my - 2, 16, 4);
}

/* ------------------------------------------------------------------ panels */

function drawMissionPanel(ctx, x, y, w, mission, best) {
  const lines = missionHudLines(mission);
  const hgt = 30 + lines.length * 22 + 30 + (best > 0 ? 20 : 0);
  panel(ctx, x, y, w, hgt, 0.62);
  titleBar(ctx, x + 4, y + 4, w - 8, 'FLIGHT PLAN  ·  G1000 MFD');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f2f8ff';
  ctx.font = `bold 17px ${FONT}`;
  lines.forEach((line, i) => ctx.fillText(line, x + 12, y + 46 + i * 22));
  const ty = y + 46 + lines.length * 22;
  const t = Math.max(0, Math.ceil(mission.timeLeft));
  ctx.fillStyle = t < 20 ? '#ff8a70' : '#cfe6ff';
  ctx.font = `bold 14px ${MONO}`;
  ctx.fillText(`TIME ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, x + 12, ty);
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.fillText(`SCORE ${mission.score}`, x + w - 12, ty);
  if (best > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7fa6c8';
    ctx.font = `bold 12px ${MONO}`;
    ctx.fillText(`BEST ${best}`, x + 12, ty + 19);
  }
}

function drawEnginePanel(ctx, x, y, w, state) {
  const h = 154;
  panel(ctx, x, y, w, h, 0.62);
  titleBar(ctx, x + 4, y + 4, w - 8, 'ENGINE  ·  AIRFRAME');
  const rows = [
    { label: 'RPM', value: `${Math.round(700 + state.throttle * 2000 + (state.fuel > 0 ? 0 : -650))}`, frac: state.fuel > 0 ? 0.25 + state.throttle * 0.72 : 0.02, col: AMBER },
    { label: 'THR', value: `${Math.round(state.throttle * 100)}%`, frac: state.throttle, col: AMBER },
    { label: 'FUEL', value: `${(state.fuel * 0.4).toFixed(1)} GAL`, frac: state.fuel / 100, col: state.fuel < 20 ? '#ff7a5e' : GREEN },
    { label: 'AIRFRAME', value: `${Math.round(state.hull)}%`, frac: state.hull / 100, col: state.hull < 40 ? '#ff6b5e' : CYAN },
  ];
  let ry = y + 42;
  for (const row of rows) {
    ctx.fillStyle = LABEL;
    ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(row.label, x + 12, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = VALUE;
    ctx.font = `bold 13px ${MONO}`;
    ctx.fillText(row.value, x + w - 12, ry);
    ctx.fillStyle = 'rgba(6, 12, 20, 0.78)';
    ctx.fillRect(x + 12, ry + 5, w - 24, 9);
    ctx.fillStyle = row.col;
    ctx.fillRect(x + 13, ry + 6, (w - 26) * clamp(row.frac, 0, 1), 7);
    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 12, ry + 5, w - 24, 9);
    ry += 27;
  }
  // status line
  ctx.textAlign = 'left';
  ctx.fillStyle = state.gearDown ? AMBER : '#7d93a8';
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillText(state.gearDown ? 'GEAR  DOWN · 3 GREEN' : 'GEAR  UP', x + 12, y + h - 10);
  ctx.textAlign = 'right';
  ctx.fillStyle = state.vs >= 0 ? GREEN : '#ffb27a';
  ctx.font = `bold 12px ${MONO}`;
  ctx.fillText(`V/S ${state.vs >= 0 ? '+' : ''}${Math.round(state.vs * 196.85)} FPM`, x + w - 12, y + h - 10);
}

/* ------------------------------------------------------------------ moving map */

function islandBlob(ctx, cx, cy, radius, seed) {
  ctx.beginPath();
  const n = 30;
  for (let i = 0; i <= n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const r = radius * (0.78 + 0.2 * Math.sin(a * 3 + seed) + 0.12 * Math.sin(a * 5 - seed * 2.1) + 0.08 * Math.sin(a * 2 + seed * 0.7));
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawMovingMap(ctx, cx, cy, r, mission, state) {
  // bezel
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  const bez = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  bez.addColorStop(0, '#4b5663');
  bez.addColorStop(0.5, '#1b222b');
  bez.addColorStop(1, '#0b1016');
  ctx.fillStyle = bez;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
  ctx.fillStyle = '#0a1a26';
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  // water
  const wg = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
  wg.addColorStop(0, '#12475c');
  wg.addColorStop(1, '#0a2a3a');
  ctx.fillStyle = wg;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const scale = r / 820; // map range ~820 m radius
  // range rings
  ctx.strokeStyle = 'rgba(150, 200, 230, 0.18)';
  ctx.lineWidth = 1;
  for (const k of [0.33, 0.67]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  // land polygons
  ISLANDS.forEach((island, i) => {
    islandBlob(ctx, cx + island.x * scale, cy + island.z * scale, island.r * scale, i * 1.7 + 0.5);
    ctx.fillStyle = '#8a6f3f';
    ctx.fill();
    ctx.strokeStyle = '#e6d79a';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    islandBlob(ctx, cx + island.x * scale, cy + island.z * scale, island.r * scale * 0.82, i * 1.7 + 0.5);
    ctx.fillStyle = '#3f6b3a';
    ctx.fill();
  });
  // runway symbol
  ctx.strokeStyle = '#f2f6fa';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx + WORLD.runway.x * scale, cy + (WORLD.runway.z - WORLD.runway.halfLength) * scale);
  ctx.lineTo(cx + WORLD.runway.x * scale, cy + (WORLD.runway.z + WORLD.runway.halfLength) * scale);
  ctx.stroke();
  // lighthouse symbol
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(cx + LIGHTHOUSE.x * scale, cy + LIGHTHOUSE.z * scale, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // waypoints: next is magenta course target, upcoming white diamonds
  const layout = mission.key === 'storm' ? STORM_RINGS : mission.key === 'rings' ? RING_LAYOUT : [];
  let nextX = null;
  let nextY = null;
  layout.forEach((ring, i) => {
    const passed = mission.rings[i] && mission.rings[i].passed;
    const px = cx + ring.x * scale;
    const py = cy + ring.z * scale;
    const isNext = i === mission.currentRing && !passed;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.PI / 4);
    const s = isNext ? 6 : 4;
    ctx.strokeStyle = passed ? 'rgba(150,170,190,0.55)' : isNext ? '#ff48c8' : '#f2f8ff';
    ctx.fillStyle = passed ? 'rgba(150,170,190,0.35)' : isNext ? 'rgba(255,72,200,0.35)' : 'rgba(255,255,255,0.15)';
    ctx.lineWidth = isNext ? 2 : 1.3;
    ctx.fillRect(-s / 2 - 1, -s / 2 - 1, s + 2, s + 2);
    ctx.strokeRect(-s / 2 - 1, -s / 2 - 1, s + 2, s + 2);
    ctx.restore();
    if (isNext) { nextX = px; nextY = py; }
  });
  for (const zone of mission.dropZones) {
    const px = cx + zone.x * scale;
    const py = cy + zone.z * scale;
    ctx.strokeStyle = zone.delivered ? 'rgba(150,170,190,0.6)' : '#ff48c8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = zone.delivered ? 'rgba(150,170,190,0.5)' : '#ff48c8';
    ctx.fillRect(px - 2, py - 2, 4, 4);
    if (!zone.delivered && nextX === null) { nextX = px; nextY = py; }
  }
  const ax = cx + state.pos.x * scale;
  const ay = cy + state.pos.z * scale;
  // course line to the next waypoint
  if (nextX !== null) {
    ctx.strokeStyle = '#ff48c8';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(nextX, nextY);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // own aircraft symbol
  const hd = (headingDegrees(state) * Math.PI) / 180;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(hd);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0a1a26';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(2.2, -2);
  ctx.lineTo(9, 1.5);
  ctx.lineTo(9, 4);
  ctx.lineTo(2.4, 2.6);
  ctx.lineTo(2.2, 7);
  ctx.lineTo(5, 9.5);
  ctx.lineTo(0, 8.6);
  ctx.lineTo(-5, 9.5);
  ctx.lineTo(-2.2, 7);
  ctx.lineTo(-2.4, 2.6);
  ctx.lineTo(-9, 4);
  ctx.lineTo(-9, 1.5);
  ctx.lineTo(-2.2, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  // compass arc N marker at the top of the bezel
  ctx.fillStyle = '#d6ecff';
  ctx.font = `bold 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', cx, cy - r + 10);
  // range label
  ctx.font = `bold 10px ${MONO}`;
  ctx.fillStyle = '#bfe0ff';
  ctx.textAlign = 'right';
  ctx.fillText('RNG 0.8 KM', cx + r - 2, cy + r - 10);
  ctx.textAlign = 'left';
  ctx.fillText('MAP', cx - r + 4, cy - r + 12);
}

/* ------------------------------------------------------------------ markers & alerts */

function drawFlightPathMarker(ctx, w, h, target) {
  const cx = Math.round(w / 2);
  const cy = Math.round(h / 2);
  ctx.save();
  ctx.strokeStyle = 'rgba(240, 248, 255, 0.92)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 24, cy);
  ctx.lineTo(cx - 9, cy);
  ctx.moveTo(cx + 9, cy);
  ctx.lineTo(cx + 24, cy);
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx, cy - 17);
  ctx.stroke();
  ctx.restore();
  if (target && target.visible) {
    const tx = clamp(target.x, M + 20, w - M - 20);
    const ty = clamp(target.y, 120, h - M - 20);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ff48c8';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(-10, -10, 20, 20);
    ctx.restore();
    if (typeof target.dist === 'number') {
      ctx.fillStyle = '#ff9be0';
      ctx.font = `bold 13px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(target.dist)} M`, tx, ty + 28);
    }
  }
}

function drawAlerts(ctx, w, h, warnings) {
  const cx = w / 2;
  let y = Math.round(h / 2) + 112;
  ctx.textBaseline = 'middle';
  for (const flag of warnings) {
    const red = flag === 'STALL' || flag === 'PULL UP';
    ctx.font = `bold 19px ${FONT}`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(flag).width + 40;
    roundRect(ctx, cx - tw / 2, y - 16, tw, 32, 5);
    ctx.fillStyle = red ? 'rgba(196, 40, 30, 0.92)' : 'rgba(196, 132, 20, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = red ? '#fff0ec' : '#1b1206';
    ctx.fillText(flag, cx, y + 1);
    y += 42;
  }
}

function drawControlsHint(ctx, w, h) {
  ctx.save();
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(205, 228, 248, 0.66)';
  ctx.fillText('W/S throttle · ↑↓ pitch · ←→ bank · Q/E rudder · G gear · SPACE drop · C camera · P pause', w / 2, h - 16);
  ctx.restore();
}

export function drawHud(ctx, w, h, view) {
  const { state, mission, warnings, best, target } = view;
  ctx.clearRect(0, 0, w, h);
  drawCompass(ctx, w, headingDegrees(state));
  drawSpeedTape(ctx, M, 186, 86, 300, state.speed * 1.944);
  drawAltTape(ctx, w - M - 86, 186, 86, 300, state.pos.y * 3.28084, state.vs * 196.85);
  drawMissionPanel(ctx, M, 18, 300, mission, best);
  drawEnginePanel(ctx, M, h - 16 - 154, 222, state);
  drawMovingMap(ctx, w - M - 92, h - 16 - 92, 92, mission, state);
  drawFlightPathMarker(ctx, w, h, target);
  drawAlerts(ctx, w, h, warnings);
  drawControlsHint(ctx, w, h);
}

export function drawTitleScreen(ctx, w, h, opts) {
  const { selected, best } = opts;
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(6, 18, 36, 0.46)');
  grad.addColorStop(0.5, 'rgba(6, 18, 36, 0.08)');
  grad.addColorStop(1, 'rgba(6, 18, 36, 0.8)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffe27a';
  ctx.font = `900 84px ${FONT}`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 24;
  ctx.fillText('GALE WING', w / 2, h * 0.2);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#e8f4ff';
  ctx.font = `600 22px ${FONT}`;
  ctx.fillText('Island courier flying — ring runs, runway landings, cliff drops and squalls', w / 2, h * 0.2 + 42);
  const cw = 250;
  const ch = 150;
  const gap = 18;
  const total = MISSION_ORDER.length * cw + (MISSION_ORDER.length - 1) * gap;
  const x0 = (w - total) / 2;
  const cy = Math.round(h * 0.34);
  MISSION_ORDER.forEach((key, i) => {
    const m = MISSIONS[key];
    const x = x0 + i * (cw + gap);
    const on = i === selected;
    roundRect(ctx, x, cy, cw, ch, 14);
    ctx.fillStyle = on ? 'rgba(255, 210, 74, 0.94)' : 'rgba(9, 22, 38, 0.74)';
    ctx.fill();
    ctx.lineWidth = on ? 3 : 1.5;
    ctx.strokeStyle = on ? '#fff5cc' : 'rgba(150, 205, 250, 0.45)';
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = on ? '#1b222b' : '#ffd76a';
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText(`MISSION ${i + 1}`, x + 16, cy + 26);
    ctx.fillStyle = on ? '#10161d' : '#f2f8ff';
    ctx.font = `bold 23px ${FONT}`;
    ctx.fillText(m.name, x + 16, cy + 56);
    ctx.fillStyle = on ? '#26313d' : '#bfe0ff';
    ctx.font = `15px ${FONT}`;
    const words = m.brief.split(' ');
    let line = '';
    let ly = cy + 84;
    for (const word of words) {
      if ((line + ' ' + word).length > 30) {
        ctx.fillText(line, x + 16, ly);
        line = word;
        ly += 19;
      } else line = (line + ' ' + word).trim();
    }
    ctx.fillText(line, x + 16, ly);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8f4ff';
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText(`← →  choose mission     ENTER or CLICK  to fly     ${best > 0 ? `Best ${best}` : ''}`, w / 2, h - 58);
  ctx.fillStyle = '#9fc4e6';
  ctx.font = `15px ${FONT}`;
  ctx.fillText('W/S throttle · ↑↓ pitch · ←→ bank · Q/E rudder · G gear · SPACE drop · C cockpit camera · P pause', w / 2, h - 26);
}

export function drawEndScreen(ctx, w, h, opts) {
  const { mission, best } = opts;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(4, 12, 22, 0.62)';
  ctx.fillRect(0, 0, w, h);
  const pw = 600;
  const ph = 300;
  roundRect(ctx, w / 2 - pw / 2, h / 2 - ph / 2, pw, ph, 18);
  ctx.fillStyle = 'rgba(10, 24, 40, 0.95)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = mission.status === 'won' ? '#ffd76a' : '#ff7a5e';
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const cy = h / 2;
  ctx.fillStyle = mission.status === 'won' ? '#ffd76a' : '#ff9a80';
  ctx.font = `900 44px ${FONT}`;
  ctx.fillText(mission.status === 'won' ? 'MISSION COMPLETE' : 'SORTIE OVER', w / 2, cy - 82);
  ctx.fillStyle = '#e8f4ff';
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText(mission.name, w / 2, cy - 44);
  ctx.font = `18px ${FONT}`;
  ctx.fillStyle = '#bfe0ff';
  ctx.fillText(mission.reason || '', w / 2, cy - 10);
  ctx.fillStyle = '#ffe27a';
  ctx.font = `900 42px ${FONT}`;
  ctx.fillText(`SCORE ${mission.score}`, w / 2, cy + 50);
  ctx.fillStyle = '#9fc4e6';
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText(`BEST ${Math.max(best, mission.score)}   ·   ENTER retry   ·   ESC hangar`, w / 2, cy + 96);
}
