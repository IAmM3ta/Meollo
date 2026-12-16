/**
 * ============================================================================
 * MEOLLO APP (js/meollo-app.js)
 * ----------------------------------------------------------------------------
 * Wires the single-screen UI in index.html to the listening engine
 * (js/meollo-engine.js), the storage layer (js/meollo-store.js) and the voices
 * (js/meollo-voices.js).
 *
 * Sections
 *   1. State
 *   2. Cats (profiles): switch, add, rename, remove
 *   3. Speech: the four persona voices
 *   4. Listening engine: audio graph, endpoint detector, live spectrogram
 *   5. Fake meows (the no-cat test deck), run through the real pipeline
 *   6. Matching, result card, top-3 guesses, share
 *   7. Correction dock: confirm, fix or teach (adds "+1 <cat>")
 *   8. Samples and Meow history (IndexedDB)
 *   9. Drawer: Test, History, Cats + library, Settings
 *  10. Quick tour, microphone help, start-up
 *
 * One flow, no modes: every detected meow is matched against the ACTIVE cat's
 * taught examples and shown in the card. Tapping a pill in the dock says what it
 * meant. That one tap confirms a right guess, fixes a wrong one, or teaches a
 * new meow; all three save a labeled example for the active cat.
 * ============================================================================
 */

// ---------------------------------------------------------------------------
// 1. STATE
// ---------------------------------------------------------------------------
const Store = MeolloStore.idb;          // IndexedDB helper (samples, history)
const ONBOARD_KEY = "meollo_onboarded_v1"; // remembers that the Quick tour was seen
const HISTORY_CAP = 50;                 // meows kept per cat

/** Settings + cats (see MeolloStore.defaultSettings). Replaced at start-up. */
let appState = MeolloStore.defaultSettings();
let allSamples = [];                    // metadata of every taught meow, all cats (audio clips stay in IndexedDB)
let meowHistory = [];                   // recent meows, all cats, newest first (metadata only)
let storageReady = false;               // true once IndexedDB is open
let lastSpokenPhrase = "";
let availableVoices = [];
let lastResult = null;                  // what the card is showing: { kind, ev, match, key, phrase, repeat }
let learnToastTimer = null;
let quickMeowsOpen = false;             // fake-meow row on the main screen (after a demo, or when the mic is blocked)
let featureToastAt = 0;

// Audio engine state
let audioCtx = null;
let analyser = null;
let micStream = null;
let isMicActive = false;
let animFrameId = null;

/** The cat currently selected in the pill bar. */
function activeCat() {
  return appState.cats.find(c => c.id === appState.activeCatId) || appState.cats[0];
}
function catById(id) { return appState.cats.find(c => c.id === id) || null; }
/** Taught examples of the active cat (the model for matching). */
function activeSamples() { return MeolloStore.samplesOf(allSamples, activeCat().id); }
/** How many different meanings the active cat has been taught. Two is enough to translate. */
function meaningsCount() { return new Set(activeSamples().map(s => s.intentKey)).size; }
/** Built-in meanings plus the cat's own custom ones: key -> { label, short, emoji }. */
function intentsOf(cat) {
  const custom = {};
  Object.entries((cat && cat.customIntents) || {}).forEach(([k, m]) => { custom[k] = { label: m.label, short: m.label, emoji: m.emoji || "🐾" }; });
  return Object.assign({}, INTENT_METADATA, custom);
}
function newId() { return MeolloStore.newId(); }

/** Saves settings (and the fallback sample copy if IndexedDB is unavailable), then redraws what depends on them. */
function saveState() {
  MeolloStore.saveSettings(appState);
  if (!storageReady) MeolloStore.saveFallback(allSamples);
  renderAll();
}

/** Redraws every part of the UI that depends on cats, samples or history. */
function renderAll() {
  renderCats();
  renderDock();
  renderListenButton();
  renderHistory();
  renderCatsTab();
  renderLibrary();
  renderQuickActions();
  document.querySelectorAll(".dynamic-cat-name").forEach(el => { el.textContent = activeCat().name; });
  if (!lastResult) renderCard();
}

/** Small message at the top of the screen. */
function showToast(message, type) {
  const container = document.getElementById("toastContainer");
  const t = document.createElement("div");
  t.className = "toast " + (type || "info");
  t.textContent = message;
  container.appendChild(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 320); }, 3200);
}

/** "+1 <cat>" next to the dock prompt for a moment. */
function flashLearn(text) {
  const el = document.getElementById("learnToast");
  el.textContent = text;
  clearTimeout(learnToastTimer);
  learnToastTimer = setTimeout(() => { el.textContent = ""; }, 1800);
}

// ---------------------------------------------------------------------------
// 2. CATS
// ---------------------------------------------------------------------------
/** Pill bar: one pill per cat with its example count. */
function renderCats() {
  const bar = document.getElementById("catBar");
  bar.innerHTML = "";
  appState.cats.forEach(cat => {
    const n = MeolloStore.samplesOf(allSamples, cat.id).length;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cat-pill" + (cat.id === appState.activeCatId ? " active" : "");
    b.dataset.cat = cat.id;
    b.setAttribute("aria-pressed", String(cat.id === appState.activeCatId));
    // The accessible name is the same words and emoji a sighted person sees on the pill.
    b.setAttribute("aria-label", cat.emoji + " " + cat.name + " " + n);
    const emoji = document.createElement("span"); emoji.textContent = cat.emoji;
    const name = document.createElement("span"); name.className = "cat-name"; name.textContent = cat.name;
    const count = document.createElement("span"); count.className = "cat-count"; count.textContent = String(n);
    b.append(emoji, document.createTextNode(" "), name, document.createTextNode(" "), count);
    b.addEventListener("click", () => switchCat(cat.id));
    bar.appendChild(b);
  });
}

/** Makes another cat the active one. The card is re-matched with that cat's model (never spoken). */
function switchCat(id) {
  if (!catById(id) || id === appState.activeCatId) return;
  appState.activeCatId = id;
  lastTrigger = null;
  MeolloStore.saveSettings(appState);
  if (lastEvent && lastResult) handleMeow(lastEvent, { speak: false, record: false });
  else lastResult = null;
  renderAll();
}

function addCat(name) {
  const emoji = MeolloStore.CAT_EMOJIS[appState.cats.length % MeolloStore.CAT_EMOJIS.length];
  const cat = MeolloStore.makeCat(name, emoji);
  appState.cats.push(cat);
  appState.activeCatId = cat.id;
  lastResult = null;
  saveState();
  showToast("Added " + cat.emoji + " " + cat.name + ". Teach it a few meows.", "success");
  return cat;
}

function renameCat(id, name) {
  const cat = catById(id);
  const clean = String(name || "").trim().slice(0, 24);
  if (!cat || !clean || clean === cat.name) return;
  cat.name = clean;
  saveState();
}

/** Removes a cat with all its samples and history. The last cat cannot be removed. */
async function removeCat(id) {
  if (appState.cats.length < 2 || !catById(id)) return;
  const gone = catById(id);
  const sampleIds = allSamples.filter(s => s.catId === id).map(s => s.id);
  const histIds = meowHistory.filter(r => r.catId === id).map(r => r.id);
  allSamples = allSamples.filter(s => s.catId !== id);
  meowHistory = meowHistory.filter(r => r.catId !== id);
  appState.cats = appState.cats.filter(c => c.id !== id);
  if (appState.activeCatId === id) { appState.activeCatId = appState.cats[0].id; lastResult = null; }
  if (storageReady) {
    for (const sid of sampleIds) await Store.del("samples", sid).catch(() => {});
    for (const hid of histIds) await Store.del("history", hid).catch(() => {});
  }
  saveState();
  showToast("Removed " + gone.name + " and its meows.", "info");
}

// ---------------------------------------------------------------------------
// 3. SPEECH (the four persona voices)
// ---------------------------------------------------------------------------
/** Loads the browser's speech voices (they can arrive asynchronously). */
function initVoices() {
  if (!("speechSynthesis" in window)) return;
  const load = () => { availableVoices = window.speechSynthesis.getVoices(); };
  load();
  window.speechSynthesis.onvoiceschanged = load;
}

/** Chooses an English voice matching the persona's name hints, with sensible fallbacks. */
function pickBestVoiceForPersona(personaKey) {
  if (!availableVoices.length) availableVoices = window.speechSynthesis.getVoices();
  const persona = PERSONAS[personaKey] || PERSONAS.narrator;
  for (const hint of persona.voiceHints) {
    const match = availableVoices.find(v => v.name.toLowerCase().includes(hint.toLowerCase()) && v.lang.startsWith("en"));
    if (match) return match;
  }
  return availableVoices.find(v => v.lang.startsWith("en")) || availableVoices[0] || null;
}

/** Speaks text with the selected persona's voice, pitch and rate, and remembers it for the Speak button. */
function speakPhrase(text) {
  lastSpokenPhrase = text;
  if (!("speechSynthesis" in window)) {
    showToast("Speech is not supported in this browser.", "warning");
    return;
  }
  window.speechSynthesis.cancel();
  const persona = PERSONAS[appState.persona] || PERSONAS.narrator;
  const u = new SpeechSynthesisUtterance(text);
  const voice = pickBestVoiceForPersona(appState.persona);
  if (voice) u.voice = voice;
  u.pitch = persona.pitch;
  u.rate = persona.rate;
  u.volume = 1.0;
  window.speechSynthesis.speak(u);
}

/** Picks a random phrase for the meaning and persona, filling in the cat and owner names. */
function generatePhraseForIntent(intentKey, intentLabel) {
  const cat = activeCat().name;
  const owner = (appState.ownerName || "").trim() || "Human";
  const group = PHRASE_TEMPLATES[intentKey] || PHRASE_TEMPLATES.default;
  const templates = group[appState.persona] || group.narrator || PHRASE_TEMPLATES.default.narrator;
  const raw = templates[Math.floor(Math.random() * templates.length)];
  return raw.replace(/\{owner\}/g, owner).replace(/\{cat\}/g, cat).replace(/\{intent\}/g, intentLabel.toLowerCase());
}


// ---------------------------------------------------------------------------
// --- 5. LISTENING ENGINE: AUDIO GRAPH, ENDPOINT DETECTOR & FEATURE PIPELINE ---
// The heavy lifting lives in js/meollo-engine.js (window.MeolloEngine) so it can be
// unit-tested in node. This section only wires the browser audio graph to it:
//
//   mic ─▶ highpass 150 Hz ─▶ lowpass 4 kHz ─┬─▶ AnalyserNode (drawing only)
//                                            └─▶ capture node (AudioWorklet from a Blob URL,
//                                                 or ScriptProcessor on older browsers)
//   capture chunks ─▶ StreamResampler (device rate ─▶ 16 kHz) ─▶ EndpointDetector
//   each detected meow ─▶ extractEventFeatures (Meyda MFCC + deltas, centroid, RMS,
//                         flatness, pitch contour) ─▶ matching (section 7)
//
// Fake meows are synthesized twice with identical random variation: once audibly on the
// live context, and once in an OfflineAudioContext through the same band-pass filters.
// The offline copy goes through a fresh EndpointDetector and the exact same feature
// pipeline, so the demo tests the real engine rather than canned numbers.
const ENGINE = window.MeolloEngine;
const REJECT_SIM = 0.4;        // cosine similarity below which a meow is "Unknown"
// Older 5-number samples were measured by the previous analyser, so the new pipeline's
// numbers drift a little from them. Two thresholds therefore:
const LEGACY_ONLY_REJECT = 0.15; // only old samples taught: reject just clearly foreign sounds
const LEGACY_OVERRIDE = 0.5;     // new space says "Unknown": old samples may overrule only if close
let bandIn = null, bandOut = null;          // highpass / lowpass pair in front of detection
let micSource = null, captureNode = null, captureSink = null;
let resampler = null, detector = null;
let detectorOffsetDb = 0;      // set by the sensitivity slider (dB above the noise floor)
let selfOutputUntil = 0;       // performance.now() until which our own speaker may leak into the mic
let capturing = false;         // true while a meow is in progress (drives the badge and colors)
let lastEvent = null;          // the last analysed meow: { id, embedding, legacy, clip, melFrames, time, source }
let lastTrigger = null;        // { intentKey, time } of the last meaning spoken aloud (repeat suppression)
let speechUnlocked = false;
let workletModuleLoaded = false;

/** Short unique id for samples and history entries (time + random suffix). */
function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/**
 * Creates / resumes the AudioContext. MUST be called synchronously inside a tap handler:
 * iOS Safari only lets audio (and speech) start from inside a user gesture.
 */
function ensureAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextClass();
    // iOS unlock: play one silent sample inside the gesture.
    try {
      const b = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
      const s = audioCtx.createBufferSource();
      s.buffer = b; s.connect(audioCtx.destination); s.start(0);
    } catch (e) { /* harmless */ }
  }
  if (audioCtx.state !== "running") audioCtx.resume().catch(() => {});
  if (!analyser) {
    // Band-pass in front of detection: cat fundamentals and their first formants live
    // between ~150 Hz and 4 kHz; this removes HVAC rumble, handling noise and hiss.
    bandIn = audioCtx.createBiquadFilter();
    bandIn.type = "highpass"; bandIn.frequency.value = 150; bandIn.Q.value = 0.707;
    bandOut = audioCtx.createBiquadFilter();
    bandOut.type = "lowpass"; bandOut.frequency.value = 4000; bandOut.Q.value = 0.707;
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.6;
    bandIn.connect(bandOut);
    bandOut.connect(analyser);
  }
  unlockSpeech();
  if (!animFrameId) startVisualizerLoop();
}

/** iOS: the first speechSynthesis.speak() must happen in a gesture; later async ones then work. */
function unlockSpeech() {
  if (speechUnlocked || !("speechSynthesis" in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
    speechUnlocked = true;
  } catch (e) { /* speech not available; translations still show on screen */ }
}

// AudioWorklet processor source, loaded from a Blob URL so the app stays a single static page.
// It batches the render quantum (128 samples) into 2048-sample chunks to keep messages cheap.
const WORKLET_SRC = [
  "class MeolloCapture extends AudioWorkletProcessor {",
  "  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }",
  "  process(inputs) {",
  "    const ch = inputs[0] && inputs[0][0];",
  "    if (ch) for (let i = 0; i < ch.length; i++) {",
  "      this.buf[this.n++] = ch[i];",
  "      if (this.n === 2048) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }",
  "    }",
  "    return true;",
  "  }",
  "}",
  "registerProcessor('meollo-capture', MeolloCapture);"
].join("\n");

/** Creates the AudioWorklet capture node, or a ScriptProcessor fallback on older browsers. */
async function createCaptureNode() {
  if (audioCtx.audioWorklet && window.AudioWorkletNode) {
    try {
      if (!workletModuleLoaded) {
        const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "application/javascript" }));
        await audioCtx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        workletModuleLoaded = true;
      }
      const node = new AudioWorkletNode(audioCtx, "meollo-capture", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      node.port.onmessage = (e) => onCaptureChunk(e.data);
      return node;
    } catch (err) {
      console.warn("AudioWorklet unavailable, falling back to ScriptProcessor:", err);
    }
  }
  // Fallback for older Safari: deprecated but still widely supported.
  const sp = audioCtx.createScriptProcessor(2048, 1, 1);
  sp.onaudioprocess = (e) => onCaptureChunk(e.inputBuffer.getChannelData(0));
  return sp;
}

/** Every capture chunk: resample to 16 kHz and feed the endpoint detector. */
function onCaptureChunk(chunk) {
  if (!detector || !resampler) return;
  // Ignore our own speaker output (fake meows, spoken translations) so Meollo
  // doesn't translate itself. The detector freezes its floor while suppressed.
  detector.suppressed = performance.now() < selfOutputUntil ||
    !!(window.speechSynthesis && window.speechSynthesis.speaking);
  detector.push(resampler.process(chunk));
}

/** Shows or hides the "capturing" badge while a meow is in progress. */
function setCapturing(on) {
  capturing = on;
  document.getElementById("listenHub").classList.toggle("hearing", on);
  renderListenButton();
}

/** Builds the live EndpointDetector with the current slider offset. */
function makeDetector(onEvent) {
  return new ENGINE.EndpointDetector({
    offsetDb: detectorOffsetDb,
    onEvent,
    onState: (s) => setCapturing(s === "onset")
  });
}

/** Starts or stops listening: asks for the mic, wires the graph, and starts the detector. */
async function toggleMicrophone() {
  if (isMicActive) {
    stopMicrophone();
    return;
  }
  try {
    ensureAudioContext(); // synchronous, inside the tap (iOS)
    if (!ENGINE || !window.Meyda) throw new Error("The listening engine did not load. Check the connection and reload.");
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,   // keeps the spoken translation out of the mic
        noiseSuppression: false,  // speech-tuned suppression tends to eat meows
        autoGainControl: false    // a steady gain keeps the noise floor meaningful
      }
    });
    if (audioCtx.state !== "running") await audioCtx.resume().catch(() => {});
    micSource = audioCtx.createMediaStreamSource(micStream);
    micSource.connect(bandIn);
    captureNode = await createCaptureNode();
    captureSink = audioCtx.createGain();
    captureSink.gain.value = 0; // capture node must reach the destination to be pulled, silently
    bandOut.connect(captureNode);
    captureNode.connect(captureSink);
    captureSink.connect(audioCtx.destination);
    resampler = new ENGINE.StreamResampler(audioCtx.sampleRate, ENGINE.SR);
    detector = makeDetector((ev) => processEvent(ev, "mic"));
    isMicActive = true;

    renderListenButton();
    hideMicHelp();
    showToast("Microphone on. Meollo is listening for meows.", "success");
  } catch (err) {
    console.warn("Mic access error:", err);
    stopMicrophone();
    showMicHelp(err); // friendly, specific explanation instead of a generic toast
  }
}

/** Stops the mic tracks and disconnects the capture path. */
function stopMicrophone() {
  try { if (micSource) micSource.disconnect(); } catch (e) {}
  try { if (bandOut && captureNode) bandOut.disconnect(captureNode); } catch (e) {}
  try { if (captureNode) captureNode.disconnect(); } catch (e) {}
  if (captureNode && captureNode.port) captureNode.port.onmessage = null;
  if (micStream) {
    micStream.getTracks().forEach(t => t.stop());
    micStream = null;
  }
  micSource = null; captureNode = null; captureSink = null; detector = null; resampler = null;
  isMicActive = false;
  setCapturing(false); // also refreshes the Listen button
}

/**
 * Live scrolling mel spectrogram (bird-identification-app style), ≈30 fps.
 * Reads the band-passed signal from the AnalyserNode, maps FFT bins to 64 mel rows
 * between 150 Hz and 4.5 kHz, scrolls left by 2 px per frame, and shades the columns
 * while a meow is being captured. Stops completely while the page is hidden.
 */
const SPEC_ROWS = 64, SPEC_FMIN = 150, SPEC_FMAX = 4500, SPEC_COL = 2;
// 256-step color ramp: near-black → violet → amber → white.
const SPEC_LUT = (() => {
  const stops = [[12, 10, 9], [76, 29, 149], [217, 119, 6], [253, 230, 138], [255, 255, 255]];
  const lut = [];
  for (let i = 0; i < 256; i++) {
    const t = i / 255 * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(t)), f = t - k;
    const c = stops[k].map((v, j) => Math.round(v + (stops[k + 1][j] - v) * f));
    lut.push("rgb(" + c.join(",") + ")");
  }
  return lut;
})();
let specRows = null; // [loBin, hiBin] per mel row

function startVisualizerLoop() {
  const canvas = document.getElementById("audioCanvas");
  const ctx = canvas.getContext("2d");
  document.getElementById("spectro").classList.add("has-audio");
  if (!specRows) {
    const nb = analyser.frequencyBinCount, nyq = audioCtx.sampleRate / 2;
    const hz2mel = f => 2595 * Math.log10(1 + f / 700), mel2hz = m => 700 * (Math.pow(10, m / 2595) - 1);
    const m0 = hz2mel(SPEC_FMIN), m1 = hz2mel(SPEC_FMAX);
    specRows = [];
    for (let r = 0; r < SPEC_ROWS; r++) {
      const lo = Math.floor(mel2hz(m0 + (m1 - m0) * r / SPEC_ROWS) / nyq * nb);
      const hi = Math.max(lo + 1, Math.ceil(mel2hz(m0 + (m1 - m0) * (r + 1) / SPEC_ROWS) / nyq * nb));
      specRows.push([lo, Math.min(nb, hi)]);
    }
  }
  const spec = new Float32Array(analyser.frequencyBinCount);
  let lastDraw = 0;

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const w = Math.round(rect.width), h = Math.round(rect.height);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      ctx.fillStyle = SPEC_LUT[0]; ctx.fillRect(0, 0, w, h);
    }
  }

  function render(ts) {
    if (document.hidden) { animFrameId = null; return; } // restarted by the visibilitychange handler
    animFrameId = requestAnimationFrame(render);
    if (ts - lastDraw < 33) return;
    lastDraw = ts;
    resizeCanvas();
    const w = canvas.width, h = canvas.height;
    if (w < SPEC_COL * 2 || h < 2) return;
    ctx.drawImage(canvas, SPEC_COL, 0, w - SPEC_COL, h, 0, 0, w - SPEC_COL, h); // scroll left
    analyser.getFloatFrequencyData(spec);
    const x = w - SPEC_COL, rowH = h / SPEC_ROWS;
    for (let r = 0; r < SPEC_ROWS; r++) {
      const [lo, hi] = specRows[r];
      let s = 0;
      for (let b = lo; b < hi; b++) s += isFinite(spec[b]) ? spec[b] : -140;
      const db = s / (hi - lo);
      const v = Math.max(0, Math.min(255, Math.round((db + 105) / 75 * 255))); // -105..-30 dBFS
      ctx.fillStyle = SPEC_LUT[v];
      ctx.fillRect(x, h - (r + 1) * rowH, SPEC_COL, rowH + 1);
    }
    if (capturing) {
      // Shade the detected meow segment, plus a solid marker along the top edge.
      ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
      ctx.fillRect(x, 0, SPEC_COL, h);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(x, 0, SPEC_COL, 3);
    }
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  animFrameId = requestAnimationFrame(render);
}

/** Small spectrogram thumbnail (PNG data URL) from a meow's 26-band mel frames. */
function melThumb(melFrames) {
  const W = 96, H = 36;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = SPEC_LUT[0]; g.fillRect(0, 0, W, H);
  if (!melFrames || !melFrames.length) return c.toDataURL("image/png");
  let lo = Infinity, hi = -Infinity;
  melFrames.forEach(f => f.forEach(v => { if (v < lo) lo = v; if (v > hi) hi = v; }));
  const span = (hi - lo) || 1, bands = melFrames[0].length, cw = W / melFrames.length, rh = H / bands;
  melFrames.forEach((f, i) => f.forEach((v, b) => {
    g.fillStyle = SPEC_LUT[Math.round(Math.pow((v - lo) / span, 1.3) * 255)];
    g.fillRect(i * cw, H - (b + 1) * rh, cw + 0.5, rh + 0.5);
  }));
  return c.toDataURL("image/png");
}

/**
 * One detected meow (16 kHz samples incl. ~200 ms pre-roll) → features → UI/matching.
 * @param {object} ev EndpointDetector event
 * @param {"mic"|"fake"} source
 */
function warnFeature(err) {
  console.warn("Feature extraction failed:", err);
  const now = Date.now();
  if (now - featureToastAt < 4000) return;
  featureToastAt = now;
  showToast(window.Meyda
    ? "Meollo could not read that meow. Try again."
    : "The sound analyser did not load, so that meow could not be read. Check the connection and reload.", "warning");
}

function processEvent(ev, source) {
  let f;
  try {
    if (!window.Meyda) throw new Error("Meyda is not loaded");
    f = ENGINE.extractEventFeatures(ev.samples, ev, window.Meyda);
  } catch (err) {
    warnFeature(err);
    return;
  }
  lastEvent = {
    id: newId(), embedding: Array.from(f.embedding), legacy: f.legacy, clip: ev.samples,
    melFrames: f.melFrames, time: Date.now(), source
  };
  handleMeow(lastEvent, { speak: true, record: true });
}



// --- 6. SYNTHETIC FELINE MEOW GENERATOR (NO-CAT TEST DECK) ---
// Base durations (seconds) of the four test meows, before random variation.
const MEOW_BASE_DUR = { chirp: 0.45, demand: 1.45, plea: 1.05, trill: 0.85 };

/** Small random variation so repeated fake meows are not bit-identical (like a real cat). */
function randJitter() {
  const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
  return { f: 1 + 0.04 * g(), d: 1 + 0.06 * g() };
}

/**
 * Schedules one synthetic meow on any (live or offline) context.
 * @param {BaseAudioContext} ctx
 * @param {string} type chirp | demand | plea | trill
 * @param {number} now start time on ctx
 * @param {{f:number,d:number}} jit pitch and duration factors
 * @param {AudioNode} out destination node
 * @returns {number} duration in seconds
 */
function buildMeow(ctx, type, now, jit, out) {
  const F = jit.f;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const formantFilter = ctx.createBiquadFilter();
  const masterGain = ctx.createGain();

  osc1.type = "sawtooth";
  osc2.type = "triangle";
  formantFilter.type = "bandpass";
  formantFilter.Q.value = 3.2;

  const duration = (MEOW_BASE_DUR[type] || 0.8) * jit.d;

  if (type === "chirp") {
    // Short chirp: rising ~480 → 690 Hz
    osc1.frequency.setValueAtTime(480 * F, now);
    osc1.frequency.exponentialRampToValueAtTime(690 * F, now + duration);
    osc2.frequency.setValueAtTime(960 * F, now);
    osc2.frequency.exponentialRampToValueAtTime(1380 * F, now + duration);
    formantFilter.frequency.setValueAtTime(1450, now);
    lfo.frequency.value = 6;
    lfoGain.gain.value = 8;
  } else if (type === "demand") {
    // Long low demand: falling ~370 → 255 Hz
    osc1.frequency.setValueAtTime(360 * F, now);
    osc1.frequency.linearRampToValueAtTime(385 * F, now + 0.25 * jit.d);
    osc1.frequency.exponentialRampToValueAtTime(255 * F, now + duration);
    osc2.frequency.setValueAtTime(720 * F, now);
    osc2.frequency.exponentialRampToValueAtTime(510 * F, now + duration);
    formantFilter.frequency.setValueAtTime(920, now);
    lfo.frequency.value = 4;
    lfoGain.gain.value = 6;
  } else if (type === "plea") {
    // High rising plea: steep climb ~530 → 840 Hz
    osc1.frequency.setValueAtTime(530 * F, now);
    osc1.frequency.exponentialRampToValueAtTime(840 * F, now + duration * 0.85);
    osc1.frequency.linearRampToValueAtTime(790 * F, now + duration);
    osc2.frequency.setValueAtTime(1060 * F, now);
    osc2.frequency.exponentialRampToValueAtTime(1680 * F, now + duration * 0.85);
    formantFilter.frequency.setValueAtTime(1850, now);
    lfo.frequency.value = 7;
    lfoGain.gain.value = 12;
  } else {
    // Urgent trill: fast vibrato around ~510 Hz
    osc1.frequency.setValueAtTime(490 * F, now);
    osc1.frequency.linearRampToValueAtTime(540 * F, now + duration * 0.5);
    osc1.frequency.linearRampToValueAtTime(470 * F, now + duration);
    osc2.frequency.setValueAtTime(980 * F, now);
    formantFilter.frequency.setValueAtTime(1320, now);
    lfo.frequency.value = 26;
    lfoGain.gain.value = 42;
  }

  // Envelope ("M-e-o-w" attack and release)
  masterGain.gain.setValueAtTime(0.001, now);
  masterGain.gain.linearRampToValueAtTime(0.32, now + 0.08);
  masterGain.gain.setValueAtTime(0.28, now + duration - 0.14);
  masterGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  lfo.connect(lfoGain);
  lfoGain.connect(osc1.frequency);
  osc1.connect(formantFilter);
  osc2.connect(formantFilter);
  formantFilter.connect(masterGain);
  masterGain.connect(out);

  [osc1, osc2, lfo].forEach(o => { o.start(now); o.stop(now + duration + 0.02); });
  return duration;
}

/**
 * Renders a fake meow offline (same band-pass as the mic path), then runs it through a
 * fresh EndpointDetector. Resolves to the detector event, or null.
 */
async function renderMeowOffline(type, jit) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const rate = 48000; // some Safari versions refuse offline rates below 22.05 kHz
  const lead = 0.5, tail = 0.5;
  const len = Math.ceil((lead + (MEOW_BASE_DUR[type] || 0.8) * jit.d + tail) * rate);
  const oc = new OAC(1, len, rate);
  const level = oc.createGain();
  level.gain.value = 0.5; // roughly a cat a metre from the phone
  const hp = oc.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 150; hp.Q.value = 0.707;
  const lp = oc.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 4000; lp.Q.value = 0.707;
  level.connect(hp); hp.connect(lp); lp.connect(oc.destination);
  buildMeow(oc, type, lead, jit, level);
  const rendered = await new Promise((resolve, reject) => {
    oc.oncomplete = (e) => resolve(e.renderedBuffer);        // old webkit API
    const p = oc.startRendering();
    if (p && p.then) p.then(resolve, reject);                // modern promise API
  });
  return detectSingleEvent(rendered.getChannelData(0), rate);
}

/** Runs a whole buffer through resampler + detector; returns the longest event. */
function detectSingleEvent(data, rate) {
  const x = new ENGINE.StreamResampler(rate, ENGINE.SR).process(data);
  // A touch of noise so the floor estimator sees a realistic quiet room.
  for (let i = 0; i < x.length; i++) x[i] += (Math.random() - 0.5) * 2e-4;
  const events = [];
  const det = new ENGINE.EndpointDetector({ onEvent: (e) => events.push(e) });
  det.push(x);
  det.push(new Float32Array(Math.round(ENGINE.SR * 0.4))); // trailing silence closes any open event
  events.sort((a, b) => b.voicedSamples - a.voicedSamples);
  return events[0] || null;
}

/** Fake meow button: audible playback + the real feature pipeline on an offline copy. */
function playSimulatedMeow(type) {
  ensureAudioContext();
  const jit = randJitter();
  const out = audioCtx.createGain();
  out.connect(audioCtx.destination);
  out.connect(analyser); // visible in the live view (the capture path is mic-only)
  const duration = buildMeow(audioCtx, type, audioCtx.currentTime, jit, out);
  selfOutputUntil = performance.now() + duration * 1000 + 400;
  setCapturing(true);
  const started = performance.now();
  renderMeowOffline(type, jit).then((ev) => {
    // Show the result when the audible meow ends, like a real one.
    const wait = Math.max(0, duration * 1000 - (performance.now() - started));
    setTimeout(() => {
      setCapturing(false);
      if (ev) processEvent(ev, "fake");
      else showToast("That fake meow was too quiet to detect. Try again.", "warning");
    }, wait);
  }).catch((err) => {
    setCapturing(false);
    console.warn("Offline meow render failed:", err);
  });
}



// ---------------------------------------------------------------------------
// 6. MATCHING, RESULT CARD, TOP-3 GUESSES, SHARE
// ---------------------------------------------------------------------------
/** Whether a stored sample lives in the current (v2, 135-number) feature space. */
function isCurrentSample(s) {
  return s.featureVersion === ENGINE.FEATURE_VERSION && s.embedding && s.embedding.length === ENGINE.EMBED_DIM;
}

/**
 * Matches one meow against the ACTIVE cat's taught examples.
 * Two vector spaces are kept side by side:
 *   - current (featureVersion 2): 135-number embedding, cosine kNN (k=3, distance weighted),
 *     prototype / diagonal Mahalanobis once a meaning has 5+ examples, Unknown rejection,
 *     and a small time-of-day prior for Hungry (see MeolloEngine.timePrior).
 *   - legacy (featureVersion 1): the 5 numbers older versions stored (pitch, slope, duration,
 *     centroid, roughness). They still count, matched with the original maths, but the richer
 *     space leads whenever it has examples.
 * Returns { ranked[], best, unknown, bestSim } or null when nothing is taught.
 */
function matchEvent(ev) {
  const samples = activeSamples();
  const cur = samples.filter(isCurrentSample);
  const old = samples.filter(s => !isCurrentSample(s) && s.features);
  const res = cur.length ? ENGINE.classify(ev.embedding, cur, {
    k: 3, rejectSim: REJECT_SIM, date: new Date(), usePrior: appState.useTimePrior !== false
  }) : null;
  const leg = old.length ? ENGINE.classifyLegacy(ev.legacy, old) : null;
  if (!leg) return res;

  const legTotal = leg.reduce((a, l) => a + l.score, 0) || 1;
  const legRanked = leg.map(l => ({
    intentKey: l.intentKey, intentLabel: l.intentLabel, emoji: l.emoji,
    prob: l.score / legTotal, bestSim: l.best, count: l.count, prior: 1, legacy: true
  }));
  if (!res) {
    return { ranked: legRanked, best: legRanked[0], unknown: leg[0].score < LEGACY_ONLY_REJECT, bestSim: leg[0].score, legacyOnly: true };
  }
  const legKnown = leg[0].score >= LEGACY_OVERRIDE;
  // Blend: the new space carries 75% of the vote, unless it says "never heard this",
  // in which case older samples get the bigger say.
  const wNew = res.unknown ? 0.2 : 0.75;
  const merged = {};
  res.ranked.forEach(r => { merged[r.intentKey] = Object.assign({}, r, { prob: r.prob * wNew }); });
  legRanked.forEach(l => {
    if (merged[l.intentKey]) merged[l.intentKey].prob += l.prob * (1 - wNew);
    else merged[l.intentKey] = Object.assign({}, l, { prob: l.prob * (1 - wNew) });
  });
  const ranked = Object.values(merged).sort((a, b) => b.prob - a.prob);
  return { ranked, best: ranked[0], unknown: res.unknown && !legKnown, bestSim: res.bestSim };
}

/** Rising / falling / flat from the pitch slope (Hz per second). */
function contourText(slope) {
  return slope > 35 ? "rising" : slope < -35 ? "falling" : "flat";
}

/**
 * Called for every detected meow (microphone or fake). Classifies it for the active cat,
 * fills the card, optionally records it in the history and speaks the translation.
 * opts.record: add to history. opts.speak: speak it (still subject to Auto-speak and repeat suppression).
 */
function handleMeow(ev, opts) {
  const cat = activeCat();
  const meanings = new Set(activeSamples().map(s => s.intentKey)).size;
  let match = null, kind;
  if (meanings < 2) {
    kind = "learning"; // too little taught to guess honestly
  } else {
    match = matchEvent(ev);
    kind = !match || match.unknown ? "unknown" : "known";
  }
  if (opts.record) addHistoryEntry(ev, kind === "known" ? match : null, kind === "learning" ? "New meow" : null);
  const key = kind === "known" ? match.best.intentKey : null;
  const meta = key ? (intentsOf(cat)[key] || { label: match.best.intentLabel, emoji: match.best.emoji }) : null;
  const phrase = key ? generatePhraseForIntent(key, meta.label) : "";
  const repeat = kind === "known" && ENGINE.isRepeat(lastTrigger, key, Date.now(), 10000);
  lastResult = { kind, ev, match, key, phrase, repeat: !!(repeat && opts.speak), meanings };
  if (kind === "known" && opts.speak && !repeat) {
    lastTrigger = { intentKey: key, time: Date.now() };
    if (appState.autoSpeak !== false) speakPhrase(phrase);
  }
  renderCard();
  renderDock();
}

/** Draws the translation card from lastResult (or the idle state). */
function renderCard() {
  const cat = activeCat();
  const r = lastResult;
  const badge = document.getElementById("intentBadge");
  const pill = document.getElementById("confidencePill");
  const quote = document.getElementById("quoteText");
  const hint = document.getElementById("cardHint");
  const mini = document.getElementById("acousticMini");
  const panel = document.getElementById("top3Panel");
  const speakBtn = document.getElementById("replayBtn");
  const shareBtn = document.getElementById("shareBtn");
  panel.hidden = true;
  pill.setAttribute("aria-expanded", "false");
  pill.classList.remove("unknown");
  hint.innerHTML = "";

  if (!r) {
    badge.textContent = "🐾 Nothing heard yet";
    badge.className = "intent-badge idle";
    pill.hidden = true;
    quote.className = "quote-text idle";
    const deck = document.getElementById("quickDeck");
    quote.textContent = deck && !deck.hidden
      ? "Tap Listen and let " + cat.name + " talk. Or tap a fake meow under this card."
      : "Tap Listen and let " + cat.name + " talk. No cat nearby? Tap Hear a translation.";
    hint.innerHTML = '<a id="guideLinkCard" href="guide.html">Open the how to Meollo guide</a>';
    mini.textContent = "";
    speakBtn.disabled = true; shareBtn.disabled = true;
    return;
  }

  const ev = r.ev, leg = ev.legacy;
  mini.textContent = Math.round(leg.pitch) + " Hz • " + leg.duration.toFixed(2) + " s • " + contourText(leg.slope);
  quote.className = "quote-text";
  const intents = intentsOf(cat);

  if (r.kind === "known" || r.kind === "saved") {
    const meta = intents[r.key] || { label: r.key, emoji: "🐾" };
    badge.textContent = meta.emoji + " " + meta.label;
    badge.className = "intent-badge";
    quote.textContent = r.phrase;
    speakBtn.disabled = false; shareBtn.disabled = false;
    pill.hidden = false;
    if (r.kind === "known") {
      const pct = Math.round(r.match.best.prob * 100);
      pill.disabled = false;
      document.getElementById("confidenceText").textContent = pct + "% match";
      renderTop3(r.match);
      if (r.repeat) hint.textContent = "Same as a moment ago, so not repeated aloud. Tap Speak to hear it again.";
    } else {
      pill.disabled = true;
      document.getElementById("confidenceText").textContent = "Saved ✓";
    }
    return;
  }

  // learning or unknown: never guess
  speakBtn.disabled = true; shareBtn.disabled = true;
  if (r.kind === "learning") {
    badge.textContent = "🐾 New meow";
    badge.className = "intent-badge idle";
    pill.hidden = true;
    quote.textContent = r.meanings === 0
      ? "I don't know " + cat.name + " yet. Tap what that meow meant, below, and I'll remember it."
      : "I know one meaning so far. Teach me a second one below and I'll start translating.";
  } else {
    badge.textContent = "❓ Unknown meow";
    badge.className = "intent-badge unknown";
    pill.hidden = false; pill.disabled = false; pill.classList.add("unknown");
    document.getElementById("confidenceText").textContent = "New sound";
    quote.textContent = "That one is new to me. What did " + cat.name + " want? Tap it below to teach me.";
    renderTop3(r.match);
  }
}

/** Top-3 guesses with bars (hidden until the confidence pill is tapped). */
function renderTop3(match) {
  const panel = document.getElementById("top3Panel");
  panel.innerHTML = "";
  if (!match || !match.ranked) return;
  const intents = intentsOf(activeCat());
  match.ranked.slice(0, 3).forEach((r, i) => {
    const meta = intents[r.intentKey] || { label: r.intentLabel, emoji: r.emoji };
    const row = document.createElement("div");
    row.className = "top3-row" + (i === 0 && !match.unknown ? " best" : "");
    const name = document.createElement("span"); name.className = "top3-name"; name.textContent = meta.emoji + " " + meta.label;
    const track = document.createElement("span"); track.className = "top3-track";
    const bar = document.createElement("span"); bar.className = "top3-bar"; bar.style.width = Math.max(2, Math.round(r.prob * 100)) + "%";
    track.appendChild(bar);
    const val = document.createElement("span"); val.className = "top3-val"; val.textContent = Math.round(r.prob * 100) + "%";
    row.append(name, track, val);
    panel.appendChild(row);
  });
  const note = document.createElement("p");
  note.className = "top3-note";
  if (match.unknown) note.textContent = "Nothing taught is close enough, so Meollo does not guess.";
  else if (match.best && match.best.prior && match.best.prior > 1.01) note.textContent = "Time of day nudged this toward Hungry.";
  else note.textContent = "Closest taught meanings for " + activeCat().name + ".";
  panel.appendChild(note);
}

/** Shares the translation: the share sheet where available, otherwise the clipboard. */
async function shareTranslation() {
  if (!lastResult || !lastResult.phrase) return;
  const cat = activeCat();
  const text = "\u201C" + lastResult.phrase + "\u201D (" + cat.name + ", translated by Meollo)";
  const url = /^https?:/.test(location.href) ? location.href.split("#")[0] : "https://iamm3ta.github.io/Meollo/";
  if (navigator.share) {
    try { await navigator.share({ title: "Meollo", text, url }); return; }
    catch (err) { if (err && err.name === "AbortError") return; /* anything else: fall back to copying */ }
  }
  const full = text + " " + url;
  try {
    await navigator.clipboard.writeText(full);
  } catch (err) {
    const ta = document.createElement("textarea");
    ta.value = full; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e2) { /* nothing more to try */ }
    ta.remove();
  }
  showToast("Copied to the clipboard.", "success");
}

/** Listen button label and sub line (also drives the ring animation classes). */
function renderListenButton() {
  const hub = document.getElementById("listenHub");
  const btn = document.getElementById("micToggleBtn");
  const cat = activeCat();
  hub.classList.toggle("listening", isMicActive);
  btn.classList.toggle("active", isMicActive);
  btn.setAttribute("aria-pressed", String(isMicActive));
  document.getElementById("listenLabel").textContent = isMicActive ? "LISTENING" : "LISTEN";
  document.getElementById("listenSub").textContent = !isMicActive ? "Listen for cats" : capturing ? "Hearing a meow…" : "Tap to stop";
}

// ---------------------------------------------------------------------------
// 7. CORRECTION DOCK: confirm, fix or teach with one tap
// ---------------------------------------------------------------------------
/** Draws the pills for the active cat's meanings, plus the dashed "+" pill. */
function renderDock() {
  const cat = activeCat();
  const grid = document.getElementById("pillGrid");
  const r = lastResult;
  grid.innerHTML = "";
  Object.entries(intentsOf(cat)).forEach(([key, m]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.intent = key;
    b.className = "tag-pill" + (r && r.kind === "known" && r.key === key ? " guess" : "") + (r && r.kind === "saved" && r.key === key ? " confirmed" : "");
    b.setAttribute("aria-label", m.label);
    const e = document.createElement("span"); e.className = "emoji"; e.textContent = m.emoji;
    const l = document.createElement("span"); l.className = "lbl"; l.textContent = m.short || m.label;
    b.append(e, l);
    b.addEventListener("click", () => onPillTap(key));
    grid.appendChild(b);
  });
  const add = document.createElement("button");
  add.type = "button"; add.id = "addMeaningBtn"; add.className = "tag-pill add";
  add.setAttribute("aria-label", "Add a new meaning");
  add.innerHTML = '<span class="emoji">+</span><span class="lbl">New</span>';
  add.addEventListener("click", () => {
    const form = document.getElementById("newMeaningForm");
    form.hidden = false;
    document.getElementById("customIntentInput").focus();
  });
  grid.appendChild(add);

  let prompt = "Tap what " + cat.name + " wants, after a meow";
  if (r) {
    if (r.kind === "known") prompt = "Right? Tap to confirm, or tap the real meaning";
    else if (r.kind === "saved") prompt = "Saved. Tapped the wrong one? Tap another";
    else prompt = "What did " + cat.name + " want? Tap to teach";
  }
  document.getElementById("dockPrompt").textContent = prompt;
}

/** A dock pill was tapped: label the last meow with that meaning for the active cat. */
function onPillTap(key) {
  if (!lastResult) {
    showToast("Play a meow first. Tap Listen or a fake meow, then tag it.", "warning");
    return;
  }
  const row = historyRowFor(lastResult.ev);
  labelRow(row, key, activeCat().id);
}

/** Finds (or, if it was never recorded, creates) the history row of an event. */
function historyRowFor(ev) {
  let row = meowHistory.find(r => r.id === ev.id);
  if (!row) { addHistoryEntry(ev, null, "New meow"); row = meowHistory.find(r => r.id === ev.id); }
  return row;
}

let labelBusy = false;
/**
 * One function behind the dock pills AND the history ✓ / Fix: turns a meow (history row)
 * into a labeled example of a meaning for a cat. Tapping again on the same meow replaces
 * the earlier example instead of adding a second one.
 */
/** Brief glow on the pill that was just taught, so the tap has a visible answer. */
function pulsePill(key) {
  const el = document.querySelector('#pillGrid [data-intent="' + key + '"]');
  if (!el) return;
  el.classList.remove("pulse");
  void el.offsetWidth;
  el.classList.add("pulse");
  setTimeout(() => el.classList.remove("pulse"), 500);
}

async function labelRow(row, key, catId) {
  if (labelBusy || !row) return;
  const cat = catById(catId);
  const meta = cat && intentsOf(cat)[key];
  if (!meta) return;
  const phrase = generatePhraseForIntent(key, meta.label);
  const taggingCurrent = lastResult && lastResult.ev && lastResult.ev.id === row.id;
  // The first meanings are still "teach me"; speaking those would talk over a cat that
  // cannot translate yet. Once Meollo can guess, a tag is read aloud like a guess is.
  const speakThis = appState.autoSpeak !== false && !(taggingCurrent && lastResult.kind === "learning");
  if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) { /* this browser has no vibration */ } }
  labelBusy = true;
  try {
    if (row.sampleId) {
      allSamples = allSamples.filter(s => s.id !== row.sampleId);
      await deleteStoredSample(row.sampleId);
    }
    const sample = {
      id: newId(), catId, intentKey: key, intentLabel: meta.label, emoji: meta.emoji,
      features: Object.assign({}, row.legacy),            // 5 legacy numbers (library card, old matcher)
      embedding: Array.from(row.embedding),               // 135-number embedding (current matcher)
      featureVersion: row.featureVersion, timestamp: Date.now()
    };
    allSamples.push(sample);
    let clip = lastEvent && lastEvent.id === row.id ? lastEvent.clip : null;
    if (!clip && storageReady) clip = await loadClip("history", row.id).catch(() => null);
    await persistSample(sample, clip);
    const status = row.guessKey && row.guessKey !== key ? "corrected" : "confirmed";
    Object.assign(row, { catId, intentKey: key, intentLabel: meta.label, emoji: meta.emoji, unknown: false, status, sampleId: sample.id });
    if (storageReady) {
      try {
        const full = await Store.get("history", row.id);
        if (full) await Store.put("history", Object.assign({}, full, { catId, intentKey: key, intentLabel: meta.label, emoji: meta.emoji, unknown: false, status, sampleId: sample.id }));
      } catch (e) { console.warn("Could not update history entry:", e); }
    }
    if (taggingCurrent) {
      lastResult = { kind: "saved", ev: lastResult.ev, key, phrase, meanings: lastResult.meanings };
    }
    saveState();
    renderCard();
    flashLearn("+1 " + cat.name);
    pulsePill(key);
    if (speakThis) speakPhrase(phrase);
  } finally {
    labelBusy = false;
  }
}

/** Saves a new custom meaning for the active cat (and tags the current meow with it, if there is one). */
function addCustomMeaning(label) {
  const clean = String(label || "").trim().slice(0, 32);
  const input = document.getElementById("customIntentInput");
  if (!clean) {
    if (input) { input.setAttribute("aria-invalid", "true"); input.focus(); }
    showToast("Type a name for the meaning, like Treats.", "warning");
    return;
  }
  if (input) input.removeAttribute("aria-invalid");
  const cat = activeCat();
  const existing = Object.entries(intentsOf(cat)).find(([, m]) => m.label.toLowerCase() === clean.toLowerCase());
  let key = existing ? existing[0] : null;
  if (!key) {
    key = "custom-" + newId();
    cat.customIntents[key] = { label: clean, emoji: "🐾" };
    MeolloStore.saveSettings(appState);
  }
  document.getElementById("newMeaningForm").hidden = true;
  document.getElementById("customIntentInput").value = "";
  renderDock();
  if (lastResult) onPillTap(key);
  else { saveState(); showToast("Added " + clean + " for " + cat.name + ".", "success"); }
}

// ---------------------------------------------------------------------------
// 8. SAMPLES AND MEOW HISTORY (IndexedDB)
// ---------------------------------------------------------------------------
/** Drops the audio clip from a stored row, keeping the small metadata kept in memory. */
function stripClip(row) {
  const { clip, ...meta } = row;
  return meta;
}

/** Saves one sample (+ optional 16 kHz clip as a WAV Blob) to IndexedDB. */
async function persistSample(sample, clip) {
  if (!storageReady) return;
  const wav = clip ? ENGINE.encodeWav16(clip, ENGINE.SR) : null;
  try {
    await Store.put("samples", Object.assign({}, sample, { clip: wav ? new Blob([wav], { type: "audio/wav" }) : null }));
  } catch (err) {
    // Some older Safari builds cannot store Blobs; an ArrayBuffer always works.
    try { await Store.put("samples", Object.assign({}, sample, { clip: wav })); }
    catch (err2) { console.warn("Could not store sample in IndexedDB:", err2); }
  }
}

async function deleteStoredSample(id) {
  if (!storageReady) return;
  try { await Store.del("samples", id); } catch (err) { console.warn("Could not delete stored sample:", err); }
}

/** Fetches a stored clip (Blob or ArrayBuffer) and returns Float32 16 kHz samples. */
async function loadClip(store, id) {
  const row = await Store.get(store, id);
  if (!row || !row.clip) return null;
  const buf = row.clip instanceof Blob ? await row.clip.arrayBuffer() : row.clip;
  return ENGINE.decodeWav16(buf).samples;
}

/** Plays a 16 kHz clip through the (already unlocked) AudioContext. */
function playClip(samples) {
  const up = new ENGINE.StreamResampler(ENGINE.SR, audioCtx.sampleRate).process(samples);
  const b = audioCtx.createBuffer(1, up.length, audioCtx.sampleRate);
  b.getChannelData(0).set(up);
  const s = audioCtx.createBufferSource();
  s.buffer = b;
  s.connect(audioCtx.destination);
  s.connect(analyser);
  selfOutputUntil = performance.now() + b.duration * 1000 + 400; // don't re-detect our own replay
  s.start();
}

/** Records a meow in the history of the active cat (clip + thumbnail), capped at HISTORY_CAP per cat. */
async function addHistoryEntry(ev, match, unknownLabel) {
  const best = match && !match.unknown ? match.best : null;
  const row = {
    id: ev.id, catId: activeCat().id, time: ev.time, featureVersion: ENGINE.FEATURE_VERSION,
    unknown: !best, intentKey: best ? best.intentKey : null,
    intentLabel: best ? best.intentLabel : (unknownLabel || "Unknown meow"),
    emoji: best ? best.emoji : "❓", prob: best ? best.prob : 0, status: "guess",
    guessKey: best ? best.intentKey : null, sampleId: null,
    embedding: Array.from(ev.embedding), legacy: ev.legacy, thumb: melThumb(ev.melFrames)
  };
  meowHistory.unshift(row);
  const dropped = MeolloStore.capHistory(meowHistory, row.catId, HISTORY_CAP).drop;
  meowHistory = meowHistory.filter(r => !dropped.includes(r));
  renderHistory();
  if (!storageReady) return;
  try {
    const wav = ENGINE.encodeWav16(ev.clip, ENGINE.SR);
    try { await Store.put("history", Object.assign({}, row, { clip: new Blob([wav], { type: "audio/wav" }) })); }
    catch (e) { await Store.put("history", Object.assign({}, row, { clip: wav })); }
    for (const d of dropped) await Store.del("history", d.id); // oldest beyond the cap are dropped
  } catch (err) { console.warn("Could not store history entry:", err); }
}

/** Draws the Meow history of the active cat: thumbnail, time, guess, replay, confirm, fix. */
function renderHistory() {
  const list = document.getElementById("meowHistoryList");
  const cat = activeCat();
  const rows = meowHistory.filter(r => r.catId === cat.id);
  document.getElementById("historyCount").textContent = String(rows.length);
  list.innerHTML = "";
  if (!rows.length) {
    list.innerHTML = '<p class="empty">No meows yet for ' + cat.name.replace(/[<&>]/g, "") + '. Heard meows show up here.</p>';
    return;
  }
  const intents = intentsOf(cat);
  rows.forEach(row => {
    const item = document.createElement("div");
    item.className = "card-row history-row";
    item.dataset.row = row.id;
    const img = document.createElement("img");
    img.src = row.thumb; img.alt = ""; img.width = 72; img.height = 27;
    const mid = document.createElement("div"); mid.className = "grow";
    const title = document.createElement("div"); title.className = "title";
    title.textContent = row.emoji + " " + row.intentLabel + (row.status === "confirmed" ? " ✓" : row.status === "corrected" ? " ✎" : "");
    const sub = document.createElement("div"); sub.className = "sub";
    sub.textContent = new Date(row.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) +
      (row.unknown || row.status !== "guess" ? "" : " • " + Math.round(row.prob * 100) + "%");
    mid.append(title, sub);

    const play = document.createElement("button");
    play.type = "button"; play.className = "sq-btn"; play.dataset.act = "play";
    play.textContent = "▶"; play.setAttribute("aria-label", "Replay this meow");
    play.addEventListener("click", () => {
      ensureAudioContext(); // inside the tap (iOS)
      if (!storageReady) { showToast("Replays need IndexedDB, which this browser blocked.", "warning"); return; }
      loadClip("history", row.id).then(s => { if (s) playClip(s); }).catch(err => console.warn(err));
    });
    const actions = document.createElement("div");
    actions.className = "row-actions";
    actions.append(play);

    if (row.status === "guess") {
      if (!row.unknown) {
        const ok = document.createElement("button");
        ok.type = "button"; ok.className = "sq-btn ok"; ok.dataset.act = "confirm";
        ok.textContent = "✓"; ok.setAttribute("aria-label", "The guess was right");
        ok.addEventListener("click", () => labelRow(row, row.intentKey, row.catId));
        actions.append(ok);
      }
      const fix = document.createElement("select");
      fix.dataset.act = "fix";
      fix.setAttribute("aria-label", row.unknown ? "Teach the meaning" : "Correct the meaning");
      fix.innerHTML = '<option value="">' + (row.unknown ? "Teach…" : "Fix…") + "</option>";
      Object.entries(intents).forEach(([k, m]) => {
        const o = document.createElement("option");
        o.value = k; o.textContent = m.emoji + " " + (m.short || m.label);
        fix.append(o);
      });
      fix.addEventListener("change", () => { if (fix.value) labelRow(row, fix.value, row.catId); });
      actions.append(fix);
    }
    item.append(img, mid, actions);
    list.appendChild(item);
  });
}

// ---------------------------------------------------------------------------
// 9. DRAWER: Test, History, Cats + library, Settings
// ---------------------------------------------------------------------------
let currentTab = "test";

function showTab(name) {
  currentTab = name;
  document.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  ["test", "history", "cats", "settings"].forEach(n => { document.getElementById("tab-" + n).hidden = n !== name; });
  document.querySelector(".drawer-body").scrollTop = 0;
}

function openDrawer(tab) {
  const drawer = document.getElementById("drawer");
  showTab(tab || currentTab);
  drawer.inert = false;
  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  document.getElementById("backdrop").classList.add("open");
  document.getElementById("app").inert = true;
  document.getElementById("closeDrawerBtn").focus();
}

function closeDrawer() {
  const drawer = document.getElementById("drawer");
  if (!drawer.classList.contains("open")) return;
  drawer.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  drawer.inert = true;
  document.getElementById("backdrop").classList.remove("open");
  document.getElementById("app").inert = false;
  document.getElementById("openDrawerBtn").focus();
}

/**
 * Two-tap confirmation for destructive buttons. First tap arms the button for 4 s
 * ("Tap again to confirm"); a second tap inside that window runs the action.
 */
function armConfirm(btn, action) {
  const original = btn.textContent;
  let timer = null;
  btn.addEventListener("click", () => {
    if (timer) {
      clearTimeout(timer); timer = null;
      btn.textContent = original; btn.classList.remove("armed");
      action();
      return;
    }
    btn.textContent = "Tap again to confirm";
    btn.classList.add("armed");
    timer = setTimeout(() => { timer = null; btn.textContent = original; btn.classList.remove("armed"); }, 4000);
  });
}

/** Cats tab: emoji, rename, remove. */
function renderCatsTab() {
  const list = document.getElementById("catList");
  list.innerHTML = "";
  appState.cats.forEach(cat => {
    const n = MeolloStore.samplesOf(allSamples, cat.id).length;
    const row = document.createElement("div");
    row.className = "card-row";
    row.dataset.cat = cat.id;
    const emoji = document.createElement("select");
    emoji.setAttribute("aria-label", "Emoji for " + cat.name);
    MeolloStore.CAT_EMOJIS.forEach(e => { const o = document.createElement("option"); o.value = e; o.textContent = e; if (e === cat.emoji) o.selected = true; emoji.append(o); });
    emoji.addEventListener("change", () => { cat.emoji = emoji.value; saveState(); });
    const mid = document.createElement("div"); mid.className = "grow";
    const name = document.createElement("input");
    name.type = "text"; name.value = cat.name; name.maxLength = 24; name.dataset.act = "rename";
    name.setAttribute("aria-label", "Name of cat");
    name.addEventListener("change", () => { if (!name.value.trim()) name.value = cat.name; else renameCat(cat.id, name.value); });
    const sub = document.createElement("div"); sub.className = "sub";
    sub.textContent = n + " taught " + (n === 1 ? "example" : "examples");
    mid.append(name, sub);
    const rm = document.createElement("button");
    rm.type = "button"; rm.className = "sq-btn warn"; rm.dataset.act = "remove";
    rm.textContent = "Remove"; rm.setAttribute("aria-label", "Remove " + cat.name);
    if (appState.cats.length < 2) { rm.disabled = true; rm.title = "Keep at least one cat"; }
    else armConfirm(rm, () => removeCat(cat.id));
    row.append(emoji, mid, rm);
    list.appendChild(row);
  });
}

/** What Meollo knows about the active cat: one card per meaning with averages, Hear it and Forget. */
function renderLibrary() {
  const box = document.getElementById("imprintLibraryContainer");
  const cat = activeCat();
  const intents = intentsOf(cat);
  box.innerHTML = "";
  const grouped = {};
  activeSamples().forEach(s => { (grouped[s.intentKey] = grouped[s.intentKey] || []).push(s); });
  const keys = Object.keys(grouped);
  if (!keys.length) {
    box.innerHTML = '<p class="empty">Nothing taught yet. Tag a meow with the pills below the card, or load the demo in the Test tab.</p>';
    return;
  }
  keys.forEach(key => {
    const items = grouped[key];
    const meta = intents[key] || { label: items[0].intentLabel, emoji: items[0].emoji };
    const avg = (f) => items.reduce((a, s) => a + ((s.features && s.features[f]) || 0), 0) / items.length;
    const row = document.createElement("div");
    row.className = "card-row";
    row.dataset.intent = key;
    const mid = document.createElement("div"); mid.className = "grow";
    const title = document.createElement("div"); title.className = "title";
    title.textContent = meta.emoji + " " + meta.label + " · " + items.length;
    const sub = document.createElement("div"); sub.className = "sub";
    sub.textContent = "~" + Math.round(avg("pitch")) + " Hz • " + avg("duration").toFixed(2) + " s • " + contourText(avg("slope"));
    mid.append(title, sub);
    const hear = document.createElement("button");
    hear.type = "button"; hear.className = "sq-btn"; hear.dataset.act = "hear";
    hear.textContent = "▶"; hear.setAttribute("aria-label", "Hear a taught " + meta.label + " meow");
    hear.addEventListener("click", async () => {
      ensureAudioContext();
      const withClip = items[items.length - 1];
      let clip = null;
      try { if (storageReady) clip = await loadClip("samples", withClip.id); } catch (e) { clip = null; }
      if (clip) playClip(clip); else showToast("No recording is stored for that one (older examples keep only numbers).", "warning");
    });
    const del = document.createElement("button");
    del.type = "button"; del.className = "sq-btn warn"; del.dataset.act = "forget";
    del.textContent = "Forget"; del.setAttribute("aria-label", "Forget " + meta.label);
    armConfirm(del, () => forgetMeaning(key));
    row.append(mid, hear, del);
    box.appendChild(row);
  });
}

/** Deletes all of the active cat's examples of one meaning (and the meaning itself if it was custom). */
async function forgetMeaning(key) {
  const cat = activeCat();
  const gone = allSamples.filter(s => s.catId === cat.id && s.intentKey === key);
  allSamples = allSamples.filter(s => !gone.includes(s));
  for (const s of gone) await deleteStoredSample(s.id);
  if (cat.customIntents[key]) delete cat.customIntents[key];
  if (lastResult && lastResult.key === key) lastResult = null;
  saveState();
  renderCard();
  showToast("Forgot that meaning for " + cat.name + ".", "info");
}

/** Wipes every cat, sample, history row and backup, then starts over with a fresh default cat. */
async function resetAll() {
  if (isMicActive) stopMicrophone();
  if (storageReady) {
    await Store.clear("samples").catch(() => {});
    await Store.clear("history").catch(() => {});
  }
  [MeolloStore.LEGACY_PROFILE_KEY, MeolloStore.PROFILE_BACKUP_KEY, MeolloStore.SAMPLES_BACKUP_KEY, MeolloStore.FALLBACK_KEY, MeolloStore.SETTINGS_KEY]
    .forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } });
  appState = MeolloStore.defaultSettings();
  allSamples = []; meowHistory = []; lastResult = null; lastEvent = null; lastTrigger = null;
  MeolloStore.saveSettings(appState);
  syncSettingsUI();
  renderAll();
  renderCard();
  showToast("All data cleared.", "info");
}

/**
 * Teaches the active cat four meanings from twelve fake meows (3 per meaning), so translating
 * works straight away. Replaces that cat's examples after asking if any were taught for real.
 */
async function seedDemoProfile(opts) {
  opts = opts || {};
  const cat = activeCat();
  const mine = activeSamples();
  const hasRealData = mine.some(s => !String(s.id).startsWith("demo"));
  if (hasRealData && !window.confirm("This replaces the meows you taught " + cat.name + " with 4 demo meanings. Continue?")) return false;
  ensureAudioContext(); // inside the tap: unlocks audio and speech on iOS
  if (!window.Meyda) {
    showToast("The sound analyser did not load, so the demo cannot run. Check the connection and reload.", "warning");
    return false;
  }
  const btn = document.getElementById("demoAutoSeedBtn");
  btn.disabled = true;
  try {
    const plan = [["demand", "hungry"], ["plea", "outside"], ["trill", "litter"], ["chirp", "attention"]];
    const fresh = [];
    for (const [type, key] of plan) {
      for (let i = 0; i < 3; i++) {
        const ev = await renderMeowOffline(type, randJitter());
        if (!ev) continue;
        const f = ENGINE.extractEventFeatures(ev.samples, ev, window.Meyda);
        const meta = INTENT_METADATA[key];
        fresh.push({
          clip: ev.samples,
          sample: {
            id: "demo-" + cat.id + "-" + key + "-" + i, catId: cat.id, intentKey: key, intentLabel: meta.label, emoji: meta.emoji,
            features: Object.assign({}, f.legacy), embedding: Array.from(f.embedding),
            featureVersion: ENGINE.FEATURE_VERSION, timestamp: Date.now()
          }
        });
      }
    }
    allSamples = allSamples.filter(s => s.catId !== cat.id).concat(fresh.map(x => x.sample));
    await Promise.all(mine.map(s => deleteStoredSample(s.id)));
    await Promise.all(fresh.map(x => persistSample(x.sample, x.clip)));
    lastResult = null;
    quickMeowsOpen = true;
    saveState();
    if (!opts.keepDrawer) closeDrawer();
    if (!opts.quiet) showToast("Demo loaded! Tap a fake meow below the card to hear " + cat.name + " translated.", "success");
    return true;
  } catch (err) {
    console.warn("Demo setup failed:", err);
    showToast(window.Meyda ? "Demo could not load. Try again." : "The sound analyser did not load, so the demo cannot run. Check the connection and reload.", "warning");
    return false;
  } finally {
    btn.disabled = false;
  }
}

/** Shows Hear a translation until the cat can translate, then the fake-meow row. */
function renderQuickActions() {
  const hear = document.getElementById("hearDemoBtn");
  const deck = document.getElementById("quickDeck");
  if (!hear || !deck) return;
  const ready = meaningsCount() >= 2;
  deck.hidden = !(quickMeowsOpen || ready);
  hear.hidden = ready;
}

function setHearBusy(on) {
  ["hearDemoBtn", "onboardHear"].forEach(id => {
    const b = document.getElementById(id);
    if (!b) return;
    if (on) {
      if (!b.dataset.label) b.dataset.label = b.textContent;
      b.textContent = "Listening…";
      b.disabled = true;
    } else {
      if (b.dataset.label) b.textContent = b.dataset.label;
      b.disabled = false;
    }
  });
}

/**
 * One tap for a brand-new visitor: a meow starts immediately, four demo meanings load behind it,
 * and the spoken translation follows within a few seconds. If the cat can already translate,
 * it just plays a fake meow.
 */
function hearTranslation() {
  ensureAudioContext();
  if (meaningsCount() >= 2) {
    playSimulatedMeow("chirp");
    return;
  }
  if (!window.Meyda) {
    showToast("The sound analyser did not load, so that meow could not be read. Check the connection and reload.", "warning");
    return;
  }
  const jit = randJitter();
  const out = audioCtx.createGain();
  out.connect(audioCtx.destination);
  out.connect(analyser);
  const duration = buildMeow(audioCtx, "chirp", audioCtx.currentTime, jit, out);
  selfOutputUntil = performance.now() + duration * 1000 + 400;
  setCapturing(true);
  const started = performance.now();
  setHearBusy(true);
  const evP = renderMeowOffline("chirp", jit);
  seedDemoProfile({ quiet: true }).then(async (ok) => {
    let ev = null;
    try { ev = await evP; } catch (e) { ev = null; }
    const wait = Math.max(0, duration * 1000 - (performance.now() - started));
    setTimeout(() => {
      setCapturing(false);
      setHearBusy(false);
      if (!ok) return;
      if (ev) processEvent(ev, "fake");
      else showToast("That fake meow was too quiet to detect. Try again.", "warning");
    }, wait);
  }).catch(() => { setCapturing(false); setHearBusy(false); });
}

/** Fills the Settings controls from appState. */
function syncSettingsUI() {
  document.getElementById("ownerNameInput").value = appState.ownerName || "Human";
  document.getElementById("personaSelect").value = appState.persona;
  document.getElementById("autoSpeakCheckbox").checked = appState.autoSpeak !== false;
  document.getElementById("timePriorToggle").checked = appState.useTimePrior !== false;
  const slider = document.getElementById("thresholdSlider");
  slider.value = String(appState.sensitivity);
  detectorOffsetDb = (appState.sensitivity - 0.08) / 0.27 * 12;
  document.getElementById("thresholdVal").textContent = (detectorOffsetDb >= 0 ? "+" : "") + detectorOffsetDb.toFixed(0) + " dB";
}

// ---------------------------------------------------------------------------
// 10. QUICK TOUR, MICROPHONE HELP, START-UP
// ---------------------------------------------------------------------------
function showMicHelp(err) {
  const name = (err && err.name) || "";
  let title = "The microphone isn't available";
  let steps = [];
  if (!window.isSecureContext || !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
    title = "Microphones only work on secure (https) pages";
    steps = [
      "Open Meollo from <strong>https://iamm3ta.github.io/Meollo/</strong>. A file or http:// page can't use the mic.",
      "Safari inside some in-app browsers (Messages, Instagram) also blocks it. Open the link in Safari or Chrome."
    ];
  } else if (name === "NotAllowedError" || name === "SecurityError") {
    title = "Meollo needs your OK to use the microphone";
    steps = [
      "<strong>iPhone:</strong> tap the <strong>aA</strong> icon in Safari's address bar → <strong>Website Settings</strong> → <strong>Microphone</strong> → <strong>Allow</strong>. Then reload and tap Listen again.",
      "Still stuck? Open <strong>Settings → Safari → Microphone</strong> and choose <strong>Ask</strong> or <strong>Allow</strong>.",
      "<strong>Android/desktop:</strong> tap the lock icon in the address bar → Permissions → Microphone → Allow."
    ];
  } else if (name === "NotFoundError" || name === "OverconstrainedError") {
    title = "No microphone found";
    steps = ["Check that your device has a microphone and that headphones or a Bluetooth device aren't hiding it."];
  } else if (name === "NotReadableError" || name === "AbortError") {
    title = "Another app is using the microphone";
    steps = ["Close other apps or tabs that use the mic (calls, recorders), then tap Listen again."];
  } else {
    steps = ["Reload the page and tap Listen again. If it keeps happening, try Safari or Chrome."];
  }
  document.getElementById("micHelpTitle").textContent = title;
  document.getElementById("micHelpBody").innerHTML = steps.map(s => "<p>" + s + "</p>").join("");
  document.getElementById("micHelp").classList.add("open");
  document.getElementById("micHelpClose").focus();
}

function hideMicHelp() { document.getElementById("micHelp").classList.remove("open"); }

const ONBOARD_STEPS = [
  { image: "assets/kitten.jpg", title: "Meet Meollo",
    body: "<p>Meollo learns what <strong>your</strong> cat's meows mean, then says it out loud.</p><p>It takes about two minutes to teach it the basics.</p>" },
  { emoji: "🎤", title: "1. Listen",
    body: "<p>Tap the big <strong>Listen</strong> button and hold your phone near your cat. Your phone will ask to use the microphone. Tap <strong>Allow</strong>.</p><p>Audio is analyzed on the phone and never uploaded.</p>" },
  { banner: "assets/step-translate.jpg", bannerAlt: "A cat points at an empty bowl: MEOW! MRROW! translates to fEeD mE, hOoMaN!", title: "2. Tap what it meant",
    body: "<p>After a meow, tap the pill at the bottom that matches: <em>Hungry</em>, <em>Outside</em>, and so on. Right guess, wrong guess or brand new meow, one tap teaches it. Use <strong>+</strong> to add your own meaning.</p><p>About 5 per meaning works best. Then Meollo speaks the translation by itself. Pick a voice at the top.</p>" },
  { emoji: "🐈", title: "More than one cat?",
    body: "<p>Tap <strong>+</strong> next to the cat names to add another cat. Each cat gets its own taught meows.</p><p>No cat nearby? Tap <strong>Hear a translation</strong>, or open <strong>☰ → Test</strong>. The how to Meollo guide shows example situations.</p>" }
];
let onboardIndex = 0;

function renderOnboarding() {
  const step = ONBOARD_STEPS[onboardIndex];
  const last = onboardIndex === ONBOARD_STEPS.length - 1;
  document.getElementById("onboardCount").textContent = "Step " + (onboardIndex + 1) + " of " + ONBOARD_STEPS.length;
  const iconEl = document.getElementById("onboardEmoji");
  if (step.banner) iconEl.innerHTML = '<img src="' + step.banner + '" alt="' + (step.bannerAlt || "") + '" style="width:100%;height:auto;border-radius:16px;display:block" />';
  else if (step.image) iconEl.innerHTML = '<img src="' + step.image + '" alt="" style="width:88px;height:88px;border-radius:20px;object-fit:cover" />';
  else iconEl.textContent = step.emoji;
  document.getElementById("onboardTitle").textContent = step.title;
  document.getElementById("onboardBody").innerHTML = step.body;
  document.getElementById("onboardDots").innerHTML = ONBOARD_STEPS.map((_, i) => '<span class="onboard-dot' + (i === onboardIndex ? " active" : "") + '"></span>').join("");
  document.getElementById("onboardBack").style.visibility = onboardIndex === 0 ? "hidden" : "visible";
  document.getElementById("onboardNext").textContent = last ? "Got it. Let's go!" : "Next";
  document.getElementById("onboardGuide").hidden = !last;
  const hear = document.getElementById("onboardHear");
  if (hear) hear.hidden = onboardIndex !== 0;
}

function onboardFocusables() {
  const root = document.getElementById("onboardOverlay");
  return [...root.querySelectorAll("button, a[href], input, select, textarea")].filter(el => {
    if (el.hidden || el.closest("[hidden]")) return false;
    const s = getComputedStyle(el);
    return s.display !== "none" && s.visibility !== "hidden";
  });
}

function openOnboarding() {
  onboardIndex = 0;
  renderOnboarding();
  document.getElementById("app").inert = true;
  document.getElementById("drawer").inert = true;
  document.getElementById("onboardOverlay").classList.add("open");
  document.getElementById("onboardNext").focus();
}

function closeOnboarding() {
  document.getElementById("onboardOverlay").classList.remove("open");
  const drawerOpen = document.getElementById("drawer").classList.contains("open");
  document.getElementById("app").inert = drawerOpen;
  document.getElementById("drawer").inert = !drawerOpen;
  try { localStorage.setItem(ONBOARD_KEY, "1"); } catch (e) { /* private mode: just show again next time */ }
}

/** Connects every control to its handler. Called once after storage has loaded. */
function bindEvents() {
  const $ = (id) => document.getElementById(id);
  $("micToggleBtn").addEventListener("click", toggleMicrophone);
  $("hearDemoBtn").addEventListener("click", hearTranslation);
  document.querySelectorAll("[data-quick]").forEach(btn => btn.addEventListener("click", () => playSimulatedMeow(btn.dataset.quick)));

  // Voice
  $("personaSelect").addEventListener("change", (e) => {
    appState.persona = e.target.value;
    MeolloStore.saveSettings(appState);
    // Re-voice the card's line in the new persona (no speaking)
    if (lastResult && lastResult.key) {
      const meta = intentsOf(activeCat())[lastResult.key];
      lastResult.phrase = generatePhraseForIntent(lastResult.key, meta.label);
      renderCard();
    }
  });

  // Card
  $("confidencePill").addEventListener("click", () => {
    const panel = $("top3Panel");
    panel.hidden = !panel.hidden;
    $("confidencePill").setAttribute("aria-expanded", String(!panel.hidden));
  });
  $("replayBtn").addEventListener("click", () => {
    ensureAudioContext(); // inside the tap (iOS)
    if (lastResult && lastResult.phrase) speakPhrase(lastResult.phrase);
  });
  $("shareBtn").addEventListener("click", shareTranslation);

  // Dock: new custom meaning
  $("newMeaningForm").addEventListener("submit", (e) => { e.preventDefault(); addCustomMeaning($("customIntentInput").value); });
  $("newMeaningCancel").addEventListener("click", () => { $("newMeaningForm").hidden = true; });

  // Cats
  $("addCatBtn").addEventListener("click", () => { openDrawer("cats"); $("newCatName").focus(); });
  $("addCatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("newCatName").value.trim();
    if (!name) return;
    addCat(name.slice(0, 24));
    $("newCatName").value = "";
  });

  // Drawer
  $("openDrawerBtn").addEventListener("click", () => openDrawer());
  $("closeDrawerBtn").addEventListener("click", closeDrawer);
  $("backdrop").addEventListener("click", closeDrawer);
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => showTab(t.dataset.tab)));
  document.querySelectorAll(".sim-btn").forEach(btn => btn.addEventListener("click", () => {
    closeDrawer();
    playSimulatedMeow(btn.dataset.sim); // creates/resumes audio inside this tap
  }));
  $("demoAutoSeedBtn").addEventListener("click", seedDemoProfile);

  // Settings
  $("ownerNameInput").addEventListener("input", (e) => { appState.ownerName = e.target.value.trim() || "Human"; MeolloStore.saveSettings(appState); });
  $("autoSpeakCheckbox").addEventListener("change", (e) => { appState.autoSpeak = e.target.checked; MeolloStore.saveSettings(appState); });
  $("timePriorToggle").addEventListener("change", (e) => { appState.useTimePrior = e.target.checked; MeolloStore.saveSettings(appState); });
  $("testVoiceBtn").addEventListener("click", () => {
    ensureAudioContext();
    const owner = appState.ownerName || "Human";
    speakPhrase((PERSONAS[appState.persona] || PERSONAS.narrator).preview(activeCat().name, owner));
  });
  $("thresholdSlider").addEventListener("input", (e) => {
    // The slider is an OFFSET on the adaptive trigger: 0.08 (default) = 0 dB, the right end = +12 dB
    // (needs a louder meow above the room's noise floor), the left end ≈ -3 dB (more sensitive).
    const v = parseFloat(e.target.value);
    appState.sensitivity = v;
    detectorOffsetDb = (v - 0.08) / 0.27 * 12;
    if (detector) detector.offsetDb = detectorOffsetDb;
    $("thresholdVal").textContent = (detectorOffsetDb >= 0 ? "+" : "") + detectorOffsetDb.toFixed(0) + " dB";
    MeolloStore.saveSettings(appState);
  });
  $("howToBtn").addEventListener("click", () => { closeDrawer(); openOnboarding(); });
  armConfirm($("resetBtn"), resetAll);

  // Quick tour + mic help
  $("onboardSkip").addEventListener("click", closeOnboarding);
  $("onboardHear").addEventListener("click", () => { closeOnboarding(); hearTranslation(); });
  $("onboardBack").addEventListener("click", () => { if (onboardIndex > 0) { onboardIndex--; renderOnboarding(); } });
  $("onboardNext").addEventListener("click", () => {
    if (onboardIndex < ONBOARD_STEPS.length - 1) { onboardIndex++; renderOnboarding(); } else closeOnboarding();
  });
  $("micHelpClose").addEventListener("click", () => {
    hideMicHelp();
    quickMeowsOpen = true;
    renderQuickActions();
    const first = document.querySelector("#quickDeck button");
    if (first && !document.getElementById("quickDeck").hidden) first.focus();
  });
  document.addEventListener("keydown", (e) => {
    const overlay = document.getElementById("onboardOverlay");
    if (overlay.classList.contains("open") && e.key === "Tab") {
      const items = onboardFocusables();
      if (items.length) {
        const first = items[0], last = items[items.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || !overlay.contains(active))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (active === last || !overlay.contains(active))) { e.preventDefault(); first.focus(); }
      }
    }
    if (e.key !== "Escape") return;
    closeOnboarding(); hideMicHelp(); closeDrawer();
  });

  // iOS suspends audio when the page is hidden or a call comes in: resume on return.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return; // the spectrogram loop stops itself while hidden
    if (audioCtx && audioCtx.state !== "running") audioCtx.resume().catch(() => {});
    if (analyser && !animFrameId) startVisualizerLoop();
    if ("speechSynthesis" in window && window.speechSynthesis.paused) window.speechSynthesis.resume();
  });
}

/** Shows the small start-up error banner. "reset" adds a Reset app button. */
function showBootBanner(message, reset) {
  const banner = document.getElementById("bootError");
  if (!banner) return;
  document.getElementById("bootErrorText").textContent = message;
  document.getElementById("bootResetBtn").hidden = !reset;
  banner.hidden = false;
}

/** Runs fn; if it throws, logs and carries on so one broken panel cannot stop the rest. */
function safeStep(name, fn) {
  try { fn(); return true; }
  catch (err) { console.warn("Meollo start-up step failed: " + name, err); return false; }
}

/**
 * Reset app (from the error banner): clears settings, cats, samples and history, but KEEPS the
 * migration backups (meollo_profile_backup_v1, meollo_samples_backup_v1), then reloads.
 */
async function resetAppFromBanner() {
  try {
    if (Store.db) { await Store.clear("samples").catch(() => {}); await Store.clear("history").catch(() => {}); }
  } catch (e) { /* ignore */ }
  [MeolloStore.SETTINGS_KEY, MeolloStore.LEGACY_PROFILE_KEY, MeolloStore.FALLBACK_KEY]
    .forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } });
  location.reload();
}

/**
 * Start-up: draw the screen straight away with default settings, then load storage
 * (with the one-time migration) and redraw. Storage can never keep the screen blank:
 * every wait has a timeout (see meollo-store.js), every step is wrapped, and a failure
 * shows a small banner instead of a half-drawn screen.
 */
async function init() {
  window.meolloBootStarted = true;
  safeStep("voices", initVoices);

  // 1. First paint, before touching storage.
  const drawer = document.getElementById("drawer");
  drawer.inert = true;
  let bound = safeStep("controls", bindEvents);
  const bannerBtn = document.getElementById("bootResetBtn");
  if (bannerBtn) bannerBtn.addEventListener("click", resetAppFromBanner);
  const dismiss = document.getElementById("bootDismissBtn");
  if (dismiss) dismiss.addEventListener("click", () => { document.getElementById("bootError").hidden = true; });
  safeStep("settings controls", syncSettingsUI);
  safeStep("draw", renderAll);
  safeStep("card", renderCard);
  safeStep("tabs", () => showTab("test"));

  // 2. Storage + migration.
  let boot = null;
  try { boot = await MeolloStore.runMigration(); }
  catch (err) { console.warn("Storage start-up failed, running without saved data:", err); }
  let storageProblem = !boot || boot.failed;
  if (boot) {
    appState = boot.settings;
    storageReady = boot.idbReady;
    if (storageReady) {
      try {
        const rows = await Store.all("samples");
        allSamples = rows.filter(r => r && typeof r === "object").map(stripClip).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        const hist = (await Store.all("history")).filter(r => r && typeof r === "object").map(stripClip).sort((a, b) => b.time - a.time);
        const dropped = [];
        appState.cats.forEach(c => dropped.push(...MeolloStore.capHistory(hist, c.id, HISTORY_CAP).drop));
        meowHistory = hist.filter(r => !dropped.includes(r));
        for (const d of dropped) await Store.del("history", d.id).catch(() => {});
      } catch (err) { console.warn("Could not load saved meows:", err); storageProblem = true; }
    } else {
      allSamples = boot.fallbackSamples || [];
    }
  }

  // 3. Redraw with the saved data.
  if (!bound) bound = safeStep("controls", bindEvents);
  let drawn = safeStep("settings controls", syncSettingsUI);
  drawn = safeStep("draw", renderAll) && drawn;
  safeStep("card", renderCard);
  let seen = false;
  try { seen = !!localStorage.getItem(ONBOARD_KEY); } catch (e) { /* ignore */ }
  if (!seen) safeStep("quick tour", openOnboarding);
  if (!drawn || !bound) showBootBanner("Meollo could not draw everything. Your saved meows are safe.", true);
  else if (storageProblem) showBootBanner("Saved meows could not be loaded this time. Meollo still works, and your backup is kept.", true);
  else {
    // Meyda loads in the background; only complain if it is still missing (or failed) after a while.
    setTimeout(() => {
      if (!window.Meyda && document.getElementById("bootError").hidden) {
        showBootBanner("The sound analyser did not load, so listening is off for now. Check the connection and reload.", false);
      }
    }, 6000);
  }
  window.meolloReady = true;
}

init().catch((err) => {
  console.error("Meollo start-up failed:", err);
  showBootBanner("Meollo did not start properly. Your saved meows are safe.", true);
});
