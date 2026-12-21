// Synthesized Web Audio API sound effects (no external files needed)
const SoundFX = (() => {
  let ctx = null;
  let enabled = true;

  function getCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = 'sine', volume = 0.14, delay = 0) {
    const c = getCtx();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, c.currentTime + delay);
    gain.gain.setValueAtTime(volume, c.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(c.currentTime + delay);
    osc.stop(c.currentTime + delay + duration);
  }

  return {
    toggle() {
      enabled = !enabled;
      return enabled;
    },
    isEnabled() {
      return enabled;
    },
    click() {
      tone(520, 0.06, 'triangle', 0.1);
    },
    beep() {
      tone(880, 0.12, 'sine', 0.14);
    },
    success() {
      tone(523.25, 0.12, 'sine', 0.14, 0);
      tone(659.25, 0.12, 'sine', 0.14, 0.11);
      tone(783.99, 0.22, 'sine', 0.16, 0.22);
    },
    fail() {
      tone(240, 0.18, 'sawtooth', 0.13, 0);
      tone(175, 0.28, 'sawtooth', 0.13, 0.16);
    },
    crash() {
      tone(120, 0.25, 'sawtooth', 0.2, 0);
      tone(75, 0.3, 'square', 0.16, 0.05);
    },
    gear() {
      tone(340, 0.05, 'square', 0.07);
    }
  };
})();
