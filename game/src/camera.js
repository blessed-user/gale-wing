// Cameras: a springy chase view that trails the tail and banks a little with the plane, and a
// cockpit view locked to the airframe that looks over the nose and dashboard.
import * as THREE from 'three';
import { CAMERA } from './config.js';
import { clamp, damp } from './random.js';

export function createCameraRig() {
  return {
    mode: 'chase',
    position: new THREE.Vector3(0, 170, 640),
    look: new THREE.Vector3(0, 150, 600),
    roll: 0,
    fov: CAMERA.fovChase,
    initialized: false,
    shake: 0,
  };
}

export function toggleCameraMode(rig) {
  rig.mode = rig.mode === 'chase' ? 'cockpit' : 'chase';
  rig.initialized = false;
  return rig.mode;
}

const fwd = new THREE.Vector3();
const desiredPos = new THREE.Vector3();
const desiredLook = new THREE.Vector3();
const eye = new THREE.Vector3();

export function updateCamera(rig, camera, state, dt) {
  const cp = Math.cos(state.pitch);
  fwd.set(-Math.sin(state.yaw) * cp, Math.sin(state.pitch), -Math.cos(state.yaw) * cp);

  if (rig.mode === 'cockpit') {
    // pilot eye point rotated rigidly with the airframe: the horizon tilts, the panel stays put
    eye.set(CAMERA.cockpitEye.x, CAMERA.cockpitEye.y, CAMERA.cockpitEye.z);
    eye.applyEuler(new THREE.Euler(state.pitch, state.yaw, state.roll, 'YXZ'));
    rig.position.copy(state.pos).add(eye);
    rig.look.copy(rig.position).add(fwd);
    camera.position.copy(rig.position);
    camera.rotation.set(state.pitch - 0.10, state.yaw, state.roll, 'YXZ');
    rig.fov = damp(rig.fov, CAMERA.fovCockpit, 6, dt);
  } else {
    desiredPos.set(
      state.pos.x - fwd.x * CAMERA.chaseDistance,
      state.pos.y - fwd.y * CAMERA.chaseDistance + CAMERA.chaseHeight,
      state.pos.z - fwd.z * CAMERA.chaseDistance,
    );
    const ground = Math.max(0, state.pos.y - 30);
    if (desiredPos.y < ground + 1.2) desiredPos.y = ground + 1.2;
    desiredLook.set(
      state.pos.x + fwd.x * CAMERA.chaseLookAhead,
      state.pos.y + fwd.y * CAMERA.chaseLookAhead + 1.2,
      state.pos.z + fwd.z * CAMERA.chaseLookAhead,
    );
    if (!rig.initialized) {
      rig.position.copy(desiredPos);
      rig.look.copy(desiredLook);
      rig.initialized = true;
    } else {
      rig.position.x = damp(rig.position.x, desiredPos.x, CAMERA.chaseStiffness, dt);
      rig.position.y = damp(rig.position.y, desiredPos.y, CAMERA.chaseStiffness, dt);
      rig.position.z = damp(rig.position.z, desiredPos.z, CAMERA.chaseStiffness, dt);
      rig.look.x = damp(rig.look.x, desiredLook.x, CAMERA.chaseStiffness * 1.4, dt);
      rig.look.y = damp(rig.look.y, desiredLook.y, CAMERA.chaseStiffness * 1.4, dt);
      rig.look.z = damp(rig.look.z, desiredLook.z, CAMERA.chaseStiffness * 1.4, dt);
    }
    rig.roll = damp(rig.roll, state.roll * 0.34, 4.5, dt);
    camera.position.copy(rig.position);
    camera.up.set(Math.sin(rig.roll), Math.cos(rig.roll), 0);
    camera.lookAt(rig.look);
    rig.fov = damp(rig.fov, CAMERA.fovChase + clamp(state.speed - 40, 0, 40) * 0.12, 3, dt);
  }
  if (Math.abs(camera.fov - rig.fov) > 0.01) {
    camera.fov = rig.fov;
    camera.updateProjectionMatrix();
  }
  if (rig.shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * rig.shake;
    camera.position.y += (Math.random() - 0.5) * rig.shake;
    rig.shake = damp(rig.shake, 0, 5, dt);
  }
}
