// Synthetic meow helpers shared by the engine tests and calibration scripts.
// --- deterministic RNG so results are repeatable ---
let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// --- simple meow synthesizer (harmonic stack + formant + vibrato + envelope) ---
const TYPES = {
  chirp:  { dur: 0.45, f0: [480, 690], formant: 1450, lfo: [6, 8] },
  demand: { dur: 1.45, f0: [370, 255], formant: 920,  lfo: [4, 6] },
  plea:   { dur: 1.05, f0: [530, 830], formant: 1850, lfo: [7, 12] },
  trill:  { dur: 0.85, f0: [500, 480], formant: 1320, lfo: [26, 42] }
};
function synth(type, jitter, sr) {
  sr = sr || 16000;
  const T = TYPES[type], j = jitter ? (1 + 0.05 * gauss()) : 1, dj = jitter ? (1 + 0.08 * gauss()) : 1;
  const dur = T.dur * dj, n = Math.round(dur * sr), out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, u = t / dur;
    const f = (T.f0[0] + (T.f0[1] - T.f0[0]) * u) * j + T.lfo[1] * Math.sin(2 * Math.PI * T.lfo[0] * t);
    ph += 2 * Math.PI * f / sr;
    let s = 0;
    for (let h = 1; h <= 8; h++) { const hf = f * h; const g = Math.exp(-0.5 * ((hf - T.formant) / 500) ** 2) + 0.15 / h; s += g * Math.sin(h * ph); }
    const env = Math.min(1, t / 0.06) * Math.min(1, (dur - t) / 0.12);
    out[i] = 0.12 * s * env;
  }
  return out;
}
function withSilence(sig, noiseAmp, sr) {
  sr = sr || 16000;
  const pad = Math.round(0.5 * sr), out = new Float32Array(sig.length + 2 * pad);
  for (let i = 0; i < out.length; i++) out[i] = noiseAmp * gauss();
  for (let i = 0; i < sig.length; i++) out[pad + i] += sig[i];
  return out;
}
module.exports = { TYPES, synth, withSilence, gauss, rnd };
