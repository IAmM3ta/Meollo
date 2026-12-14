<p align="center"><img src="assets/logo.jpg" alt="Meollo — Universal Cat Translator" width="420" /></p>

# 🐱 Meollo — Universal Cat Translator

**Meollo** is a client-side, zero-dependency web application that listens for feline vocalizations, extracts acoustic feature vectors in real time, learns what your cat's individual meows mean through quick human tagging, and translates them aloud using distinct character voice personas.

## ✨ Features

- **Launch splash:** the logo appears with a short launch sound (`assets/launch.m4a`). Browsers block sound before the first tap, so the splash plays it on tap when autoplay is refused.

* **Real-Time Web Audio Analyzer:** Uses the browser's `AudioContext` and `AnalyserNode` to capture ambient microphone audio, track RMS volume against an adjustable trigger gate, and render a live frequency/waveform visualizer.
* **Acoustic Feature Extraction:** Measures fundamental pitch contour ($F_0$), duration, spectral centroid (brightness), and pitch slope to build a personalized acoustic signature for each vocalization.
* **Interactive Training & Similarity Matching:** Tag incoming meows (*Hungry*, *Let Me Outside*, *Clean Litter Box*, *Want Attention*, or custom intents) to build a local vector store (`localStorage`) and match future vocalizations via weighted Euclidean/cosine distance.
* **Built-In Feline Vocalization Synthesizer:** Includes 4 pitch-swept cat meow generators (*Short Chirp*, *Long Low Demand*, *High Rising Plea*, and *Urgent Trill*) so you can test, calibrate, and demonstrate the app without a cat in the room.
* **Character Voice Personas (TTS):** Uses the Web Speech API (`speechSynthesis`) with pitch, rate, and phrasing tailored to distinct comedic personas—including *The Distinguished Narrator*, *Grumpy Victorian Butler*, *Dramatic Shakespearean*, and *Sassy Roommate*.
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
├── index.html          # Complete single-page application (UI, Web Audio engine, synthesizer, TTS)
├── README.md           # Project documentation and deployment guide
├── LICENSE             # MIT License
└── .gitignore          # Standard OS and editor ignore rules
```

## 🛠️ How It Works

1. **Capture & Gate:** When ambient RMS energy exceeds the user-configured trigger threshold, Meollo buffers frequency frames until the vocalization ends.
2. **Feature Vector:** Each captured clip is distilled into a normalized 4-dimensional acoustic descriptor: `[meanPitchHz, durationSec, pitchSlope, spectralBrightness]`.
3. **Intent Classification:** In **Live Translate** mode, incoming feature vectors are compared against your labeled training samples (or pre-loaded demo profiles) to find the closest intent match above the confidence threshold.
4. **Voice Synthesis:** Once an intent is matched, Meollo selects a randomized persona-specific phrase and speaks it aloud via `window.speechSynthesis`.

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.
