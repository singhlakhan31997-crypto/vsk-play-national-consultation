/**
 * Synthesized Web Audio Arcade Sound Engine (zero external files or paid APIs).
 */
class SoundEngine {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.tone(587, 0.09, 'triangle', 0.06);
    return this.enabled;
  }

  ensureCtx() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, dur = 0.1, type = 'sine', gainVal = 0.05, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(gainVal, t0);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      /* Audio blocked until gesture */
    }
  }

  playCountdown(step) {
    if (step > 0) this.tone(440 + (3 - step) * 80, 0.12, 'triangle', 0.07);
    else {
      this.tone(523.25, 0.12, 'triangle', 0.08, 0);
      this.tone(659.25, 0.12, 'triangle', 0.08, 0.07);
      this.tone(783.99, 0.22, 'triangle', 0.09, 0.14);
    }
  }

  playTick(urgent = false) {
    this.tone(urgent ? 880 : 620, 0.045, 'square', urgent ? 0.035 : 0.02);
  }

  playLock() {
    this.tone(523.25, 0.07, 'triangle', 0.06, 0);
    this.tone(783.99, 0.14, 'triangle', 0.07, 0.06);
  }

  playReveal() {
    this.tone(523.25, 0.1, 'sine', 0.06, 0);
    this.tone(659.25, 0.1, 'sine', 0.06, 0.08);
    this.tone(783.99, 0.14, 'sine', 0.07, 0.16);
    this.tone(1046.5, 0.24, 'triangle', 0.07, 0.24);
  }

  playSticker() {
    this.tone(660, 0.06, 'sine', 0.04, 0);
    this.tone(880, 0.08, 'sine', 0.04, 0.05);
  }

  playVictory() {
    [523, 659, 784, 1046].forEach((f, idx) => this.tone(f, 0.18, 'triangle', 0.08, idx * 0.09));
  }
}

export const sfx = new SoundEngine();
