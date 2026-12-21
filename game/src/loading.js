import * as THREE from 'three';

export const texManager = new THREE.LoadingManager();

let active = 0;
const waiting = [];

const origItemStart = texManager.itemStart.bind(texManager);
const origItemEnd = texManager.itemEnd.bind(texManager);

texManager.itemStart = (url) => {
  active += 1;
  origItemStart(url);
};

texManager.itemEnd = (url) => {
  origItemEnd(url);
  active = Math.max(0, active - 1);
  settle();
};

function settle() {
  setTimeout(() => {
    setTimeout(() => {
      if (active === 0) {
        const pending = waiting.splice(0, waiting.length);
        for (const resolve of pending) {
          resolve();
        }
      }
    }, 120);
  }, 120);
}

export function whenTexturesReady() {
  return new Promise((resolve) => {
    waiting.push(resolve);
    settle();
  });
}
