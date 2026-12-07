// All sound is synthesized with WebAudio oscillators and filtered noise —
// no audio files, no network. A kick thump, a referee whistle, a crowd cheer
// and a short match-day tune that loops quietly under play.
const MUSIC_NOTES = [
  // A bright little harbour-town tune: [midi note, beats]
  [72, 0.5], [76, 0.5], [79, 1], [76, 0.5], [72, 0.5],
  [74, 1], [71, 1], [74, 0.5], [76, 0.5],
  [77, 1], [76, 0.5], [74, 0.5], [72, 1], [71, 1],
  [72, 2],
];
const BEAT_SECONDS = 0.32;

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function createAudio() {
  const audio = {
    context: null,
    master: null,
    musicGain: null,
    enabled: true,
    musicOn: false,
    musicTimer: null,
    noteIndex: 0,
  };

  function ensure() {
    if (audio.context) return true;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      audio.context = new Ctor();
      audio.master = audio.context.createGain();
      audio.master.gain.value = 0.5;
      audio.master.connect(audio.context.destination);
      audio.musicGain = audio.context.createGain();
      audio.musicGain.gain.value = 0.12;
      audio.musicGain.connect(audio.master);
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, duration, type, volume, when = 0, slideTo = null) {
    if (!ensure() || !audio.enabled) return;
    const ctx = audio.context;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  function noise(duration, volume, filterFreq, when = 0) {
    if (!ensure() || !audio.enabled) return;
    const ctx = audio.context;
    const t0 = ctx.currentTime + when;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    source.start(t0);
  }

  audio.kick = function kick(power = 1) {
    tone(140, 0.12, 'sine', 0.7 * power, 0, 55);
    noise(0.06, 0.25 * power, 900);
  };

  audio.bounce = function bounce() {
    tone(220, 0.07, 'sine', 0.25, 0, 110);
  };

  audio.whistle = function whistle(blasts = 1) {
    for (let i = 0; i < blasts; i += 1) {
      tone(2350, 0.28, 'square', 0.12, i * 0.36);
      tone(2480, 0.28, 'square', 0.08, i * 0.36);
    }
  };

  audio.cheer = function cheer() {
    noise(1.6, 0.5, 1200);
    noise(1.2, 0.35, 2400, 0.15);
    tone(523, 0.5, 'triangle', 0.12, 0.05);
    tone(659, 0.5, 'triangle', 0.12, 0.12);
    tone(784, 0.7, 'triangle', 0.14, 0.2);
  };

  audio.goalHorn = function goalHorn() {
    tone(392, 0.9, 'sawtooth', 0.16, 0, 392);
    tone(523, 0.9, 'sawtooth', 0.12, 0.05, 523);
  };

  audio.startMusic = function startMusic() {
    if (!ensure() || audio.musicOn) return;
    audio.musicOn = true;
    const playNote = () => {
      if (!audio.musicOn || !audio.enabled) {
        audio.musicTimer = setTimeout(playNote, 400);
        return;
      }
      const [midi, beats] = MUSIC_NOTES[audio.noteIndex];
      audio.noteIndex = (audio.noteIndex + 1) % MUSIC_NOTES.length;
      const ctx = audio.context;
      const t0 = ctx.currentTime + 0.02;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = midiToFreq(midi);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(1, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + beats * BEAT_SECONDS);
      osc.connect(gain);
      gain.connect(audio.musicGain);
      osc.start(t0);
      osc.stop(t0 + beats * BEAT_SECONDS + 0.05);
      audio.musicTimer = setTimeout(playNote, beats * BEAT_SECONDS * 1000);
    };
    playNote();
  };

  audio.stopMusic = function stopMusic() {
    audio.musicOn = false;
    if (audio.musicTimer) clearTimeout(audio.musicTimer);
  };

  audio.resume = function resume() {
    if (ensure() && audio.context.state === 'suspended') audio.context.resume();
  };

  return audio;
}
