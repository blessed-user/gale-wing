// Keyboard and mouse input. Keys drive the yoke (arrows pitch and bank, Q/E rudder, W/S throttle,
// G gear, SPACE drop, C camera, P pause, ENTER confirm); moving the mouse within the window also
// steers the yoke and the wheel trims the throttle, so the game plays one-handed on a mouse alone.
import { clamp } from './random.js';

export function createInput(target, hudCanvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, inside: false, moved: 0, wheel: 0, clicked: false };
  let lastX = null;
  let lastY = null;

  const onKeyDown = (event) => {
    const code = event.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) event.preventDefault();
    if (!keys.has(code)) pressed.add(code);
    keys.add(code);
    mouse.moved = 0;
  };
  const onKeyUp = (event) => keys.delete(event.code);
  const onMouseMove = (event) => {
    const rect = hudCanvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    mouse.inside = true;
    if (lastX !== null) mouse.moved += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY);
    lastX = event.clientX;
    lastY = event.clientY;
  };
  const onMouseDown = () => {
    mouse.clicked = true;
  };
  const onWheel = (event) => {
    event.preventDefault();
    mouse.wheel += Math.sign(event.deltaY);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('wheel', onWheel, { passive: false });

  return {
    mouse,
    isDown(code) {
      return keys.has(code);
    },
    wasPressed(code) {
      return pressed.has(code);
    },
    endFrame() {
      pressed.clear();
      mouse.wheel = 0;
      mouse.moved = Math.max(0, mouse.moved - 3);
    },
    /** Read the axes for this frame. Inactivity resets mouse steering to centre. */
    readAxes() {
      const kThrottle = (keys.has('KeyW') || keys.has('ShiftLeft') ? 1 : 0) - (keys.has('KeyS') || keys.has('ControlLeft') ? 1 : 0);
      const kPitch = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyI') ? 0 : 0);
      const kRoll = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
      const kYaw = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0);
      let mRoll = 0;
      let mPitch = 0;
      if (mouse.inside && mouse.moved > 0) {
        const dz = 0.16;
        mRoll = Math.abs(mouse.x) > dz ? clamp(-(mouse.x - Math.sign(mouse.x) * dz) * 2.4, -1, 1) : 0;
        mPitch = Math.abs(mouse.y) > dz ? clamp(-(mouse.y - Math.sign(mouse.y) * dz) * 2.2, -1, 1) : 0;
      }
      return {
        throttle: clamp(kThrottle + mouse.wheel * 0.12, -1, 1),
        pitch: clamp(kPitch + mPitch, -1, 1),
        roll: clamp(kRoll + mRoll, -1, 1),
        yaw: clamp(kYaw, -1, 1),
        drop: pressed.has('Space'),
      };
    },
  };
}
