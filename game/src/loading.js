import * as THREE from 'three';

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
