// DAWN TENDER — audio: every sound is synthesized with WebAudio, no sound
// files, no network. The context starts on the first user gesture; every
// sound also has a visual twin, so muting loses nothing. M toggles mute.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;
  let hum = null;
  let humGain = null;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  /** Call from any user gesture: unlocks the context. */
  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  function tone(frequency, seconds, type, volume, slideTo) {
    if (!ensure() || muted || context.state !== 'running') return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, context.currentTime);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, context.currentTime + seconds);
    gain.gain.setValueAtTime(volume, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + seconds);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start();
    oscillator.stop(context.currentTime + seconds);
  }

  /** The thrust hum follows the throttle: call every frame with 0 or 1. */
  function setThrust(on) {
    if (!ensure() || muted) {
      if (humGain) humGain.gain.value = 0;
      return;
    }
    if (context.state !== 'running') return;
    if (!hum) {
      hum = context.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.value = 52;
      humGain = context.createGain();
      humGain.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      hum.connect(filter);
      filter.connect(humGain);
      humGain.connect(master);
      hum.start();
    }
    humGain.gain.setTargetAtTime(on ? 0.05 : 0, context.currentTime, 0.08);
  }

  return {
    unlock,
    setThrust,
    scan() {
      tone(880, 0.18, 'sine', 0.2, 1320);
    },
    dockTick() {
      tone(520, 0.08, 'square', 0.08);
    },
    beacon() {
      tone(392, 0.9, 'sine', 0.22);
      tone(523.25, 0.9, 'sine', 0.18);
      tone(659.25, 1.1, 'sine', 0.16);
    },
    hit() {
      tone(140, 0.25, 'triangle', 0.3, 60);
    },
    salvage() {
      tone(660, 0.12, 'sine', 0.18);
      tone(990, 0.2, 'sine', 0.15);
    },
    burst() {
      tone(300, 0.3, 'sine', 0.18, 900);
    },
    win() {
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        setTimeout(() => tone(frequency, 0.6, 'sine', 0.2), index * 140);
      });
    },
    lose() {
      tone(220, 1.2, 'sine', 0.2, 55);
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
