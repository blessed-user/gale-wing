import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.min.js';
import { texManager } from './loading.js';

const templates = {};
const pending = {};
const loader = new GLTFLoader(texManager);

const MODEL_FILES = ['lighthouse', 'hangar', 'tower', 'house', 'tree', 'ring'];

for (const name of MODEL_FILES) {
  loader.load(`/assets/models/${name}.glb`, (gltf) => {
    const template = gltf.scene;
    template.traverse((o) => {
      if (o.isLight || o.isCamera) o.visible = false;
      if (o.isMesh && o.material) {
        o.material.envMapIntensity = 0.85;
      }
    });
    templates[name] = template;
    const waiting = pending[name];
    if (waiting) {
      for (const anchor of waiting) {
        anchor.add(template.clone(true));
      }
      pending[name] = null;
    }
  });
}

export function modelReady(name) {
  return !!templates[name];
}

export function modelInstance(name) {
  return templates[name] ? templates[name].clone(true) : null;
}

export function modelAnchor(parent, name, x, y, z, rotY = 0, scale = 1) {
  const anchor = new THREE.Group();
  anchor.position.set(x, y, z);
  anchor.rotation.y = rotY;
  anchor.scale.setScalar(scale);
  parent.add(anchor);

  if (templates[name]) {
    anchor.add(templates[name].clone(true));
  } else {
    if (!pending[name]) pending[name] = [];
    pending[name].push(anchor);
  }

  return anchor;
}
