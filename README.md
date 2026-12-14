<p align="center"><img src="assets/logo.jpg" alt="Meollo — Universal Cat Translator" width="420" /></p>

# Meollo — Universal Cat Translator

**Meollo** is a client-side, zero-dependency web application that listens for feline vocalizations, extracts acoustic feature vectors in real time, learns what your cat's individual meows mean through quick human tagging, and translates them aloud using distinct character voice personas.

## 📖 How to use

**Live app:** <https://iamm3ta.github.io/Meollo/>  ·  **How to use:** [guide.html](guide.html) (live: <https://iamm3ta.github.io/Meollo/guide.html>)

The "How to use" guide has eight illustrated instruction panels (3 a.m. zoomies, the half-full bowl, the glass at the edge of the table, the door paradox, teaching a new meow, the Shakespeare voice, hairball brace position, and purr), plus real step-by-step instructions, tips, and a short FAQ.

The short version:

1. **Allow the microphone.** Tap **Listen to my cat** and tap **Allow** when your phone asks. (The page must be on `https://`.)
2. **Listen.** Hold the phone about a foot (30 cm) from your cat in a quiet room.
3. **Tag it.** When a meow is heard, tap what it meant. About 5 meows per meaning works best, and you need at least 2 meanings.
4. **Translate.** Switch to **2. Translate**. Meollo matches new meows to what you taught it and speaks them.
5. **Pick a voice.** Butler, Narrator, Shakespeare, or Teenager.

No cat nearby? Tap **Try demo** or one of the fake meow buttons. A first-run intro appears on your first visit and can be reopened any time from the **How to use** button. Everything stays on your device.

## ✨ Features

- **Friendly first run:** a 4-step intro, a "what to do next" coach bar, plain-language labels, big tap targets, and clear microphone-permission help for iPhone.
- **How to use guide:** `guide.html`, with illustrated instruction panels.
- **Launch splash:** the logo appears with a short launch sound (`assets/launch.m4a`). Browsers block sound before the first tap, so the splash plays it on tap when autoplay is refused.

* **Live spectrogram:** a scrolling mel spectrogram of the filtered microphone input, with each detected meow shaded, like a bird identification app.
* **Rich meow fingerprints:** MFCCs with deltas, spectral centroid, loudness contour, noisiness and the pitch contour, summarised into one fixed-length vector per meow (see *How it listens*).
* **Teach, then match:** tag meows (*Hungry*, *Let Me Outside*, *Clean Litter Box*, *Play / Attention*, or your own meanings). Meollo ranks the top 3 meanings with confidence bars, says the best one, and answers "Unknown meow" with one-tap teaching when a sound is new.
* **Meow history:** the last 50 meows with a spectrogram thumbnail, time, guess and replay. Confirm or correct a guess and it becomes a new example.
* **Built-In Feline Vocalization Synthesizer:** Includes 4 pitch-swept cat meow generators (*Short Chirp*, *Long Low Demand*, *High Rising Plea*, and *Urgent Trill*) so you can test, calibrate, and demonstrate the app without a cat in the room.
* **Character Voice Personas (TTS):** Uses the Web Speech API (`speechSynthesis`) with pitch, rate, and phrasing tailored to distinct character personas—including *The Distinguished Narrator*, *Grumpy Victorian Butler*, *Dramatic Shakespearean*, and *Sassy Roommate*.
* **100% Local & Private:** All audio processing, feature clustering, and profile data stay strictly in your browser—no cloud uploads or API keys required.

## 🚀 Quick Start

Because Meollo is built with vanilla HTML5, CSS3, and ES6+ JavaScript, there is no build step or package installation required.

### Option 1: Run Locally with Python or Node
Modern browsers require a secure context (`localhost` or `https://`) to grant microphone access (`navigator.mediaDevices.getUserMedia`). Serve the folder locally:

```bash
# Using Python 3
python3 -m http.server 8080

# Or using Node.js (npx)
npx serve .
```

Then open `http://localhost:8080` in your browser.

### Option 2: Deploy to GitHub Pages
1. Push this repository to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
4. Your live HTTPS app will be available at `https://iamm3ta.github.io/Meollo/`.

## 📁 Repository Structure

```text
meollo/
├── index.html          # Single-page app (UI, onboarding, audio graph, synthesizer, TTS, storage)
├── js/meollo-engine.js # Listening engine: resampler, endpoint detector, features, matching (also runs in node)
├── test/               # engine.test.js (node unit tests), synth.js (test meows), e2e.mjs (headless browser test)
├── guide.html          # "How to use" guide (plain CSS, no build step)
├── assets/             # Logo, icons, launch sound
│   └── guide/          # The 8 illustrated guide panels (JPG, under 150 KB each)
├── README.md           # Project documentation and deployment guide
├── LICENSE             # MIT License
└── .gitignore          # Standard OS and editor ignore rules
```

## 👂 How it listens

Everything runs in the browser. No audio leaves the phone.

**1. Clean up the input.** The microphone goes through a 150 Hz high-pass and a 4 kHz low-pass filter (`BiquadFilterNode`). That removes fridge hum, handling thumps and hiss and keeps the range where cats' voices and their first resonances live. Browser noise suppression is switched off because it is tuned for speech and tends to swallow meows.

**2. Grab the audio.** An `AudioWorklet` (loaded from a Blob URL, so the app stays one static page) hands over audio in 2048-sample chunks. Older browsers fall back to `ScriptProcessorNode`. Chunks are resampled to 16 kHz.

**3. Find where a meow starts and stops (endpoint detection).**
- An adaptive noise floor follows the room's background level, updated only while nothing is happening, so the meow itself never raises it.
- A meow starts when the level rises 9 dB above that floor. The **Mic sensitivity** slider shifts this by about -3 to +12 dB.
- It ends only after the level stays 4 dB lower for 160 ms (hysteresis), so a meow with a dip is not cut in two.
- Sounds shorter than 0.2 s (clicks) are ignored. Anything longer than 3 s is cut.
- A 200 ms pre-roll buffer keeps the soft start of each meow.
- While Meollo itself is talking or playing a fake meow, detection pauses so it does not translate itself.

**4. Describe the meow (feature version 2).** Each meow is cut into 25 ms frames every 10 ms. [Meyda](https://meyda.js.org) (5.6.3, pinned) gives 13 MFCCs (the shape of the sound's spectrum) plus their deltas and delta-deltas (how that shape moves), the spectral centroid (brightness), RMS (loudness) and spectral flatness (how noisy or breathy versus tonal it is). These are summarised into one 135-number vector:
- mean and spread over the whole meow;
- the averages of its first, middle and last third, which capture rises and falls;
- mean pitch, pitch slope and duration.

Each meow is scaled to the same loudness first, so a cat across the room matches the same cat up close. The vector is then z-normalised against your own examples, with a gentle default for the first few.

**5. Match.**
- Cosine similarity against every taught example, with the 3 nearest voting by closeness (kNN, k = 3).
- Once a meaning has 5 or more examples, its average and spread (a prototype with a diagonal Mahalanobis distance) also adjust the vote.
- If even the closest example is not similar enough, Meollo says **Unknown meow** instead of guessing, and offers one-tap "Teach this as…".
- The same meaning is not spoken again within 10 seconds.
- **Context (time of day):** like a bird app that knows the season and place, Meollo gives *Hungry* a small nudge (at most +12 %) around 7:30 and 18:30. It only tips close calls and can be switched off under the translation card.

**6. Storage and upgrades.** Taught meows and the history live in IndexedDB with their meaning, time, feature version and a short 16 kHz WAV clip. History keeps the last 50 meows and drops the oldest. Because the raw clips are kept, a future feature version can recompute every fingerprint from the audio instead of asking you to teach again.

Meows taught with older versions of Meollo were stored as 5 numbers in `localStorage`. On first load they are copied into IndexedDB as **feature version 1**, and a verbatim backup stays in `localStorage` under `meollo_samples_backup_v1`. They keep counting: they are matched with the original method in their own space and blended with the new one. Nothing is deleted unless you remove a meaning or use the two-tap **Reset data**, which also clears IndexedDB.

**Fake meows and the demo** are synthesised twice: once out loud, and once offline through the same filters, detector and feature pipeline as the microphone. Trying the demo therefore exercises the real engine.

**Tests:** `node test/engine.test.js` (needs `meyda` installed) and `node test/e2e.mjs http://localhost:8765/` (needs `playwright-core` and Chrome).

### Known iPhone limits
- Audio and speech can only start from a tap. Meollo unlocks both when you first tap Listen, a fake meow, Try demo or Hear it.
- iOS pauses the microphone when the screen locks or you switch apps. Meollo resumes the audio when you come back, but you may need to tap **Listen** again.
- The microphone and the speaker share one audio session, so on some iPhones the spoken translation is quieter while listening.
- Safari in Private Browsing can limit IndexedDB. Meollo then keeps taught meows in `localStorage` and replay is unavailable.
- Each meow is analysed right after it ends. On older iPhones expect a short pause before the translation.

## 🛠️ How It Works

1. **Capture:** the band-passed microphone feeds an adaptive endpoint detector that finds each meow (see *How it listens*).
2. **Fingerprint:** each meow becomes a 135-number vector of MFCCs, deltas, brightness, loudness, noisiness and pitch contour.
3. **Match:** in **Translate** mode the vector is compared with your taught examples (kNN with Unknown rejection); the top 3 meanings are shown.
4. **Voice Synthesis:** Once an intent is matched, Meollo selects a randomized persona-specific phrase and speaks it aloud via `window.speechSynthesis`.

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.
