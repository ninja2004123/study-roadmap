// Soft tones synthesized with Web Audio, so there are no sound files.

let audio = null;
let enabled = readPreference();

function readPreference() {
  try { return localStorage.getItem("sfx") !== "off"; } catch { return true; }
}

function tone(freq, duration = 0.12, volume = 0.04, when = 0, slideTo = null) {
  if (!enabled) return;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  if (!audio) audio = new Context();
  if (audio.state !== "running") audio.resume().catch(() => {});   // iOS also uses "interrupted"

  const start = audio.currentTime + when;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

const chord = (notes, duration, gap) => notes.forEach((f, i) => tone(f, duration, 0.04, i * gap));

export const sfx = {
  select: () => tone(660, 0.09, 0.03),
  tick: () => { tone(988, 0.12, 0.04); tone(1319, 0.16, 0.03, 0.05); },
  untick: () => tone(520, 0.14, 0.03, 0, 390),
  done: () => chord([523, 659, 784, 1046], 0.22, 0.08),
  undone: () => tone(392, 0.2, 0.025, 0, 300),
  stage: () => chord([659, 784, 988, 1319], 0.3, 0.1),
  all: () => chord([523, 659, 784, 1046, 1319, 1568], 0.35, 0.12),
  error: () => tone(240, 0.2, 0.03, 0, 180),
};

export const isSoundOn = () => enabled;

export function setSound(on) {
  enabled = on;
  try { localStorage.setItem("sfx", on ? "on" : "off"); } catch { /* private mode */ }
  if (on) sfx.select();
}
