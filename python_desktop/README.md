# TranslatAR - Desktop AI Video Player with Real-Time Arabic Subtitles

A production-ready desktop video player built with **PyQt6**, **python-vlc**, and **faster-whisper** (CTranslate2). It transcribes and translates spoken audio from any source language (English, French, Spanish, German, Japanese, etc.) into **Arabic in real-time** with styled subtitle overlays.

---

## 🚀 Features

- **Smooth Video Playback**: Backed by `python-vlc` (with automated fallback to `PyQt6.QtMultimedia`). Supports MP4, MKV, AVI, MOV, WEBM, FLV, TS.
- **AI Translation to Arabic**: Powered by `faster-whisper` (`task="translate"`, `language="ar"`) running on CTranslate2 with INT8/FP16 quantization.
- **Non-blocking Multithreading (`QThread`)**: Video rendering stays on the Main UI Thread at 60 FPS while audio chunking and neural network inference execute on a dedicated background thread.
- **Rolling Audio Chunker**: Splits audio into 3–5s overlapping chunks and uses lookahead buffering to prepare subtitles before the playhead reaches that segment.
- **RTL Arabic Subtitle Overlay**: Floating, semi-transparent high-contrast subtitle pill positioned at the bottom center of the video screen.
- **Live Interactive Transcript**: Click any dialogue line to seek directly to that moment; export complete subtitles to `.srt`.

---

## 📦 Installation & Setup

### 1. System Prerequisites

#### **FFmpeg** (Required for audio stream extraction):
- **Ubuntu/Debian**:
  ```bash
  sudo apt-get update && sudo apt-get install -y ffmpeg libvlc-dev vlc
  ```
- **macOS** (Homebrew):
  ```bash
  brew install ffmpeg vlc
  ```
- **Windows**:
  - Download FFmpeg from [gyan.dev](https://www.gyan.dev/ffmpeg/builds/) and add its `bin` folder to your system `PATH`.
  - Install VLC 64-bit from [videolan.org](https://www.videolan.org/vlc/).

### 2. Python Dependencies

Create a virtual environment and install dependencies:

```bash
python3 -m venv venv
source venv/bin/activate    # On Windows: venv\Scripts\activate

pip install --upgrade pip
pip install PyQt6 python-vlc faster-whisper numpy scipy soundfile
```

*(Optional GPU Acceleration with NVIDIA CUDA)*:
```bash
pip install torch --index-url https://download.pytorch.org/whl/cu121
```

---

## 🏃 Running the Application

```bash
python python_desktop/desktop_player.py
```

---

## 🧠 Multithreading Architecture

```text
+-------------------------------------------------------------------+
|                         MAIN UI THREAD                            |
|                                                                   |
|   +-----------------------------------------------------------+   |
|   |   PyQt6 Main Window (60 FPS)                              |   |
|   |   - Video Surface (VLC Native HW Window ID)               |   |
|   |   - Seek Timeline Slider (100ms sync timer)               |   |
|   |   - Floating Subtitle Overlay (RTL Cairo/Amiri Font)      |   |
|   |   - Live Transcript List (Click to seek)                  |   |
|   +-----------------------------▲-----------------------------+   |
|                                 |                                 |
|               PyQt Signals (Thread-Safe Event Loop)               |
|      subtitle_ready(dict)       |       status_updated(str)       |
+---------------------------------|---------------------------------+
                                  |
+---------------------------------|---------------------------------+
|                       BACKGROUND QTHREAD                          |
|                                                                   |
|   +-----------------------------------------------------------+   |
|   |   WhisperTranslationWorker (QThread)                      |   |
|   |                                                           |   |
|   |   1. Work Queue: Audio chunk indices [start, end]         |   |
|   |   2. 16kHz PCM Buffer: Slices 4-second numpy float32      |   |
|   |   3. faster-whisper (CTranslate2 INT8/FP16 Engine):       |   |
|   |      model.transcribe(chunk, task="translate", lang="ar") |   |
|   |   4. Parses segments & timestamps                         |   |
|   +-----------------------------------------------------------+   |
+-------------------------------------------------------------------+
```

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Left Arrow` | Seek backward 5 seconds |
| `Right Arrow` | Seek forward 5 seconds |
| `F` | Toggle Fullscreen |
| `M` | Mute / Unmute Audio |
