import {openingScore} from "./opening-score";

const STORAGE_KEY = "axiom-sound";
const PENTATONIC_D_MINOR = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46, 783.99, 880.0];

export class MysterySound {
  private ctx?: AudioContext;
  private master?: GainNode;
  private fxBus?: GainNode;
  private delayIn?: DelayNode;
  private ambientGain?: GainNode;
  private ambientStarted = false;
  private _muted: boolean;
  private ambientLevel = 0.65;
  private sfxLevel = 0.85;
  private lastAdjustAt = 0;
  private lastHoverAt = 0;
  private lastGlobeHoverAt = 0;
  private disposed = false;

  constructor() {
    let stored: string | null = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch { /* ignore */ }
    this._muted = stored === "muted";
  }

  get muted() {
    return this._muted;
  }

  opening(reduced:boolean){
    if(this._muted || !this.sfxLevel || this.disposed)return;
    this.unlock();
    if(this.ctx && this.fxBus)return openingScore(this.ctx,this.fxBus,reduced);
  }

  setVolumes(ambient: number, sfx: number) {
    this.ambientLevel = Math.max(0, Math.min(1, ambient));
    this.sfxLevel = Math.max(0, Math.min(1, sfx));
    if (this.ctx && this.ambientGain) {
      const now = this.ctx.currentTime;
      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setTargetAtTime(Math.max(0.0001, 0.085 * this.ambientLevel), now, 0.08);
    }
    if (this.ctx && this.fxBus) {
      const now = this.ctx.currentTime;
      this.fxBus.gain.cancelScheduledValues(now);
      this.fxBus.gain.setTargetAtTime(Math.max(0.0001, this.sfxLevel), now, 0.05);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this._muted);
    return this._muted;
  }

  setMuted(muted: boolean) {
    this._muted = muted;
    try { localStorage.setItem(STORAGE_KEY, muted ? "muted" : "on"); } catch { /* ignore */ }
    if (!this.ctx || !this.master) {
      if (!muted) this.unlock();
      return;
    }
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(muted ? 0.0001 : 0.85, now, 0.08);
    if (!muted && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    if (!muted && !this.ambientStarted) this.startAmbient();
  }

  unlock() {
    if (this.disposed) return;
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    try {
      if (!this.ctx) {
        const ctx = new AudioCtor();
        const master = ctx.createGain();
        master.gain.value = this._muted ? 0.0001 : 0.85;
        master.connect(ctx.destination);

        // Subtle atmospheric stereo-like feedback delay for mysterious spatial depth
        const fxBus = ctx.createGain();
        fxBus.gain.value = Math.max(0.0001, this.sfxLevel);
        fxBus.connect(master);

        const delay = ctx.createDelay(1.2);
        delay.delayTime.value = 0.34;
        const feedback = ctx.createGain();
        feedback.gain.value = 0.34;
        const damp = ctx.createBiquadFilter();
        damp.type = "lowpass";
        damp.frequency.value = 1650;
        const wet = ctx.createGain();
        wet.gain.value = 0.28;

        fxBus.connect(delay);
        delay.connect(damp);
        damp.connect(feedback);
        feedback.connect(delay);
        damp.connect(wet);
        wet.connect(master);

        this.ctx = ctx;
        this.master = master;
        this.fxBus = fxBus;
        this.delayIn = delay;
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      if (!this._muted && !this.ambientStarted) {
        this.startAmbient();
      }
    } catch {
      /* AudioContext unavailable or blocked; remain silent. */
    }
  }

  private startAmbient() {
    if (!this.ctx || !this.master || this.ambientStarted) return;
    this.ambientStarted = true;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 260;
    filter.Q.value = 1.8;

    // Slow LFO breathing the mystery drone filter
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = "sine";
    lfo.frequency.value = 0.075;
    lfoGain.gain.value = 115;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const amb = ctx.createGain();
    amb.gain.setValueAtTime(0.0001, now);
    amb.gain.linearRampToValueAtTime(Math.max(0.0001, 0.085 * this.ambientLevel), now + 2.2);
    filter.connect(amb);
    amb.connect(this.master);
    this.ambientGain = amb;

    // Warm dark D-minor observatory drone (D2, A2, subtle D3 harmonic)
    const freqs = [
      { f: 73.42, type: "sine" as OscillatorType, g: 0.55 },
      { f: 73.78, type: "triangle" as OscillatorType, g: 0.16 },
      { f: 110.0, type: "sine" as OscillatorType, g: 0.28 },
      { f: 293.66, type: "sine" as OscillatorType, g: 0.06 },
    ];
    for (const voice of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = voice.type;
      osc.frequency.value = voice.f;
      gain.gain.value = voice.g;
      osc.connect(gain);
      gain.connect(filter);
      osc.start(now);
    }
    lfo.start(now);
  }

  private tone(freq: number, startOffset: number, duration: number, peak: number, type: OscillatorType = "sine", glideTo?: number) {
    if (this._muted || this.disposed) return;
    this.unlock();
    if (!this.ctx || !this.fxBus || this.ctx.state === "suspended") return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + duration);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.04, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(this.fxBus);
    osc.start(t0);
    osc.stop(t0 + duration + 0.04);
  }

  consoleOpen() {
    this.tone(587.33, 0, 0.28, 0.045, "sine");
    this.tone(880.0, 0.055, 0.42, 0.036, "triangle");
  }

  consoleClose() {
    this.tone(783.99, 0, 0.22, 0.032, "sine", 587.33);
  }

  submit() {
    this.tone(146.83, 0, 0.65, 0.085, "sine", 110.0);
    this.tone(440.0, 0.04, 0.55, 0.04, "triangle");
    this.tone(659.25, 0.11, 0.68, 0.03, "sine");
  }

  reveal() {
    // Mysterious D-minor-9th crystalline chord swell
    this.tone(146.83, 0, 1.2, 0.07, "sine");
    this.tone(293.66, 0.03, 1.05, 0.042, "triangle");
    this.tone(349.23, 0.09, 1.0, 0.036, "sine");
    this.tone(440.0, 0.15, 0.95, 0.035, "sine");
    this.tone(659.25, 0.22, 1.15, 0.028, "sine");
  }

  adjust(normalized = 0.5) {
    const now = performance.now();
    if (now - this.lastAdjustAt < 65) return;
    this.lastAdjustAt = now;
    const clamped = Math.max(0, Math.min(1, normalized));
    const idx = Math.min(PENTATONIC_D_MINOR.length - 1, Math.floor(clamped * PENTATONIC_D_MINOR.length));
    this.tone(PENTATONIC_D_MINOR[idx], 0, 0.14, 0.028, "sine");
  }

  step(forward = true) {
    if (forward) {
      this.tone(440.0, 0, 0.24, 0.036, "sine");
      this.tone(587.33, 0.045, 0.36, 0.032, "triangle");
    } else {
      this.tone(587.33, 0, 0.22, 0.032, "sine");
      this.tone(440.0, 0.045, 0.32, 0.028, "triangle");
    }
  }

  hoverTerm() {
    const now = performance.now();
    if (now - this.lastHoverAt < 95) return;
    this.lastHoverAt = now;
    this.tone(880.0, 0, 0.14, 0.018, "sine", 1046.5);
  }

  replay() {
    this.tone(293.66, 0, 0.28, 0.036, "sine");
    this.tone(349.23, 0.05, 0.32, 0.032, "triangle");
    this.tone(440.0, 0.1, 0.38, 0.03, "sine");
    this.tone(587.33, 0.16, 0.48, 0.026, "sine");
  }

  attach() {
    this.tone(349.23, 0, 0.22, 0.038, "triangle");
    this.tone(523.25, 0.06, 0.34, 0.034, "sine");
  }

  globeReturn() {
    // Deep resonant arrival back to the AXIOM globe
    this.tone(110.0, 0, 1.15, 0.075, "sine", 73.42);
    this.tone(293.66, 0.05, 0.85, 0.04, "sine");
    this.tone(440.0, 0.12, 0.9, 0.032, "triangle");
    this.tone(587.33, 0.19, 1.0, 0.025, "sine", 523.25);
  }

  globePulse() {
    // Tactile harmonic pulse when clicking or orbiting the AXIOM globe
    this.tone(146.83, 0, 0.52, 0.06, "sine", 220.0);
    this.tone(587.33, 0.03, 0.45, 0.034, "triangle", 659.25);
  }

  globeHover() {
    const now = performance.now();
    if (now - this.lastGlobeHoverAt < 240) return;
    this.lastGlobeHoverAt = now;
    this.tone(659.25, 0, 0.18, 0.016, "sine", 783.99);
  }

  themeShift() {
    this.tone(392.0, 0, 0.26, 0.036, "sine");
    this.tone(523.25, 0.05, 0.34, 0.032, "triangle");
    this.tone(783.99, 0.11, 0.45, 0.028, "sine");
  }

  settingsOpen() {
    this.tone(440.0, 0, 0.22, 0.032, "sine", 587.33);
    this.tone(659.25, 0.04, 0.28, 0.026, "triangle");
  }

  settingsClose() {
    this.tone(587.33, 0, 0.2, 0.028, "sine", 440.0);
  }

  commandOk() {
    this.tone(523.25, 0, 0.18, 0.032, "sine");
    this.tone(659.25, 0.04, 0.24, 0.028, "triangle");
  }

  interrupt() {
    this.tone(220.0, 0, 0.34, 0.055, "sine", 110.0);
  }

  error() {
    this.tone(155.56, 0, 0.3, 0.055, "triangle", 130.81);
  }

  dispose() {
    this.disposed = true;
    this.ambientGain?.disconnect();
    this.delayIn?.disconnect();
    this.fxBus?.disconnect();
    this.master?.disconnect();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = undefined;
    }
  }
}
