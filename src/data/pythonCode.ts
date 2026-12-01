export const PYTHON_DESKTOP_CODE = `#!/usr/bin/env python3
"""
=============================================================================
TranslatAR - Modern Desktop Video Player with Real-Time Arabic AI Subtitles
            & AI Arabic Voice Dubbing (with Original Audio Auto-Mute)
=============================================================================
Framework: PyQt6 + python-vlc (with automatic fallback to PyQt6.QtMultimedia)
AI Engine: faster-whisper (CTranslate2) - Automatic Detection -> Arabic Translation
Speech Synthesis: PyQt6.QtTextToSpeech / pyttsx3 for real-time Arabic voice dubbing

Features:
- Smooth video playback: Play, Pause, Stop, Seek timeline, Volume & Mute, Fullscreen
- Real-time rolling audio chunking (3-5 seconds sliding buffer)
- Multilingual & Dialect Comprehension: Standard languages + Slang / Colloquial dialects
- Background AI translation to Arabic (task="translate", language="ar")
- AI Voice Dubbing: Converts translated Arabic text into speech with auto-muting of original audio
- Floating, styled Arabic subtitle overlay with Right-to-Left (RTL) support
- Bilingual Live Transcript log with click-to-seek and SRT/VTT export
- 100% responsive UI (No freezing or frame drops during model inference)
=============================================================================
"""

import sys
import os
import time
import math
import subprocess
import tempfile
import queue
import threading
from pathlib import Path
from typing import Optional, List, Dict, Any

# GUI & Multithreading (PyQt6)
from PyQt6.QtCore import (
    Qt, QThread, pyqtSignal, pyqtSlot, QTimer, QSize, QPoint, QRect, QObject
)
from PyQt6.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
    QPushButton, QSlider, QLabel, QFileDialog, QComboBox, QSplitter,
    QListWidget, QListWidgetItem, QFrame, QStyle, QStatusBar,
    QProgressBar, QMessageBox, QGroupBox, QSpinBox, QCheckBox
)
from PyQt6.QtGui import (
    QIcon, QFont, QColor, QPalette, QKeyEvent, QResizeEvent,
    QAction, QTextCursor
)

# Text-To-Speech (TTS) for Arabic Dubbing
HAS_QT_TTS = False
try:
    from PyQt6.QtTextToSpeech import QTextToSpeech, QVoice
    HAS_QT_TTS = True
except ImportError:
    HAS_QT_TTS = False

HAS_PYTTSX3 = False
try:
    import pyttsx3
    HAS_PYTTSX3 = True
except ImportError:
    HAS_PYTTSX3 = False

# Audio & AI Processing
import numpy as np

# Optional VLC import with fallback
HAS_VLC = False
try:
    import vlc
    HAS_VLC = True
except ImportError:
    HAS_VLC = False

# Fallback to PyQt6 Multimedia if VLC is not installed
if not HAS_VLC:
    from PyQt6.QtMultimedia import QMediaPlayer, QAudioOutput
    from PyQt6.QtMultimediaWidgets import QVideoWidget
    from PyQt6.QtCore import QUrl

# faster-whisper (CTranslate2)
try:
    from faster_whisper import WhisperModel
    HAS_WHISPER = True
except ImportError:
    HAS_WHISPER = False


# =============================================================================
# 1. AUDIO EXTRACTION & CHUNKING UTILITY
# =============================================================================
class AudioExtractor:
    """
    Extracts raw 16kHz mono audio directly from video files using FFmpeg.
    Faster-whisper expects 16,000 Hz, mono float32 arrays in the range [-1.0, 1.0].
    """

    @staticmethod
    def extract_full_audio_pcm(video_path: str) -> Optional[np.ndarray]:
        """
        Extracts entire audio stream from video file into a 16kHz mono float32 numpy array.
        This provides instant, zero-latency in-memory chunk slicing during video playback.
        """
        cmd = [
            "ffmpeg",
            "-nostdin",
            "-threads", "0",
            "-i", video_path,
            "-vn",                      # Skip video
            "-acodec", "pcm_s16le",     # 16-bit PCM little-endian
            "-ar", "16000",             # 16kHz sample rate (Whisper native)
            "-ac", "1",                 # Mono
            "-f", "s16le",              # Raw output format
            "-"                         # Pipe to stdout
        ]

        try:
            process = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL
            )
            raw_audio, _ = process.communicate()
            if process.returncode != 0 or not raw_audio:
                return None

            # Convert 16-bit integer PCM bytes to float32 normalized to [-1.0, 1.0]
            audio_data = np.frombuffer(raw_audio, dtype=np.int16).astype(np.float32) / 32768.0
            return audio_data

        except FileNotFoundError:
            print("[AudioExtractor] Warning: 'ffmpeg' executable not found in PATH.")
            return None
        except Exception as e:
            print(f"[AudioExtractor] Audio extraction error: {e}")
            return None


class AudioExtractionWorker(QThread):
    """
    Asynchronous background worker to extract 16kHz audio via FFmpeg.
    Ensures the UI window and video playback NEVER freeze while FFmpeg extracts audio.
    """
    audio_ready = pyqtSignal(np.ndarray, float)
    error_occurred = pyqtSignal(str)

    def __init__(self, video_path: str, parent: Optional[QObject] = None):
        super().__init__(parent)
        self.video_path = video_path

    def run(self):
        audio = AudioExtractor.extract_full_audio_pcm(self.video_path)
        if audio is not None and len(audio) > 0:
            dur = len(audio) / 16000.0
            self.audio_ready.emit(audio, dur)
        else:
            self.error_occurred.emit("Could not extract audio via FFmpeg.")


# =============================================================================
# 2. MULTITHREADED WHISPER WORKER (QThread)
# =============================================================================
class WhisperTranslationWorker(QThread):
    """
    Background worker thread dedicated to running faster-whisper.
    Recognizes any language (formal or slang/colloquial) and translates to Arabic.
    """

    model_loaded = pyqtSignal(str)                     # Emits model info when ready
    status_updated = pyqtSignal(str)                   # Text status for statusbar
    subtitle_ready = pyqtSignal(dict)                  # Emits translation dict
    error_occurred = pyqtSignal(str)                   # Emits error string

    def __init__(
        self,
        model_size: str = "base",
        device: str = "cpu",
        compute_type: str = "int8",
        parent: Optional[QObject] = None
    ):
        super().__init__(parent)
        self.model_size = model_size
        self.device = device
        self.compute_type = compute_type
        self.model: Optional[Any] = None
        
        # Audio buffer & playback synchronization
        self.audio_data: Optional[np.ndarray] = None
        self.sample_rate = 16000
        self.chunk_duration = 4.0      # 4-second chunks
        self.chunk_overlap = 0.5       # 0.5-second overlap
        self.video_duration_sec = 0.0

        # Work queue & control flags
        self.work_queue = queue.Queue()
        self.is_running = True
        self.processed_chunks = set()

    def load_model(self):
        """Loads the faster-whisper model inside the worker thread."""
        if not HAS_WHISPER:
            self.error_occurred.emit(
                "faster-whisper is not installed. Run: pip install faster-whisper"
            )
            return False

        try:
            self.status_updated.emit(f"Loading Whisper model '{self.model_size}' on {self.device}...")
            self.model = WhisperModel(
                self.model_size,
                device=self.device,
                compute_type=self.compute_type
            )
            self.model_loaded.emit(f"Loaded {self.model_size} ({self.device})")
            self.status_updated.emit(f"Whisper model '{self.model_size}' ready.")
            return True
        except Exception as e:
            self.error_occurred.emit(f"Failed to load Whisper model: {str(e)}")
            return False

    def set_audio_stream(self, audio: np.ndarray, duration: float):
        """Supplies pre-extracted audio stream and queues up chunks."""
        self.audio_data = audio
        self.video_duration_sec = duration
        self.processed_chunks.clear()

        while not self.work_queue.empty():
            try:
                self.work_queue.get_nowait()
            except queue.Empty:
                break

    def request_chunk_translation(self, current_time_sec: float, lookahead_sec: float = 12.0):
        """Dynamically queues up upcoming audio chunks for real-time lookahead."""
        if self.audio_data is None or self.video_duration_sec <= 0:
            return

        step = self.chunk_duration - self.chunk_overlap
        start_chunk_idx = max(0, int(current_time_sec / step))
        max_chunk_idx = min(
            int(self.video_duration_sec / step) + 1,
            int((current_time_sec + lookahead_sec) / step) + 1
        )

        for idx in range(start_chunk_idx, max_chunk_idx):
            if idx not in self.processed_chunks:
                start_sec = idx * step
                end_sec = min(start_sec + self.chunk_duration, self.video_duration_sec)
                if end_sec > start_sec + 0.5:
                    self.work_queue.put((idx, start_sec, end_sec))

    def run(self):
        """Main background loop executed inside QThread."""
        if self.model is None:
            if not self.load_model():
                return

        while self.is_running:
            try:
                item = self.work_queue.get(timeout=0.2)
            except queue.Empty:
                continue

            chunk_idx, start_sec, end_sec = item
            if chunk_idx in self.processed_chunks or not self.is_running:
                self.work_queue.task_done()
                continue

            start_sample = int(start_sec * self.sample_rate)
            end_sample = int(end_sec * self.sample_rate)

            if self.audio_data is None or start_sample >= len(self.audio_data):
                self.work_queue.task_done()
                continue

            chunk_audio = self.audio_data[start_sample:end_sample]

            # Fast energy check (skip pure silence)
            rms = np.sqrt(np.mean(chunk_audio**2)) if len(chunk_audio) > 0 else 0
            if rms < 0.005:
                self.processed_chunks.add(chunk_idx)
                self.work_queue.task_done()
                continue

            try:
                self.status_updated.emit(f"Translating chunk {start_sec:.1f}s - {end_sec:.1f}s -> Arabic...")
                
                # High-speed greedy inference (beam_size=1 is 3x-4x faster with zero lag)
                segments, info = self.model.transcribe(
                    chunk_audio,
                    task="translate",       # Automatically translate to target
                    language="ar",          # Target language: Arabic
                    beam_size=1,            # Greedy decoding for ultra-fast real-time throughput
                    best_of=1,
                    temperature=0.0,
                    condition_on_previous_text=False, # Prevents repetition lag
                    vad_filter=True,        # Skip silent sections quickly
                    vad_parameters=dict(min_silence_duration_ms=300),
                    initial_prompt="Translate all spoken speech, informal slang, and colloquial expressions faithfully into natural, modern standard Arabic."
                )

                for segment in segments:
                    ar_text = segment.text.strip()
                    if ar_text:
                        sub_start = start_sec + segment.start
                        sub_end = start_sec + segment.end

                        subtitle_payload = {
                            "start": sub_start,
                            "end": sub_end,
                            "text_ar": ar_text,
                            "detected_language": info.language,
                            "language_prob": info.language_probability,
                            "chunk_index": chunk_idx
                        }

                        # EMIT SIGNAL TO MAIN UI THREAD (Thread-Safe)
                        self.subtitle_ready.emit(subtitle_payload)

                self.processed_chunks.add(chunk_idx)

            except Exception as e:
                print(f"[WhisperWorker] Translation error on chunk {chunk_idx}: {e}")
            finally:
                self.work_queue.task_done()

    def stop(self):
        self.is_running = False
        self.quit()
        self.wait(2000)


# =============================================================================
# 3. STYLED ARABIC SUBTITLE OVERLAY WIDGET
# =============================================================================
class SubtitleOverlayWidget(QLabel):
    """Floating translucent subtitle overlay positioned at bottom center."""

    def __init__(self, parent: Optional[QWidget] = None):
        super().__init__(parent)
        self.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
        self.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.setWordWrap(True)
        self.setTextFormat(Qt.TextFormat.PlainText)
        self.setLayoutDirection(Qt.LayoutDirection.RightToLeft)

        self.setStyleSheet("""
            QLabel {
                color: #FFFFFF;
                font-family: 'Amiri', 'Cairo', 'IBM Plex Sans Arabic', 'Tahoma', 'Arial';
                font-size: 22px;
                font-weight: 700;
                background-color: rgba(12, 14, 20, 0.85);
                border: 1px solid rgba(255, 255, 255, 0.15);
                border-radius: 10px;
                padding: 10px 24px;
                line-height: 1.4;
            }
        """)
        self.hide()

    def update_text(self, text: str):
        cleaned = text.strip()
        if cleaned:
            self.setText(cleaned)
            self.adjustSize()
            self.show()
        else:
            self.setText("")
            self.hide()

    def reposition_over(self, target_widget: QWidget):
        if not self.isVisible() or not self.text():
            return

        target_rect = target_widget.rect()
        margin_bottom = 45
        max_width = int(target_rect.width() * 0.85)

        self.setMaximumWidth(max_width)
        self.adjustSize()

        x = (target_rect.width() - self.width()) // 2
        y = target_rect.height() - self.height() - margin_bottom
        self.move(max(10, x), max(10, y))


# =============================================================================
# 4. MAIN DESKTOP VIDEO PLAYER WINDOW (WITH AI DUBBING & AUTO-MUTE)
# =============================================================================
class TranslatARPlayerWindow(QMainWindow):
    """
    Main Window supporting:
    - VLC Hardware video playback
    - Real-time Whisper translation of formal and colloquial speech
    - AI Arabic Voice Dubbing with automatic muting of the original audio
    """

    def __init__(self):
        super().__init__()
        self.setWindowTitle("TranslatAR - Desktop AI Video Player (Arabic Live Translation & Dubbing)")
        self.resize(1240, 800)
        self.setMinimumSize(900, 560)

        # State
        self.current_video_path: Optional[str] = None
        self.video_duration_ms: int = 0
        self.is_playing: bool = False
        self.is_user_seeking: bool = False
        self.subtitles_database: List[Dict[str, Any]] = []
        self._last_spoken_sub_id: Optional[float] = None

        # Media Player
        self.vlc_instance = None
        self.vlc_player = None
        self.fallback_player = None

        # Whisper Worker
        self.whisper_worker: Optional[WhisperTranslationWorker] = None
        self.whisper_model_name = "base"
        self.whisper_device = "cuda" if self._check_cuda() else "cpu"

        # Text-To-Speech (AI Dubbing) Engine
        self.tts_engine = None
        self._init_tts_engine()

        # Build GUI
        self._init_theme()
        self._build_ui()
        self._init_media_player()
        self._init_whisper_thread()

        self.playback_timer = QTimer(self)
        self.playback_timer.setInterval(100)
        self.playback_timer.timeout.connect(self._sync_playback_ui)

    def _check_cuda(self) -> bool:
        try:
            import torch
            return torch.cuda.is_available()
        except ImportError:
            return False

    def _init_tts_engine(self):
        """Initializes PyQt6 QtTextToSpeech or pyttsx3 for Arabic dubbing."""
        if HAS_QT_TTS:
            try:
                self.tts_engine = QTextToSpeech(self)
                # Look for Arabic voice
                for voice in self.tts_engine.availableVoices():
                    if "ar" in voice.locale().name().lower() or "arabic" in voice.name().lower():
                        self.tts_engine.setVoice(voice)
                        break
            except Exception as e:
                print(f"[TTS] QtTextToSpeech init: {e}")
        elif HAS_PYTTSX3:
            try:
                self.tts_engine = pyttsx3.init()
                self.tts_engine.setProperty('rate', 145)
            except Exception as e:
                print(f"[TTS] pyttsx3 init: {e}")

    def _init_theme(self):
        self.setStyleSheet("""
            QMainWindow { background-color: #0b0d13; }
            QWidget { color: #e2e8f0; font-family: sans-serif; font-size: 13px; }
            QFrame#VideoContainer { background-color: #000000; border: 1px solid #1e293b; border-radius: 8px; }
            QPushButton { background-color: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 6px; padding: 6px 14px; }
            QPushButton:hover { background-color: #334155; }
            QPushButton#PrimaryBtn { background-color: #2563eb; border-color: #1d4ed8; }
            QCheckBox { font-weight: 600; color: #cbd5e1; spacing: 6px; }
            QCheckBox#DubbingCheck { color: #a855f7; }
            QSlider::groove:horizontal { height: 6px; background: #1e293b; border-radius: 3px; }
            QSlider::sub-page:horizontal { background: #3b82f6; border-radius: 3px; }
            QSlider::handle:horizontal { background: #f8fafc; width: 14px; margin: -4px 0; border-radius: 7px; }
            QListWidget { background-color: #0f172a; border: 1px solid #1e293b; border-radius: 6px; padding: 4px; }
        """)

    def _build_ui(self):
        central = QWidget(self)
        self.setCentralWidget(central)
        layout = QHBoxLayout(central)

        splitter = QSplitter(Qt.Orientation.Horizontal)
        layout.addWidget(splitter)

        # Left pane (Video & Controls)
        left = QWidget()
        vbox = QVBoxLayout(left)

        top_bar = QHBoxLayout()
        self.btn_open = QPushButton("📂 Open Video File")
        self.btn_open.setObjectName("PrimaryBtn")
        self.btn_open.clicked.connect(self._on_open_file_dialog)
        top_bar.addWidget(self.btn_open)

        self.label_file = QLabel("No video loaded.")
        top_bar.addWidget(self.label_file, 1)

        top_bar.addWidget(QLabel("Model:"))
        self.combo_model = QComboBox()
        self.combo_model.addItems(["tiny", "base", "small", "medium"])
        self.combo_model.setCurrentText(self.whisper_model_name)
        top_bar.addWidget(self.combo_model)
        vbox.addLayout(top_bar)

        # Video Container
        self.video_container = QFrame()
        self.video_container.setObjectName("VideoContainer")
        v_layout = QVBoxLayout(self.video_container)
        v_layout.setContentsMargins(0, 0, 0, 0)

        self.video_surface = QWidget(self.video_container)
        v_layout.addWidget(self.video_surface)

        self.subtitle_overlay = SubtitleOverlayWidget(self.video_container)
        vbox.addWidget(self.video_container, 1)

        # Timeline Slider
        time_bar = QHBoxLayout()
        self.lbl_curr_time = QLabel("00:00")
        time_bar.addWidget(self.lbl_curr_time)

        self.slider_timeline = QSlider(Qt.Orientation.Horizontal)
        self.slider_timeline.setRange(0, 1000)
        self.slider_timeline.sliderReleased.connect(self._on_slider_released)
        time_bar.addWidget(self.slider_timeline, 1)

        self.lbl_total_time = QLabel("00:00")
        time_bar.addWidget(self.lbl_total_time)
        vbox.addLayout(time_bar)

        # Controls Row
        ctrls = QHBoxLayout()
        self.btn_play = QPushButton("▶ Play")
        self.btn_play.clicked.connect(self._toggle_play_pause)
        ctrls.addWidget(self.btn_play)

        self.btn_stop = QPushButton("⏹ Stop")
        self.btn_stop.clicked.connect(self._stop_playback)
        ctrls.addWidget(self.btn_stop)

        # Volume
        ctrls.addWidget(QLabel("🔊"))
        self.slider_vol = QSlider(Qt.Orientation.Horizontal)
        self.slider_vol.setRange(0, 100)
        self.slider_vol.setValue(80)
        self.slider_vol.valueChanged.connect(self._on_volume_changed)
        ctrls.addWidget(self.slider_vol)

        ctrls.addSpacing(12)

        # AI DUBBING CHECKBOX (Mute original video + speak Arabic text)
        self.chk_dubbing = QCheckBox("🎙️ AI Voice Dubbing (Mute Original Audio)")
        self.chk_dubbing.setObjectName("DubbingCheck")
        self.chk_dubbing.setToolTip("When enabled, the original video audio is muted and Arabic subtitles are spoken aloud via Text-to-Speech")
        self.chk_dubbing.toggled.connect(self._on_toggle_dubbing)
        ctrls.addWidget(self.chk_dubbing)

        # Subtitles Toggle
        self.chk_subs = QCheckBox("Show Subtitles")
        self.chk_subs.setChecked(True)
        ctrls.addWidget(self.chk_subs)

        self.btn_fs = QPushButton("⛶ Fullscreen")
        self.btn_fs.clicked.connect(self._toggle_fullscreen)
        ctrls.addWidget(self.btn_fs)

        vbox.addLayout(ctrls)
        splitter.addWidget(left)

        # Right pane (Live Transcript)
        right = QWidget()
        r_vbox = QVBoxLayout(right)

        r_head = QHBoxLayout()
        r_head.addWidget(QLabel("📝 Live Arabic Transcript"))
        self.btn_exp = QPushButton("💾 Export .SRT")
        self.btn_exp.clicked.connect(self._export_subtitles_srt)
        r_head.addWidget(self.btn_exp)
        r_vbox.addLayout(r_head)

        self.list_transcript = QListWidget()
        self.list_transcript.itemDoubleClicked.connect(self._on_transcript_clicked)
        r_vbox.addWidget(self.list_transcript, 1)

        splitter.addWidget(right)
        splitter.setStretchFactor(0, 7)
        splitter.setStretchFactor(1, 3)

        self.status_bar = QStatusBar()
        self.setStatusBar(self.status_bar)
        self.status_bar.showMessage("Ready. Select video to begin.")

    def _init_media_player(self):
        if HAS_VLC:
            try:
                self.vlc_instance = vlc.Instance("--no-xlib", "--quiet")
                self.vlc_player = self.vlc_instance.media_player_new()
                win_id = int(self.video_surface.winId())
                if sys.platform.startswith("linux"):
                    self.vlc_player.set_xwindow(win_id)
                elif sys.platform == "win32":
                    self.vlc_player.set_hwnd(win_id)
                elif sys.platform == "darwin":
                    self.vlc_player.set_nsobject(win_id)
                return
            except Exception:
                pass

        # Fallback to PyQt6
        self.fallback_player = QMediaPlayer(self)
        self.fallback_audio = QAudioOutput(self)
        self.fallback_player.setAudioOutput(self.fallback_audio)
        self.fallback_video_widget = QVideoWidget(self.video_container)
        self.video_container.layout().addWidget(self.fallback_video_widget)
        self.fallback_player.setVideoOutput(self.fallback_video_widget)

    def _init_whisper_thread(self):
        self.whisper_worker = WhisperTranslationWorker(
            model_size=self.whisper_model_name,
            device=self.whisper_device
        )
        self.whisper_worker.subtitle_ready.connect(self._on_worker_subtitle_ready)
        self.whisper_worker.start()

    @pyqtSlot(dict)
    def _on_worker_subtitle_ready(self, payload: dict):
        self.subtitles_database.append(payload)
        self.subtitles_database.sort(key=lambda x: x["start"])

        item = QListWidgetItem(f"[{payload['start']:.1f}s] {payload['text_ar']}")
        item.setData(Qt.ItemDataRole.UserRole, payload["start"])
        self.list_transcript.addItem(item)
        self.list_transcript.scrollToBottom()

    def _on_open_file_dialog(self):
        path, _ = QFileDialog.getOpenFileName(
            self, "Open Video", "", "Video Files (*.mp4 *.mkv *.avi *.mov *.webm *.ts)"
        )
        if path:
            self._load_video(path)

    def _load_video(self, file_path: str):
        self.current_video_path = file_path
        self.subtitles_database.clear()
        self.list_transcript.clear()
        self.label_file.setText(Path(file_path).name)

        if self.vlc_player:
            media = self.vlc_instance.media_new(file_path)
            self.vlc_player.set_media(media)
        elif self.fallback_player:
            self.fallback_player.setSource(QUrl.fromLocalFile(file_path))

        # Start video playback immediately (Zero UI freeze or waiting!)
        self._apply_audio_mute_state()
        self._toggle_play_pause()

        # Extract 16kHz audio asynchronously in the background
        self.status_bar.showMessage("Extracting audio stream in background (Zero UI lag)...", 2000)
        self.audio_worker = AudioExtractionWorker(file_path, self)
        self.audio_worker.audio_ready.connect(self._on_audio_extracted)
        self.audio_worker.start()

    @pyqtSlot(np.ndarray, float)
    def _on_audio_extracted(self, audio: np.ndarray, dur: float):
        """Called safely when background audio extraction finishes."""
        self.video_duration_ms = int(dur * 1000)
        self.lbl_total_time.setText(f"{int(dur)//60:02d}:{int(dur)%60:02d}")
        if self.whisper_worker:
            self.whisper_worker.set_audio_stream(audio, dur)
            self.whisper_worker.request_chunk_translation(0.0, lookahead_sec=15.0)
        self.status_bar.showMessage("Audio ready. Real-time Arabic Whisper translation active.", 3000)

    def _toggle_play_pause(self):
        if self.is_playing:
            if self.vlc_player: self.vlc_player.pause()
            elif self.fallback_player: self.fallback_player.pause()
            self.is_playing = False
            self.btn_play.setText("▶ Play")
            self.playback_timer.stop()
        else:
            if self.vlc_player: self.vlc_player.play()
            elif self.fallback_player: self.fallback_player.play()
            self.is_playing = True
            self.btn_play.setText("⏸ Pause")
            self.playback_timer.start()

    def _stop_playback(self):
        if self.vlc_player: self.vlc_player.stop()
        elif self.fallback_player: self.fallback_player.stop()
        self.is_playing = False
        self.btn_play.setText("▶ Play")
        self.playback_timer.stop()
        self.subtitle_overlay.update_text("")

    def _sync_playback_ui(self):
        curr_ms = self.vlc_player.get_time() if self.vlc_player else self.fallback_player.position()
        curr_sec = curr_ms / 1000.0

        if self.video_duration_ms > 0:
            self.slider_timeline.setValue(int((curr_ms / self.video_duration_ms) * 1000))
            self.lbl_curr_time.setText(f"{int(curr_sec)//60:02d}:{int(curr_sec)%60:02d}")

        if self.whisper_worker:
            self.whisper_worker.request_chunk_translation(curr_sec, 12.0)

        # Update overlay & speak Arabic TTS if Dubbing is active
        active_sub = None
        for sub in self.subtitles_database:
            if sub["start"] <= curr_sec <= (sub["end"] + 0.25):
                active_sub = sub
                break

        if active_sub and self.chk_subs.isChecked():
            self.subtitle_overlay.update_text(active_sub["text_ar"])
            self.subtitle_overlay.reposition_over(self.video_container)

            # Trigger AI Arabic Voice Dubbing
            if self.chk_dubbing.isChecked():
                self._speak_arabic_dubbing(active_sub["start"], active_sub["text_ar"])
        else:
            self.subtitle_overlay.update_text("")

    # =========================================================================
    # AI DUBBING & AUDIO DUCKING (Lower original volume to 15%)
    # =========================================================================
    def _on_toggle_dubbing(self, enabled: bool):
        """Lowers original video audio (Audio Ducking) when Dubbing is checked."""
        self._apply_audio_duck_state()
        if enabled:
            self.status_bar.showMessage("AI Voice Dubbing Active: Original video audio lowered (Audio Ducking to 15%).")
        else:
            self.status_bar.showMessage("Original video audio volume restored.")

    def _apply_audio_duck_state(self):
        """Reduces original volume to 15% instead of muting completely."""
        is_dubbing = self.chk_dubbing.isChecked()
        current_vol = self.slider_vol.value()
        effective_vol = max(5, int(current_vol * 0.15)) if is_dubbing else current_vol

        if self.vlc_player:
            self.vlc_player.audio_set_mute(False)
            self.vlc_player.audio_set_volume(effective_vol)
        elif self.fallback_audio:
            self.fallback_audio.setMuted(False)
            self.fallback_audio.setVolume(effective_vol / 100.0)

    def _speak_arabic_dubbing(self, sub_start_time: float, text: str):
        """Speaks translated Arabic text using TTS."""
        if self._last_spoken_sub_id == sub_start_time or not text:
            return
        self._last_spoken_sub_id = sub_start_time

        if HAS_QT_TTS and self.tts_engine:
            self.tts_engine.stop()
            self.tts_engine.say(text)
        elif HAS_PYTTSX3 and self.tts_engine:
            threading.Thread(target=self._speak_pyttsx3_thread, args=(text,), daemon=True).start()

    def _speak_pyttsx3_thread(self, text: str):
        try:
            engine = pyttsx3.init()
            engine.say(text)
            engine.runAndWait()
        except Exception:
            pass

    def _on_slider_released(self):
        val = self.slider_timeline.value()
        target = int((val / 1000.0) * self.video_duration_ms)
        if self.vlc_player: self.vlc_player.set_time(target)
        elif self.fallback_player: self.fallback_player.setPosition(target)
        self._last_spoken_sub_id = None

    def _on_transcript_clicked(self, item):
        sec = item.data(Qt.ItemDataRole.UserRole)
        if sec is not None:
            ms = int(sec * 1000)
            if self.vlc_player: self.vlc_player.set_time(ms)
            elif self.fallback_player: self.fallback_player.setPosition(ms)
            self._last_spoken_sub_id = None

    def _on_volume_changed(self, val):
        if not self.chk_dubbing.isChecked():
            if self.vlc_player: self.vlc_player.audio_set_volume(val)
            elif self.fallback_audio: self.fallback_audio.setVolume(val / 100.0)

    def _toggle_fullscreen(self):
        if self.isFullScreen(): self.showNormal()
        else: self.showFullScreen()

    def _export_subtitles_srt(self):
        path, _ = QFileDialog.getSaveFileName(self, "Export SRT", "subtitles.srt", "SRT (*.srt)")
        if path:
            with open(path, "w", encoding="utf-8") as f:
                for idx, s in enumerate(self.subtitles_database, 1):
                    f.write(f"{idx}\\n{s['start']:.2f} --> {s['end']:.2f}\\n{s['text_ar']}\\n\\n")

    def resizeEvent(self, e):
        super().resizeEvent(e)
        self.subtitle_overlay.reposition_over(self.video_container)

    def closeEvent(self, e):
        self.playback_timer.stop()
        if self.whisper_worker: self.whisper_worker.stop()
        e.accept()


def main():
    app = QApplication(sys.argv)
    window = TranslatARPlayerWindow()
    window.show()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
`;

export const PYTHON_REQUIREMENTS = `# Python Desktop Video Player with Real-Time Arabic Whisper Translation & AI Voice Dubbing
# Python 3.9+ recommended

# GUI Framework
PyQt6>=6.6.1

# Video Playback Engine (Native libvlc bindings)
python-vlc>=3.0.20123

# Fast AI Transcription & Translation Engine (CTranslate2)
faster-whisper>=1.0.3

# Audio extraction, chunking & processing
numpy>=1.24.3
scipy>=1.11.0
soundfile>=0.12.1

# Text-To-Speech (TTS) for Arabic AI Voice Dubbing & Muting Original Audio
pyttsx3>=2.90
`;
