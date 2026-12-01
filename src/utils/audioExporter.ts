import { SubtitleSegment, SpeakerType, ApiKeyRotationResult } from '../types';
import { arabicTTS } from './ttsSpeaker';
import { isStandaloneBloggerMode } from './clientGeminiEngine';

export interface ExportAudioOptions {
  segments: SubtitleSegment[];
  videoDuration: number;
  currentVoice: 'Kore' | 'Puck' | 'Fenrir' | 'Charon' | 'Zephyr';
  includeOriginalAudio: boolean;
  videoUrlOrBlob?: string | Blob;
  targetDialect?: string;
  targetLanguage?: string;
  customTargetLanguage?: string;
  geminiOptions?: {
    apiKey?: string;
    getActiveApiKey?: () => string | undefined;
    onApiKeyQuotaExhausted?: (failedKey: string) => ApiKeyRotationResult | null;
    model?: string;
    preferredTtsEngine?: 'auto' | 'gemini' | 'edge-tts';
  };
  onProgress?: (progress: {
    percent: number;
    stageName: string;
    detail: string;
    currentSegmentIndex?: number;
    totalSegments?: number;
  }) => void;
}

export interface ExportAudioResult {
  blob: Blob;
  url: string;
  fileName: string;
  duration: number;
  fileSizeBytes: number;
}

/**
 * Encodes an AudioBuffer into a standard 16-bit PCM WAV Blob
 */
export function audioBufferToWavBlob(audioBuffer: AudioBuffer): Blob {
  const numChannels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const length = audioBuffer.length * blockAlign;
  const buffer = new ArrayBuffer(44 + length);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF chunk descriptor
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeString(8, 'WAVE');

  // fmt sub-chunk
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // SubChunk1Size (16 for PCM)
  view.setUint16(20, format, true); // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true); // NumChannels
  view.setUint32(24, sampleRate, true); // SampleRate
  view.setUint32(28, sampleRate * blockAlign, true); // ByteRate
  view.setUint16(32, blockAlign, true); // BlockAlign
  view.setUint16(34, bitDepth, true); // BitsPerSample

  // data sub-chunk
  writeString(36, 'data');
  view.setUint32(40, length, true);

  // Interleave audio samples
  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < audioBuffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      let sample = channels[c][i] || 0;
      // Clamping between -1 and 1
      if (sample > 1) sample = 1;
      else if (sample < -1) sample = -1;
      // Convert to 16-bit signed integer
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, intSample, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Safely converts a base64 audio string (WAV or MP3) to an AudioBuffer
 */
async function decodeBase64ToAudioBuffer(
  audioCtx: BaseAudioContext,
  base64Audio: string
): Promise<AudioBuffer> {
  const binaryString = atob(base64Audio);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return await audioCtx.decodeAudioData(bytes.buffer.slice(0));
}

/**
 * Returns a buffer of pure clean silence (all zeros) if ever needed.
 * Strictly never emits buzzing, humming, or synthetic tones!
 */
function createCleanSilenceBuffer(
  audioCtx: BaseAudioContext,
  durationSec: number = 0.5
): AudioBuffer {
  const sampleRate = audioCtx.sampleRate;
  const totalSamples = Math.max(1, Math.floor(sampleRate * Math.max(0.1, durationSec)));
  return audioCtx.createBuffer(1, totalSamples, sampleRate);
}

/**
 * Fetches TTS speech base64 prioritizing exact cached audio from playback,
 * or generates with speaker persona (male, female, child, elder) matching the original tone.
 */
async function fetchSegmentSpeechAudio(
  seg: SubtitleSegment,
  fallbackVoice: string,
  targetDialect: string = 'msa',
  targetLanguage: string = 'ar',
  customTargetLanguage?: string,
  geminiOptions?: {
    apiKey?: string;
    getActiveApiKey?: () => string | undefined;
    onApiKeyQuotaExhausted?: (failedKey: string) => ApiKeyRotationResult | null;
    model?: string;
    preferredTtsEngine?: 'auto' | 'gemini' | 'edge-tts';
  }
): Promise<string | null> {
  // 1. Direct segment audio cache (guarantees 100% exact same audio as generated!)
  if (seg.audioBase64) {
    return seg.audioBase64;
  }

  // Ensure we clean the text exactly like App.tsx does to maximize cache hits!
  const cleanedText = seg.arabicText.replace(/^[-–—]\s*/, '').trim();

  // 2. Memory speech cache lookup by segment ID, text, or persona
  const cached =
    arabicTTS.getSegmentAudio(seg.id, cleanedText) ||
    arabicTTS.getCachedAudio(`${seg.id}_${cleanedText}_${seg.speakerType || 'male'}`) ||
    arabicTTS.getCachedAudio(cleanedText) ||
    arabicTTS.getCachedAudio(seg.arabicText);

  if (cached) {
    seg.audioBase64 = cached;
    return cached;
  }

  // 3. Generate via server matching the speaker's persona, target language, and scene tone!
  const targetVoice = seg.voiceName || (
    seg.speakerType === 'female' ? 'Kore' :
    seg.speakerType === 'child' ? 'Zephyr' :
    seg.speakerType === 'elder' ? 'Charon' :
    fallbackVoice || 'Fenrir'
  );

  const base64 = await arabicTTS.generateSpeechBase64(
    seg.id,
    cleanedText,
    targetVoice,
    seg.speakerType || 'male',
    seg.speakerTone || '',
    targetDialect,
    {
      ...geminiOptions,
      targetLanguage,
      customTargetLanguage,
    }
  );

  if (base64) {
    seg.audioBase64 = base64;
    return base64;
  }
  return null;
}

/**
 * Main export engine: Renders the full synchronized Arabic audio track
 * aligned with the video timeline from 00:00 to the video duration.
 * Ensures authentic diversity between male (شاب), female (امرأة), child (طفل), and elder/sheikh (شيخ).
 */
export async function exportSynchronizedArabicAudio(
  options: ExportAudioOptions,
  videoTitle: string = 'video'
): Promise<ExportAudioResult> {
  const {
    segments,
    videoDuration,
    currentVoice,
    includeOriginalAudio,
    videoUrlOrBlob,
    targetDialect = 'msa',
    targetLanguage = 'ar',
    customTargetLanguage,
    geminiOptions,
    onProgress,
  } = options;

  const totalSegments = segments.length;
  const lastSegmentEnd = segments.reduce((max, s) => Math.max(max, s.end), 0);
  const targetDuration = Math.max(videoDuration || 0, lastSegmentEnd + 1.5, 10);
  const sampleRate = 44100; // Standard CD quality

  onProgress?.({
    percent: 5,
    stageName: 'بدء تجهيز مسار الدبلجة الصوتية المتزامنة',
    detail: `فحص ${totalSegments} مقطع حواري مترجم ومحاذاة خط الزمن...`,
  });

  // Step 1: Synthesize / retrieve speech audio for all segments
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const tempAudioCtx = new AudioContextClass();

  const segmentAudioBuffers: Array<{
    segment: SubtitleSegment;
    buffer: AudioBuffer;
  }> = [];

  let missingAudioCount = 0;
  const failedSegments: number[] = [];

  for (let i = 0; i < totalSegments; i++) {
    const seg = segments[i];
    const percent = 10 + Math.floor(((i + 1) / totalSegments) * 60);

    const speakerLabel =
      seg.speakerType === 'female' ? 'أنثى 👩' :
      seg.speakerType === 'child' ? 'طفل 🧒' :
      seg.speakerType === 'elder' ? 'شيخ 👴' :
      'ذكر 👨';

    onProgress?.({
      percent,
      stageName: `توليد ومطابقة نطق المقطع (${i + 1} من ${totalSegments}) [${speakerLabel}]`,
      detail: `نطق المقطع [${speakerLabel} - ${seg.speakerTone || 'طبيعي'}]: "${seg.arabicText.slice(0, 25)}..." في التوقيت ${seg.start.toFixed(1)}s`,
      currentSegmentIndex: i + 1,
      totalSegments,
    });

    let audioBuffer: AudioBuffer | null = null;
    let base64Audio = await fetchSegmentSpeechAudio(
      seg,
      currentVoice,
      targetDialect,
      targetLanguage,
      customTargetLanguage,
      geminiOptions
    );

    // If initial fetch failed, try one retry with a small delay (resilience for 429)
    if (!base64Audio) {
      await new Promise(r => setTimeout(r, 1000));
      base64Audio = await fetchSegmentSpeechAudio(
        seg,
        currentVoice,
        targetDialect,
        targetLanguage,
        customTargetLanguage,
        geminiOptions
      );
    }

    if (base64Audio) {
      try {
        audioBuffer = await decodeBase64ToAudioBuffer(tempAudioCtx, base64Audio);
      } catch (decodeErr) {
        console.warn(`Failed to decode TTS base64 for segment ${i}:`, decodeErr);
      }
    }

    if (!audioBuffer) {
      missingAudioCount++;
      failedSegments.push(i + 1);
      // Clean silence buffer if audio unavailable (STRICTLY NO BUZZING / NO TONE)
      const segDuration = Math.max(0.5, seg.end - seg.start);
      audioBuffer = createCleanSilenceBuffer(tempAudioCtx, segDuration);
    }

    segmentAudioBuffers.push({
      segment: seg,
      buffer: audioBuffer,
    });

    // Brief yield to keep UI silky smooth
    if (i % 2 === 0) {
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  // CRITICAL CHECK: If more than 30% of segments or a significant number are missing, throw error
  // This prevents the "silent file" frustration.
  if (totalSegments > 0 && (missingAudioCount / totalSegments) > 0.35) {
    throw new Error(`فشل توليد الصوت لـ ${missingAudioCount} مقاطع من أصل ${totalSegments}. قد يكون ذلك بسبب تجاوز حد الاستخدام اليومي للذكاء الاصطناعي (Quota Exceeded). يرجى المحاولة لاحقاً أو إضافة مفتاح API خاص بك.`);
  }

  // Step 2: Extract & decode original audio if user requested background mix
  let originalAudioBuffer: AudioBuffer | null = null;
  if (includeOriginalAudio && videoUrlOrBlob) {
    onProgress?.({
      percent: 75,
      stageName: 'استخراج صوت الفيديو الأصلي للدمج والميكساج',
      detail: 'تجهيز مسار الصوت الأصلي لتطبيق خفض الصوت الذكي (Audio Ducking)...',
    });

    try {
      let arrayBuf: ArrayBuffer | null = null;
      if (videoUrlOrBlob instanceof Blob) {
        arrayBuf = await videoUrlOrBlob.arrayBuffer();
      } else if (isStandaloneBloggerMode()) {
        const directRes = await fetch(videoUrlOrBlob);
        arrayBuf = await directRes.arrayBuffer();
      } else {
        // Use proxy to avoid CORS block when fetching sample video files
        const proxyUrl = `/api/media-proxy?url=${encodeURIComponent(videoUrlOrBlob)}`;
        const res = await fetch(proxyUrl).catch(() => null);
        if (res && res.ok) {
          arrayBuf = await res.arrayBuffer();
        } else {
          const directRes = await fetch(videoUrlOrBlob);
          arrayBuf = await directRes.arrayBuffer();
        }
      }
      if (arrayBuf) {
        originalAudioBuffer = await tempAudioCtx.decodeAudioData(arrayBuf);
      }
    } catch (origErr) {
      console.warn('Could not decode original audio for mix:', origErr);
    }
  }

  await tempAudioCtx.close().catch(() => {});

  // Step 3: Master & Render full synchronized track using OfflineAudioContext
  onProgress?.({
    percent: 85,
    stageName: 'ميكساج وتزامن المسار الصوتي الكامل (00:00 -> النهاية)',
    detail: 'محاذاة الترددات بدقة 44.1kHz ومطابقة كل شخصية مع توقيتها الزمني...',
  });

  const totalFrames = Math.ceil(targetDuration * sampleRate);
  const offlineCtx = new OfflineAudioContext(2, totalFrames, sampleRate); // High-quality Stereo

  // A) Render original background audio with Dynamic Ducking (if enabled)
  if (originalAudioBuffer) {
    const origSource = offlineCtx.createBufferSource();
    origSource.buffer = originalAudioBuffer;

    const gainNode = offlineCtx.createGain();
    const defaultGain = 1.0; // 100% Full natural volume during silence, sighs, groans, and cries
    const duckedGain = 0.28;  // Ducked down to 28% during Arabic speech so original sighs remain clearly audible
    gainNode.gain.setValueAtTime(defaultGain, 0);

    // Apply smooth ducking ramps around each speech segment
    for (const { segment } of segmentAudioBuffers) {
      const segStart = Math.max(0, segment.start - 0.15);
      const segEnd = Math.max(segStart + 0.4, segment.end + 0.25);

      gainNode.gain.setValueAtTime(defaultGain, Math.max(0, segStart - 0.1));
      gainNode.gain.linearRampToValueAtTime(duckedGain, segStart);
      gainNode.gain.setValueAtTime(duckedGain, segEnd);
      gainNode.gain.linearRampToValueAtTime(defaultGain, segEnd + 0.2);
    }

    origSource.connect(gainNode);
    gainNode.connect(offlineCtx.destination);
    origSource.start(0);
  }

  // B) Render each Arabic speech segment at its exact start timestamp with persona playbackRate
  for (const { segment, buffer } of segmentAudioBuffers) {
    const sourceNode = offlineCtx.createBufferSource();
    sourceNode.buffer = buffer;

    // Apply persona-specific acoustic playback rate:
    // child: lighter, higher pitch (+16%)
    // elder: deeper, slower cadence (-12%)
    // female: clear feminine cadence (+5%)
    // male: natural masculine cadence (-2%)
    const speakerType = segment.speakerType || 'male';
    if (speakerType === 'child') {
      sourceNode.playbackRate.value = 1.16;
    } else if (speakerType === 'elder') {
      sourceNode.playbackRate.value = 0.88;
    } else if (speakerType === 'female') {
      sourceNode.playbackRate.value = 1.05;
    } else {
      sourceNode.playbackRate.value = 0.98;
    }

    const speechGain = offlineCtx.createGain();
    speechGain.gain.setValueAtTime(1.25, 0); // Clear, articulate vocal prominence

    sourceNode.connect(speechGain);
    speechGain.connect(offlineCtx.destination);

    // Place exactly at segment.start on the master timeline
    const startTime = Math.max(0, segment.start);
    sourceNode.start(startTime);
  }

  onProgress?.({
    percent: 92,
    stageName: 'رندرة الصوت فائق الدقة (Hardware Accelerated Rendering)',
    detail: 'توليد ملف WAV استوديو بدقة 16-bit PCM و 44100Hz Stereo...',
  });

  const renderedAudioBuffer = await offlineCtx.startRendering();

  // Step 4: Convert to standard WAV Blob
  onProgress?.({
    percent: 97,
    stageName: 'حفظ وتصدير ملف الصوت للجهاز',
    detail: 'إنشاء ملف الصوت بصيغة WAV المتوافقة مع جميع مشغلات الفيديو والبرامج...',
  });

  const wavBlob = audioBufferToWavBlob(renderedAudioBuffer);
  const audioUrl = URL.createObjectURL(wavBlob);

  const cleanTitle = (videoTitle || 'translatar_audio')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const fileName = includeOriginalAudio 
    ? `${cleanTitle}_arabic_mixed.wav` 
    : `${cleanTitle}_arabic_voice_track_for_montage.wav`;

  onProgress?.({
    percent: 100,
    stageName: 'اكتمل التصدير بنجاح!',
    detail: `تم تجهيز الملف (${(wavBlob.size / (1024 * 1024)).toFixed(2)} MB). يبدأ التنزيل تلقائياً.`,
  });

  return {
    blob: wavBlob,
    url: audioUrl,
    fileName,
    duration: renderedAudioBuffer.duration,
    fileSizeBytes: wavBlob.size,
  };
}

/**
 * Triggers a direct download of a Blob file in the browser
 */
export function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}
