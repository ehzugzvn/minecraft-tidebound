// Every sound here is synthesised at runtime: no samples, no downloads, no
// borrowed audio. Quiet, clicky, and only built after the first click.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  class Audio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noise = null;
      this.enabled = true;
    }

    init() {
      if (this.ctx) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        this.enabled = false;
        return;
      }
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.34;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }

    resume() {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }

    tone(freq, dur, type, gain, when, slideTo) {
      if (!this.ctx) return;
      const t = (when || 0) + this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain || 0.2, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }

    burst(dur, gain, lowpass, when) {
      if (!this.ctx || !this.noise) return;
      const t = (when || 0) + this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass || 900;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gain || 0.2, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter).connect(g).connect(this.master);
      src.start(t);
      src.stop(t + dur + 0.02);
    }

    mine(blockName) {
      this.init();
      this.burst(0.16, 0.24, 780);
      this.tone(blockName === 'slate' || blockName === 'old stone' ? 128 : 190, 0.1, 'triangle', 0.1, 0, 70);
    }

    place() {
      this.init();
      this.tone(240, 0.07, 'square', 0.07, 0, 180);
      this.burst(0.06, 0.08, 1400);
    }

    pearl() {
      this.init();
      const notes = [660, 880, 1174];
      notes.forEach((n, i) => this.tone(n, 0.28, 'sine', 0.16, i * 0.075));
      this.tone(1760, 0.4, 'triangle', 0.06, 0.1);
    }

    tideWarn() {
      this.init();
      this.tone(104, 0.8, 'sawtooth', 0.055, 0, 98);
      this.tone(156, 0.8, 'sine', 0.04, 0.05);
    }

    splash() {
      this.init();
      this.burst(0.3, 0.16, 1200);
    }

    win() {
      this.init();
      [523, 659, 784, 1046, 1318].forEach((n, i) => this.tone(n, 0.5, 'triangle', 0.13, i * 0.13));
    }

    lose() {
      this.init();
      [330, 262, 196, 147].forEach((n, i) => this.tone(n, 0.6, 'sine', 0.14, i * 0.16));
      this.burst(0.7, 0.14, 420);
    }
  }

  TB.Audio = Audio;
})();
