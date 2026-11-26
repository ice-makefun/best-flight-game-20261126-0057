// Skylark Courier — synthesised sound. No audio files: the engine hum is
// two oscillators through a low-pass filter, the wind is filtered noise, and
// the ring, landing and crash cues are short oscillator blips. Everything is
// created lazily on the first user gesture, so the page never needs autoplay
// permission, and every call is guarded so a browser without audio still
// plays the game.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  // Start the audio graph. Called once, from the first key press or click.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.ctx = new AudioContext();

      // Engine: a sawtooth plus a sub octave, quiet, through a low-pass.
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 68;
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 34;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.6;
      this.engineOsc.connect(filter);
      this.engineOsc2.connect(subGain);
      subGain.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      this.engineOsc2.start();

      // Wind: a looped noise buffer through a band-pass, gain by airspeed.
      const length = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 700;
      this.windFilter.Q.value = 0.6;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      noise.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.ctx.destination);
      noise.start();
    } catch {
      this.ctx = null;
    }
  }

  // Called every frame while flying: engine pitch follows throttle, wind
  // follows airspeed. Silent on the title screen.
  update(throttle, speed, flying) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const engineLevel = flying ? 0.05 + throttle * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(engineLevel, t, 0.1);
    if (this.engineOsc) this.engineOsc.frequency.setTargetAtTime(58 + throttle * 62 + speed * 0.35, t, 0.1);
    if (this.engineOsc2) this.engineOsc2.frequency.setTargetAtTime(29 + throttle * 31 + speed * 0.18, t, 0.1);
    if (this.windGain) this.windGain.gain.setTargetAtTime(flying ? Math.min(0.09, speed * 0.0011) : 0, t, 0.15);
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(muted ? 0 : 0.06, t, 0.05);
    if (this.windGain) this.windGain.gain.setTargetAtTime(0, t, 0.05);
  }

  // A short blip at a frequency, for UI and objective cues.
  blip(freq, duration = 0.12, type = 'sine', level = 0.12) {
    if (!this.ctx || this.muted) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(level, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch {
      // Sound is garnish; never let it break the game.
    }
  }

  ringChime() {
    this.blip(880, 0.14, 'sine', 0.14);
    setTimeout(() => this.blip(1318, 0.2, 'sine', 0.12), 90);
  }

  dropThud() {
    this.blip(220, 0.18, 'triangle', 0.16);
  }

  landingChime() {
    [523, 659, 784].forEach((f, i) => setTimeout(() => this.blip(f, 0.25, 'sine', 0.13), i * 110));
  }

  crashThud() {
    this.blip(70, 0.5, 'sawtooth', 0.2);
  }
}
