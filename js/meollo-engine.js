/**
 * ============================================================================
 * MEOLLO ENGINE  (js/meollo-engine.js)
 * ----------------------------------------------------------------------------
 * The pure-JavaScript "brain" of Meollo: no DOM, no Web Audio, no storage.
 * Everything here works on plain Float32Array samples, so the same code runs in
 * the browser (window.MeolloEngine) and in Node unit tests (require()).
 *
 *   1. StreamResampler   - turns the device rate (44.1/48 kHz) into 16 kHz.
 *   2. EndpointDetector  - adaptive noise floor + hysteresis + 200 ms pre-roll,
 *                          cuts the live stream into individual "meow events".
 *   3. extractEventFeatures - MFCC(13) + deltas + delta-deltas, spectral
 *                          centroid, RMS and spectral flatness per 25 ms frame
 *                          (10 ms hop), aggregated into one fixed-length
 *                          embedding (mean, spread, start/middle/end thirds)
 *                          plus cheap pitch / length / contour features.
 *   4. fitNormalizer / normalize - z-normalization with shrinkage toward a
 *                          baked-in prior, so it behaves with only 1-2 examples.
 *   5. classify          - cosine k-nearest-neighbours (k = 3, distance
 *                          weighted), an optional per-class prototype check
 *                          (diagonal Mahalanobis) once a meaning has 5+
 *                          examples, an "Unknown meow" rejection threshold,
 *                          and a small, documented time-of-day prior.
 *   6. classifyLegacy    - the original 5-number matcher, kept so meows taught
 *                          before this upgrade (no audio saved) still count.
 *   7. encodeWav16 / decodeWav16 - tiny WAV helpers for stored clips.
 *
 * Feature extraction needs Meyda (https://meyda.js.org), passed in as an
 * argument so this file has no hard dependency on how Meyda was loaded.
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MeolloEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------
  /** Bump when the embedding layout changes. Stored with every example so old
   *  embeddings are never compared against new ones; raw clips let the app
   *  recompute them. Version 1 = the original 5-number features. */
  const FEATURE_VERSION = 2;
  const SR = 16000;          // analysis sample rate (Hz)
  const FRAME = 400;         // 25 ms analysis window at 16 kHz
  const HOP = 160;           // 10 ms hop at 16 kHz
  const FFT = 512;           // next power of two (Meyda needs one); frame is zero-padded
  const N_MFCC = 13;
  const N_BASE = N_MFCC + 3; // per-frame: 13 MFCC + centroid + flatness + log-RMS
  const N_FRAME = N_BASE + 2 * N_MFCC; // + 13 deltas + 13 delta-deltas = 42
  const MEYDA_GAIN = 300;
  const MFCC_SCALE = 50;     // divides raw MFCCs to roughly unit scale; see "Level normalization" in extractEventFeatures()

  // Layout of the embedding (see aggregate()):
  //   [0..41]    mean of the 42 per-frame values (level terms removed, see below)
  //   [42..83]   standard deviation of the 42 values (square root of variance)
  //   [84..131]  mean of the 16 base values in the first / middle / last third
  //   [132..134] pitch (kHz), pitch slope end-minus-start (kHz), duration (s)
  const EMBED_DIM = N_FRAME * 2 + N_BASE * 3 + 3;

  // ---------------------------------------------------------------------------
  // 1. Streaming linear-interpolation resampler
  //    The Web Audio graph already low-passes at 4 kHz, so simple linear
  //    interpolation down to 16 kHz (Nyquist 8 kHz) does not alias audibly.
  // ---------------------------------------------------------------------------
  class StreamResampler {
    constructor(inRate, outRate) {
      this.ratio = inRate / (outRate || SR); // input samples per output sample
      this.t = 0;      // read position relative to the start of the next chunk
      this.prev = 0;   // last sample of the previous chunk (index -1)
    }
    process(x) {
      if (this.ratio === 1) return Float32Array.from(x);
      const n = x.length;
      const out = new Float32Array(Math.ceil((n - this.t) / this.ratio) + 2);
      let k = 0, t = this.t;
      while (t <= n - 1) {
        const i = Math.floor(t), f = t - i;
        const a = i < 0 ? this.prev : x[i];
        const b = i + 1 < n ? x[i + 1] : a;
        out[k++] = a + (b - a) * f;
        t += this.ratio;
      }
      this.t = t - n;
      this.prev = n ? x[n - 1] : this.prev;
      return out.subarray(0, k);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Endpoint detector
  //    Works on 10 ms hops of the (band-passed) 16 kHz stream.
  //    * Noise floor: an exponential moving average of hop RMS that updates
  //      ONLY while no event is in progress, so the meow itself never raises it.
  //    * Onset: RMS above floor x (baseDb + offsetDb). The UI sensitivity slider
  //      sets offsetDb, so the slider is an offset on the adaptive threshold.
  //    * Hysteresis: the event ends only after RMS stays offDb below the onset
  //      threshold for hangoverMs, so a meow with a dip is not cut in two.
  //    * Pre-roll: a ring buffer keeps the last preRollMs of audio so the soft
  //      start of a chirp or trill is included in the clip.
  //    * Events shorter than minMs are dropped; longer than maxMs are cut.
  // ---------------------------------------------------------------------------
  class EndpointDetector {
    constructor(opts) {
      const o = Object.assign({
        sampleRate: SR, hopMs: 10, preRollMs: 200, minMs: 200, maxMs: 3000,
        hangoverMs: 160, baseDb: 9, offsetDb: 0, offDb: 4, floorAlpha: 0.03,
        floorMin: 2e-4, absMinOn: 0.0025, warmupMs: 250,
        onEvent: null, onState: null
      }, opts || {});
      Object.assign(this, o);
      this.hop = Math.round(this.sampleRate * this.hopMs / 1000);
      this.ringLen = Math.round(this.sampleRate * this.preRollMs / 1000);
      this.ring = new Float32Array(this.ringLen);
      this.ringPos = 0; this.ringFill = 0;
      this.pend = new Float32Array(this.hop); this.pendN = 0;
      this.floor = 0; this.hops = 0;
      this.active = false; this.chunks = []; this.eventHops = 0; this.quietHops = 0;
      this.preRoll = 0; this.peak = 0; this.lastRms = 0; this.sumRms = 0;
      this.suppressed = false; // set by the app while its own speaker output plays
    }
    /** Current onset threshold (linear RMS). */
    onThreshold() {
      return Math.max(this.absMinOn, Math.max(this.floor, this.floorMin) * Math.pow(10, (this.baseDb + this.offsetDb) / 20));
    }
    offThreshold() {
      return Math.max(this.floor * 1.25, this.onThreshold() * Math.pow(10, -this.offDb / 20));
    }
    /** Feed any number of 16 kHz samples. */
    push(x) {
      for (let i = 0; i < x.length; i++) {
        this.pend[this.pendN++] = x[i];
        if (this.pendN === this.hop) { this._hop(this.pend); this.pendN = 0; }
      }
    }
    _ringWrite(h) {
      for (let i = 0; i < h.length; i++) {
        this.ring[this.ringPos] = h[i];
        this.ringPos = (this.ringPos + 1) % this.ringLen;
      }
      this.ringFill = Math.min(this.ringLen, this.ringFill + h.length);
    }
    _ringRead() {
      const out = new Float32Array(this.ringFill);
      const start = (this.ringPos - this.ringFill + this.ringLen) % this.ringLen;
      for (let i = 0; i < this.ringFill; i++) out[i] = this.ring[(start + i) % this.ringLen];
      return out;
    }
    _hop(h) {
      let s = 0;
      for (let i = 0; i < h.length; i++) s += h[i] * h[i];
      const rms = Math.sqrt(s / h.length);
      this.lastRms = rms;
      this.hops++;
      const warmHops = this.warmupMs / this.hopMs;
      if (this.hops <= warmHops) {
        // Warm-up: learn the room before allowing any trigger.
        this.floor = this.hops === 1 ? rms : this.floor + (rms - this.floor) * 0.3;
        this._ringWrite(h);
        return;
      }
      if (!this.active) {
        if (rms >= this.onThreshold()) {
          this.active = true;
          const pre = this._ringRead();
          this.preRoll = pre.length;
          this.chunks = [pre, Float32Array.from(h)];
          this.eventHops = 1; this.quietHops = 0; this.peak = rms; this.sumRms = rms;
          if (this.onState) this.onState("onset");
        } else {
          // Silence: let the floor follow the room (both up and down).
          this.floor = Math.max(this.floorMin, this.floor + (rms - this.floor) * this.floorAlpha);
          this._ringWrite(h);
        }
        return;
      }
      // Inside an event
      this.chunks.push(Float32Array.from(h));
      this.eventHops++; this.sumRms += rms;
      if (rms > this.peak) this.peak = rms;
      this.quietHops = rms < this.offThreshold() ? this.quietHops + 1 : 0;
      const quietMs = this.quietHops * this.hopMs;
      const lenMs = this.eventHops * this.hopMs;
      if (quietMs >= this.hangoverMs) this._end(false);
      else if (lenMs >= this.maxMs) this._end(true);
    }
    _end(truncated) {
      this.active = false;
      // Drop most of the trailing quiet hops (keep ~40 ms of tail).
      const keepTail = Math.min(this.quietHops, 4);
      const dropHops = truncated ? 0 : this.quietHops - keepTail;
      const voicedHops = this.eventHops - (truncated ? 0 : this.quietHops);
      const chunks = dropHops > 0 ? this.chunks.slice(0, this.chunks.length - dropHops) : this.chunks;
      let n = 0; chunks.forEach(c => { n += c.length; });
      const samples = new Float32Array(n);
      let o = 0; chunks.forEach(c => { samples.set(c, o); o += c.length; });
      const durationSec = voicedHops * this.hopMs / 1000;
      const meanRms = this.sumRms / this.eventHops;
      if (truncated) {
        // A sound that never stopped is probably a new steady noise: move the floor toward it.
        this.floor = Math.max(this.floor, meanRms * 0.5);
      }
      // Seed the ring with the event tail so back-to-back meows still get pre-roll.
      this.ringFill = 0; this.ringPos = 0;
      this._ringWrite(samples.subarray(Math.max(0, samples.length - this.ringLen)));
      this.chunks = [];
      if (this.onState) this.onState("end");
      if (durationSec * 1000 < this.minMs) return;
      if (this.suppressed) return;
      if (this.onEvent) this.onEvent({
        samples, sampleRate: this.sampleRate, preRollSamples: this.preRoll,
        voicedSamples: Math.min(samples.length - this.preRoll, voicedHops * this.hop),
        durationSec, peakRms: this.peak, meanRms, floor: this.floor, truncated
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Feature extraction
  // ---------------------------------------------------------------------------
  const HANN = (() => { const w = new Float32Array(FRAME); for (let i = 0; i < FRAME; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FRAME - 1)); return w; })();

  /** Pins Meyda's global settings for our 16 kHz, 512-point offline analysis. */
  function configureMeyda(Meyda) {
    Meyda.bufferSize = FFT;
    Meyda.sampleRate = SR;
    Meyda.numberOfMFCCCoefficients = N_MFCC;
    Meyda.melBands = 26;
    Meyda.windowingFunction = "rect"; // we apply our own 25 ms Hann window before zero-padding
  }

  /** Autocorrelation pitch (Hz) for one frame; tuned for 160-1250 Hz cat fundamentals. */
  function framePitch(x) {
    const n = x.length;
    let e = 0; for (let i = 0; i < n; i++) e += x[i] * x[i];
    if (e / n < 1e-7) return null;
    const minLag = Math.floor(SR / 1250), maxLag = Math.floor(SR / 160);
    const r = new Float32Array(maxLag + 2);
    let best = 0;
    for (let lag = minLag; lag <= maxLag + 1; lag++) {
      let c = 0, n1 = 0, n2 = 0;
      for (let i = 0; i < n - lag; i++) { c += x[i] * x[i + lag]; n1 += x[i] * x[i]; n2 += x[i + lag] * x[i + lag]; }
      r[lag] = c / (Math.sqrt(n1 * n2) || 1);
      if (lag <= maxLag && r[lag] > best) best = r[lag];
    }
    if (best <= 0.6) return null;
    // Take the FIRST peak that is nearly as strong as the best one. Multiples of the
    // true period correlate almost as well, so "highest peak" causes octave errors.
    for (let lag = minLag + 1; lag <= maxLag; lag++) {
      if (r[lag] >= 0.9 * best && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) return SR / lag;
    }
    return null;
  }

  /** Regression deltas (N = 2), edges clamped. */
  function deltas(seq) {
    const T = seq.length, D = seq[0].length, out = [];
    for (let t = 0; t < T; t++) {
      const d = new Float32Array(D);
      for (let k = 0; k < D; k++) {
        let num = 0;
        for (let n = 1; n <= 2; n++) {
          const a = seq[Math.min(T - 1, t + n)][k], b = seq[Math.max(0, t - n)][k];
          num += n * (a - b);
        }
        d[k] = num / 10; // 2 * (1^2 + 2^2)
      }
      out.push(d);
    }
    return out;
  }

  /** Replaces NaN / Infinity (possible on silent frames) with 0 so embeddings stay numeric. */
  const finite = v => (Number.isFinite(v) ? v : 0);

  /**
   * Turn one detected event into features.
   * @param {Float32Array} samples 16 kHz audio (may include pre-roll)
   * @param {{preRollSamples?:number, voicedSamples?:number}} ev  where the voiced part is
   * @param {object} Meyda the Meyda library
   * @returns {{embedding:Float32Array, legacy:object, melFrames:Float32Array[], frames:number, featureVersion:number}}
   */
  function extractEventFeatures(samples, ev, Meyda) {
    configureMeyda(Meyda);
    const start = Math.max(0, (ev && ev.preRollSamples) || 0);
    const len = (ev && ev.voicedSamples) || (samples.length - start);
    let x = samples.subarray(start, Math.min(samples.length, start + len));
    if (x.length < FRAME + 4 * HOP) { // very short: pad with zeros to 5 frames
      const p = new Float32Array(FRAME + 4 * HOP); p.set(x); x = p;
    }
    const base = [], melFrames = [], pitches = [], rmsList = [];
    const buf = new Float32Array(FFT);
    // Level normalization: Meyda's MFCC uses log(1 + melEnergy), which is NOT
    // level-invariant for small values. We scale every event so its loudest
    // frame has the same RMS and add a fixed gain, so log(1 + x) behaves like
    // log(x) and a cat across the room matches the same cat next to the phone.
    let peak = 1e-6;
    for (let s = 0; s + FRAME <= x.length; s += HOP) {
      let e = 0; for (let i = s; i < s + FRAME; i++) e += x[i] * x[i];
      peak = Math.max(peak, Math.sqrt(e / FRAME));
    }
    const gain = (0.1 / peak) * MEYDA_GAIN;
    let fi = 0;
    for (let s = 0; s + FRAME <= x.length; s += HOP, fi++) {
      const fr = x.subarray(s, s + FRAME);
      let e = 0;
      buf.fill(0);
      for (let i = 0; i < FRAME; i++) { buf[i] = fr[i] * HANN[i] * gain; e += fr[i] * fr[i]; }
      const rms = Math.sqrt(e / FRAME);
      const f = Meyda.extract(["mfcc", "spectralCentroid", "spectralFlatness", "melBands"], buf);
      const v = new Float32Array(N_BASE);
      for (let k = 0; k < N_MFCC; k++) v[k] = finite(f.mfcc && f.mfcc[k]) / MFCC_SCALE; // keeps MFCCs near unit scale
      v[N_MFCC] = finite(f.spectralCentroid) * (SR / FFT) / 1000;                   // centroid in kHz
      v[N_MFCC + 1] = finite(f.spectralFlatness) * 4;                               // 0 tonal ... 1 noisy (harmonic-to-noise proxy)
      v[N_MFCC + 2] = Math.log10(rms + 1e-5);                                        // log RMS
      base.push(v);
      melFrames.push(Float32Array.from(f.melBands || [], finite));
      rmsList.push(rms);
      if (fi % 2 === 0) { const p = framePitch(fr); if (p) pitches.push(p); } // pitch on every 2nd frame (cheap)
    }
    const d1 = deltas(base.map(v => v.subarray(0, N_MFCC)));
    const d2 = deltas(d1);
    const frames = base.map((v, t) => {
      const f = new Float32Array(N_FRAME);
      f.set(v, 0); f.set(d1[t], N_BASE); f.set(d2[t], N_BASE + N_MFCC);
      return f;
    });
    const durationSec = Math.min(samples.length - start, len) / SR;
    const embedding = aggregate(frames, pitches, durationSec);

    // Legacy (feature version 1) numbers: shown in the UI and used for old samples.
    const pMean = pitches.length ? pitches.reduce((a, b) => a + b, 0) / pitches.length : 420;
    let slope = 0;
    if (pitches.length >= 3) {
      const th = Math.max(1, Math.floor(pitches.length / 3));
      const a = pitches.slice(0, th).reduce((p, c) => p + c, 0) / th;
      const b = pitches.slice(-th).reduce((p, c) => p + c, 0) / th;
      slope = b - a;
    }
    const cents = base.map(v => v[N_MFCC] * 1000);
    const mr = rmsList.reduce((a, b) => a + b, 0) / rmsList.length;
    const rough = Math.sqrt(rmsList.reduce((a, v) => a + (v - mr) * (v - mr), 0) / rmsList.length) * 100;
    const legacy = {
      pitch: Math.round(pMean), slope: Math.round(slope), duration: Number(durationSec.toFixed(2)),
      centroid: Math.round(cents.reduce((a, b) => a + b, 0) / cents.length), roughness: Number(rough.toFixed(2))
    };
    return { embedding, legacy, melFrames, frames: frames.length, featureVersion: FEATURE_VERSION };
  }

  /**
   * Fixed-length embedding from a variable number of frames.
   * Loudness invariance: the event-average of MFCC c0 and of log-RMS depends on
   * how far the cat is from the phone, so their MEANS are zeroed and their
   * tertile values are taken relative to that mean (the contour is kept).
   */
  function aggregate(frames, pitches, durationSec) {
    const T = frames.length, out = new Float32Array(EMBED_DIM);
    const mean = new Float32Array(N_FRAME), sd = new Float32Array(N_FRAME);
    for (const f of frames) for (let k = 0; k < N_FRAME; k++) mean[k] += f[k] / T;
    for (const f of frames) for (let k = 0; k < N_FRAME; k++) sd[k] += (f[k] - mean[k]) ** 2 / T;
    for (let k = 0; k < N_FRAME; k++) sd[k] = Math.sqrt(sd[k]);
    const levelIdx = [0, N_MFCC + 2]; // c0 and log-RMS
    const thirds = [[0, Math.ceil(T / 3)], [Math.floor(T / 3), Math.ceil(2 * T / 3)], [Math.floor(2 * T / 3), T]];
    out.set(mean, 0); out.set(sd, N_FRAME);
    thirds.forEach(([a, b], j) => {
      b = Math.max(b, a + 1);
      for (let k = 0; k < N_BASE; k++) {
        let s = 0; for (let t = a; t < Math.min(b, T); t++) s += frames[t][k];
        let m = s / Math.max(1, Math.min(b, T) - a);
        if (levelIdx.includes(k)) m -= mean[k];
        out[2 * N_FRAME + j * N_BASE + k] = m;
      }
    });
    levelIdx.forEach(k => { out[k] = 0; });
    // Cheap prosody: pitch, pitch slope (end third minus start third), duration
    const P = pitches.length;
    const pm = P ? pitches.reduce((a, b) => a + b, 0) / P : 420;
    let slope = 0;
    if (P >= 3) {
      const th = Math.max(1, Math.floor(P / 3));
      slope = pitches.slice(-th).reduce((a, b) => a + b, 0) / th - pitches.slice(0, th).reduce((a, b) => a + b, 0) / th;
    }
    const o = 2 * N_FRAME + 3 * N_BASE;
    out[o] = pm / 1000; out[o + 1] = slope / 1000; out[o + 2] = durationSec;
    return out;
  }

  // ---------------------------------------------------------------------------
  // 4. Z-normalization with shrinkage
  //    mean/var per dimension come from the stored examples (and recent
  //    detections), shrunk toward a prior (mean 0, sd = PRIOR_SD) with weight
  //    n0. With no data the prior alone is used; with lots of data the
  //    examples dominate. PRIOR_SD reflects the typical spread of each block.
  // ---------------------------------------------------------------------------
  // PRIOR_SD was calibrated (test/synth.js population, see README) as the typical
  // between-meow spread of each block, slightly widened to stay conservative.
  const PRIOR_SD = (() => {
    const sd = new Float32Array(EMBED_DIM).fill(1);
    const set = (from, to, v) => { for (let i = from; i < to; i++) sd[i] = v; };
    set(0, N_MFCC, 0.3);                                  // MFCC means
    sd[N_MFCC] = 0.35; sd[N_MFCC + 1] = 0.1; sd[N_MFCC + 2] = 1; // centroid kHz, flatness, (zeroed) log-RMS
    set(N_BASE, N_FRAME, 0.01);                           // delta / delta-delta means
    set(N_FRAME, N_FRAME + N_MFCC, 0.06);                 // MFCC spread
    sd[N_FRAME + N_MFCC] = 0.04; sd[N_FRAME + N_MFCC + 1] = 0.05; sd[N_FRAME + N_MFCC + 2] = 0.04;
    set(N_FRAME + N_BASE, 2 * N_FRAME, 0.008);            // delta spread
    set(2 * N_FRAME, 2 * N_FRAME + 3 * N_BASE, 0.3);      // start / middle / end thirds
    const o = 2 * N_FRAME + 3 * N_BASE;
    sd[o] = 0.15; sd[o + 1] = 0.12; sd[o + 2] = 0.35;     // pitch kHz, slope kHz, duration s
    return sd;
  })();

  // Block weights applied AFTER z-normalization (cosine treats every dimension
  // equally, so big blocks would otherwise drown small, informative ones).
  //   * mean of deltas is nearly redundant with the thirds -> 0.3
  //   * the 3 prosody numbers (pitch, slope, duration) are very informative -> 2.5
  const BLOCK_W = (() => {
    const w = new Float32Array(EMBED_DIM).fill(1);
    for (let i = N_BASE; i < N_FRAME; i++) w[i] = 0.3;
    const o = 2 * N_FRAME + 3 * N_BASE;
    w[o] = w[o + 1] = w[o + 2] = 2.5;
    w[0] = 0; w[N_MFCC + 2] = 0;                          // zeroed level terms carry no information
    return w;
  })();

  function fitNormalizer(vectors, n0) {
    n0 = n0 == null ? 4 : n0;
    const D = EMBED_DIM, n = vectors.length;
    const mu = new Float32Array(D), v = new Float32Array(D), sd = new Float32Array(D);
    for (const x of vectors) for (let k = 0; k < D; k++) mu[k] += x[k] / Math.max(1, n);
    for (const x of vectors) for (let k = 0; k < D; k++) v[k] += (x[k] - mu[k]) ** 2 / Math.max(1, n);
    for (let k = 0; k < D; k++) {
      const muS = n ? (n * mu[k]) / (n + n0 * 0.25) : 0;           // mean: light shrink toward 0
      const varS = (n * v[k] + n0 * PRIOR_SD[k] * PRIOR_SD[k]) / (n + n0);
      mu[k] = muS; sd[k] = Math.sqrt(varS) || 1;
    }
    return { mu, sd };
  }
  function normalize(x, norm) {
    const out = new Float32Array(x.length);
    for (let k = 0; k < x.length; k++) out[k] = BLOCK_W[k] * (x[k] - norm.mu[k]) / norm.sd[k];
    return out;
  }

  // ---------------------------------------------------------------------------
  // 5. Classification
  // ---------------------------------------------------------------------------
  function cosine(a, b) {
    let d = 0, na = 0, nb = 0;
    for (let k = 0; k < a.length; k++) { d += a[k] * b[k]; na += a[k] * a[k]; nb += b[k] * b[k]; }
    return d / (Math.sqrt(na * nb) || 1);
  }

  /**
   * Time-of-day prior ("context filter", like a bird app's location/date filter).
   * Hungry gets at most +MAX_BOOST (12 %) relative weight near typical feeding
   * times (about 7:30 and 18:30), fading out over ~1.5 h. Everything else is 1.
   * Small on purpose: it can tip a close call, never override a clear match.
   */
  const FEEDING_PEAKS = [7.5, 18.5], FEEDING_WIDTH_H = 1.4, MAX_BOOST = 0.12;
  function timePrior(intentKey, date) {
    if (intentKey !== "hungry") return 1;
    const h = date.getHours() + date.getMinutes() / 60;
    let g = 0;
    for (const p of FEEDING_PEAKS) { const dh = Math.min(Math.abs(h - p), 24 - Math.abs(h - p)); g = Math.max(g, Math.exp(-0.5 * (dh / FEEDING_WIDTH_H) ** 2)); }
    return 1 + MAX_BOOST * g;
  }

  /**
   * Classify a query embedding against labeled examples (feature version 2).
   * @param {Float32Array} query raw embedding
   * @param {{intentKey:string,intentLabel:string,emoji:string,embedding:ArrayLike<number>}[]} examples
   * @param {{k?:number, rejectSim?:number, extraVectors?:ArrayLike<number>[], date?:Date, usePrior?:boolean}} opts
   * @returns {null|{ranked:{intentKey,intentLabel,emoji,prob,bestSim,count}[], best:object, unknown:boolean, bestSim:number}}
   */
  function classify(query, examples, opts) {
    opts = opts || {};
    if (!examples.length) return null;
    const k = opts.k || 3;
    const rejectSim = opts.rejectSim == null ? 0.4 : opts.rejectSim;
    const stats = examples.map(e => e.embedding).concat(opts.extraVectors || []);
    const norm = fitNormalizer(stats.concat([query]));
    const q = normalize(query, norm);
    const ex = examples.map(e => ({ e, v: normalize(e.embedding, norm) }));
    ex.forEach(o => { o.sim = cosine(q, o.v); });
    ex.sort((a, b) => b.sim - a.sim);

    // Per-intent info
    const by = {};
    ex.forEach(o => {
      const key = o.e.intentKey;
      if (!by[key]) by[key] = { intentKey: key, intentLabel: o.e.intentLabel, emoji: o.e.emoji, count: 0, bestSim: -1, score: 0, vecs: [] };
      by[key].count++; by[key].vecs.push(o.v);
      by[key].bestSim = Math.max(by[key].bestSim, o.sim);
    });

    // Distance-weighted kNN votes: weight = 1 / (cosine distance + 0.05)
    ex.slice(0, Math.min(k, ex.length)).forEach(o => { by[o.e.intentKey].score += 1 / ((1 - o.sim) + 0.05); });
    // Intents with no vote in the top-k still get a small score from their best example
    Object.values(by).forEach(b => { if (!b.score) b.score = 0.25 / ((1 - b.bestSim) + 0.05); });

    // Prototype check for meanings with 5+ examples: diagonal Mahalanobis distance
    // to the class mean (variance shrunk toward 1). Scales the vote by 0.6..1.4.
    Object.values(by).forEach(b => {
      if (b.vecs.length < 5) return;
      const D = q.length, m = new Float32Array(D), v = new Float32Array(D);
      b.vecs.forEach(x => { for (let i = 0; i < D; i++) m[i] += x[i] / b.vecs.length; });
      b.vecs.forEach(x => { for (let i = 0; i < D; i++) v[i] += (x[i] - m[i]) ** 2 / b.vecs.length; });
      let d2 = 0;
      for (let i = 0; i < D; i++) { const vs = (b.vecs.length * v[i] + 2) / (b.vecs.length + 2); d2 += (q[i] - m[i]) ** 2 / vs; }
      const protoSim = Math.exp(-0.5 * d2 / D); // 1 = at the prototype
      b.protoSim = protoSim;
      b.score *= 0.6 + 0.8 * protoSim;
    });

    // Context prior (time of day), then normalize to probabilities
    const date = opts.date || new Date();
    Object.values(by).forEach(b => { b.prior = opts.usePrior === false ? 1 : timePrior(b.intentKey, date); b.score *= b.prior; });
    const total = Object.values(by).reduce((s, b) => s + b.score, 0) || 1;
    const ranked = Object.values(by).map(b => ({
      intentKey: b.intentKey, intentLabel: b.intentLabel, emoji: b.emoji,
      prob: b.score / total, bestSim: b.bestSim, count: b.count, prior: b.prior, protoSim: b.protoSim
    })).sort((a, b) => b.prob - a.prob);
    const best = ranked[0];
    // Unknown if even the closest example of the winning meaning is not similar enough
    const unknown = best.bestSim < rejectSim;
    return { ranked, best, unknown, bestSim: best.bestSim, rejectSim };
  }

  // ---------------------------------------------------------------------------
  // 6. Legacy matcher (feature version 1: pitch, slope, duration, centroid, roughness)
  //    Same maths as the original app, so meows taught before the upgrade keep working.
  // ---------------------------------------------------------------------------
  function classifyLegacy(q, examples) {
    if (!examples.length) return null;
    const scales = { pitch: 220, slope: 140, duration: 0.55, centroid: 500, roughness: 3.5 };
    const weights = { pitch: 1.5, slope: 1.3, duration: 1.4, centroid: 1.0, roughness: 1.1 };
    const by = {};
    examples.forEach(e => {
      const f = e.features;
      let d = 0;
      for (const key in scales) { const z = ((q[key] - f[key]) / scales[key]) * weights[key]; d += z * z; }
      const sim = Math.exp(-0.55 * Math.sqrt(d));
      const b = by[e.intentKey] || (by[e.intentKey] = { intentKey: e.intentKey, intentLabel: e.intentLabel, emoji: e.emoji, best: 0, sum: 0, count: 0 });
      b.best = Math.max(b.best, sim); b.sum += sim; b.count++;
    });
    return Object.values(by).map(b => ({ ...b, score: b.best * 0.7 + (b.sum / b.count) * 0.3 })).sort((a, b) => b.score - a.score);
  }

  /** True if the same meaning was announced less than windowMs ago (repeat suppression). */
  function isRepeat(last, intentKey, nowMs, windowMs) {
    return !!last && last.intentKey === intentKey && nowMs - last.time < (windowMs || 10000);
  }

  // ---------------------------------------------------------------------------
  // 7. WAV helpers (16-bit mono PCM) for stored clips
  // ---------------------------------------------------------------------------
  function encodeWav16(samples, sampleRate) {
    const n = samples.length, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, samples[i])); dv.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return buf;
  }
  function decodeWav16(buf) {
    const dv = new DataView(buf), sr = dv.getUint32(24, true), n = dv.getUint32(40, true) / 2;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = dv.getInt16(44 + i * 2, true) / 0x8000;
    return { samples: out, sampleRate: sr };
  }

  return {
    FEATURE_VERSION, SR, FRAME, HOP, EMBED_DIM, MAX_BOOST, FEEDING_PEAKS,
    StreamResampler, EndpointDetector, extractEventFeatures, aggregate, deltas, framePitch,
    fitNormalizer, normalize, cosine, classify, classifyLegacy, timePrior, isRepeat,
    encodeWav16, decodeWav16
  };
});
