import { clamp } from './random.js';

export function createInput(target, hudCanvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, inside: false, moved: 0, wheel: 0, clicked: false };
  let lastX = null;
  let lastY = null;

  const preventCodes = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space'
  ]);

  function onKeyDown(event) {
    if (preventCodes.has(event.code)) {
      event.preventDefault();
    }
    if (!keys.has(event.code)) {
      pressed.add(event.code);
    }
    keys.add(event.code);
    mouse.moved = 0;
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onMouseMove(event) {
    const rect = hudCanvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    mouse.x = clamp(((event.clientX - rect.left) / w) * 2 - 1, -1, 1);
    mouse.y = clamp(((event.clientY - rect.top) / h) * 2 - 1, -1, 1);
    mouse.inside = true;
    if (lastX !== null) {
      mouse.moved += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY);
    }
    lastX = event.clientX;
    lastY = event.clientY;
  }

  function onMouseDown() {
    mouse.clicked = true;
  }

  function onWheel(event) {
    event.preventDefault();
    mouse.wheel += Math.sign(event.deltaY);
  }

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
    readAxes() {
      const kThrottle = (keys.has('KeyW') || keys.has('ShiftLeft') ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ControlLeft') ? 1 : 0);
      const kPitch = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
      const kRoll = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
      const kYaw = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0);

      let mRoll = 0;
      let mPitch = 0;
      if (mouse.inside && mouse.moved > 0) {
        const dz = 0.16;
        if (Math.abs(mouse.x) > dz) {
          mRoll = clamp(
            -(mouse.x - Math.sign(mouse.x) * dz) * 2.4,
            -1,
            1
          );
        }
        if (Math.abs(mouse.y) > dz) {
          mPitch = clamp(
            -(mouse.y - Math.sign(mouse.y) * dz) * 2.2,
            -1,
            1
          );
        }
      }

      return {
        throttle: clamp(kThrottle + mouse.wheel * 0.12, -1, 1),
        pitch: clamp(kPitch + mPitch, -1, 1),
        roll: clamp(kRoll + mRoll, -1, 1),
        yaw: clamp(kYaw, -1, 1),
        drop: pressed.has('Space')
      };
    }
  };
}
