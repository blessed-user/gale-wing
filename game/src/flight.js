import * as THREE from 'three';
import { FLIGHT, WORLD } from './config.js';
import { clamp, damp, wrapAngle } from './random.js';
import { runwayInset } from './terrain.js';

export function createFlightState(spawn = {}) {
  return {
    pos: new THREE.Vector3(spawn.x ?? 0, spawn.y ?? 150, spawn.z ?? 620),
    yaw: spawn.yaw ?? 0,
    pitch: spawn.pitch ?? 0.02,
    roll: spawn.roll ?? 0,
    speed: spawn.speed ?? FLIGHT.cruiseSpeed,
    throttle: spawn.throttle ?? 0.62,
    fuel: spawn.fuel ?? 100,
    hull: spawn.hull ?? FLIGHT.maxHull,
    vs: 0,
    verticalSpeed: 0,
    onGround: false,
    crashed: false,
    landed: false,
    stalling: false,
    gearDown: true,
    propAngle: 0,
    gearAngle: 1,
    liftoffAt: 0,
    lastEvent: null,
    time: 0
  };
}

export function forwardVector(state, out = new THREE.Vector3()) {
  const cp = Math.cos(state.pitch);
  out.set(-Math.sin(state.yaw) * cp, Math.sin(state.pitch), -Math.cos(state.yaw) * cp);
  return out;
}

export function headingDegrees(state) {
  const deg = (-state.yaw * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function groundHeight(state, probe) {
  const g = probe(state.pos.x, state.pos.z);
  return g > 0 ? g : 0;
}

export function applyFlightTransform(object, state) {
  object.position.copy(state.pos);
  object.rotation.set(state.pitch, state.yaw, state.roll, 'YXZ');
}

export function stepFlight(state, controls, dt, probe) {
  state.time += dt;
  state.lastEvent = null;

  if (state.crashed) {
    state.speed = damp(state.speed, 0, 2.5, dt);
    return null;
  }

  state.throttle = clamp(state.throttle + controls.throttle * FLIGHT.throttleRate * dt, 0, 1);
  const engineAlive = state.fuel > 0;

  state.roll = clamp(state.roll + controls.roll * FLIGHT.rollRate * dt, -1.05, 1.05);
  if (Math.abs(controls.roll) < 0.05) {
    state.roll = damp(state.roll, 0, 1.7, dt);
  }

  state.pitch = clamp(state.pitch + controls.pitch * FLIGHT.pitchRate * dt, -0.6, 0.6);
  if (Math.abs(controls.pitch) < 0.05) {
    state.pitch = damp(state.pitch, 0, 0.55, dt);
  }

  const bankTurn =
    -Math.sin(state.roll) *
    FLIGHT.yawFromBank *
    clamp(state.speed / FLIGHT.cruiseSpeed, 0.35, 1.25);
  state.yaw = wrapAngle(state.yaw + (bankTurn + controls.yaw * 0.45) * dt);

  const thrust = engineAlive
    ? state.throttle *
      FLIGHT.thrustAccel *
      (0.45 + 0.55 * clamp(state.speed / FLIGHT.cruiseSpeed, 0, 1.2))
    : 0;
  const drag = FLIGHT.drag * state.speed * state.speed * (1 + Math.abs(state.roll) * 0.22);
  const climbCost = FLIGHT.gravity * Math.sin(state.pitch);
  state.speed = Math.max(FLIGHT.minSpeed, state.speed + (thrust - drag - climbCost) * dt);

  state.stalling = !state.onGround && state.speed < FLIGHT.stallSpeed;
  if (state.stalling) {
    state.pitch = damp(state.pitch, -0.34, 1.8, dt);
    state.roll += Math.sin(state.time * 9) * 0.5 * dt;
  }

  if (!state.onGround) {
    state.fuel = clamp(
      state.fuel -
        (FLIGHT.fuelBurnIdle + (FLIGHT.fuelBurnFull - FLIGHT.fuelBurnIdle) * state.throttle) * dt,
      0,
      100
    );
  }

  const cp = Math.cos(state.pitch);
  const vx = -Math.sin(state.yaw) * cp * state.speed;
  const vz = -Math.cos(state.yaw) * cp * state.speed;
  const vy = Math.sin(state.pitch) * state.speed;
  state.pos.x += vx * dt;
  state.pos.z += vz * dt;
  state.pos.y += vy * dt;
  state.vs = vy;
  state.verticalSpeed = vy;

  state.propAngle += (engineAlive ? 8 + state.throttle * 46 : 0) * dt;
  state.gearAngle = damp(state.gearAngle, state.gearDown ? 1 : 0, 6, dt);

  const ground = groundHeight(state, probe);
  const inset = runwayInset(state.pos.x, state.pos.z);

  if (state.onGround) {
    state.pos.y = ground + FLIGHT.groundClearance;
    state.pitch = damp(state.pitch, 0, 8, dt);
    state.roll = damp(state.roll, 0, 8, dt);

    if (engineAlive && state.throttle > 0.2) {
      state.speed = Math.min(state.speed + state.throttle * 9 * dt, 52);
    } else {
      state.speed = damp(state.speed, 0, 0.55, dt);
    }

    if (state.speed > FLIGHT.landingRollSpeed && engineAlive && state.throttle > 0.45) {
      state.onGround = false;
      state.lastEvent = 'takeoff';
      return 'takeoff';
    }

    if (state.speed < 0.4) state.speed = 0;
    return null;
  }

  if (state.pos.y <= ground + FLIGHT.groundClearance) {
    const softEnough =
      state.vs > -FLIGHT.landingSinkRate && Math.abs(state.roll) < 0.3 && inset > -0.02;

    if (softEnough) {
      state.onGround = true;
      state.landed = true;
      state.pos.y = ground + FLIGHT.groundClearance;

      if (state.vs < -3.4) {
        state.hull = clamp(state.hull - FLIGHT.touchdownDamage, 0, 100);
      }

      if (state.hull <= 0) {
        state.crashed = true;
        state.lastEvent = 'crashed';
        return 'crashed';
      }

      state.lastEvent = state.vs < -3.4 ? 'touchdown' : 'landed';
      return state.lastEvent;
    }

    state.hull = 0;
    state.crashed = true;
    state.lastEvent = 'crashed';
    return 'crashed';
  }

  return null;
}
