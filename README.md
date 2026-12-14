<p align="center"><img src="assets/logo.jpg" alt="Meollo — Universal Cat Translator" width="380" /></p>

# Meollo — Universal Cat Translator

<p align="center"><strong>Listen. Teach a few meows. Let Meollo tell you what your cat is asking for.</strong></p>

<p align="center">
  <a href="https://iamm3ta.github.io/Meollo/"><strong>▶ Open the live app</strong></a>
  &nbsp;·&nbsp;
  <a href="guide.html"><strong>Open the how to Meollo guide</strong></a>
  &nbsp;·&nbsp;
  <a href="#-how-it-listens">How it listens</a>
  &nbsp;·&nbsp;
  <a href="#-changelog">Changelog</a>
</p>

Meollo is a small web app that listens to your cat through the phone's microphone, finds each meow, and compares it with meows **you** have taught it. It then shows its best guesses and reads the top one aloud in the voice you picked: a narrator, a Victorian butler, a Shakespearean actor, or a teenager.

It runs entirely in the browser. There is no account, no server and no upload. Everything Meollo learns stays on your device.

<p align="center"><img src="assets/guide/panel-5-teach.jpg" alt="Artie meows while a man taps the meaning on the phone" width="620" /></p>

---

## 📋 Table of contents

- [What it does](#-what-it-does)
- [Features](#-features)
- [Quick start](#-quick-start)
- [How to use](#-how-to-use)
- [How it listens](#-how-it-listens)
- [Privacy](#-privacy)
- [Data migration and reset](#-data-migration-and-reset)
- [iPhone and Safari notes](#-iphone-and-safari-notes)
- [Project structure](#-project-structure)
- [Running the tests](#-running-the-tests)
- [Roadmap](#-roadmap)
- [Changelog](#-changelog)
- [License](#-license)

## 🐱 What it does

Every cat sounds a little different, and every cat uses its meows differently. Meollo does not ship with a fixed dictionary of cat sounds. Instead it learns **your** cat:

1. You tap **Listen to my cat** (or play a fake meow if there is no cat nearby).
2. Meollo detects a meow and works out its acoustic fingerprint.
3. In **1. Teach**, you tap what the meow meant, for example 🍗 *Hungry / Feed Me* or 🚪 *Let Me Outside*.
4. In **2. Translate**, new meows are compared with what you taught. Meollo ranks the likely meanings, shows how sure it is, and speaks the best one.

If a meow sounds unlike anything you taught, Meollo does not guess. It says **Unknown meow** and offers a one-tap way to teach it.

## ✨ Features

### Teaching and translating
- **Teach by tapping.** Tag meows as *Hungry / Feed Me*, *Let Me Outside*, *Clean Litter Box*, *Play / Attention*, or a meaning of your own. About five meows per meaning works well, and you need at least two meanings to translate.
- **Sound library.** Each taught meaning shows its sample count and its average pitch, length and contour. You can hear its phrase or forget it.
- **Four translation voices.** *The Distinguished Narrator*, *Grumpy Victorian Butler*, *Dramatic Shakespearean Actor* and *Sassy Teenager*, each with its own pitch, speed and phrasing. Use **Hear it** to preview a voice.
- **No cat required.** Four synthesised test meows (*Short Chirp*, *Long Low Demand*, *High Rising Plea*, *Urgent Trill*) and a **Try demo** button that loads four demo meanings. Fake meows and the demo go through the same listening pipeline as the microphone.

### Listening, like a bird identification app
- **Live mel spectrogram.** A scrolling picture of the filtered microphone sound, with each detected meow shaded.
- **Top-3 guesses with confidence bars.** Each translation lists the three most likely meanings and their confidence.
- **Unknown meow detection.** A sound that is not close to anything taught is reported as unknown, with one-tap "Teach this as…".
- **Meow history.** The last 50 meows, each with a spectrogram thumbnail, time, guess and ▶ replay. Tap ✓ if the guess was right, or pick the right meaning to fix it. Both turn that meow into a new example. History sits in a collapsed section so the iPhone screen stays tidy.
- **Time-of-day prior.** A small nudge toward *Hungry* around usual mealtimes (about 7:30 and 18:30), which can be switched off with **Use time of day**.
- **No repeat chatter.** The same meaning is not spoken again within 10 seconds.

### Friendly and private
- **First-run intro.** A 4-step Quick tour, a "what to do next" coach bar, plain labels, large tap targets, and clear help if the microphone is blocked.
- **How to use guide** (`guide.html`). Eight illustrated panels with Artie, a man and a woman, plus instructions, tips and a short FAQ.
- **Offline, private storage.** Taught meows and history are stored in the browser's IndexedDB, including the short audio clip of each meow. Nothing leaves the device.
- **Safe reset.** **Reset data** needs two taps, so a slip cannot erase everything.

## 🚀 Quick start

### Use the live app
Open **<https://iamm3ta.github.io/Meollo/>** in Safari on iPhone, or in Chrome, Edge or Firefox on desktop. The microphone only works on `https://` pages or `localhost`.

### Run it locally
Meollo is plain HTML, CSS and JavaScript, with no build step:

```bash
git clone https://github.com/IAmM3ta/Meollo.git
cd Meollo
python3 -m http.server 8080     # or: npx serve .
```

Then open <http://localhost:8080>.

### Host your own copy on GitHub Pages
1. Fork or push this repository to GitHub.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and click **Save**.

## 📖 How to use

<a href="guide.html">Open the how to Meollo guide</a> (live: <https://iamm3ta.github.io/Meollo/guide.html>)

1. **Allow the microphone.** Tap **Listen to my cat**, then **Allow** when your phone asks.
2. **Listen.** Hold the phone about a foot (30 cm) from your cat in a quiet room.
3. **Tag it.** In **1. Teach**, when a meow is caught, tap what it meant. The **Mic sensitivity** slider adjusts how far above the room's background noise a sound must be to count as a meow. Move it right if background noise sets it off, and left if meows are missed.
4. **Translate.** Switch to **2. Translate**. New meows are matched against what you taught and spoken aloud.
5. **Check and correct.** Open **🗂️ Meow history**. Replay a meow, confirm it with ✓, or fix the meaning. Meollo learns from every correction.
6. **Pick a voice.** Narrator, Butler, Shakespeare or Teenager, at the top of the page.

No cat nearby? Tap **Try demo**, or tap a fake meow and tag it as if your cat had meowed. You can reopen the intro any time with **❓ Quick tour**.

## 👂 How it listens

All audio processing happens in the browser, in `js/meollo-engine.js` and the audio code in `index.html`.

### Pipeline

```mermaid
flowchart LR
  MIC["Microphone<br/>(44.1 / 48 kHz)"] --> HP["High-pass<br/>150 Hz"] --> LP["Low-pass<br/>4 kHz"]
  LP --> AN["AnalyserNode<br/>live mel spectrogram"]
  LP --> CAP["AudioWorklet capture<br/>(ScriptProcessor fallback)<br/>2048-sample chunks"]
  CAP --> RS["StreamResampler<br/>→ 16 kHz"]
  RS --> DET["EndpointDetector<br/>adaptive noise floor<br/>hysteresis + 200 ms pre-roll"]
  DET --> FEAT["Features per meow<br/>Meyda 5.6.3: MFCC(13) + Δ + ΔΔ,<br/>centroid, flatness, RMS, pitch"]
  FEAT --> EMB["135-number fingerprint<br/>mean · spread · start/middle/end<br/>+ pitch, slope, duration"]
  EMB --> NORM["z-normalisation<br/>with shrinkage"]
  NORM --> KNN["Cosine kNN (k = 3)<br/>+ prototype check (5+ examples)<br/>+ time-of-day prior"]
  OLD["Older 5-number samples<br/>(feature version 1)"] --> LEG["Legacy matcher"]
  KNN --> MERGE["Blend"]
  LEG --> MERGE
  MERGE --> OUT{"Close enough?"}
  OUT -- yes --> SAY["Top-3 guesses<br/>speak best meaning"]
  OUT -- no --> UNK["Unknown meow<br/>one-tap teach"]
  SAY --> HIST["Meow history<br/>IndexedDB, last 50"]
  UNK --> HIST
```

### 1. Clean up the input
- The microphone signal passes through two `BiquadFilterNode`s: a **high-pass at 150 Hz** and a **low-pass at 4 kHz** (Q = 0.707). This removes low rumble, handling thumps and hiss, and keeps the range where cats' voices and their first resonances live.
- Microphone settings: `echoCancellation: true` (keeps the spoken translation out of the mic), `noiseSuppression: false` (speech-tuned suppression tends to swallow meows) and `autoGainControl: false` (a steady gain keeps the noise floor meaningful).
- The spectrogram reads the filtered signal from an `AnalyserNode` (FFT size 2048) and draws 64 mel rows from 150 Hz to 4.5 kHz at about 30 frames per second. It stops while the page is hidden.

### 2. Capture and resample
- An **`AudioWorklet`**, loaded from a Blob URL so the app stays static, batches audio into **2048-sample** chunks. Browsers without AudioWorklet fall back to `ScriptProcessorNode` (2048).
- `StreamResampler` converts each chunk to **16 kHz** by linear interpolation. The 4 kHz low-pass comes first, so this does not add audible aliasing.
- Detection pauses while Meollo is speaking or playing a fake meow or replay, so it does not translate itself.

### 3. Find each meow (endpoint detection)
The detector works on 10 ms hops of the 16 kHz stream.

| Setting | Value | Purpose |
|---|---|---|
| Warm-up | 250 ms | Learns the room before any trigger is allowed |
| Noise floor | EMA, α = 0.03, minimum 2×10⁻⁴ | Follows background noise; updated **only during silence** |
| Onset | floor × 10^((9 dB + slider offset) / 20), never below 0.0025 RMS | A meow starts when it rises above the room |
| Slider offset | about −3 dB to +12 dB (default 0 dB) | **Mic sensitivity** is an offset on the adaptive trigger |
| Offset | 4 dB below onset | Hysteresis: a meow with a dip is not cut in two |
| Hangover | 160 ms | Silence needed before a meow is closed |
| Minimum length | 200 ms | Shorter sounds (clicks) are ignored |
| Maximum length | 3000 ms | Longer sounds are cut; the floor moves toward them, since they are probably steady noise |
| Pre-roll | 200 ms ring buffer | Keeps the soft start of a chirp or trill |

### 4. Describe the meow (feature version 2)
- **Frames:** 25 ms (400 samples) with a Hann window, every 10 ms (160 samples), zero-padded to a 512-point FFT for [Meyda](https://meyda.js.org) **5.6.3** (pinned from jsDelivr).
- **Level normalisation:** each meow is scaled so its loudest frame has the same RMS, then given a fixed gain (×300). Meyda's MFCC uses log(1 + energy), which depends on level for quiet sounds, so this keeps a cat across the room matching the same cat up close.
- **Per frame (16 base values):**
  - 13 MFCCs (the shape of the spectrum), divided by 50;
  - spectral centroid in kHz (brightness);
  - spectral flatness ×4 (tonal to noisy, a harmonic-to-noise proxy);
  - log₁₀ RMS (loudness).
- **Change over time:** 13 deltas and 13 delta-deltas of the MFCCs (regression over ±2 frames), giving 42 values per frame.
- **Pitch:** autocorrelation on every second frame, searching 160–1250 Hz. It takes the first correlation peak that reaches 90% of the strongest one, which avoids octave errors.

These are combined into one **135-number fingerprint**:

| Indices | Contents | Size |
|---|---|---|
| 0–41 | Mean of the 42 per-frame values | 42 |
| 42–83 | Standard deviation of the 42 values | 42 |
| 84–131 | Mean of the 16 base values in the first, middle and last third | 48 |
| 132–134 | Mean pitch (kHz), pitch slope end minus start (kHz), duration (s) | 3 |

Loudness that depends on distance is removed: the means of MFCC c0 and log-RMS are set to zero, and their third-by-third values are measured relative to that mean, so the loudness contour is kept.

**Normalisation.** Each dimension is z-normalised using the stored examples and the current meow. The estimates are shrunk toward a prior (mean 0, typical spread per block, weight n₀ = 4), so matching behaves sensibly with only one or two examples. After normalising, block weights balance the dimensions: delta means ×0.3, pitch, slope and duration ×2.5, and the zeroed level terms ×0.

### 5. Match
- **Cosine kNN, k = 3.** The 3 nearest taught examples vote with weight 1 / (cosine distance + 0.05). A meaning that gets no vote in the top 3 still gets a small score (×0.25) from its closest example.
- **Prototype check.** Once a meaning has **5 or more** examples, its mean and spread (a diagonal Mahalanobis distance, variance shrunk toward 1) scale its score by 0.6 to 1.4.
- **Time-of-day prior.** *Hungry* is multiplied by up to **1.12** near **7:30** and **18:30** (Gaussian, width 1.4 h). It only tips close calls. The **Use time of day** switch turns it off.
- **Unknown rejection.** If the closest example of the winning meaning has cosine similarity below **0.40**, the result is **Unknown meow**.
- **Older samples.** Meows taught before this version have only 5 numbers (pitch, slope, duration, centroid, roughness). They are matched with the original weighted-distance method. If the new fingerprints also exist, they carry 75% of the vote, or 20% when they say "unknown" and an old sample scores at least 0.5. If only old samples exist, a sound is rejected when its best old-style score is below 0.15.
- **Repeat suppression.** The same meaning is not spoken again within **10 s**.

### 6. Remember
Every taught meow and every history entry is stored in IndexedDB (database `meollo`, stores `samples` and `history`) with its meaning, timestamp, **feature version**, fingerprint, the 5 legacy numbers and a short **16 kHz WAV clip**. History keeps the last **50** meows and drops the oldest.

Because the raw clips are kept, a future feature version can recompute every fingerprint from the audio instead of asking you to teach again.

## 🔒 Privacy

- Audio is analysed live on the device and is **never uploaded**.
- Taught meows, clips, history and settings are stored only in your browser (IndexedDB, with `localStorage` for settings).
- There are no accounts, analytics or API keys.
- The only outside request is for the page itself and its libraries (Tailwind CSS and Meyda from their CDNs).
- Clearing site data, or tapping **Reset data** twice, removes what Meollo has learned.

## 🔁 Data migration and reset

**Migration from older versions.** Earlier versions kept taught meows as 5 numbers in `localStorage` (key `meollo_profile_v1`). On first load of the new version:
1. The old samples are copied word for word to `localStorage` key `meollo_samples_backup_v1`. That copy is never deleted automatically.
2. They are written to IndexedDB marked **feature version 1**.
3. They keep counting, matched in their own space and blended with new examples (see *Match*).

Migration can run more than once safely: any old sample not yet in IndexedDB is added. Nothing is deleted unless you remove a meaning or reset.

**Reset.** **Reset data** (desktop header or phone footer) needs two taps. It clears the taught meows, custom meanings, history, IndexedDB and the migration backup, then returns to **1. Teach**.

## 📱 iPhone and Safari notes

- **Audio starts from a tap.** iOS only allows audio and speech to start inside a user gesture. Meollo creates and resumes its audio, plays a silent sample and unlocks speech on your first tap of Listen, a fake meow, Try demo or Hear it.
- **Screen lock pauses the mic.** iOS suspends audio when the screen locks or you switch apps. Meollo resumes when you return, but you may need to tap **Listen** again.
- **Speech may be quieter** while the microphone is on, because the mic and speaker share one audio session.
- **Private Browsing can limit IndexedDB.** Meollo then keeps taught meows in `localStorage`, and replay from history is unavailable.
- **A short pause** may follow each meow on older iPhones while it is analysed.
- **Testing so far:** the app has been tested automatically in headless Chrome only. Real-device checks on iPhone Safari are still to do.
- Add Meollo to the Home Screen from Safari's Share menu for a full-screen app icon.

## 📁 Project structure

```text
Meollo/
├── index.html            # Single-page app: UI, onboarding, audio graph, synthesizer, voices, storage
├── js/
│   └── meollo-engine.js  # Listening engine: resampler, endpoint detector, features, matching (also runs in Node)
├── guide.html            # "How to use" guide with illustrated panels
├── test/
│   ├── engine.test.js    # Node unit tests for the engine
│   ├── synth.js          # Deterministic synthetic meows used by the tests
│   └── e2e.mjs           # Headless browser test (Playwright + Chrome)
├── assets/
│   ├── logo.jpg          # Logo and mascot, Artie
│   ├── kitten.jpg        # Artie, used in the Quick tour
│   ├── step-translate.jpg# Quick tour step 3 illustration
│   ├── icon.jpg, favicon.png, apple-touch-icon.png
│   ├── launch.m4a        # Launch sound
│   └── guide/            # The 8 illustrated guide panels
├── README.md
├── LICENSE               # MIT License, © 2026 Memetic Media
└── .nojekyll             # Serve files as-is on GitHub Pages
```

## 🧪 Running the tests

**Engine unit tests (Node):**

```bash
npm install meyda@5.6.3
node test/engine.test.js
```

These cover resampling, the endpoint detector, loudness invariance, kNN accuracy, Unknown rejection of non-meows, the time prior, prototypes, legacy matching, repeat suppression and WAV round-trips (15 checks).

**Headless browser test (Playwright + Chrome):**

```bash
npm install playwright-core          # uses /usr/bin/google-chrome, or edit the path in the file
python3 -m http.server 8765 &
node test/e2e.mjs http://localhost:8765/
```

These cover migration of old samples, the demo, classification of fake meows, repeat suppression, Unknown and one-tap teach, the top-3 list, history (clips, confirm, correct, replay, 50-entry cap), the spectrogram, the two-tap reset, teaching from scratch, the microphone path and phone layout (22 checks).

## 🗺️ Roadmap

- Real-device testing on iPhone Safari and Android Chrome, and tuning from those results.
- An installable PWA with offline caching.
- **Optional on-device model later:** a small embedding model (for example a quantised audio model running in the browser) could sit alongside the current fingerprints. It would still be trained from your taught meows and would still run on the device.
- Feeding-time settings for the time-of-day prior, so it can follow your own schedule.
- Export and import of a cat's taught meows as a file.

## 📝 Changelog

Recent changes, newest first:

- **Bird-app style listening** (`4c8e6b5`): live scrolling mel spectrogram with detected meows shaded; top-3 meanings with confidence bars; collapsible Meow history with clips, thumbnails, replay and confirm/fix; time-of-day prior switch; README "How it listens".
- **Listening engine v2** (`5aaefbd`): Meyda 5.6.3 MFCC fingerprints; adaptive endpoint detector with hysteresis and pre-roll; band-pass filtering; AudioWorklet capture; IndexedDB storage with lossless migration of older samples; kNN matching with Unknown detection and one-tap teaching; repeat suppression; iOS audio unlock; unit and browser tests.
- **"Human" default** (`b6da334`): the owner name starts as "Human"; license holder set to Memetic Media.
- **Redrawn guide characters** (`c01022d`, `a7015cd`): all eight guide panels redrawn with two illustrated human characters, one person per panel, together with Artie; the bowl in panel 2 reduced to three kibbles.
- **Artie** (`7029fc3`): the mascot kitten is named Artie in the Quick tour and the How to use guide.
- **Step-3 illustration** (`776ba01`): the Quick tour's Translate step shows the brand kitten illustration, "MEOW! MRROW!" becoming "fEeD mE, hOoMaN!".
- **Guide naming and wording** (`00ddc41`, `43b9ebd`): "How to use" naming, the **❓ Quick tour** button, and guide links labelled "Open the how to Meollo guide".
- **Illustrated guide and brand kitten** (`eb96de0`, `01031e3`, `504e009`): guide panels redrawn with the official logo kitten; the brand kitten used as the intro icon.

## 📄 License

MIT License, © 2026 Memetic Media. See [`LICENSE`](LICENSE).
