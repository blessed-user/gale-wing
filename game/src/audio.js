// Procedural Web Audio: engine drone that follows throttle and airspeed, wind rush, ring chimes,
// stall horn beeps and a crash thump. Nothing is loaded from disk or network; all sounds are
// synthesised. The context starts on the first key press or click (browser autoplay policy).
import { clamp } from './random.js';

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let windGain = null;
  let windFilter = null;
  let hornTimer = 0;
  let enabled = true;

  function ensure() {
    if (ctx) return true;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);

      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 520;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 70;
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 35;
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.35;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(osc2Gain);
      osc2Gain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();

      // wind: looped noise buffer through a band-pass
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0.0;
      noise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      noise.start();
      return true;
    } catch (err) {
      ctx = null;
      return false;
    }
  }

  function resume() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function update(state, active) {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    const speedKt = state.speed * 1.944;
    const alive = state.fuel > 0 && !state.crashed;
    const freq = 58 + state.throttle * 86 + clamp(speedKt * 0.12, 0, 30);
    engineOsc.frequency.setTargetAtTime(freq, now, 0.08);
    engineOsc2.frequency.setTargetAtTime(freq * 0.5, now, 0.08);
    engineFilter.frequency.setTargetAtTime(420 + state.throttle * 700, now, 0.1);
    engineGain.gain.setTargetAtTime(active && alive ? 0.05 + state.throttle * 0.09 : 0, now, 0.12);
    windGain.gain.setTargetAtTime(active ? clamp((speedKt - 20) / 180, 0, 0.16) : 0, now, 0.2);
    windFilter.frequency.setTargetAtTime(380 + speedKt * 4, now, 0.2);
    if (active && state.stalling && !state.onGround) {
      hornTimer -= 0.016;
      if (hornTimer <= 0) {
        hornTimer = 0.42;
        tone(620, 0.22, 'square', 0.05);
      }
    }
  }

  function tone(freq, duration, type = 'sine', gain = 0.08, endFreq = null) {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), now + duration);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  function ring() {
    tone(880, 0.16, 'sine', 0.09);
    setTimeout(() => tone(1320, 0.2, 'sine', 0.08), 70);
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

  return {
    resume,
    update,
    ring,
    drop,
    crash,
    win,
    lose,
    thud,
    setEnabled(v) {
      enabled = v;
      if (master) master.gain.value = v ? 0.5 : 0;
    },
  };
}
