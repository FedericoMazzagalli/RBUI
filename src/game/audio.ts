class RbuiAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(m: boolean) {
    this.muted = m;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext})
          .webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.08,
    delay = 0,
    detune = 0,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (detune) osc.detune.setValueAtTime(detune, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  /** Warm marimba-like click when starting or choosing a proposal */
  public playSelect() {
    this.tone(392, 0.16, 'triangle', 0.06, 0);
    this.tone(523.25, 0.22, 'sine', 0.04, 0.045);
  }

  /** Soft personal voice cadence tailored to a citizen's pitch register */
  public playCitizenVoice(baseFreq: number, mood: number) {
    const lift = mood >= 56 ? 1.12 : mood < 36 ? 0.89 : 1.0;
    this.tone(baseFreq, 0.13, 'triangle', 0.045, 0);
    this.tone(baseFreq * lift, 0.18, 'sine', 0.04, 0.075);
  }

  /** Persuasion success warm chord */
  public playPersuadeSuccess() {
    this.tone(330, 0.34, 'triangle', 0.055, 0);
    this.tone(415.3, 0.38, 'sine', 0.05, 0.06);
    this.tone(493.88, 0.45, 'sine', 0.045, 0.12);
  }

  /** Skepticism muted interval */
  public playPersuadeResist() {
    this.tone(246.94, 0.22, 'triangle', 0.05, 0);
    this.tone(220, 0.28, 'sine', 0.045, 0.08);
  }

  /** Sequential ballot cast click across the 3D Wall of Faces */
  public playBallotTick(choice: 'yes' | 'no' | 'abstain', index: number) {
    const jitter = (index % 4) * 12;
    if (choice === 'yes') {
      this.tone(440 + jitter, 0.14, 'triangle', 0.04, 0);
    } else if (choice === 'no') {
      this.tone(196 + jitter * 0.5, 0.16, 'sawtooth', 0.018, 0);
    } else {
      this.tone(311.13, 0.12, 'sine', 0.03, 0);
    }
  }

  /** Passed civic law harmonic swell */
  public playVotePassed() {
    this.tone(261.63, 0.75, 'triangle', 0.055, 0);
    this.tone(329.63, 0.75, 'sine', 0.05, 0.07);
    this.tone(392.0, 0.85, 'sine', 0.05, 0.14);
    this.tone(523.25, 1.0, 'triangle', 0.04, 0.22);
  }

  /** Failed vote or tense dilemma */
  public playVoteFailed() {
    this.tone(220, 0.55, 'triangle', 0.055, 0);
    this.tone(261.63, 0.55, 'sine', 0.035, 0.06);
    this.tone(207.65, 0.7, 'triangle', 0.05, 0.16);
  }

  /** Endings fanfare / somber cadence */
  public playEnding(tone: 'emerald' | 'amber' | 'rose' | 'slate') {
    if (tone === 'emerald') {
      this.tone(261.63, 1.2, 'triangle', 0.06, 0);
      this.tone(329.63, 1.2, 'sine', 0.055, 0.12);
      this.tone(392.0, 1.3, 'sine', 0.055, 0.24);
      this.tone(523.25, 1.6, 'triangle', 0.05, 0.36);
      this.tone(659.25, 1.8, 'sine', 0.04, 0.48);
    } else if (tone === 'amber') {
      this.tone(246.94, 0.9, 'triangle', 0.05, 0);
      this.tone(220, 0.9, 'sine', 0.045, 0.2);
      this.tone(174.61, 1.2, 'triangle', 0.05, 0.4);
    } else if (tone === 'rose') {
      this.tone(185, 0.8, 'sawtooth', 0.025, 0);
      this.tone(164.81, 0.9, 'triangle', 0.05, 0.18);
      this.tone(130.81, 1.3, 'triangle', 0.055, 0.38);
    } else {
      this.tone(220, 0.9, 'sine', 0.05, 0);
      this.tone(277.18, 0.9, 'sine', 0.045, 0.2);
      this.tone(207.65, 1.2, 'triangle', 0.045, 0.4);
    }
  }
}

export const rbuiAudio = new RbuiAudio();
