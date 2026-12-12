// 16-Bit Chiptune Web Audio Synthesizer (Zero external audio file dependencies)
export class SoundSystem {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.hapticEnabled = true;
    this._lastVibTs = 0;
    this.bgmTimer = null;
    this.bgmStep = 0;
  }

  setHaptic(flag) {
    this.hapticEnabled = !!flag;
  }

  toggleHaptic() {
    this.hapticEnabled = !this.hapticEnabled;
    if (this.hapticEnabled) this.vibrate(15, 0);
    return this.hapticEnabled;
  }

  vibrate(pattern = 12, minGapMs = 60) {
    if (!this.hapticEnabled) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastVibTs < minGapMs) return;
    this._lastVibTs = now;
    try {
      navigator.vibrate(pattern);
    } catch (_) {}
  }

  hapticTap() {
    this.vibrate(10, 55);
  }

  hapticImpact() {
    this.vibrate(22, 75);
  }

  hapticHeavy() {
    this.vibrate([24, 28, 32], 130);
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    } catch (_) {
      // Ignore audio restrictions silently
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopBgm();
    else this.startBgm();
    return this.muted;
  }

  tone(freq, dur = 0.08, type = 'square', vol = 0.09, slideTo = null, delay = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      }
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    } catch (_) {}
  }

  playSlash() {
    this.tone(420, 0.07, 'sawtooth', 0.08, 130);
  }

  playArrow() {
    this.tone(680, 0.06, 'triangle', 0.08, 320);
  }

  playHit() {
    this.tone(160, 0.06, 'square', 0.08, 70);
  }

  playPlayerHurt() {
    this.tone(150, 0.14, 'sawtooth', 0.12, 55);
    this.hapticHeavy();
  }

  playDash() {
    this.tone(280, 0.09, 'triangle', 0.08, 620);
    this.vibrate(8, 70);
  }

  playSkill() {
    this.tone(360, 0.1, 'square', 0.09, 740);
    this.tone(540, 0.14, 'triangle', 0.08, 920, 0.05);
    this.vibrate(15, 75);
  }

  playUlti() {
    [220, 330, 440, 660].forEach((f, i) => {
      this.tone(f, 0.16, 'sawtooth', 0.09, f * 1.15, i * 0.05);
    });
    this.hapticHeavy();
  }

  playGem() {
    this.tone(780, 0.045, 'square', 0.055, 1120);
  }

  playGate(positive = true) {
    if (positive) {
      this.tone(523.25, 0.08, 'square', 0.09);
      this.tone(659.25, 0.09, 'square', 0.09, null, 0.06);
      this.tone(783.99, 0.13, 'triangle', 0.1, null, 0.12);
      this.hapticTap();
    } else {
      this.tone(210, 0.12, 'sawtooth', 0.1, 110);
      this.tone(140, 0.16, 'sawtooth', 0.1, 80, 0.09);
      this.hapticImpact();
    }
  }

  playLevelUp() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.tone(n, 0.13, 'square', 0.095, null, idx * 0.075);
    });
    this.vibrate([14, 22, 22], 120);
  }

  playBossWarn() {
    this.tone(196, 0.22, 'sawtooth', 0.11, 130, 0);
    this.tone(196, 0.25, 'sawtooth', 0.11, 110, 0.26);
    this.vibrate([30, 34, 38], 160);
  }

  startBgm() {
    if (this.muted || this.bgmTimer) return;
    // Subtle dark-fantasy D-minor 16-bit bass & arpeggio pulse
    const bassSeq = [146.83, 146.83, 174.61, 146.83, 130.81, 130.81, 110.0, 130.81];
    const arpSeq = [293.66, 349.23, 440.0, 349.23, 261.63, 329.63, 392.0, 329.63];
    this.bgmTimer = window.setInterval(() => {
      if (this.muted || document.hidden) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      const i = this.bgmStep % bassSeq.length;
      this.tone(bassSeq[i], 0.18, 'triangle', 0.032);
      if (this.bgmStep % 2 === 0) {
        this.tone(arpSeq[i], 0.11, 'square', 0.018);
      }
      this.bgmStep++;
    }, 240);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
