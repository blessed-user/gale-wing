// Realistic procedural world: archipelago height field, satellite-style terrain texture, fresnel
// ocean with sun glint and shoreline foam, atmospheric sky, soft clouds, forests, a threshold-marked
// asphalt runway, airport buildings and a lighthouse. Everything is generated from seeds.
import * as THREE from 'three';
import { WORLD, PALETTE, ISLANDS, LIGHTHOUSE } from './config.js';
import { createRandom, fbm, smoothNoise, clamp, lerp } from './random.js';

const RUNWAY = WORLD.runway;

// Ground and cloud textures rendered with the local image model, shipped under game/assets/tex.
export const TEX_URLS = {
  grass: '/assets/tex/grass.jpg',
  forest: '/assets/tex/forest.jpg',
  farmland: '/assets/tex/farmland.jpg',
  rock: '/assets/tex/rock.jpg',
  sand: '/assets/tex/sand.jpg',
  snow: '/assets/tex/snow.jpg',
  cloud: '/assets/tex/cloud.png',
  sky_day: '/assets/tex/sky_day.jpg',
  sky_golden: '/assets/tex/sky_golden.jpg',
  sky_storm: '/assets/tex/sky_storm.jpg',
};

export const texManager = new THREE.LoadingManager();
let texReady = false;
texManager.onLoad = () => { texReady = true; };
export function whenTexturesReady() {
  return new Promise((resolve) => {
    if (texReady) { resolve(); return; }
    const prev = texManager.onLoad;
    texManager.onLoad = () => { if (prev) prev(); resolve(); };
  });
}

/** Signed distance inside the runway rectangle (1 centre, 0 edge, negative outside). */
export function runwayInset(x, z) {
  const dx = Math.abs(x - RUNWAY.x) / RUNWAY.halfWidth;
  const dz = Math.abs(z - RUNWAY.z) / RUNWAY.halfLength;
  return 1 - Math.max(dx, dz);
}

/** Terrain height in metres at world x,z (below zero out at sea). */
export function heightAt(x, z) {
  let h = 0;
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const d = Math.sqrt(dx * dx + dz * dz) / island.r;
    if (d < 1.4) {
      const falloff = Math.max(0, 1 - d * d);
      h += island.h * falloff * falloff;
    }
  }
  const ridge = fbm(x * 0.0021 + 3.1, z * 0.0021 - 7.4, 4);
  const detail = fbm(x * 0.0085, z * 0.0085, 3);
  const crag = fbm(x * 0.03 + 11.0, z * 0.03 - 4.0, 2);
  h += (ridge - 0.46) * 78 + (detail - 0.5) * 16 + (crag - 0.5) * 2.6;
  if (h > 0) h = h * 0.93 + 2.0 * smoothNoise(x * 0.02, z * 0.02);
  // gently carve a broad plateau so the airfield sits in a shallow valley, never a cliff
  const nx = Math.abs(x - RUNWAY.x) / 150;
  const nz = Math.abs(z - RUNWAY.z) / 340;
  const plateau = clamp((1.0 - Math.max(nx, nz)) / 0.6, 0, 1);
  if (plateau > 0) {
    const k = plateau * plateau * (3 - 2 * plateau);
    h = h + (RUNWAY.elevation - h) * k;
  }
  return h;
}

export function terrainProbe(x, z) {
  return heightAt(x, z);
}

export function slopeAt(x, z) {
  const e = 4;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  return clamp(Math.sqrt(hx * hx + hz * hz) / (2 * e) * 0.85, 0, 1);
}

function mixColor(a, b, t) {
  const r = a[0] + (b[0] - a[0]) * t;
  const g = a[1] + (b[1] - a[1]) * t;
  const bl = a[2] + (b[2] - a[2]) * t;
  return [r, g, bl];
}

/** Small 256x256 height mask (R = 0.5 + h/200) sampled by the ocean shader for shallows and foam. */
function makeHeightMask() {
  const res = 256;
  const data = new Uint8Array(res * res * 4);
  for (let iy = 0; iy < res; iy += 1) {
    const z = (iy / (res - 1) - 0.5) * WORLD.size;
    for (let ix = 0; ix < res; ix += 1) {
      const x = (ix / (res - 1) - 0.5) * WORLD.size;
      const h = heightAt(x, z);
      const v = clamp(0.5 + h / 160, 0, 1);
      const i = (iy * res + ix) * 4;
      data[i] = Math.round(v * 255);
      data[i + 1] = Math.round(clamp(0.5 + h / 40, 0, 1) * 255);
      data[i + 2] = 0;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function buildTerrain(renderer, weather) {
  const group = new THREE.Group();
  group.name = 'terrain';
  const segments = 300;
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, heightAt(x, z));
  }
  geo.computeVertexNormals();
  const maxAniso = renderer ? renderer.capabilities.getMaxAnisotropy() : 4;
  const texLoader = new THREE.TextureLoader(texManager);
  const tile = (url) => {
    const t = texLoader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  };
  const terrainMat = new THREE.ShaderMaterial({
    uniforms: {
      tGrass: { value: tile(TEX_URLS.grass) },
      tForest: { value: tile(TEX_URLS.forest) },
      tFarmland: { value: tile(TEX_URLS.farmland) },
      tRock: { value: tile(TEX_URLS.rock) },
      tSand: { value: tile(TEX_URLS.sand) },
      tSnow: { value: tile(TEX_URLS.snow) },
      uSunDir: { value: new THREE.Vector3(weather && weather.sunDir ? weather.sunDir.x : -0.48, weather && weather.sunDir ? weather.sunDir.y : 0.62, weather && weather.sunDir ? weather.sunDir.z : -0.5).normalize() },
      uSunColor: { value: new THREE.Color(weather && weather.sunColor ? weather.sunColor : 0xfff4dc) },
      uAmbSky: { value: new THREE.Color(weather && weather.ambientSky ? weather.ambientSky : 0xbfd9ff).multiplyScalar(weather && weather.ambientI ? weather.ambientI * 0.42 : 0.4) },
      uAmbGround: { value: new THREE.Color(weather && weather.ambientGround ? weather.ambientGround : 0x5a6a5a).multiplyScalar(weather && weather.ambientI ? weather.ambientI * 0.42 : 0.4) },
      uFogColor: { value: new THREE.Color(weather && weather.fogColor ? weather.fogColor : 0xcfe6ff) },
      uFogDensity: { value: weather && weather.fogDensity ? weather.fogDensity : 0.0005 },
      uStorm: { value: weather && weather.storm ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNormal;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tGrass;
      uniform sampler2D tForest;
      uniform sampler2D tFarmland;
      uniform sampler2D tRock;
      uniform sampler2D tSand;
      uniform sampler2D tSnow;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbSky;
      uniform vec3 uAmbGround;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uStorm;
      varying vec3 vWorld;
      varying vec3 vNormal;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float t = 0.0; float a = 0.5;
        for (int i = 0; i < 4; i++) { t += vnoise(p) * a; p = p * 2.03 + vec2(17.1, -9.7); a *= 0.5; }
        return t / 0.9375;
      }
      vec3 tileMix(sampler2D tex, vec2 xz, float s1, float s2) {
        return texture2D(tex, xz / s1).rgb * 0.42
          + texture2D(tex, xz / s2).rgb * 0.25
          + texture2D(tex, vec2(xz.y, xz.x) / (s1 * 2.3)).rgb * 0.17
          + texture2D(tex, xz / (s1 * 0.36)).rgb * 0.16;
      }
      void main() {
        vec2 xz = vWorld.xz;
        float h = vWorld.y;
        vec3 N = normalize(vNormal);
        float slope = 1.0 - clamp(N.y, 0.0, 1.0);
        float macro = fbm(xz * 0.0045 + 3.0);
        float macro2 = fbm(xz * 0.016 - 5.0);
        float fine = fbm(xz * 0.09 + 1.3);

        vec3 grass = tileMix(tGrass, xz, 62.0, 171.0);
        vec3 forest = tileMix(tForest, xz, 88.0, 251.0);
        vec3 farmland = texture2D(tFarmland, xz / 290.0).rgb * 0.75 + texture2D(tFarmland, xz / 520.0 + vec2(0.37, 0.11)).rgb * 0.25;
        vec3 rock = tileMix(tRock, xz, 82.0, 214.0);
        vec3 sand = texture2D(tSand, xz / 44.0).rgb * 0.7 + texture2D(tSand, xz / 120.0).rgb * 0.3;
        vec3 snow = tileMix(tSnow, xz, 104.0, 287.0);

        vec3 low = mix(farmland, grass, smoothstep(0.36, 0.62, macro2));
        float forestMask = smoothstep(0.40, 0.56, macro + (fine - 0.5) * 0.12) * smoothstep(9.0, 32.0, h);
        vec3 col = mix(low, forest, forestMask * 0.92);
        col = mix(col, forest, smoothstep(88.0, 150.0, h) * 0.55);
        float rockMask = clamp(smoothstep(125.0, 172.0, h) * 0.85 + smoothstep(0.30, 0.60, slope) * 1.05, 0.0, 1.0);
        col = mix(col, rock, rockMask);
        float snowMask = smoothstep(190.0, 222.0, h - slope * 34.0 + (fine - 0.5) * 10.0);
        col = mix(col, snow, snowMask);
        float beachMask = smoothstep(5.6, 1.4, h + (macro2 - 0.5) * 2.0);
        col = mix(col, sand, beachMask);

        float ndl = max(dot(N, normalize(uSunDir)), 0.0);
        vec3 ambient = mix(uAmbGround, uAmbSky, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
        vec3 lit = col * (ambient + uSunColor * (0.30 + ndl * 1.22));
        // storm: flat overcast light
        lit = mix(lit, col * (uAmbSky * 0.9 + uSunColor * 0.22), uStorm * 0.7);

        float dist = length(cameraPosition - vWorld);
        float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity * 1.6);
        lit = mix(lit, uFogColor, clamp(fog, 0.0, 1.0));
        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.name = 'land';
  group.add(mesh);

  const heightMask = makeHeightMask();
  const half = WORLD.size / 2;
  const sunDir = (weather && weather.sunDir) ? weather.sunDir.clone().normalize() : new THREE.Vector3(-0.5, 0.6, -0.5).normalize();
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uHeight: { value: heightMask },
      uWorldHalf: { value: half },
      uSunDir: { value: sunDir },
      uSunColor: { value: new THREE.Color(weather && weather.sunColor ? weather.sunColor : 0xfff4dc) },
      uDeep: { value: new THREE.Color(weather && weather.waterDeep ? weather.waterDeep : PALETTE.waterDeep) },
      uShallow: { value: new THREE.Color(weather && weather.waterShallow ? weather.waterShallow : PALETTE.waterShallow) },
      uSkyTop: { value: new THREE.Color(weather ? weather.skyTop : 0x2f6fd0) },
      uSkyHorizon: { value: new THREE.Color(weather ? weather.skyHorizon : 0xbfe3ff) },
      uFogColor: { value: new THREE.Color(weather ? weather.fogColor : 0xbfe3ff) },
      uFogDensity: { value: weather ? weather.fogDensity : 0.00055 },
      uFoam: { value: new THREE.Color(PALETTE.foam) },
      uStorm: { value: weather && weather.storm ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uHeight;
      uniform float uWorldHalf;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uFoam;
      uniform float uStorm;
      varying vec3 vWorld;

      float wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
        return sin(dot(p, dir) * freq + uTime * speed) * amp;
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      vec2 waveNormal(vec2 p, float t) {
        float e = 0.6;
        vec2 d1 = normalize(vec2(1.0, 0.35));
        vec2 d2 = normalize(vec2(-0.4, 1.0));
        vec2 d3 = normalize(vec2(0.8, -0.55));
        vec2 d4 = normalize(vec2(-0.9, -0.3));
        float a1 = cos(dot(p, d1) * 0.055 + t * 0.9) * 0.055 * 1.35;
        float a2 = cos(dot(p, d2) * 0.11 + t * 1.3) * 0.11 * 0.62;
        float a3 = cos(dot(p, d3) * 0.23 + t * 1.9) * 0.23 * 0.30;
        float a4 = cos(dot(p, d4) * 0.47 + t * 2.6) * 0.47 * 0.14;
        vec2 g = d1 * a1 + d2 * a2 + d3 * a3 + d4 * a4;
        float n = vnoise(p * 0.35 + vec2(t * 0.6, -t * 0.4)) - 0.5;
        g += vec2(n, -n) * 0.16;
        return vec2(-g.x, -g.y);
      }
      void main() {
        vec3 toCam = cameraPosition - vWorld;
        float dist = length(toCam);
        vec3 V = toCam / max(dist, 0.001);
        vec2 uv = vWorld.xz / (2.0 * uWorldHalf) + 0.5;
        float mask = texture2D(uHeight, uv).r;      // 0.5 = sea level
        float near = texture2D(uHeight, uv).g;      // 0.5 = sea level, wider range near shore
        float landH = (mask - 0.5) * 160.0;         // metres-ish height at this point
        float shore = (near - 0.5) * 40.0;          // ~metres, useful for foam band

        vec2 dn = waveNormal(vWorld.xz, uTime) * (1.0 + uStorm * 0.8);
        vec3 N = normalize(vec3(dn.x, 1.0, dn.y));

        float ndv = max(dot(N, V), 0.0);
        float fresnel = pow(1.0 - ndv, 5.0);
        fresnel = mix(0.02, 1.0, fresnel);

        // reflected sky colour from the reflected ray
        vec3 R = reflect(-V, N);
        vec3 skyCol = mix(uSkyHorizon, uSkyTop, clamp(R.y * 1.2 + 0.05, 0.0, 1.0));

        // water body colour: deeper further from shore
        float shallowMix = clamp(1.0 - (uShallow.g - landH * 0.0) * 0.0, 0.0, 1.0);
        float depthT = smoothstep(-26.0, 0.0, shore);
        vec3 body = mix(uDeep, uShallow, depthT * 0.88);
        // subsurface tint facing the sun
        float sss = pow(max(dot(V, -uSunDir) * 0.5 + 0.5, 0.0), 3.0) * 0.10;
        body += uShallow * sss;

        vec3 col = mix(body, skyCol, fresnel * 0.82);

        // sun glint (Blinn-Phong with a tight highlight and a broad sheen)
        vec3 H = normalize(uSunDir + V);
        float nh = max(dot(N, H), 0.0);
        float spec = pow(nh, 380.0) * 5.5 + pow(nh, 36.0) * 0.22;
        col += uSunColor * spec * (1.0 - uStorm * 0.75);

        // shoreline foam bands, animated
        float foamBand = smoothstep(2.2, -0.4, shore) * smoothstep(-3.4, -0.8, shore);
        float foamNoise = vnoise(vWorld.xz * 0.22 + vec2(uTime * 0.7, uTime * 0.4)) * 0.65 + 0.35;
        float foamStreak = 0.55 + 0.45 * sin(shore * 2.4 + uTime * 1.7 + foamNoise * 6.0);
        float foam = foamBand * smoothstep(0.35, 0.85, foamNoise * foamStreak + 0.15 * foamBand);
        col = mix(col, uFoam, clamp(foam, 0.0, 0.85));

        // storm: darker, choppier sea
        col = mix(col, col * vec3(0.62, 0.68, 0.74), uStorm * 0.7);

        // atmospheric fog to the horizon
        float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity * 1.6);
        fog = clamp(fog, 0.0, 1.0);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.size * 4.2, WORLD.size * 4.2, 1, 1), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = 0;
  ocean.name = 'ocean';
  group.add(ocean);
  return { group, waterUniforms: oceanMat.uniforms, ocean };
}

/** Realistic-ish instanced conifer forest: trunk, three leaf tiers, subtle colour variation. */
export function buildTrees() {
  const group = new THREE.Group();
  group.name = 'trees';
  const rnd = createRandom(1337);
  const count = 760;
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.8, 5.5, 6);
  trunkGeo.translate(0, 2.75, 0);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2c5a36, roughness: 0.95 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 });
  const tiers = [
    { r: 3.5, h: 6.0, y: 6.0 },
    { r: 3.0, h: 5.6, y: 9.2 },
    { r: 2.5, h: 5.2, y: 12.4 },
    { r: 2.0, h: 4.8, y: 15.6 },
    { r: 1.4, h: 4.4, y: 18.8 },
  ].map((t, i) => {
    const geo = new THREE.ConeGeometry(t.r, t.h, 10);
    geo.translate(0, t.y + t.h / 2 - 2.2, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x2c5a36, roughness: 0.95 });
    return { mesh: new THREE.InstancedMesh(geo, mat, count), y: t.y, i };
  });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let placed = 0;
  let tries = 0;
  while (placed < count && tries < 14000) {
    tries += 1;
    const x = (rnd() - 0.5) * WORLD.size * 1.0;
    const z = (rnd() - 0.5) * WORLD.size * 1.0;
    const h = heightAt(x, z);
    if (h < 14 || h > 150) continue;
    if (slopeAt(x, z) > 0.48) continue;
    if (runwayInset(x, z) > -0.3) continue;
    const density = fbm(x * 0.012 + 4.2, z * 0.012 - 2.1, 3);
    if (density < 0.46 + rnd() * 0.16) continue;
    const s = 0.75 + rnd() * 1.35;
    dummy.position.set(x, h - 0.4, z);
    dummy.rotation.set(0, rnd() * 6.28, 0);
    dummy.scale.set(s * (0.85 + rnd() * 0.3), s * (0.85 + rnd() * 0.5), s * (0.85 + rnd() * 0.3));
    dummy.updateMatrix();
    const hueJit = rnd();
    for (const tier of tiers) {
      tier.mesh.setMatrixAt(placed, dummy.matrix);
      color.setHSL(0.3 + hueJit * 0.05, 0.3 + hueJit * 0.14, 0.16 + tier.i * 0.028 + hueJit * 0.04);
      tier.mesh.setColorAt(placed, color);
    }
    trunks.setMatrixAt(placed, dummy.matrix);
    placed += 1;
  }
  for (const tier of tiers) {
    tier.mesh.count = placed;
    tier.mesh.instanceColor.needsUpdate = true;
    group.add(tier.mesh);
  }
  trunks.count = placed;
  group.add(trunks);
  return group;
}

/** Asphalt runway with threshold bars, centreline, aiming markers, edge lights and PAPI lamps. */
function runwayTexture() {
  const w = 256;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#3a3f46';
  ctx.fillRect(0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    img.data[i] = clamp(img.data[i] + n, 0, 255);
    img.data[i + 1] = clamp(img.data[i + 1] + n, 0, 255);
    img.data[i + 2] = clamp(img.data[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
  // darker tyre streaks in the touchdown zone
  ctx.fillStyle = 'rgba(20,22,25,0.35)';
  for (let i = 0; i < 26; i += 1) {
    const x = 70 + Math.random() * 116;
    ctx.fillRect(x, 900 + Math.random() * 700, 7 + Math.random() * 9, 90 + Math.random() * 150);
  }
  ctx.fillStyle = '#f3f5f6';
  // edge lines
  ctx.fillRect(10, 20, 8, h - 40);
  ctx.fillRect(w - 18, 20, 8, h - 40);
  // threshold piano keys (south end = bottom of the canvas texture)
  for (let i = 0; i < 6; i += 1) {
    ctx.fillRect(32 + i * 18, h - 110, 10, 78);
    ctx.fillRect(32 + i * 18, 30, 10, 78);
  }
  // centreline dashes
  for (let y = 150; y < h - 150; y += 92) ctx.fillRect(w / 2 - 4, y, 8, 50);
  // aiming point blocks
  ctx.fillRect(62, h - 420, 30, 110);
  ctx.fillRect(w - 92, h - 420, 30, 110);
  ctx.fillRect(62, 310, 30, 110);
  ctx.fillRect(w - 92, 310, 30, 110);
  // runway designators "09" / "27"
  ctx.save();
  ctx.translate(66, h - 190);
  ctx.rotate(Math.PI / 2);
  ctx.font = 'bold 62px Arial';
  ctx.fillText('09', 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(w - 60, 240);
  ctx.rotate(-Math.PI / 2);
  ctx.font = 'bold 62px Arial';
  ctx.fillText('27', 0, 0);
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildRunway() {
  const group = new THREE.Group();
  group.name = 'runway';
  const len = RUNWAY.halfLength * 2;
  const wid = RUNWAY.halfWidth * 2;
  const mat = new THREE.MeshStandardMaterial({ map: runwayTexture(), roughness: 0.9, metalness: 0.0 });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(wid, len), mat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(RUNWAY.x, RUNWAY.elevation + 0.5, RUNWAY.z);
  group.add(strip);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(74, 120),
    new THREE.MeshStandardMaterial({ color: 0x50555c, roughness: 0.92 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(RUNWAY.x + 58, RUNWAY.elevation + 0.38, RUNWAY.z + 60);
  group.add(apron);
  // edge lights and threshold lights
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1c0 });
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x4dff88 });
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff5a4a });
  const lampGeo = new THREE.SphereGeometry(0.42, 8, 6);
  for (let i = 0; i <= 20; i += 1) {
    const z = RUNWAY.z - len / 2 + (i / 20) * len;
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(RUNWAY.x + side * (wid / 2 + 2.2), RUNWAY.elevation + 1.0, z);
      group.add(lamp);
    }
  }
  for (let i = 0; i <= 8; i += 1) {
    const x = RUNWAY.x - wid / 2 + (i / 8) * wid;
    const thrStart = new THREE.Mesh(lampGeo, greenMat);
    thrStart.position.set(x, RUNWAY.elevation + 1.0, RUNWAY.z - len / 2 - 2);
    group.add(thrStart);
    const thrEnd = new THREE.Mesh(lampGeo, redMat);
    thrEnd.position.set(x, RUNWAY.elevation + 1.0, RUNWAY.z + len / 2 + 2);
    group.add(thrEnd);
  }
  // PAPI glide-slope lamps left of the strip
  for (let i = 0; i < 4; i += 1) {
    const papi = new THREE.Mesh(lampGeo, i < 2 ? new THREE.MeshBasicMaterial({ color: 0xff4030 }) : lampMat);
    papi.position.set(RUNWAY.x - wid / 2 - 12, RUNWAY.elevation + 1.2, RUNWAY.z - len / 2 + 70 + i * 5);
    group.add(papi);
  }
  // approach light bars out over the water
  for (let i = 0; i < 5; i += 1) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(22, 0.5, 0.8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    bar.position.set(RUNWAY.x, RUNWAY.elevation + 2 + i * 0.25, RUNWAY.z - len / 2 - 40 - i * 38);
    group.add(bar);
  }
  return group;
}

/** Lighthouse, hangar, tower and a few weathered houses around the field and the headland. */
export function buildStructures() {
  const group = new THREE.Group();
  group.name = 'structures';
  const white = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.8 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc7372f, roughness: 0.7 });
  const roofDark = new THREE.MeshStandardMaterial({ color: 0x39424d, roughness: 0.8 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.95 });
  const baseY = heightAt(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 7.4, 46, 20), white);
  tower.position.set(LIGHTHOUSE.x, baseY + 23, LIGHTHOUSE.z);
  const band1 = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.2, 9, 20), red);
  band1.position.set(LIGHTHOUSE.x, baseY + 30, LIGHTHOUSE.z);
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 1.4, 20), roofDark);
  gallery.position.set(LIGHTHOUSE.x, baseY + 46, LIGHTHOUSE.z);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 5.5, 16), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
  lamp.position.set(LIGHTHOUSE.x, baseY + 49.5, LIGHTHOUSE.z);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5, 8, 16), roofDark);
  roof.position.set(LIGHTHOUSE.x, baseY + 56, LIGHTHOUSE.z);
  group.add(tower, band1, gallery, lamp, roof);

  // hangar + control tower on the apron
  const hx = RUNWAY.x + 74;
  const hz = RUNWAY.z + 84;
  const hy = RUNWAY.elevation;
  const hangar = new THREE.Mesh(new THREE.BoxGeometry(30, 13, 24), concrete);
  hangar.position.set(hx, hy + 6.5, hz);
  const hangarRoof = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 24.4, 18, 1, false, 0, Math.PI), roofDark);
  hangarRoof.rotation.z = Math.PI / 2;
  hangarRoof.rotation.y = Math.PI / 2;
  hangarRoof.position.set(hx, hy + 13.2, hz);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), new THREE.MeshStandardMaterial({ color: 0x2d333b, roughness: 0.6 }));
  door.position.set(hx - 15.05, hy + 5.2, hz);
  door.rotation.y = -Math.PI / 2;
  group.add(hangar, hangarRoof, door);

  const tx = RUNWAY.x + 44;
  const tz = RUNWAY.z - 40;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(6.4, 17, 6.4), concrete);
  shaft.position.set(tx, hy + 8.5, tz);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.6, 10.5), new THREE.MeshStandardMaterial({ color: 0x27313c, roughness: 0.4, metalness: 0.3 }));
  cab.position.set(tx, hy + 20.5, tz);
  const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(10.9, 2.6, 10.9), new THREE.MeshBasicMaterial({ color: 0x9de0ff }));
  cabGlass.position.set(tx, hy + 21.4, tz);
  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(12, 0.7, 12), roofDark);
  cabRoof.position.set(tx, hy + 24.2, tz);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 9, 8), roofDark);
  mast.position.set(tx + 3.6, hy + 29, tz + 3.6);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff4a3a }));
  beacon.position.set(tx + 3.6, hy + 33.8, tz + 3.6);
  group.add(shaft, cab, cabGlass, cabRoof, mast, beacon);

  // a few cottages on the island slopes
  const rnd = createRandom(77);
  const cottageSpots = [
    [120, 300], [160, 250], [-130, 320], [90, -80], [210, 130], [-70, 160],
  ];
  for (const [cx, cz] of cottageSpots) {
    const gy = heightAt(cx, cz);
    if (gy < 6) continue;
    const house = new THREE.Mesh(new THREE.BoxGeometry(11, 5.6, 7), white);
    house.position.set(cx, gy + 2.8, cz);
    house.rotation.y = rnd() * 1.2;
    const hroof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 4.2, 4), red);
    hroof.rotation.y = house.rotation.y + Math.PI / 4;
    hroof.position.set(cx, gy + 7.7, cz);
    group.add(house, hroof);
  }
  return group;
}

export function buildClouds(weather) {
  const group = new THREE.Group();
  group.name = 'clouds';
  const rnd = createRandom(4242);
  const cloudMap = new THREE.TextureLoader(texManager).load(TEX_URLS.cloud);
  cloudMap.colorSpace = THREE.SRGBColorSpace;
  const textures = [cloudMap, cloudMap, cloudMap];
  const clouds = [];
  const storm = weather && weather.storm;
  const total = storm ? 46 : 42;
  for (let i = 0; i < total; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: textures[i % textures.length],
      transparent: true,
      opacity: storm ? 0.8 : 0.95,
      depthWrite: false,
      fog: true,
      color: storm ? 0x6a7482 : 0xffffff,
    });
    const sprite = new THREE.Sprite(mat);
    const angle = rnd() * Math.PI * 2;
    const radius = 520 + rnd() * 1350;
    const s = 170 + rnd() * 250;
    sprite.scale.set(s * (1.5 + rnd() * 0.6), s * (storm ? 0.55 : 0.5), 1);
    sprite.position.set(Math.cos(angle) * radius, storm ? 230 + rnd() * 260 : 260 + rnd() * 290, Math.sin(angle) * radius);
    sprite.userData.drift = 1.2 + rnd() * 1.6;
    clouds.push(sprite);
    group.add(sprite);
  }
  return { group, clouds };
}

export function buildSky(scene, weather, renderer) {
  const preset = weather || {
    name: 'day',
    skyTop: 0x1f5fd0,
    skyHorizon: 0xcfe6ff,
    sunColor: 0xfff4dc,
    sunDir: new THREE.Vector3(-0.5, 0.62, -0.5),
    fogColor: 0xcfe6ff,
    fogDensity: 0.00052,
    ambientSky: 0xbfd9ff,
    ambientGround: 0x5a6a5a,
    ambientI: 0.9,
    sunI: 3.1,
  };
  const skyFile = TEX_URLS['sky_' + ((preset.name) || 'day')] || TEX_URLS.sky_day;
  const skyTex = new THREE.TextureLoader(texManager).load(skyFile);
  skyTex.wrapS = THREE.MirroredRepeatWrapping;
  skyTex.wrapT = THREE.ClampToEdgeWrapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;

  scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
  scene.background = new THREE.Color(preset.fogColor);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(preset.skyTop) },
      uHorizon: { value: new THREE.Color(preset.skyHorizon) },
      uSun: { value: new THREE.Color(preset.sunColor) },
      uSunDir: { value: preset.sunDir.clone().normalize() },
      uStorm: { value: preset.storm ? 1 : 0 },
      uClouds: { value: skyTex },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uSun;
      uniform vec3 uSunDir;
      uniform float uStorm;
      uniform sampler2D uClouds;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y * 1.1 + 0.04, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
        // warm haze band near the horizon
        col = mix(col, mix(uHorizon, vec3(1.0, 0.92, 0.82), 0.35), pow(1.0 - h, 6.0) * 0.55 * (1.0 - uStorm * 0.6));
        float elevation = dir.y;
        if (elevation > 0.0) {
          float u = atan(dir.z, dir.x) / 6.2831853 + 0.5;
          float v = 1.0 - clamp(elevation / 0.62, 0.0, 1.0);
          vec3 skyc = texture2D(uClouds, vec2(u, v)).rgb;
          float w = smoothstep(0.015, 0.16, elevation) * (1.0 - smoothstep(0.55, 0.92, elevation)) * 0.88;
          col = mix(col, skyc, w);
        }
        float sd = max(dot(dir, normalize(uSunDir)), 0.0);
        float halo = pow(sd, 8.0) * 0.35 + pow(sd, 64.0) * 0.55 + pow(sd, 900.0) * 2.2;
        col += uSun * halo * (1.0 - uStorm * 0.85);
        float disc = smoothstep(0.99955, 0.99985, sd);
        col = mix(col, uSun, disc * (1.0 - uStorm));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5200, 40, 24), skyMat);
  sky.name = 'sky';
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(preset.ambientSky, preset.ambientGround, preset.ambientI);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(preset.sunColor, preset.sunI);
  sun.position.copy(preset.sunDir).normalize().multiplyScalar(1200);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd4ff, preset.storm ? 0.25 : 0.55);
  fill.position.set(-sun.position.x, 500, -sun.position.z);
  scene.add(fill);

  // image-based lighting for the aircraft paint and glass, baked from the sky shader itself
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const envSky = sky.clone();
    envSky.scale.setScalar(0.08);
    envScene.add(envSky);
    const envTex = pmrem.fromScene(envScene, 0.02).texture;
    scene.environment = envTex;
    pmrem.dispose();
  }
  return { sky, sun, preset, hemi };
}
