// Lumina Drift — synthesized audio (WebAudio). No external files, no licences.
// AudioContext is created lazily on first user gesture (browser autoplay rule).
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.padNodes = null;
  }

  /** Must be called from a user gesture at least once. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    this.startPad();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  now() { return this.ctx ? this.ctx.currentTime : 0; }

  tone({ freq = 440, freqEnd = null, type = 'sine', dur = 0.15, vol = 0.25, delay = 0, attack = 0.005 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.now() + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.2, vol = 0.2, delay = 0, freq = 1200 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.now() + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt); filt.connect(g); g.connect(this.master);
    src.start(t0);
  }

  jump() { this.tone({ freq: 320, freqEnd: 640, type: 'square', dur: 0.14, vol: 0.12 }); }
  land() { this.noise({ dur: 0.08, vol: 0.12, freq: 500 }); }
  shard(n) {
    const base = 660 * Math.pow(1.122, n % 5);
    this.tone({ freq: base, type: 'sine', dur: 0.22, vol: 0.22 });
    this.tone({ freq: base * 1.5, type: 'sine', dur: 0.3, vol: 0.14, delay: 0.05 });
  }
  phase() {
    this.tone({ freq: 240, freqEnd: 980, type: 'sawtooth', dur: 0.22, vol: 0.08 });
    this.tone({ freq: 980, freqEnd: 240, type: 'sine', dur: 0.22, vol: 0.1, delay: 0.02 });
  }
  death() {
    this.tone({ freq: 320, freqEnd: 70, type: 'sawtooth', dur: 0.45, vol: 0.16 });
    this.noise({ dur: 0.3, vol: 0.14, freq: 800 });
  }
  checkpoint() {
    this.tone({ freq: 523, type: 'sine', dur: 0.18, vol: 0.18 });
    this.tone({ freq: 784, type: 'sine', dur: 0.26, vol: 0.18, delay: 0.09 });
  }
  goal() {
    [523, 659, 784, 1047].forEach((f, i) =>
      this.tone({ freq: f, type: 'triangle', dur: 0.35, vol: 0.2, delay: i * 0.09 }));
  }
  click() { this.tone({ freq: 700, type: 'sine', dur: 0.06, vol: 0.12 }); }
  spring() { this.tone({ freq: 180, freqEnd: 900, type: 'square', dur: 0.18, vol: 0.12 }); }

  /** Slow ambient pad: two detuned sines + a slow LFO on a lowpass. */
  startPad() {
    if (!this.ctx || this.padNodes) return;
    const g = this.ctx.createGain();
    g.gain.value = 0.05;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 420; filt.Q.value = 0.6;
    const o1 = this.ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 110;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 164.81;
    const o3 = this.ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 220.0;
    const g3 = this.ctx.createGain(); g3.gain.value = 0.35;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 160;
    lfo.connect(lfoGain); lfoGain.connect(filt.frequency);
    o1.connect(filt); o2.connect(filt); o3.connect(g3); g3.connect(filt);
    filt.connect(g); g.connect(this.master);
    o1.start(); o2.start(); o3.start(); lfo.start();
    this.padNodes = { g, filt, oscs: [o1, o2, o3, lfo] };
  }

  /** Shift the pad's root note per world (Dawn / Dusk / Midnight). */
  setWorld(worldIndex) {
    if (!this.padNodes) return;
    const roots = [110, 98, 87.31];
    const root = roots[Math.min(worldIndex, 2)];
    const [o1, o2, o3] = this.padNodes.oscs;
    const t = this.now();
    o1.frequency.linearRampToValueAtTime(root, t + 1.2);
    o2.frequency.linearRampToValueAtTime(root * 1.5, t + 1.2);
    o3.frequency.linearRampToValueAtTime(root * 2, t + 1.2);
  }
}
