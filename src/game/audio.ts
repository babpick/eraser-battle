import type { ImpactSoundMaterial, StrikeStyle } from './types';

/**
 * 100% procedural Web Audio API synthesizer tailored for 2000s Korean classroom nostalgia:
 * - Authentic wooden desk knocks, fingernail flick snaps, rubber thuds, tin/metal clanks
 * - Full 8-note Korean school PA Westminster break-time bell chime ("딩~동~댕~동 / 딩~동~댕~동~")
 * - Cozy nostalgic 2000s classroom music-box / xylophone / recorder background melody (toggleable)
 * - Automatic AudioContext.resume() on first pointerdown for iOS Safari & Mobile Chrome
 */
export class SoundSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private bgmEnabled = true;
  private unlocked = false;

  // Cozy 2000s classroom nostalgic BGM sequencer
  private bgmTimer: number | null = null;
  private bgmStep = 0;

  constructor() {
    const unlockHandler = () => {
      this.unlock();
    };
    window.addEventListener('pointerdown', unlockHandler, { passive: true });
    window.addEventListener('touchstart', unlockHandler, { passive: true });
    window.addEventListener('keydown', unlockHandler, { passive: true });
  }

  public unlock(): void {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;

    if (!this.ctx) {
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmEnabled ? 0.17 : 0;
      this.bgmGain.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 0.6);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;

    if (this.bgmEnabled && this.bgmTimer === null) {
      this.startBgmLoop();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.015);
    }
    if (!this.muted) {
      this.unlock();
      this.playUiClick();
    }
    return this.muted;
  }

  public toggleBgm(): boolean {
    this.bgmEnabled = !this.bgmEnabled;
    if (!this.unlocked) this.unlock();
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(this.bgmEnabled ? 0.17 : 0, this.ctx.currentTime, 0.06);
    }
    if (this.bgmEnabled && this.bgmTimer === null) {
      this.startBgmLoop();
    }
    this.playUiClick();
    return this.bgmEnabled;
  }

  private ensureReady(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted) return null;
    if (!this.unlocked) this.unlock();
    if (!this.ctx || !this.masterGain) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return { ctx: this.ctx, out: this.masterGain };
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const len = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Gentle 2000s nostalgic Korean elementary school recess melody
   * (warm glockenspiel / wooden xylophone + soft acoustic bass in C major, 108 BPM).
   */
  private startBgmLoop(): void {
    if (this.bgmTimer !== null) return;

    // 32-step (8-bar half-beat) cheerful afternoon classroom recess motif (C - G - Am - F)
    const melody: (number | null)[] = [
      523.25, null, 659.25, 587.33, 523.25, null, 392.0, null, // C5 E5 D5 C5 G4
      440.0, null, 523.25, 493.88, 392.0, null, null, null,     // A4 C5 B4 G4
      659.25, null, 783.99, 659.25, 587.33, null, 523.25, null, // E5 G5 E5 D5 C5
      440.0, 523.25, 587.33, null, 523.25, null, null, null,    // A4 C5 D5 C5
    ];

    const bass: (number | null)[] = [
      130.81, null, null, null, 196.0, null, null, null, // C3 / G3
      174.61, null, null, null, 196.0, null, null, null, // F3 / G3
      220.0, null, null, null, 196.0, null, null, null,  // A3 / G3
      174.61, null, 196.0, null, 130.81, null, null, null, // F3 G3 C3
    ];

    const stepMs = 275; // ~109 BPM eighth-note groove
    this.bgmTimer = window.setInterval(() => {
      if (this.muted || !this.bgmEnabled || !this.ctx || !this.bgmGain) return;
      if (this.ctx.state !== 'running') return;

      const idx = this.bgmStep % melody.length;
      this.bgmStep++;

      const t = this.ctx.currentTime + 0.01;
      const mFreq = melody[idx];
      const bFreq = bass[idx];

      // Classroom glockenspiel / xylophone chime note
      if (mFreq) {
        const osc = this.ctx.createOscillator();
        const over = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        over.type = 'triangle';
        osc.frequency.setValueAtTime(mFreq, t);
        over.frequency.setValueAtTime(mFreq * 2, t);

        const overGain = this.ctx.createGain();
        overGain.gain.value = 0.14;

        gain.gain.setValueAtTime(0.0005, t);
        gain.gain.linearRampToValueAtTime(0.24, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);

        osc.connect(gain);
        over.connect(overGain);
        overGain.connect(gain);
        gain.connect(this.bgmGain);

        osc.start(t);
        over.start(t);
        osc.stop(t + 0.45);
        over.stop(t + 0.45);
      }

      // Soft warm marimba / acoustic bass pluck
      if (bFreq) {
        const bOsc = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bOsc.type = 'triangle';
        bOsc.frequency.setValueAtTime(bFreq, t);

        bGain.gain.setValueAtTime(0.0005, t);
        bGain.gain.linearRampToValueAtTime(0.22, t + 0.018);
        bGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);

        bOsc.connect(bGain);
        bGain.connect(this.bgmGain);
        bOsc.start(t);
        bOsc.stop(t + 0.58);
      }
    }, stepMs);
  }

  /** Crisp wooden chalk click */
  public playUiClick(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(820, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.032);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  /**
   * Authentic 2000s classroom fingernail flick ("딱! / 탁!") with hollow desk drawer resonance
   * + subtle metallic scrape if using 불법 개조 지우개!
   */
  public playFlick(style: StrikeStyle, power: number, isModded = false): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;
    const vol = 0.28 + power * 0.44;

    // 1. Sharp fingernail-on-eraser snap transient ("딱!")
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(style === 'spin' ? 2650 : 1950, t);
      filter.Q.setValueAtTime(2.1, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol * 0.95, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(t);
      src.stop(t + 0.055);
    }

    // 2. Hollow wooden desk + steel under-drawer resonance
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(style === 'push' ? 235 : 310, t);
    bodyOsc.frequency.exponentialRampToValueAtTime(86, t + 0.085);
    bodyGain.gain.setValueAtTime(vol * 0.78, t);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(out);
    bodyOsc.start(t);
    bodyOsc.stop(t + 0.095);

    // 3. 불법 개조 지우개 stapler-pin ice glide shimmer ("쓰으윽~")
    if (isModded && this.noiseBuffer) {
      const glideSrc = ctx.createBufferSource();
      glideSrc.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(3400, t + 0.02);
      hp.frequency.exponentialRampToValueAtTime(1800, t + 0.34);
      hp.Q.setValueAtTime(3.2, t);
      const gg = ctx.createGain();
      gg.gain.setValueAtTime(0.001, t);
      gg.gain.linearRampToValueAtTime(vol * 0.22, t + 0.04);
      gg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      glideSrc.connect(hp);
      hp.connect(gg);
      gg.connect(out);
      glideSrc.start(t + 0.015);
      glideSrc.stop(t + 0.38);
    }

    // 4. Style flavor cues (retro Korean arcade vibe!)
    if (style === 'jump') {
      const hopOsc = ctx.createOscillator();
      const hopGain = ctx.createGain();
      hopOsc.type = 'sine';
      hopOsc.frequency.setValueAtTime(250, t + 0.01);
      hopOsc.frequency.exponentialRampToValueAtTime(620 + power * 180, t + 0.14);
      hopGain.gain.setValueAtTime(vol * 0.34, t + 0.01);
      hopGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      hopOsc.connect(hopGain);
      hopGain.connect(out);
      hopOsc.start(t + 0.01);
      hopOsc.stop(t + 0.17);
    } else if (style === 'spin') {
      const whipOsc = ctx.createOscillator();
      const whipGain = ctx.createGain();
      whipOsc.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1700, t);
      whipOsc.frequency.setValueAtTime(440, t);
      whipOsc.frequency.exponentialRampToValueAtTime(1260, t + 0.11);
      whipGain.gain.setValueAtTime(vol * 0.2, t);
      whipGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      whipOsc.connect(lp);
      lp.connect(whipGain);
      whipGain.connect(out);
      whipOsc.start(t);
      whipOsc.stop(t + 0.13);
    }
  }

  /** Unified dispatcher for material-specific classroom collision sounds */
  public playImpact(material: ImpactSoundMaterial, intensity: number): void {
    if (material === 'eraser') this.playRubberHit(intensity);
    else if (material === 'metal') this.playMetalClank(intensity);
    else if (material === 'plastic') this.playPlasticClack(intensity);
    else if (material === 'wood_prop') this.playWoodPropTap(intensity);
    else this.playWoodHit(intensity);
  }

  /** Hollow wooden school desk thud */
  public playWoodHit(intensity: number): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;
    const amp = Math.max(0.04, Math.min(0.62, intensity * 0.58));

    [175, 395].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * (0.94 + Math.random() * 0.12), t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.095);
      gain.gain.setValueAtTime(amp * (idx === 0 ? 0.88 : 0.4), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (idx === 0 ? 0.11 : 0.07));
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.12);
    });

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(840, t);
      bp.Q.setValueAtTime(1.5, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(amp * 0.36, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      src.start(t);
      src.stop(t + 0.038);
    }
  }

  /** Crisp wooden pencil knock ("톡!") */
  public playWoodPropTap(intensity: number): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;
    const amp = Math.max(0.05, Math.min(0.55, intensity * 0.5));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640 + Math.random() * 90, t);
    osc.frequency.exponentialRampToValueAtTime(290, t + 0.048);
    gain.gain.setValueAtTime(amp * 0.72, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  /** Soft rubber-on-rubber collision ("퍽!/튁!") */
  public playRubberHit(intensity: number): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;
    const amp = Math.max(0.06, Math.min(0.72, intensity * 0.72));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(170 + intensity * 68, t);
    osc.frequency.exponentialRampToValueAtTime(65, t + 0.095);
    gain.gain.setValueAtTime(amp, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.105);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.115);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(amp * 0.48, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(out);
      src.start(t);
      src.stop(t + 0.05);
    }
  }

  /** Hollow plastic clack (모나니 볼펜, 30cm 자, 딱풀) */
  public playPlasticClack(intensity: number): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;
    const amp = Math.max(0.05, Math.min(0.52, intensity * 0.48));

    [1020, 1740].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * (0.95 + Math.random() * 0.1), t);
      gain.gain.setValueAtTime(amp * (idx === 0 ? 0.65 : 0.35), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.052);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.058);
    });
  }

  /** Iconic 2000s metallic clank (15cm 쇠자, 연필깎이 칼날 — "깡! 땡그랑!") */
  public playMetalClank(intensity: number): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;
    const amp = Math.max(0.06, Math.min(0.56, intensity * 0.52));

    // Inharmonic steel-ruler ringing partials
    const partials = [
      { freq: 1320, w: 0.55, dur: 0.19 },
      { freq: 2480, w: 0.38, dur: 0.15 },
      { freq: 3890, w: 0.24, dur: 0.11 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq * (0.97 + Math.random() * 0.06), t);
      gain.gain.setValueAtTime(amp * p.w, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + p.dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + p.dur + 0.02);
    }
  }

  /** Ring-out falling whistle + distant wooden classroom floor double-bounce */
  public playFall(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.44);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.48);

    // Distant wooden classroom floor double-clatter ("툭-톡!")
    [0.42, 0.54].forEach((offset, idx) => {
      const thump = ctx.createOscillator();
      const tg = ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(idx === 0 ? 128 : 152, t + offset);
      thump.frequency.exponentialRampToValueAtTime(48, t + offset + 0.12);
      tg.gain.setValueAtTime(0.001, t);
      tg.gain.setValueAtTime(idx === 0 ? 0.28 : 0.15, t + offset);
      tg.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.14);
      thump.connect(tg);
      tg.connect(out);
      thump.start(t + offset);
      thump.stop(t + offset + 0.15);
    });
  }

  /** Tense rising wooden metronome tick during 1.5s 올라타기 countdown */
  public playStackTick(progress01: number): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 540 + Math.min(1, progress01) * 520;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, t + 0.055);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  /**
   * Authentic full 8-note Korean school PA break-time bell chime!
   * Includes tiny PA speaker mic click + warm Westminster 8-note melody:
   * 딩(E5) - 동(C5) - 댕(D5) - 동(G4)  /  딩(G4) - 동(D5) - 댕(E5) - 동(C5)~
   */
  public playSchoolBell(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;

    // Warm classroom PA speaker bandpass filter
    const paFilter = ctx.createBiquadFilter();
    paFilter.type = 'peaking';
    paFilter.frequency.value = 1400;
    paFilter.Q.value = 0.9;
    paFilter.gain.value = 2.5;
    paFilter.connect(out);

    // Subtle school intercom mic "띠릭" click right before bell
    if (this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.08, ctx.currentTime);
      cg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.02);
      click.connect(cg);
      cg.connect(paFilter);
      click.start(ctx.currentTime);
      click.stop(ctx.currentTime + 0.025);
    }

    const start = ctx.currentTime + 0.07;
    const melody = [
      // Bar 1: 딩~ 동~ 댕~ 동~
      { freq: 659.25, offset: 0.0, dur: 0.72 },  // E5
      { freq: 523.25, offset: 0.38, dur: 0.72 }, // C5
      { freq: 587.33, offset: 0.76, dur: 0.72 }, // D5
      { freq: 392.0, offset: 1.14, dur: 0.95 },  // G4
      // Bar 2: 딩~ 동~ 댕~ 동~~~
      { freq: 392.0, offset: 1.72, dur: 0.72 },  // G4
      { freq: 587.33, offset: 2.1, dur: 0.72 },  // D5
      { freq: 659.25, offset: 2.48, dur: 0.72 }, // E5
      { freq: 523.25, offset: 2.86, dur: 1.45 }, // C5
    ];

    for (const note of melody) {
      const t = start + note.offset;
      const partials = [
        { mult: 1.0, amp: 0.25, decay: note.dur },
        { mult: 2.0, amp: 0.13, decay: note.dur * 0.65 },
        { mult: 3.01, amp: 0.055, decay: note.dur * 0.4 },
        { mult: 4.18, amp: 0.025, decay: note.dur * 0.24 },
      ];

      for (const p of partials) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note.freq * p.mult, t);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(p.amp, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + p.decay);

        osc.connect(gain);
        gain.connect(paFilter);
        osc.start(t);
        osc.stop(t + p.decay + 0.04);
      }
    }
  }

  /** Match found retro arcade/school intercom ping */
  public playMatchFound(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const start = ctx.currentTime;
    [523.25, 659.25, 1046.5].forEach((freq, idx) => {
      const t = start + idx * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /** Retro 2000s arcade Rock-Paper-Scissors reveal fanfare */
  public playRpsResult(outcome: 'win' | 'lose' | 'draw'): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const start = ctx.currentTime;

    const notes =
      outcome === 'win'
        ? [523.25, 659.25, 783.99, 1046.5]
        : outcome === 'draw'
        ? [493.88, 493.88]
        : [440, 392.0, 329.63];

    notes.forEach((freq, idx) => {
      const t = start + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = outcome === 'lose' ? 'sawtooth' : 'square';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;

      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(outcome === 'lose' ? 0.11 : 0.14, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** Cute pop for online reaction emotes */
  public playEmotePop(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(500, t);
    osc.frequency.exponentialRampToValueAtTime(920, t + 0.075);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.09);
  }
}
