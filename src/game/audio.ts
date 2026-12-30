/**
 * Procedural Web Audio synthesizer for Timberline Plow.
 * Zero external MP3 dependencies — produces playful engine purr, snow crunch,
 * drift whoosh, combo chimes, cash register bell, horn, snowman boop,
 * garage wrench ratchet, and victory glockenspiel fanfare.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private snowFilter: BiquadFilterNode | null = null;
  private snowGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.72;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Continuous soft diesel truck purr (two detuned warm oscillators)
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 185;
      engineFilter.Q.value = 2.2;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 54;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 27.5;

      osc1.connect(engineFilter);
      osc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();
      this.engineOsc = osc1;
      this.engineSubOsc = osc2;
      this.engineGain = engineGain;

      // Shared white noise buffer for snow crunch & drift slide
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      // Snow scrape loop
      const snowSrc = ctx.createBufferSource();
      snowSrc.buffer = noiseBuffer;
      snowSrc.loop = true;
      const snowFilter = ctx.createBiquadFilter();
      snowFilter.type = 'bandpass';
      snowFilter.frequency.value = 950;
      snowFilter.Q.value = 1.2;
      const snowGain = ctx.createGain();
      snowGain.gain.value = 0;
      snowSrc.connect(snowFilter);
      snowFilter.connect(snowGain);
      snowGain.connect(master);
      snowSrc.start();
      this.snowFilter = snowFilter;
      this.snowGain = snowGain;

      // Drift hiss/whoosh loop
      const driftSrc = ctx.createBufferSource();
      driftSrc.buffer = noiseBuffer;
      driftSrc.loop = true;
      const driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1600;
      driftFilter.Q.value = 2.0;
      const driftGain = ctx.createGain();
      driftGain.gain.value = 0;
      driftSrc.connect(driftFilter);
      driftFilter.connect(driftGain);
      driftGain.connect(master);
      driftSrc.start();
      this.driftFilter = driftFilter;
      this.driftGain = driftGain;

      this.unlocked = true;
    } catch {
      // Audio unavailable in restricted sandbox
    }
  }

  updateContinuous(speedNorm: number, plowIntensity: number, driftIntensity: number, active: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineGain || !this.snowGain || !this.driftGain) {
      return;
    }
    const t = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.snowGain.gain.setTargetAtTime(0, t, 0.06);
      this.driftGain.gain.setTargetAtTime(0, t, 0.06);
      return;
    }

    const freq = 48 + speedNorm * 68;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
    this.engineSubOsc.frequency.setTargetAtTime(freq * 0.505, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.055 + speedNorm * 0.05, t, 0.08);

    const snowVol = Math.min(0.16, plowIntensity * 0.14);
    this.snowGain.gain.setTargetAtTime(snowVol, t, 0.05);
    this.snowFilter?.frequency.setTargetAtTime(750 + speedNorm * 950, t, 0.06);

    const driftVol = Math.min(0.14, driftIntensity * 0.13);
    this.driftGain.gain.setTargetAtTime(driftVol, t, 0.04);
    this.driftFilter?.frequency.setTargetAtTime(1250 + driftIntensity * 1100, t, 0.05);
  }

  playHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [349.23, 440]; // Playful warm F4-A4 twin air horn
    for (const freq of notes) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.02, t + 0.06);
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.03);
      gain.gain.setValueAtTime(0.085, t + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    }
  }

  playComboStep(multiplier: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const scale = [523.25, 587.33, 659.25, 783.99, 987.77]; // C5 D5 E5 G5 B5
    const freq = scale[Math.min(scale.length - 1, Math.max(0, multiplier - 1))];
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.015, t + 0.09);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  playCashBank(big = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const freqs = big ? [783.99, 1046.5, 1318.5] : [659.25, 987.77];
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + i * 0.055);
      gain.gain.setValueAtTime(0.001, t + i * 0.055);
      gain.gain.linearRampToValueAtTime(0.14, t + i * 0.055 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.38);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.4);
    });
  }

  playSnowmanKnock(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    // Playful soft thump + rising pop!
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.09);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.2);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.2, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  playBump(strength = 0.6): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(Math.min(0.22, 0.12 + strength * 0.12), t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  playTurboExit(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(300, t);
    filter.frequency.exponentialRampToValueAtTime(1400, t + 0.18);
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.22);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.08, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  playWrenchUpgrade(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    // Playful mechanical ratchet clicks + bright ding
    for (let i = 0; i < 3; i++) {
      const click = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      click.type = 'square';
      click.frequency.setValueAtTime(340 + i * 90, t + i * 0.055);
      g.gain.setValueAtTime(0.05, t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.035);
      click.connect(g);
      g.connect(this.masterGain);
      click.start(t + i * 0.055);
      click.stop(t + i * 0.055 + 0.04);
    }
    const bell = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(1046.5, t + 0.17);
    bg.gain.setValueAtTime(0.001, t + 0.17);
    bg.gain.linearRampToValueAtTime(0.14, t + 0.19);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    bell.connect(bg);
    bg.connect(this.masterGain);
    bell.start(t + 0.17);
    bell.stop(t + 0.58);
  }

  playVictoryFanfare(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      const start = t + idx * 0.095;
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.16, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.52);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.56);
    });
  }

  playShiftFail(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [392, 349.23, 293.66];
    notes.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      const start = t + idx * 0.14;
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.12, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
