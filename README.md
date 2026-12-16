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

1. You tap **Listen** (or play a fake meow if there is no cat nearby).
2. Meollo detects a meow and works out its acoustic fingerprint.
3. You tap the pill at the bottom for what the meow meant, for example 🍗 *Hungry* or 🚪 *Outside*. One tap confirms a right guess, fixes a wrong one, or teaches a new meow.
4. Every new meow is compared with what you taught that cat. Meollo shows the likely meanings, says how sure it is, and speaks the best one.

There are no modes to switch between. It is one screen: a **Listen** button with a live spectrogram, a translation card, and the correction pills. **Hear a translation** on that card plays a funny line in one tap, then leaves the fake meows on the card. The menu (☰) holds the test meows, history, cats and settings.

If a meow sounds unlike anything you taught, Meollo does not guess. It says **Unknown meow** and offers a one-tap way to teach it.

## ✨ Features

### One screen
- **Listen hub.** A big **Listen** button inside two harmonic rings (they pulse while listening and turn teal), with a slim live spectrogram under it.
- **Translation card.** The meaning, a confidence pill, the translated line, a small acoustic line (pitch, length, contour) and **Speak** and **Share** buttons. Share uses the phone's share sheet, or copies to the clipboard.
- **Correction dock.** One row of pills at the bottom. Tap the one that matches what the meow meant. A "+1 cat" note confirms it was learned. The dashed **+** pill adds a meaning of your own.
- **Menu (☰).** A bottom drawer with four tabs: **Test**, **History**, **Cats** and **Settings**.

### Several cats
- **A profile per cat.** Each cat has its own taught meows, history and custom meanings, and its own model. Tap a cat's pill to switch. Switching re-reads the last meow with that cat's model, silently.
- **Add, rename, remove.** **+** next to the cat pills (or ☰ → Cats). Removing a cat deletes its meows. The last cat cannot be removed.
- **Sound library per cat.** ☰ → Cats shows what Meollo knows about the selected cat: each meaning's count, average pitch, length and contour, with **▶** to hear one and **Forget**.

### Teaching and translating
- **Teach by tapping.** Tag meows as *Hungry*, *Outside*, *Litter*, *Play*, or a meaning of your own. About five meows per meaning works well. Until a cat has two meanings, new meows show as "New meow" and Meollo just asks you to tag them.
- **Four translation voices.** *The Distinguished Narrator*, *Grumpy Victorian Butler*, *Dramatic Shakespearean Actor* and *Sassy Teenager*, each with its own pitch, speed and phrasing. Pick one at the top, and preview it in Settings.
- **No cat required.** Four synthesised test meows (*Short Chirp*, *Long Low Demand*, *High Rising Plea*, *Urgent Trill*) and a **Try demo** button (☰ → Test) that loads four demo meanings. Fake meows and the demo go through the same listening pipeline as the microphone.

### Listening, like a bird identification app
- **Live mel spectrogram.** A scrolling picture of the filtered microphone sound, with each detected meow shaded.
- **Top-3 guesses with confidence bars.** Tap the confidence pill on the card to expand the three most likely meanings and their confidence.
- **Unknown meow detection.** A sound that is not close to anything taught is reported as unknown, with a prompt to tap the right pill.
- **Meow history.** In ☰ → History: the last 50 meows of the selected cat, each with a spectrogram thumbnail, time, guess and ▶ replay. Tap ✓ if the guess was right, or pick the right meaning to fix it. Both turn that meow into a new example.
- **Time-of-day prior.** A small nudge toward *Hungry* around usual mealtimes (about 7:30 and 18:30), which can be switched off with **Use time of day**.
- **No repeat chatter.** The same meaning is not spoken again within 10 seconds.

### Friendly and private
- **First-run intro.** A 4-step Quick tour, plain labels, tap targets of at least 44 px, readable contrast, and clear help if the microphone is blocked.
- **How to use guide** (`guide.html`). Eight illustrated panels with Artie, a man and a woman, plus instructions, tips and a short FAQ.
- **Offline, private storage.** Taught meows and history are stored in the browser's IndexedDB, including the short audio clip of each meow, each tagged with its cat. Nothing leaves the device.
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

1. **Allow the microphone.** Tap **Listen**, then **Allow** when your phone asks.
2. **Listen.** Hold the phone about a foot (30 cm) from your cat in a quiet room.
3. **Tag it.** When a meow is caught, tap the pill that matches what it meant. Use the dashed **+** pill for a meaning of your own. The **Mic sensitivity** slider (☰ → Settings) adjusts how far above the room's background noise a sound must be to count as a meow. Move it right if background noise sets it off, and left if meows are missed.
4. **Translate.** Once a cat has two meanings, new meows are matched against what you taught and spoken aloud. Tap the confidence pill for the top 3 guesses.
5. **Check and correct.** Tap a different pill if the guess was wrong. Or open ☰ → **History**, replay a meow, confirm it with ✓, or fix the meaning. Meollo learns from every correction.
6. **Pick a voice.** Narrator, Butler, Shakespeare or Teenager, at the top of the page.
7. **More cats.** Tap **+** beside the cat names, give it a name, and teach it. Each cat keeps its own meows.

No cat nearby? Tap **Hear a translation** on the card, or open ☰ → **Test** and tap **Try demo** or a fake meow. You can reopen the intro any time with **❓ Quick tour** in Settings.

## 👂 How it listens

All audio processing happens in the browser, in `js/meollo-engine.js` and the audio code in `js/meollo-app.js`.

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
  CAT["Active cat's<br/>taught examples only"] --> KNN
  OLD["Older 5-number samples<br/>(feature version 1)"] --> LEG["Legacy matcher"]
  KNN --> MERGE["Blend"]
  LEG --> MERGE
  MERGE --> OUT{"Close enough?"}
  OUT -- yes --> SAY["Top-3 guesses<br/>speak best meaning"]
  OUT -- no --> UNK["Unknown meow<br/>one-tap teach"]
  SAY --> HIST["Meow history<br/>IndexedDB, last 50 per cat"]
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
- **Frames:** 25 ms (400 samples) with a Hann window, every 10 ms (160 samples), zero-padded to a 512-point FFT for [Meyda](https://meyda.js.org) **5.6.3** (included in the repository at `js/vendor/meyda.min.js`).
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
Every taught meow and every history entry is stored in IndexedDB (database `meollo`, stores `samples` and `history`) with its cat, its meaning, timestamp, **feature version**, fingerprint, the 5 legacy numbers and a short **16 kHz WAV clip**. History keeps the last **50** meows per cat and drops the oldest. Matching only ever looks at the selected cat's examples.

Because the raw clips are kept, a future feature version can recompute every fingerprint from the audio instead of asking you to teach again.

## 🔒 Privacy

- Audio is analysed live on the device and is **never uploaded**.
- Taught meows, clips and history are stored only in your browser (IndexedDB). Settings and cat names are in `localStorage`.
- There are no accounts, analytics or API keys.
- The app screen uses system fonts. Meyda 5.6.3 ships with the app, so listening does not depend on a CDN. (The static how to Meollo guide page also loads Google Fonts.)
- Clearing site data, or tapping **Reset data** twice, removes what Meollo has learned.

## 🔁 Data migration and reset

**Migration from older versions.** Earlier versions kept one profile, with taught meows as 5 numbers in `localStorage` (key `meollo_profile_v1`) and, later, in IndexedDB without a cat. On first load of this version:
1. **Backup first.** The old profile is copied word for word to `localStorage` key `meollo_profile_backup_v1`, and any old samples to `meollo_samples_backup_v1`. These copies are never deleted automatically.
2. **One cat is created** from the old profile. It keeps the old cat name (or becomes **Artie 🌙** if there was none), the owner name, voice, time-of-day setting and any custom meanings.
3. Old samples are written to IndexedDB marked **feature version 1**, and every sample and history row without a cat is assigned to that first cat.
4. The new settings (`meollo_settings_v2`) are written **last**. If anything fails halfway, the settings are not saved and the migration simply runs again next time. Rows already moved are skipped, so it is safe to repeat.

The old samples keep counting, matched in their own space and blended with new examples (see *Match*). Nothing is deleted unless you remove a meaning, remove a cat or reset.

**Reset.** **Reset data** (☰ → Settings) needs two taps. It clears every cat, all taught meows, custom meanings, history, the IndexedDB stores and the migration backups, then starts again with a fresh **Artie**.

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
├── index.html            # The single screen: markup and styles (plain CSS, system fonts, no build step)
├── js/
│   ├── meollo-engine.js  # Listening engine: resampler, endpoint detector, features, matching (also runs in Node)
│   ├── meollo-store.js   # Settings, cats, IndexedDB, and the one-time migration (pure parts also run in Node)
│   ├── meollo-voices.js  # The four voices, phrase templates, built-in meanings
│   ├── meollo-app.js     # Everything that touches the page: audio graph, spectrogram, fake meows,
│   │                     #   card, correction dock, cats, drawer, onboarding
│   └── vendor/meyda.min.js  # Meyda 5.6.3, vendored so feature extraction does not need a CDN
├── guide.html            # "How to use" guide with illustrated panels
├── test/
│   ├── engine.test.js    # Node unit tests for the engine
│   ├── store.test.js     # Node unit tests for cats, migration and the history cap
│   ├── synth.js          # Deterministic synthetic meows used by the tests
│   └── e2e.mjs           # Headless browser test (Playwright + Chrome), including layout checks
├── assets/
│   ├── logo.jpg          # Logo and mascot, Artie
│   ├── logo-splash.jpg   # Same logo, resized for the launch splash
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

**Cats, migration and history cap (Node, no dependencies):**

```bash
node test/store.test.js
```

**Headless browser test (Playwright + Chrome, phone size 390 × 844):**

```bash
npm install playwright-core          # uses /usr/bin/google-chrome; set CHROME=/path to override
python3 -m http.server 8765 &
node test/e2e.mjs http://localhost:8765/        # or https://iamm3ta.github.io/Meollo/
```

These cover the one-screen layout (no scrolling, 44 px targets, 16 px inputs, text contrast), the Quick tour, the drawer and its four tabs, migration of an old profile into the first cat with the backup first, the demo, fake meows through the real pipeline, repeat suppression, Unknown, one-tap teach, confirm / fix / custom meanings from the dock, the top-3 list, history (replay, confirm, fix), the per-cat library, adding, switching, renaming and removing cats with separate models, settings, Share (with its clipboard fallback), the microphone path, the two-tap reset and zero console errors. They also check that ☰, + New and Listen stay inside the screen at 320, 390 and 1280, that the pill row scrolls after a custom meaning, that an unconfirmed history row still shows its guess, and that landscape keeps a usable Listen button.

## 🗺️ Roadmap

- Real-device testing on iPhone Safari and Android Chrome, and tuning from those results.
- An installable PWA with offline caching.
- **Optional on-device model later:** a small embedding model (for example a quantised audio model running in the browser) could sit alongside the current fingerprints. It would still be trained from your taught meows and would still run on the device.
- Feeding-time settings for the time-of-day prior, so it can follow your own schedule.
- Export and import of a cat's taught meows as a file.
- Cat photos for the cat pills.

## 📝 Changelog

Recent changes, newest first:

- **Phone layout, splash, and a one-tap demo** (this release): the pill row scrolls instead of pushing ☰ off the screen; history rows keep their guess text on a narrow phone; landscape keeps a usable Listen button and scrolls; the splash can be skipped and never blocks for more than 9 seconds; Meyda is vendored and a failed analysis shows a toast; **Hear a translation** on the first screen speaks a line in one tap, then the fake meows sit on the card. A blocked microphone's "use the fake meows" button opens them.
- **Start-up hardening for iPhone** (this release): the screen is drawn before saved data is loaded; IndexedDB open and transactions have timeouts; damaged saved cat data is cleaned instead of stopping start-up; a failed migration falls back to the backup without deleting it; a small error banner with **Reset app** (keeps the backups) appears if start-up fails or takes too long; the launch splash always goes away; Meyda loads in the background so a slow CDN cannot hold up the app; local scripts carry a `?v=` query so caches fetch fresh copies; `height: 100vh` fallback before `100dvh`. New WebKit iPhone test: `test/webkit.mjs`.
- **One-screen layout and multiple cats** (this release): the main screen is rebuilt as a single phone screen with a Listen hub (harmonic rings and live spectrogram), a translation card with confidence pill, top-3, Speak and Share, and a correction dock of pills that confirms, fixes or teaches with one tap. The Teach / Translate modes are gone. Real per-cat profiles (add, rename, remove; own samples, history and model), with a backed-up, repeatable migration into a first cat. A bottom drawer holds Test, History, Cats (with the library) and Settings. Tailwind and web fonts are gone (system fonts; only Meyda is loaded from a CDN). Code split into `js/meollo-store.js`, `js/meollo-voices.js` and `js/meollo-app.js`. Phone-size end-to-end tests rewritten (84 checks) plus `test/store.test.js`.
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
