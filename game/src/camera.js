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
    shake: 0
  };
}

export function toggleCameraMode(rig) {
  rig.mode = rig.mode === 'chase' ? 'cockpit' : 'chase';
  rig.initialized = false;
  return rig.mode;
}

export function updateCamera(rig, camera, state, dt) {
  const cp = Math.cos(state.pitch);
  const fwd = new THREE.Vector3(
    -Math.sin(state.yaw) * cp,
    Math.sin(state.pitch),
    -Math.cos(state.yaw) * cp
  );

  if (rig.mode === 'cockpit') {
    const eye = new THREE.Vector3(
      CAMERA.cockpitEye.x,
      CAMERA.cockpitEye.y,
      CAMERA.cockpitEye.z
    );
    eye.applyEuler(new THREE.Euler(state.pitch, state.yaw, state.roll, 'YXZ'));

    rig.position.copy(state.pos).add(eye);
    rig.look.copy(rig.position).add(fwd);

    camera.position.copy(rig.position);
    camera.rotation.set(state.pitch - 0.1, state.yaw, state.roll, 'YXZ');
    rig.fov = damp(rig.fov, CAMERA.fovCockpit, 6, dt);
  } else {
    const desiredPos = new THREE.Vector3()
      .copy(state.pos)
      .addScaledVector(fwd, -CAMERA.chaseDistance);
    desiredPos.y += CAMERA.chaseHeight;

    const minY = Math.max(0, state.pos.y - 30) + 1.2;
    if (desiredPos.y < minY) desiredPos.y = minY;

    const desiredLook = new THREE.Vector3()
      .copy(state.pos)
      .addScaledVector(fwd, CAMERA.chaseLookAhead);
    desiredLook.y += 1.2;

    if (!rig.initialized) {
      rig.position.copy(desiredPos);
      rig.look.copy(desiredLook);
      rig.initialized = true;
    } else {
      const lambda = CAMERA.chaseStiffness;
      rig.position.x = damp(rig.position.x, desiredPos.x, lambda, dt);
      rig.position.y = damp(rig.position.y, desiredPos.y, lambda, dt);
      rig.position.z = damp(rig.position.z, desiredPos.z, lambda, dt);
      const lookLambda = lambda * 1.4;
      rig.look.x = damp(rig.look.x, desiredLook.x, lookLambda, dt);
      rig.look.y = damp(rig.look.y, desiredLook.y, lookLambda, dt);
      rig.look.z = damp(rig.look.z, desiredLook.z, lookLambda, dt);
    }

    rig.roll = damp(rig.roll, state.roll * 0.34, 4.5, dt);
    camera.position.copy(rig.position);
    camera.up.set(Math.sin(rig.roll), Math.cos(rig.roll), 0);
    camera.lookAt(rig.look);

    rig.fov = damp(
      rig.fov,
      CAMERA.fovChase + clamp(state.speed - 40, 0, 40) * 0.12,
      3,
      dt
    );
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
