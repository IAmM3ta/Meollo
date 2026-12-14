// Node unit tests for js/meollo-engine.js (run: node test/engine.test.js from repo root)
const assert = require("assert");
const path = require("path");
const E = require(path.join(__dirname, "..", "js", "meollo-engine.js"));
let Meyda;
try { Meyda = require("meyda"); } catch (e) { Meyda = require(process.env.MEYDA_PATH); }

const { TYPES, synth, withSilence, gauss } = require("./synth");

function detectOne(stream, sr) {
  const evs = [];
  const det = new E.EndpointDetector({ sampleRate: 16000, onEvent: e => evs.push(e) });
  if (sr && sr !== 16000) { const rs = new E.StreamResampler(sr, 16000); for (let i = 0; i < stream.length; i += 2048) det.push(rs.process(stream.subarray(i, i + 2048))); }
  else for (let i = 0; i < stream.length; i += 1024) det.push(stream.subarray(i, i + 1024));
  return evs;
}
const featuresOf = ev => E.extractEventFeatures(ev.samples, ev, Meyda);
let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log("  ok  -", name); } catch (e) { fail++; console.log("  FAIL-", name, "\n       ", e.message); } }

console.log("meollo-engine tests");

check("resampler 48k->16k keeps a 440 Hz tone and length", () => {
  const sr = 48000, x = new Float32Array(sr).map((_, i) => Math.sin(2 * Math.PI * 440 * i / sr));
  const rs = new E.StreamResampler(sr, 16000); let n = 0, chunks = [];
  for (let i = 0; i < x.length; i += 128) { const y = rs.process(x.subarray(i, i + 128)); n += y.length; chunks.push(y); }
  assert(Math.abs(n - 16000) <= 2, "length " + n);
  const y = new Float32Array(n); let o = 0; chunks.forEach(c => { y.set(c, o); o += c.length; });
  const p = E.framePitch(y.subarray(4000, 4400)); assert(Math.abs(p - 440) < 15, "pitch " + p);
});

check("detector finds exactly one event per meow, with pre-roll, quiet and loud", () => {
  for (const amp of [0.15, 1, 4]) {
    const sig = synth("demand", false).map(v => v * amp);
    const evs = detectOne(withSilence(sig, 0.002));
    assert.strictEqual(evs.length, 1, "amp " + amp + " events " + evs.length);
    assert(evs[0].preRollSamples >= 3000, "pre-roll " + evs[0].preRollSamples);
    assert(Math.abs(evs[0].durationSec - 1.45) < 0.35, "dur " + evs[0].durationSec);
  }
});

check("detector ignores steady background noise and short clicks", () => {
  const noise = new Float32Array(16000 * 3).map(() => 0.01 * gauss());
  assert.strictEqual(detectOne(noise).length, 0, "noise triggered");
  const click = withSilence(new Float32Array(400).map(() => 0.5 * gauss()), 0.002);
  assert.strictEqual(detectOne(click).length, 0, "click triggered");
});

check("detector works through the 48 kHz resampler path", () => {
  const sig48 = synth("plea", false, 48000);
  assert.strictEqual(detectOne(withSilence(sig48, 0.002, 48000), 48000).length, 1);
});

check("embedding has fixed length, finite values, and is loudness invariant", () => {
  const sig = synth("plea", false);
  const a = featuresOf(detectOne(withSilence(sig, 0.001))[0]);
  const b = featuresOf(detectOne(withSilence(sig.map(v => v * 5), 0.005))[0]);
  assert.strictEqual(a.embedding.length, E.EMBED_DIM);
  assert(a.embedding.every(Number.isFinite), "non-finite");
  const norm = E.fitNormalizer([a.embedding, b.embedding]);
  const sim = E.cosine(E.normalize(a.embedding, norm), E.normalize(b.embedding, norm));
  assert(sim > 0.9, "same meow at 5x volume, cosine " + sim.toFixed(3));
});

// Build a library: 3 jittered examples of each type; then classify 5 new ones of each.
const meta = { chirp: "attention", demand: "hungry", plea: "outside", trill: "litter" };
const lib = [];
for (const type of Object.keys(TYPES)) for (let r = 0; r < 3; r++) {
  const ev = detectOne(withSilence(synth(type, true), 0.002))[0];
  lib.push({ intentKey: meta[type], intentLabel: meta[type], emoji: "", embedding: featuresOf(ev).embedding });
}
const noonish = new Date(2026, 0, 1, 13, 0);
let correct = 0, total = 0, unknownOnMeows = 0; const sims = [];
for (const type of Object.keys(TYPES)) for (let r = 0; r < 5; r++) {
  const ev = detectOne(withSilence(synth(type, true), 0.002))[0];
  const res = E.classify(featuresOf(ev).embedding, lib, { date: noonish });
  total++; if (res.best.intentKey === meta[type]) correct++; if (res.unknown) unknownOnMeows++; sims.push(res.bestSim);
}
check("kNN classifies new synthetic meows (" + correct + "/" + total + ")", () => assert(correct / total >= 0.9, correct + "/" + total));
check("known meows are not rejected as Unknown (" + unknownOnMeows + " rejected; min sim " + Math.min(...sims).toFixed(2) + ")", () => assert(unknownOnMeows <= 1));

// Non-meow sounds should be rejected as Unknown
const others = {
  "white noise burst": () => new Float32Array(12000).map(() => 0.2 * gauss()),
  "1 kHz beep": () => new Float32Array(9600).map((_, i) => 0.3 * Math.sin(2 * Math.PI * 1000 * i / 16000)),
  "low hum 180 Hz": () => new Float32Array(16000).map((_, i) => 0.3 * Math.sin(2 * Math.PI * 180 * i / 16000) * Math.min(1, i / 800)),
  "door knock (3 thuds)": () => { const x = new Float32Array(12000); for (const s of [0, 4000, 8000]) for (let i = 0; i < 1500; i++) x[s + i] = 0.6 * gauss() * Math.exp(-i / 250); return x; }
};
const otherSims = [];
for (const name in others) {
  const evs = detectOne(withSilence(others[name](), 0.002));
  if (!evs.length) { console.log("       (" + name + ": not even detected as an event, fine)"); continue; }
  const res = E.classify(featuresOf(evs[0]).embedding, lib, { date: noonish });
  otherSims.push(name + "=" + res.bestSim.toFixed(2));
  check("rejects " + name + " as Unknown (best sim " + res.bestSim.toFixed(2) + ")", () => assert(res.unknown));
}

check("time prior: small Hungry boost at 7:30, none at 13:00, none for other intents", () => {
  assert(Math.abs(E.timePrior("hungry", new Date(2026, 0, 1, 7, 30)) - 1.12) < 1e-6);
  assert(E.timePrior("hungry", new Date(2026, 0, 1, 13, 0)) < 1.01);
  assert.strictEqual(E.timePrior("outside", new Date(2026, 0, 1, 7, 30)), 1);
});

check("prototype (Mahalanobis) kicks in at 5+ examples and keeps accuracy", () => {
  const big = lib.slice();
  for (let r = 0; r < 3; r++) { const ev = detectOne(withSilence(synth("demand", true), 0.002))[0]; big.push({ intentKey: "hungry", intentLabel: "hungry", emoji: "", embedding: featuresOf(ev).embedding }); }
  const ev = detectOne(withSilence(synth("demand", true), 0.002))[0];
  const res = E.classify(featuresOf(ev).embedding, big, { date: noonish });
  assert.strictEqual(res.best.intentKey, "hungry");
  assert(res.ranked[0].protoSim != null, "protoSim not computed");
});

check("legacy matcher still ranks old 5-number samples", () => {
  const old = [
    { intentKey: "hungry", intentLabel: "Hungry", emoji: "", features: { pitch: 315, slope: -65, duration: 1.42, centroid: 940, roughness: 1.2 } },
    { intentKey: "outside", intentLabel: "Out", emoji: "", features: { pitch: 725, slope: 185, duration: 1.02, centroid: 1790, roughness: 1.8 } }
  ];
  const r = E.classifyLegacy({ pitch: 320, slope: -60, duration: 1.4, centroid: 950, roughness: 1.3 }, old);
  assert.strictEqual(r[0].intentKey, "hungry");
});

check("repeat suppression window is 10 s", () => {
  assert(E.isRepeat({ intentKey: "hungry", time: 0 }, "hungry", 9000));
  assert(!E.isRepeat({ intentKey: "hungry", time: 0 }, "hungry", 10500));
  assert(!E.isRepeat({ intentKey: "hungry", time: 0 }, "outside", 1000));
});

check("WAV encode/decode round trip", () => {
  const x = synth("chirp", false); const y = E.decodeWav16(E.encodeWav16(x, 16000));
  assert.strictEqual(y.sampleRate, 16000); assert.strictEqual(y.samples.length, x.length);
  assert(Math.abs(y.samples[1000] - x[1000]) < 1e-3);
});

console.log("\nmeow best-sims: " + sims.map(s => s.toFixed(2)).join(" "));
console.log("non-meow best-sims: " + otherSims.join(", "));
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
