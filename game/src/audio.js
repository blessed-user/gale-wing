import { clamp } from './random.js';

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineSubOsc = null;
  let engineFilter = null;
  let engineGain = null;
  let windGain = null;
  let windFilter = null;
  let windSource = null;
  let enabled = true;
  let hornTimer = 0;

  function ensure() {
    if (ctx) return;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtor();

      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);

      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 520;
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 58;
      engineOsc.connect(engineFilter);
      engineOsc.start();

      engineSubOsc = ctx.createOscillator();
      engineSubOsc.type = 'square';
      engineSubOsc.frequency.value = 29;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.35;
      engineSubOsc.connect(subGain);
      subGain.connect(engineFilter);
      engineSubOsc.start();

      const length = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }

      windSource = ctx.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;

      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windFilter.Q.value = 0.6;

      windGain = ctx.createGain();
      windGain.gain.value = 0;

      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSource.start();
    } catch (error) {
      ctx = null;
    }
  }

  function tone(freq, duration, type = 'sine', gain = 0.08, endFreq = null) {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(gain, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), now + duration);
    }
    osc.connect(env);
    env.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function resume() {
    ensure();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function update(state, active) {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    const speedKt = state.speed * 1.944;
    const alive = state.fuel > 0 && !state.crashed;
    const freq = 58 + state.throttle * 86 + clamp(speedKt * 0.12, 0, 30);

    engineOsc.frequency.setTargetAtTime(freq, now, 0.08);
    engineSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.08);
    engineFilter.frequency.setTargetAtTime(420 + state.throttle * 700, now, 0.1);
    engineGain.gain.setTargetAtTime(active && alive ? 0.05 + state.throttle * 0.09 : 0, now, 0.12);
    windGain.gain.setTargetAtTime(active ? clamp((speedKt - 20) / 180, 0, 0.16) : 0, now, 0.2);
    windFilter.frequency.setTargetAtTime(380 + speedKt * 4, now, 0.2);

    if (active && state.stalling && !state.onGround) {
      hornTimer -= 0.016;
      if (hornTimer < 0) {
        hornTimer = 0.42;
        tone(620, 0.22, 'square', 0.05);
      }
    }
  }

  function ring() {
    tone(880, 0.16);
    setTimeout(() => tone(1320, 0.2), 70);
  }

  function drop() {
    tone(520, 0.12, 'triangle', 0.09, 240);
  }

  function crash() {
    tone(120, 0.5, 'sawtooth', 0.22, 32);
    tone(70, 0.7, 'square', 0.16, 28);
  }

  function win() {
    tone(660, 0.14, 'sine', 0.1);
    setTimeout(() => tone(880, 0.14, 'sine', 0.1), 120);
    setTimeout(() => tone(1320, 0.3, 'sine', 0.1), 240);
  }

  function lose() {
    tone(330, 0.3, 'triangle', 0.1, 160);
  }

  function thud() {
    tone(160, 0.18, 'triangle', 0.14, 70);
  }

  function setEnabled(v) {
    enabled = v;
    if (master) master.gain.value = v ? 0.5 : 0;
  }

  return { resume, update, ring, drop, crash, win, lose, thud, setEnabled };
}
