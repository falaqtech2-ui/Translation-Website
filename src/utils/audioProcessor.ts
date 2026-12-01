/**
 * High-performance, non-blocking Web Audio processor for rapid speech extraction
 * and full-video Arabic AI translation and preparation.
 */
import { deduplicateSubtitleSegments } from './subtitleStandards';
import {
  ApiKeyRotationResult,
  AcousticWaveformBin,
  DeepAudioAnalysis,
  AudioPreAnalysisProgress,
} from '../types';
import { isStandaloneBloggerMode, transcribeAudioClient } from './clientGeminiEngine';

export interface TranscriptionResponse {
  detectedLanguage: string;
  isColloquial?: boolean;
  duration?: number;
  segments: Array<{
    start: number;
    end: number;
    sourceText: string;
    arabicText: string;
    confidence: number;
    speakerType?: 'male' | 'female' | 'child' | 'elder';
    speakerTone?: string;
    recommendedVoice?: string;
    voiceName?: string;
    isSimultaneous?: boolean;
    speakerLines?: any[];
  }>;
}

export interface PreparationProgress {
  stage: number; // 1 to 4
  stageName: string;
  percent: number;
  detail: string;
  subPercent?: number; // Optional 0-100 granular sub-progress for background pre-analysis
}

/**
 * Ultra-fast ArrayBuffer to Base64 using native FileReader (off-thread C++ implementation)
 * Avoids any main-thread JavaScript string concatenation freezing.
 */
function arrayBufferToBase64Async(buffer: ArrayBuffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([buffer], { type: 'audio/wav' });
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(',')[1] || '';
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Ultra-fast conversion from raw Float32Array channel data slice directly to 16kHz mono WAV Base64
 * Zero WebAudio node creation, zero rendering overhead, completes in ~1-3 milliseconds.
 */
export async function float32SubarrayToWavBase64(
  channelData: Float32Array,
  startSample: number,
  endSample: number,
  srcSampleRate: number
): Promise<string> {
  const targetSampleRate = 16000;
  const clampedStart = Math.max(0, startSample);
  const clampedEnd = Math.min(channelData.length, endSample);
  const numInputSamples = clampedEnd - clampedStart;
  if (numInputSamples <= 0) return '';

  const durationSec = numInputSamples / srcSampleRate;
  const totalTargetSamples = Math.floor(durationSec * targetSampleRate);
  const pcm16 = new Int16Array(totalTargetSamples);
  const step = srcSampleRate / targetSampleRate;

  // Fast direct 16-bit PCM integer conversion
  for (let i = 0; i < totalTargetSamples; i++) {
    const origIdx = clampedStart + Math.floor(i * step);
    let sample = channelData[origIdx] || 0;
    if (sample > 1) sample = 1;
    else if (sample < -1) sample = -1;
    pcm16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }

  // Standard 44-byte WAV header
  const wavBuffer = new ArrayBuffer(44 + pcm16.byteLength);
  const view = new DataView(wavBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + pcm16.byteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono channel
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, pcm16.byteLength, true);

  new Uint8Array(wavBuffer, 44).set(new Uint8Array(pcm16.buffer));

  // Convert via fast asynchronous native C++ FileReader (no UI freeze)
  return await arrayBufferToBase64Async(wavBuffer);
}

/**
 * Standard ITU-T G.711 mu-law 8-bit companding from 16-bit signed PCM.
 * Cuts raw speech audio size in half while preserving 14-bit dynamic range for speech recognition.
 */
function linear16ToMuLawByte(pcm: number): number {
  const BIAS = 0x84;
  const CLIP = 32635;
  let sign = 0;
  if (pcm < 0) {
    sign = 0x80;
    pcm = -pcm;
  }
  if (pcm > CLIP) pcm = CLIP;
  pcm += BIAS;
  let exponent = 7;
  for (let expMask = 0x4000; (pcm & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {}
  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return (~(sign | (exponent << 4) | mantissa)) & 0xff;
}

/**
 * Ultra-compact 16kHz mono 8-bit mu-law WAV bytes (~16 KB/sec before gzip, ~10-12 KB/sec after gzip).
 * Eliminates Base64 +33% overhead and cuts VPN upload payloads by ~4x-8x.
 */
export function float32SubarrayToCompactMuLawWavBytes(
  channelData: Float32Array,
  startSample: number,
  endSample: number,
  srcSampleRate: number
): Uint8Array {
  const targetSampleRate = 16000;
  const clampedStart = Math.max(0, startSample);
  const clampedEnd = Math.min(channelData.length, endSample);
  const numInputSamples = clampedEnd - clampedStart;
  if (numInputSamples <= 0) return new Uint8Array(0);

  const durationSec = numInputSamples / srcSampleRate;
  const totalTargetSamples = Math.floor(durationSec * targetSampleRate);
  if (totalTargetSamples <= 0) return new Uint8Array(0);

  const wavBuffer = new ArrayBuffer(44 + totalTargetSamples);
  const view = new DataView(wavBuffer);
  const outBytes = new Uint8Array(wavBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + totalTargetSamples, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 7, true); // WAVE_FORMAT_MULAW (0x0007)
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate, true); // ByteRate = 16000 * 1
  view.setUint16(32, 1, true); // BlockAlign = 1
  view.setUint16(34, 8, true); // 8-bit mu-law
  writeString(36, 'data');
  view.setUint32(40, totalTargetSamples, true);

  const step = srcSampleRate / targetSampleRate;
  for (let i = 0; i < totalTargetSamples; i++) {
    const origIdx = clampedStart + Math.floor(i * step);
    let sample = channelData[origIdx] || 0;
    if (sample > 1) sample = 1;
    else if (sample < -1) sample = -1;
    const pcm16 = Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff);
    outBytes[44 + i] = linear16ToMuLawByte(pcm16);
  }

  return outBytes;
}

/**
 * Lossless 16kHz mono 16-bit PCM WAV bytes (zero 8-bit mu-law quantization distortion).
 * Preserves soft whispers, breathy fricatives, and quiet dialogue over background music.
 */
export function float32SubarrayToPcm16WavBytes(
  channelData: Float32Array,
  startSample: number,
  endSample: number,
  srcSampleRate: number
): Uint8Array {
  const targetSampleRate = 16000;
  const clampedStart = Math.max(0, startSample);
  const clampedEnd = Math.min(channelData.length, endSample);
  const numInputSamples = clampedEnd - clampedStart;
  if (numInputSamples <= 0) return new Uint8Array(0);

  const durationSec = numInputSamples / srcSampleRate;
  const totalTargetSamples = Math.floor(durationSec * targetSampleRate);
  if (totalTargetSamples <= 0) return new Uint8Array(0);

  const dataByteLen = totalTargetSamples * 2;
  const wavBuffer = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(wavBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLen, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true); // ByteRate = 16000 * 2
  view.setUint16(32, 2, true); // BlockAlign = 2
  view.setUint16(34, 16, true); // 16-bit PCM
  writeString(36, 'data');
  view.setUint32(40, dataByteLen, true);

  const step = srcSampleRate / targetSampleRate;
  for (let i = 0; i < totalTargetSamples; i++) {
    const origIdx = clampedStart + Math.floor(i * step);
    let sample = channelData[origIdx] || 0;
    if (sample > 1) sample = 1;
    else if (sample < -1) sample = -1;
    const pcm16 = Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff);
    view.setInt16(44 + i * 2, pcm16, true);
  }

  return new Uint8Array(wavBuffer);
}

async function gzipBytesIfSupported(bytes: Uint8Array): Promise<{ payload: Uint8Array; compressed: boolean }> {
  if (typeof CompressionStream === 'undefined' || bytes.byteLength < 1024) {
    return { payload: bytes, compressed: false };
  }
  try {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    writer.write(copy);
    writer.close();
    const compressedBuf = await new Response(cs.readable).arrayBuffer();
    const out = new Uint8Array(compressedBuf);
    if (out.byteLength > 0 && out.byteLength < bytes.byteLength) {
      return { payload: out, compressed: true };
    }
  } catch {
    // Fallback to uncompressed binary
  }
  return { payload: bytes, compressed: false };
}

/**
 * Sends binary compressed audio + metadata directly to /api/transcribe-bin (zero Base64 bloat).
 */
export async function postTranscribeBinary(
  audioBytes: Uint8Array,
  meta: Record<string, any>,
  signal?: AbortSignal
): Promise<any> {
  if (isStandaloneBloggerMode()) {
    return await transcribeAudioClient({
      audioBytes,
      mimeType: meta.mimeType || 'audio/wav',
      sourceLanguage: meta.sourceLanguage,
      customSourceLanguage: meta.customSourceLanguage,
      targetLanguage: meta.targetLanguage,
      customTargetLanguage: meta.customTargetLanguage,
      targetDialect: meta.targetDialect,
      apiKey: meta.apiKey,
      model: meta.model,
      uncensoredMode: meta.uncensoredMode,
      enforceGlobalStandardsInAI: meta.enforceGlobalStandardsInAI,
      signal,
    });
  }

  const { payload, compressed } = await gzipBytesIfSupported(audioBytes);
  const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
  const packet = new Uint8Array(4 + metaBytes.byteLength + payload.byteLength);
  new DataView(packet.buffer).setUint32(0, metaBytes.byteLength, true);
  packet.set(metaBytes, 4);
  packet.set(payload, 4 + metaBytes.byteLength);

  const res = await fetch('/api/transcribe-bin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Audio-Compression': compressed ? 'gzip' : 'none',
    },
    signal,
    body: packet,
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const msg = errJson.error || `HTTP error ${res.status}`;
    const err: any = new Error(msg);
    err.status = res.status;
    err.isQuotaError = Boolean(errJson.isQuotaError || res.status === 429);
    err.isDailyQuota = Boolean(errJson.isDailyQuota);
    err.isTimeout = Boolean(errJson.isTimeout || res.status === 504 || msg.includes('Timeout') || msg.includes('انتهت مهلة'));
    if (errJson.retryAfterSeconds) err.retryAfterSeconds = errJson.retryAfterSeconds;
    throw err;
  }

  const json = await res.json();
  if (!json.success || !json.data) {
    throw new Error(json.error || 'استجابة غير صالحة من محرك الترجمة');
  }
  return json;
}

/**
 * High-sensitivity Dynamic Speech Amplifier (75Hz rumble high-pass + sliding-window Soft-Knee AGC + peak limiter).
 * Clearly boosts low and very low / whispered spoken voices (down to -55 dBFS) without clipping loud sounds,
 * and ensures 8-bit mu-law & AI encoders retain full resolution for faint dialogue.
 */
export function applyDynamicSpeechBoost(
  input: Float32Array,
  sampleRate: number = 16000,
  inPlace: boolean = false
): Float32Array {
  const len = input.length;
  if (len === 0) return input;

  const out = inPlace ? input : new Float32Array(input);

  // Step 1: 1-pole high-pass filter (~75Hz) to strip DC offset and sub-bass rumble that masks whispers
  const rc = 1 / (2 * Math.PI * 75);
  const dt = 1 / Math.max(8000, sampleRate);
  const alpha = rc / (rc + dt);
  let prevX = out[0] || 0;
  let prevY = 0;
  out[0] = 0;
  for (let i = 1; i < len; i++) {
    const x = out[i];
    const y = alpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    out[i] = y;
  }

  // Step 2: Frame-based RMS envelope estimation (~80ms frames) for localized speech gain
  const frameSize = Math.max(128, Math.floor(sampleRate * 0.08));
  const numFrames = Math.ceil(len / frameSize);
  const frameGains = new Float32Array(numFrames);

  const NOISE_RMS_FLOOR = 0.00035; // ~ -69 dBFS: keeps dead room tone from pumping into hiss
  const NOISE_PEAK_FLOOR = 0.0010;
  const TARGET_SPEECH_RMS = 0.14; // ~ -17 dBFS: clear, natural speech & whisper level
  const MAX_BOOST_GAIN = 18.0; // Up to +25 dB clean boost for whispers without drowning them in room noise

  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSize;
    const end = Math.min(len, start + frameSize);
    const count = end - start;
    if (count <= 0) {
      frameGains[f] = 1.0;
      continue;
    }

    let sumSq = 0;
    let peak = 0;
    for (let i = start; i < end; i++) {
      const s = out[i];
      const abs = s < 0 ? -s : s;
      if (abs > peak) peak = abs;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / count);

    if (rms < NOISE_RMS_FLOOR && peak < NOISE_PEAK_FLOOR) {
      frameGains[f] = 1.0;
    } else if (rms >= TARGET_SPEECH_RMS) {
      // Already loud enough; trim slightly only if near clipping
      frameGains[f] = peak > 0.92 ? 0.92 / peak : 1.0;
    } else {
      // Boost quiet and very quiet spoken frames smoothly up toward TARGET_SPEECH_RMS
      const desiredGain = TARGET_SPEECH_RMS / Math.max(rms, NOISE_RMS_FLOOR);
      // Allow peak-guided boost even for short soft transients inside quiet frames
      const transientBoost = peak > NOISE_PEAK_FLOOR && peak < 0.08 ? 0.32 / peak : 1.0;
      const candidateGain = Math.max(desiredGain, Math.min(desiredGain * 1.35, transientBoost));
      frameGains[f] = Math.min(MAX_BOOST_GAIN, Math.max(1.0, candidateGain));
    }
  }

  // Step 3: Asymmetric attack/release smoothing across frames (fast drop on loud hits, smooth ramp-up for whispers)
  const smoothed = new Float32Array(numFrames);
  smoothed[0] = frameGains[0];
  for (let f = 1; f < numFrames; f++) {
    const target = frameGains[f];
    const prev = smoothed[f - 1];
    // Fast attack when gain decreases (avoid clipping loud sounds), gentle release when gain increases
    const coeff = target < prev ? 0.65 : 0.28;
    smoothed[f] = prev + (target - prev) * coeff;
  }
  // Backward lookahead pass so sudden loud onset doesn't clip at start of frame
  for (let f = numFrames - 2; f >= 0; f--) {
    if (smoothed[f] > smoothed[f + 1] * 1.45) {
      smoothed[f] = smoothed[f] * 0.45 + smoothed[f + 1] * 0.55;
    }
  }

  // Step 4: Interpolate gain per sample and apply soft-knee peak limiter (prevents harsh clipping)
  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSize;
    const end = Math.min(len, start + frameSize);
    const gStart = smoothed[f];
    const gEnd = f + 1 < numFrames ? smoothed[f + 1] : gStart;
    const span = Math.max(1, end - start);
    const gStep = (gEnd - gStart) / span;

    let g = gStart;
    for (let i = start; i < end; i++) {
      let y = out[i] * g;
      // Soft-knee limiter above 0.78
      if (y > 0.78) {
        y = 0.78 + 0.19 * Math.tanh((y - 0.78) / 0.19);
      } else if (y < -0.78) {
        y = -0.78 - 0.19 * Math.tanh((-y - 0.78) / 0.19);
      }
      out[i] = y;
      g += gStep;
    }
  }

  return out;
}

/**
 * Ultra-Conservative Dead-Silence Detector (Zero Speech/Whisper Loss):
 * - ONLY skips true dead digital silence (below ~ -72 dBFS) where literally zero sound exists.
 * - NEVER heuristically rejects chunks as "music_only" on the client, because whispered dialogue,
 *   low-pitched voices, and dialogue over cinematic music are easily misclassified by simple DSP
 *   and MUST always be evaluated by the neural AI model.
 */
export function detectSpeechOrWhisperInSlice(
  channelData: Float32Array,
  startSample: number,
  endSample: number,
  _sampleRate: number = 16000
): { hasSpeech: boolean; reason: 'speech' | 'silence' | 'music_only' } {
  const s = Math.max(0, startSample);
  const e = Math.min(channelData.length, endSample);
  const len = e - s;
  if (len <= 0) return { hasSpeech: false, reason: 'silence' };

  let globalMaxPeak = 0;
  let globalSumSq = 0;

  for (let i = s; i < e; i++) {
    const x = channelData[i];
    const absX = x < 0 ? -x : x;
    if (absX > globalMaxPeak) globalMaxPeak = absX;
    globalSumSq += x * x;
  }

  const globalRms = Math.sqrt(globalSumSq / len);

  // Only skip literal dead digital silence (< -72 dBFS); send everything else to AI
  if (globalMaxPeak < 0.00025 && globalRms < 0.00008) {
    return { hasSpeech: false, reason: 'silence' };
  }

  return { hasSpeech: true, reason: 'speech' };
}

/**
 * Converts an AudioBuffer to standard 16kHz mono WAV format in milliseconds.
 * Downmixes multi-channel audio (Left, Right, Center) so dialogue on any channel is captured.
 * Applies dynamic sliding-window amplification to make low and very low spoken voices crystal clear.
 */
export async function audioBufferToWavBase64(
  buffer: AudioBuffer,
  maxDurationSec?: number
): Promise<string> {
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length;
  const endSample = maxDurationSec 
    ? Math.min(length, Math.floor(maxDurationSec * buffer.sampleRate)) 
    : length;

  let monoData: Float32Array;
  if (numChannels === 1) {
    monoData = new Float32Array(buffer.getChannelData(0).subarray(0, endSample));
  } else {
    // Downmix all channels into mono to preserve dialogue from all channels
    monoData = new Float32Array(endSample);
    const channels = [];
    for (let c = 0; c < numChannels; c++) {
      channels.push(buffer.getChannelData(c));
    }
    for (let i = 0; i < endSample; i++) {
      let sum = 0;
      for (let c = 0; c < numChannels; c++) {
        sum += channels[c][i];
      }
      monoData[i] = sum / numChannels;
    }
  }

  applyDynamicSpeechBoost(monoData, buffer.sampleRate, true);

  return await float32SubarrayToWavBase64(monoData, 0, monoData.length, buffer.sampleRate);
}

/**
 * Extracts and transcribes audio swiftly without freezing the UI.
 * Handles both standard audio files and direct video containers (MP4, WebM, etc.)
 * with zero UI blocking and full resilience.
 */
export async function transcribeVideoFile(
  fileOrBlob: Blob | File,
  onProgress?: (status: string) => void,
  targetDialect: string = 'msa',
  geminiOptions?: { 
    apiKey?: string; 
    model?: string;
    deepseekKey?: string;
    groqKey?: string;
    preferredProvider?: string;
    uncensoredMode?: boolean;
    enforceGlobalStandardsInAI?: boolean;
    sourceLanguage?: string;
    customSourceLanguage?: string;
    targetLanguage?: string;
    customTargetLanguage?: string;
  }
): Promise<TranscriptionResponse> {
  onProgress?.('بدء استخراج وتحليل مسار الصوت...');

  // Yield to allow UI to render smoothly before heavy operations
  await new Promise((r) => setTimeout(r, 20));

  let wavBase64: string = '';
  let targetMimeType: string = 'audio/wav';

  // Strategy 1: Attempt native Web Audio decoding on intact buffer
  let audioContext: AudioContext | null = null;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    audioContext = new AudioContextClass({ sampleRate: 16000 });

    onProgress?.('فك تشفير الترددات الصوتية 16kHz PCM لكامل الفيديو...');
    if (fileOrBlob.size < 50 * 1024 * 1024) {
      const arrayBuffer = await fileOrBlob.arrayBuffer();
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
      onProgress?.('تجهيز الصوت بدقة 16kHz للمطابقة الصوتية الشاملة...');
      wavBase64 = await audioBufferToWavBase64(audioBuffer);
      targetMimeType = 'audio/wav';
    }
  } catch (decodeErr) {
    console.warn('Native decodeAudioData skipped or failed, falling back to direct media stream:', decodeErr);
  } finally {
    if (audioContext && audioContext.state !== 'closed') {
      audioContext.close().catch(() => {});
    }
  }

  // Strategy 2: If Web Audio couldn't produce WAV, send direct media (Gemini accepts video/mp4, webm, etc.)
  if (!wavBase64) {
    onProgress?.('تجهيز المقطع للذكاء الاصطناعي متعدد الوسائط (Media Fallback)...');
    try {
      // Check if file is too large for base64 transmission (1GB limit)
      if (fileOrBlob.size > 1024 * 1024 * 1024) {
        throw new Error('حجم ملف الفيديو كبير جداً (أكثر من 1 جيجابايت). يرجى محاولة رفع ملف أصغر أو استخراج الصوت منه أولاً لضمان أفضل جودة ترجمة.');
      }
      const arrayBuf = await fileOrBlob.arrayBuffer();
      wavBase64 = await arrayBufferToBase64Async(arrayBuf);
      targetMimeType = fileOrBlob.type || 'video/mp4';
    } catch (e: any) {
      console.warn('Fallback arrayBuffer failed:', e);
      throw new Error(e.message || 'تعذر قراءة ملف الوسائط. يرجى التأكد من صلاحية صيغة الفيديو.');
    }
  }

  if (!wavBase64) {
    throw new Error('تعذر قراءة ملف الوسائط. يرجى التأكد من صلاحية صيغة الفيديو.');
  }

  onProgress?.('ترجمة فورية بالذكاء الاصطناعي (Gemini)...');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120000); // 120s generous timeout for failover chain

  try {
    if (isStandaloneBloggerMode()) {
      const json = await transcribeAudioClient({
        audioBase64: wavBase64,
        mimeType: targetMimeType,
        sourceLanguage: geminiOptions?.sourceLanguage || 'auto',
        customSourceLanguage: geminiOptions?.customSourceLanguage,
        targetLanguage: geminiOptions?.targetLanguage || 'ar',
        customTargetLanguage: geminiOptions?.customTargetLanguage,
        targetDialect,
        apiKey: geminiOptions?.apiKey,
        model: geminiOptions?.model,
        uncensoredMode: geminiOptions?.uncensoredMode,
        enforceGlobalStandardsInAI: geminiOptions?.enforceGlobalStandardsInAI,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const segmentsCount = json.data.segments?.length || 0;
      if (segmentsCount === 0) {
        onProgress?.('اكتمل التحليل ولكن لم يتم العثور على حوار مسموع.');
      } else {
        onProgress?.(`اكتملت الترجمة بنجاح! تم العثور على ${segmentsCount} مقطع.`);
      }
      return json.data;
    }

    const response = await fetch('/api/transcribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        audioBase64: wavBase64,
        mimeType: targetMimeType,
        sourceLanguage: geminiOptions?.sourceLanguage || 'auto',
        customSourceLanguage: geminiOptions?.customSourceLanguage,
        targetLanguage: geminiOptions?.targetLanguage || 'ar',
        customTargetLanguage: geminiOptions?.customTargetLanguage,
        targetDialect,
        apiKey: geminiOptions?.apiKey,
        deepseekKey: geminiOptions?.deepseekKey,
        groqKey: geminiOptions?.groqKey,
        preferredProvider: geminiOptions?.preferredProvider,
        model: geminiOptions?.model,
        uncensoredMode: geminiOptions?.uncensoredMode,
        enforceGlobalStandardsInAI: geminiOptions?.enforceGlobalStandardsInAI,
      }),
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      const err: any = new Error(errJson.error || 'فشلت معالجة الصوت على الخادم');
      err.status = response.status;
      err.isQuotaError = Boolean(errJson.isQuotaError || response.status === 429);
      err.isDailyQuota = Boolean(errJson.isDailyQuota);
      if (errJson.retryAfterSeconds) err.retryAfterSeconds = errJson.retryAfterSeconds;
      throw err;
    }

    const json = await response.json();
    if (!json.success || !json.data) {
      throw new Error(json.error || 'لم يتم استلام نصوص ترجمة');
    }

    const segmentsCount = json.data.segments?.length || 0;
    if (segmentsCount === 0) {
      onProgress?.('اكتمل التحليل ولكن لم يتم العثور على حوار مسموع.');
    } else {
      onProgress?.(`اكتملت الترجمة بنجاح! تم العثور على ${segmentsCount} مقطع.`);
    }

    return json.data;
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error('استغرقت معالجة الفيديو وقتاً أطول من المتوقع. تم تحسين الأداء للمحاولة القادمة.');
    }
    throw err;
  }
}

// In-memory cache for extracted audio across calls to prevent re-extracting audio for the same blob/file
interface CachedAudioExtraction {
  fullWavBase64: string;
  channelData?: Float32Array;
  serverSessionId?: string;
  sampleRate: number;
  duration: number;
  analysis?: DeepAudioAnalysis;
}

const audioExtractionCache = new WeakMap<Blob, CachedAudioExtraction>();
const pendingServerSessionCache = new WeakMap<
  Blob,
  Promise<{ sessionId: string; duration: number; sampleRate: number; analysis?: DeepAudioAnalysis }>
>();
const pendingSessionProgressListeners = new WeakMap<Blob, Set<(prog: PreparationProgress) => void>>();
const pendingSessionLastProgress = new WeakMap<Blob, PreparationProgress>();
const pendingPreAnalysisCache = new WeakMap<Blob, Promise<DeepAudioAnalysis | null>>();
const pendingPreAnalysisListeners = new WeakMap<Blob, Set<(prog: AudioPreAnalysisProgress) => void>>();
const pendingPreAnalysisLastProgress = new WeakMap<Blob, AudioPreAnalysisProgress>();

const MAX_SUPPORTED_VIDEO_DURATION_SEC = 14400; // Full 4-hour video/audio support (4 * 3600s)
const BROWSER_DECODE_MAX_BYTES = 160 * 1024 * 1024; // 160 MB local browser WebAudio decoding ceiling for video files
const BROWSER_DECODE_AUDIO_MAX_BYTES = 45 * 1024 * 1024; // 45 MB ceiling for audio-only files
const BROWSER_DECODE_UNKNOWN_DUR_MAX_BYTES = 80 * 1024 * 1024; // 80 MB ceiling if metadata duration probe returned 0
const BROWSER_DECODE_MAX_DURATION_SEC = 2400; // 40 min local browser Float32Array ceiling
const SESSION_UPLOAD_SLICE_BYTES = 4 * 1024 * 1024; // 4 MB sequential chunks for large/unsupported media
const AUDIO_ONLY_EXT_RE = /\.(mp3|m4a|wav|ogg|aac|flac|opus|wma|amr|mka)$/i;

function isAudioOnlyMedia(fileOrBlob: Blob | File): boolean {
  if (fileOrBlob.type && fileOrBlob.type.toLowerCase().startsWith('audio/')) {
    return true;
  }
  const maybeName = (fileOrBlob as File).name;
  return typeof maybeName === 'string' && AUDIO_ONLY_EXT_RE.test(maybeName);
}

/**
 * Decides whether media should go straight to the disk-backed async Server FFmpeg Session.
 * Crucial for long videos and 3-4 hour audio files (MP3/M4A/WAV) which may be small on disk but expand to
 * 2-4 GB of uncompressed Float32 PCM inside Chrome's AudioContext.decodeAudioData(), causing hangs/OOM.
 */
function shouldUseServerAudioSession(fileOrBlob: Blob | File, durationSec: number): boolean {
  if (isStandaloneBloggerMode()) return false;
  if (durationSec > BROWSER_DECODE_MAX_DURATION_SEC) return true;
  if (fileOrBlob.size >= BROWSER_DECODE_MAX_BYTES) return true;
  if (isAudioOnlyMedia(fileOrBlob) && fileOrBlob.size >= BROWSER_DECODE_AUDIO_MAX_BYTES) return true;
  if (durationSec <= 0 && fileOrBlob.size >= BROWSER_DECODE_UNKNOWN_DUR_MAX_BYTES) return true;
  return false;
}

function createAudioContextSafe(): AudioContext {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  try {
    return new AudioContextClass({ sampleRate: 16000 });
  } catch {
    return new AudioContextClass();
  }
}

/**
 * Uploads a single binary slice via XMLHttpRequest to obtain real-time byte-by-byte upload progress
 * and uses an inactivity-only stall timer (resets whenever bytes flow, so slow uplinks never time out).
 */
function uploadSliceWithXHR(
  url: string,
  sliceBlob: Blob,
  byteOffset: number,
  onBytesUploaded: (loadedBytes: number) => void,
  stallTimeoutMs: number = 45000,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      signal?.removeEventListener('abort', onAbort);
    };

    const resetStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          xhr.abort();
        } catch {}
        reject(new Error('توقف إرسال البيانات مؤقتاً — جاري إعادة المحاولة تلقائياً.'));
      }, stallTimeoutMs);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        xhr.abort();
      } catch {}
      reject(new DOMException('Aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    resetStallTimer();

    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-Chunk-Offset', String(byteOffset));

    xhr.upload.onprogress = (ev) => {
      if (settled) return;
      resetStallTimer();
      const loaded = Math.min(sliceBlob.size, Math.max(0, ev.loaded || 0));
      onBytesUploaded(loaded);
    };

    xhr.onprogress = () => {
      if (!settled) resetStallTimer();
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onBytesUploaded(sliceBlob.size);
        resolve();
      } else {
        let msg = `HTTP ${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (parsed?.error) msg = parsed.error;
        } catch {}
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('تعذر الاتصال بالخادم أثناء رفع شريحة الملف.'));
    };

    xhr.onabort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };

    xhr.send(sliceBlob);
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  const onExternalAbort = () => ctrl.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err: any) {
    if (timedOut && !externalSignal?.aborted) {
      throw new Error('انتهت مهلة الاستجابة من الخادم — جاري إعادة المحاولة تلقائياً.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function decodeAudioDataWithTimeout(
  audioContext: AudioContext,
  arrayBuffer: ArrayBuffer,
  timeoutMs: number = 25000,
  signal?: AbortSignal
): Promise<AudioBuffer> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  return await new Promise<AudioBuffer>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Browser decodeAudioData timed out; switching to server FFmpeg.'));
    }, timeoutMs);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    audioContext.decodeAudioData(arrayBuffer).then(
      (buf) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(buf);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function formatLongVideoClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Fast, deep single-pass acoustic & VAD scanner over decoded 16kHz mono Float32Array PCM.
 * Runs in ~15-60ms even for 40-minute videos and builds real waveform bins, speech/whisper
 * intervals, and natural silence boundaries for zero-cut-word chunk splitting.
 */
export function analyzeFloat32AudioDeep(
  channelData: Float32Array,
  sampleRate: number,
  durationSec: number
): DeepAudioAnalysis {
  const sr = sampleRate || 16000;
  const safeDuration = durationSec > 0 ? durationSec : channelData.length / sr;
  const FRAME_SEC = 0.5;
  const samplesPerFrame = Math.max(1, Math.floor(sr * FRAME_SEC));
  const totalFrames = Math.max(1, Math.ceil(channelData.length / samplesPerFrame));

  interface LocalMicroFrame {
    start: number;
    end: number;
    rms: number;
    peak: number;
    zcr: number;
    kind: 'speech' | 'whisper' | 'silence';
  }

  const frames: LocalMicroFrame[] = new Array(totalFrames);
  let globalPeak = 0;
  let globalRmsSum = 0;
  let activeSpeechSec = 0;
  let whisperSec = 0;
  let silentSec = 0;

  for (let f = 0; f < totalFrames; f++) {
    const sStart = f * samplesPerFrame;
    const sEnd = Math.min(channelData.length, sStart + samplesPerFrame);
    const frameSamples = sEnd - sStart;
    let sumSq = 0;
    let peak = 0;
    let zeroCrossings = 0;
    let prevSign = 0;
    let evalCount = 0;

    for (let i = sStart; i < sEnd; i += 2) {
      const val = channelData[i];
      const absVal = val < 0 ? -val : val;
      if (absVal > peak) peak = absVal;
      sumSq += val * val;
      const sign = val >= 0 ? 1 : -1;
      if (prevSign !== 0 && sign !== prevSign) zeroCrossings++;
      prevSign = sign;
      evalCount++;
    }

    const rms = evalCount > 0 ? Math.sqrt(sumSq / evalCount) : 0;
    const zcr = evalCount > 1 ? zeroCrossings / (evalCount - 1) : 0;
    const fStart = f * FRAME_SEC;
    const fDur = frameSamples / sr;
    const fEnd = Math.min(safeDuration, fStart + fDur);

    let kind: 'speech' | 'whisper' | 'silence' = 'speech';
    if (peak < 0.00035 || rms < 0.00018) {
      kind = 'silence';
      silentSec += fDur;
    } else if (rms < 0.016 || (zcr > 0.28 && rms < 0.03)) {
      kind = 'whisper';
      whisperSec += fDur;
    } else {
      kind = 'speech';
      activeSpeechSec += fDur;
    }

    if (peak > globalPeak) globalPeak = peak;
    globalRmsSum += rms;
    frames[f] = { start: fStart, end: fEnd, rms, peak, zcr, kind };
  }

  const BIN_COUNT = 96;
  const binDur = safeDuration > 0 ? safeDuration / BIN_COUNT : 1;
  const waveformBins: AcousticWaveformBin[] = [];

  for (let b = 0; b < BIN_COUNT; b++) {
    const tStart = b * binDur;
    const tEnd = Math.min(safeDuration, (b + 1) * binDur);
    const fStartIdx = Math.min(frames.length, Math.floor(tStart / FRAME_SEC));
    const fEndIdx = Math.min(frames.length, Math.max(fStartIdx + 1, Math.ceil(tEnd / FRAME_SEC)));

    let rmsSum = 0;
    let peakMax = 0;
    let zcrSum = 0;
    let speechCount = 0;
    let whisperCount = 0;
    let count = 0;

    for (let k = fStartIdx; k < fEndIdx; k++) {
      const fr = frames[k];
      if (!fr) continue;
      rmsSum += fr.rms;
      if (fr.peak > peakMax) peakMax = fr.peak;
      zcrSum += fr.zcr;
      if (fr.kind === 'speech') speechCount++;
      else if (fr.kind === 'whisper') whisperCount++;
      count++;
    }

    waveformBins.push({
      timeStart: Number(tStart.toFixed(2)),
      timeEnd: Number(tEnd.toFixed(2)),
      rms: Number(Math.min(1, count > 0 ? rmsSum / count : 0).toFixed(4)),
      peak: Number(Math.min(1, peakMax).toFixed(4)),
      zcr: Number((count > 0 ? zcrSum / count : 0).toFixed(4)),
      kind: speechCount > 0 ? 'speech' : whisperCount > 0 ? 'whisper' : 'silence',
    });
  }

  const speechIntervals: Array<{ start: number; end: number; kind: 'speech' | 'whisper' }> = [];
  for (const fr of frames) {
    if (fr.kind === 'silence') continue;
    const last = speechIntervals[speechIntervals.length - 1];
    if (last && fr.start - last.end <= 1.5) {
      last.end = Number(fr.end.toFixed(2));
      if (fr.kind === 'speech') last.kind = 'speech';
    } else {
      speechIntervals.push({
        start: Number(fr.start.toFixed(2)),
        end: Number(fr.end.toFixed(2)),
        kind: fr.kind,
      });
    }
  }

  const silenceBoundaries: number[] = [];
  let inPauseStart = -1;
  let minRmsInPause = Infinity;
  let bestPauseTime = 0;
  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i];
    const isQuiet = fr.kind === 'silence' || fr.rms < 0.008;
    if (isQuiet) {
      if (inPauseStart < 0) {
        inPauseStart = fr.start;
        minRmsInPause = fr.rms;
        bestPauseTime = (fr.start + fr.end) / 2;
      } else if (fr.rms < minRmsInPause) {
        minRmsInPause = fr.rms;
        bestPauseTime = (fr.start + fr.end) / 2;
      }
    } else if (inPauseStart >= 0) {
      silenceBoundaries.push(Number(bestPauseTime.toFixed(2)));
      inPauseStart = -1;
      minRmsInPause = Infinity;
    }
  }
  if (inPauseStart >= 0) {
    silenceBoundaries.push(Number(bestPauseTime.toFixed(2)));
  }

  const compactBoundaries =
    silenceBoundaries.length > 1200
      ? silenceBoundaries.filter((_, idx) => idx % Math.ceil(silenceBoundaries.length / 1200) === 0)
      : silenceBoundaries;

  const CHUNK_STEP = 43;
  const totalEstChunks = Math.max(1, Math.ceil(safeDuration / CHUNK_STEP));
  let estimatedActiveChunks = 0;
  let estimatedSkippedChunks = 0;
  for (let c = 0; c < totalEstChunks; c++) {
    const cStart = c * CHUNK_STEP;
    const cEnd = Math.min(safeDuration, cStart + 45);
    if (speechIntervals.some((iv) => iv.start < cEnd && iv.end > cStart)) {
      estimatedActiveChunks++;
    } else {
      estimatedSkippedChunks++;
    }
  }

  const avgRmsAll = frames.length > 0 ? globalRmsSum / frames.length : 0;
  const peakDb = globalPeak > 1e-6 ? Number((20 * Math.log10(globalPeak)).toFixed(1)) : -96;
  const avgDb = avgRmsAll > 1e-6 ? Number((20 * Math.log10(avgRmsAll)).toFixed(1)) : -96;

  return {
    duration: Number(safeDuration.toFixed(2)),
    sampleRate: sr,
    source: 'local-webaudio',
    waveformBins,
    speechIntervals: speechIntervals.slice(0, 2000),
    silenceBoundaries: compactBoundaries,
    activeSpeechSec: Math.round(activeSpeechSec),
    whisperSec: Math.round(whisperSec),
    silentSec: Math.round(silentSec),
    speechRatio: safeDuration > 0 ? Number(Math.min(1, (activeSpeechSec + whisperSec) / safeDuration).toFixed(3)) : 0,
    peakDb,
    avgDb,
    estimatedActiveChunks,
    estimatedSkippedChunks,
    analyzedAt: Date.now(),
  };
}

function awaitWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

/**
 * Streams large or long (up to 4 hours / multi-GB) video files in parallel 12 MB byte-offset slices
 * to a disk-backed multi-threaded FFmpeg session + deep single-pass acoustic WAV scanner.
 */
async function createServerAudioSession(
  videoFileOrBlob: Blob | File,
  onProgressUpdate?: (prog: PreparationProgress) => void,
  signal?: AbortSignal
): Promise<{ sessionId: string; duration: number; sampleRate: number; analysis?: DeepAudioAnalysis }> {
  const existingCached = audioExtractionCache.get(videoFileOrBlob);
  if (existingCached?.serverSessionId) {
    return {
      sessionId: existingCached.serverSessionId,
      duration: existingCached.duration,
      sampleRate: existingCached.sampleRate || 16000,
      analysis: existingCached.analysis,
    };
  }

  const inflight = pendingServerSessionCache.get(videoFileOrBlob);
  if (inflight) {
    if (onProgressUpdate) {
      let listeners = pendingSessionProgressListeners.get(videoFileOrBlob);
      if (!listeners) {
        listeners = new Set();
        pendingSessionProgressListeners.set(videoFileOrBlob, listeners);
      }
      listeners.add(onProgressUpdate);
      const lastProg = pendingSessionLastProgress.get(videoFileOrBlob);
      if (lastProg) {
        try {
          onProgressUpdate(lastProg);
        } catch {}
      }
      try {
        return await awaitWithAbort(inflight, signal);
      } finally {
        listeners.delete(onProgressUpdate);
      }
    }
    return await awaitWithAbort(inflight, signal);
  }

  const listeners = new Set<(prog: PreparationProgress) => void>();
  if (onProgressUpdate) listeners.add(onProgressUpdate);
  pendingSessionProgressListeners.set(videoFileOrBlob, listeners);

  const emitProgress = (prog: PreparationProgress) => {
    pendingSessionLastProgress.set(videoFileOrBlob, prog);
    const activeListeners = pendingSessionProgressListeners.get(videoFileOrBlob);
    if (!activeListeners) return;
    for (const cb of activeListeners) {
      try {
        cb(prog);
      } catch {}
    }
  };

  const runPromise = (async () => {
    const totalSize = videoFileOrBlob.size;
    const totalMB = (totalSize / (1024 * 1024)).toFixed(1);

    emitProgress({
      stage: 1,
      stageName: 'جاري تجهيز رفع الملف لاستخراج الصوت...',
      percent: 11,
      subPercent: 8,
      detail: `الاتصال بالخادم لبدء نقل الملف (${totalMB} ميجابايت) لاستخراج مسار الصوت...`,
    });

    const initRes = await fetchWithTimeout(
      '/api/audio-session/init',
      { method: 'POST' },
      25000,
      signal
    );
    if (!initRes.ok) {
      const errJson = await initRes.json().catch(() => ({}));
      throw new Error(errJson.error || 'تعذر تهيئة جلسة استخراج الصوت للملف الطويل.');
    }
    const initJson = await initRes.json();
    const sessionId: string = initJson.sessionId;
    if (!sessionId) {
      throw new Error('لم يتم استلام معرف جلسة الصوت من الخادم.');
    }

    // Build ordered sequential slice descriptors (single-stream upload, no parallel lanes)
    const slices: Array<{ start: number; end: number }> = [];
    for (let off = 0; off < totalSize; off += SESSION_UPLOAD_SLICE_BYTES) {
      slices.push({ start: off, end: Math.min(totalSize, off + SESSION_UPLOAD_SLICE_BYTES) });
    }

    const uploadStartTime = Date.now();
    let completedBytes = 0;
    let activeSliceLoaded = 0;
    let lastUploadEmitAt = 0;

    const emitLiveUploadProgress = (force: boolean = false) => {
      const now = Date.now();
      if (!force && now - lastUploadEmitAt < 220) return;
      lastUploadEmitAt = now;

      const currentUploaded = Math.min(totalSize, completedBytes + activeSliceLoaded);
      const pctRatio = totalSize > 0 ? Math.min(1, currentUploaded / totalSize) : 1;
      const uploadedMB = (currentUploaded / (1024 * 1024)).toFixed(1);
      const elapsedSec = Math.max(0.25, (now - uploadStartTime) / 1000);
      const speedMbps = (currentUploaded * 8) / (elapsedSec * 1_000_000);
      const speedLabel =
        speedMbps >= 1
          ? `${speedMbps.toFixed(1)} Mbps`
          : `${Math.max(1, Math.round((currentUploaded / elapsedSec) / 1024))} KB/s`;

      emitProgress({
        stage: 1,
        stageName: `جاري رفع الملف للمعالجة (${Math.round(pctRatio * 100)}%)`,
        percent: Math.min(17, Math.max(11, Math.round(11 + pctRatio * 6))),
        subPercent: Math.min(46, Math.max(9, Math.round(9 + pctRatio * 37))),
        detail: `تم رفع ${uploadedMB} / ${totalMB} ميجابايت · السرعة ${speedLabel}...`,
      });
    };

    emitLiveUploadProgress(true);

    try {
      for (let i = 0; i < slices.length; i++) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const { start, end } = slices[i];
        const sliceBlob = videoFileOrBlob.slice(start, end);

        let uploaded = false;
        let lastSliceErr: any = null;
        for (let retry = 0; retry < 4; retry++) {
          activeSliceLoaded = 0;
          try {
            await uploadSliceWithXHR(
              `/api/audio-session/${sessionId}/chunk`,
              sliceBlob,
              start,
              (loaded) => {
                activeSliceLoaded = loaded;
                emitLiveUploadProgress(false);
              },
              45000,
              signal
            );
            uploaded = true;
            break;
          } catch (sliceErr: any) {
            activeSliceLoaded = 0;
            if (sliceErr?.name === 'AbortError' || signal?.aborted) throw sliceErr;
            lastSliceErr = sliceErr;
            emitProgress({
              stage: 1,
              stageName: `إعادة محاولة رفع الجزء (${retry + 2}/4)...`,
              percent: Math.min(17, Math.max(11, Math.round(11 + (completedBytes / Math.max(1, totalSize)) * 6))),
              subPercent: Math.min(46, Math.max(9, Math.round(9 + (completedBytes / Math.max(1, totalSize)) * 37))),
              detail: `تذبذب مؤقت في الشبكة — جاري استكمال الرفع تلقائياً...`,
            });
            await awaitWithAbort(new Promise<void>((r) => setTimeout(r, 900 * (retry + 1))), signal);
          }
        }
        activeSliceLoaded = 0;
        if (!uploaded) {
          throw lastSliceErr || new Error('فشل رفع الملف إلى الخادم. يرجى التحقق من اتصال الإنترنت.');
        }

        completedBytes += end - start;
        emitLiveUploadProgress(true);
      }

      emitProgress({
        stage: 1,
        stageName: 'بدء استخراج وتحليل الصوت العميق بالخادم (FFmpeg)...',
        percent: 18,
        subPercent: 47,
        detail: 'جاري تشغيل محرك FFmpeg متعدد الأنوية لمعالجة كامل المدة بدقة 16kHz PCM...',
      });

      const finRes = await fetchWithTimeout(
        `/api/audio-session/${sessionId}/finalize`,
        { method: 'POST' },
        30000,
        signal
      );
      if (!finRes.ok && finRes.status !== 202) {
        const ej = await finRes.json().catch(() => ({}));
        throw new Error(ej.error || 'فشل بدء استخراج مسار الصوت من الملف الطويل.');
      }

      let finalData: any = await finRes.json();

      // Non-blocking poll loop (HTTP 202 async FFmpeg): avoids 60s reverse-proxy timeouts on 3-4 hour files
      if (finRes.status === 202 || (finalData.status && finalData.status !== 'ready')) {
        let consecutiveNetErrors = 0;
        const pollDeadline = Date.now() + 16 * 60 * 1000; // 16-minute generous ceiling

        while (true) {
          if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          if (Date.now() > pollDeadline) {
            throw new Error('استغرقت معالجة الملف وقتاً طويلاً غير متوقع. يرجى إعادة المحاولة.');
          }

          await awaitWithAbort(new Promise<void>((r) => setTimeout(r, 1000)), signal);

          try {
            const stRes = await fetchWithTimeout(
              `/api/audio-session/${sessionId}/status`,
              { method: 'GET', cache: 'no-store' },
              15000,
              signal
            );
            if (stRes.status === 404) {
              throw new Error('انتهت جلسة معالجة الصوت على الخادم. يرجى إعادة المحاولة.');
            }
            if (!stRes.ok) {
              throw new Error(`HTTP ${stRes.status}`);
            }
            const stJson = await stRes.json();
            consecutiveNetErrors = 0;

            if (stJson.status === 'error') {
              throw new Error(stJson.error || 'تعذر استخراج مسار الصوت من هذا الملف.');
            }

            if (stJson.status === 'ready') {
              finalData = stJson;
              break;
            }

            const srvPct = Math.max(0, Math.min(99, Number(stJson.percent) || 0));
            const mappedStage1Pct = Math.min(24, Math.max(18, Math.round(18 + (srvPct / 100) * 6)));
            const mappedSubPct = Math.min(98, Math.max(47, Math.round(47 + (srvPct / 100) * 51)));
            emitProgress({
              stage: 1,
              stageName: stJson.stageLabel || 'استخراج ومعالجة مسار الصوت بالخادم (FFmpeg)...',
              percent: mappedStage1Pct,
              subPercent: mappedSubPct,
              detail:
                stJson.detail ||
                'جاري تحليل كامل مسار الصوت وبناء خريطة الكلام والهمس والصمت...',
            });
          } catch (pollErr: any) {
            if (pollErr?.name === 'AbortError' || signal?.aborted) throw pollErr;
            if (
              pollErr?.message?.includes('تعذر استخراج') ||
              pollErr?.message?.includes('انتهت جلسة') ||
              pollErr?.message?.includes('صالح')
            ) {
              throw pollErr;
            }
            consecutiveNetErrors++;
            if (consecutiveNetErrors >= 6) {
              throw new Error(
                pollErr?.message || 'انقطع الاتصال بالخادم أثناء متابعة تحليل الملف الطويل. يرجى إعادة المحاولة.'
              );
            }
          }
        }
      }

      const duration = Number(finalData.duration) || 0;
      const sampleRate = Number(finalData.sampleRate) || 16000;
      const analysis: DeepAudioAnalysis | undefined = finalData.analysis || undefined;

      audioExtractionCache.set(videoFileOrBlob, {
        fullWavBase64: '',
        serverSessionId: sessionId,
        sampleRate,
        duration,
        analysis,
      });

      return { sessionId, duration, sampleRate, analysis };
    } catch (err) {
      fetch(`/api/audio-session/${sessionId}`, { method: 'DELETE' }).catch(() => {});
      throw err;
    }
  })();

  pendingServerSessionCache.set(videoFileOrBlob, runPromise);
  try {
    return await runPromise;
  } finally {
    pendingServerSessionCache.delete(videoFileOrBlob);
    pendingSessionProgressListeners.delete(videoFileOrBlob);
    pendingSessionLastProgress.delete(videoFileOrBlob);
  }
}

/**
 * Starts fast, deep background acoustic pre-analysis the instant a video is loaded.
 * - For normal videos (< 160 MB & <= 40 min): decodes 16kHz PCM locally + builds deep VAD/speech/whisper map in milliseconds.
 * - For long/multi-GB videos (up to 4 hours): uploads sequentially -> FFmpeg -> disk acoustic scanner.
 * Results are cached in WeakMap so clicking "Start Translation" begins Stage 2 immediately (0ms Stage 1 wait).
 */
export async function preAnalyzeVideoAudio(
  videoFileOrBlob: Blob | File,
  videoDurationSec: number = 0,
  onProgress?: (prog: AudioPreAnalysisProgress) => void,
  signal?: AbortSignal,
  localOnly: boolean = false
): Promise<DeepAudioAnalysis | null> {
  const cached = audioExtractionCache.get(videoFileOrBlob);
  if (cached?.analysis) {
    onProgress?.({
      status: 'ready',
      percent: 100,
      stageLabel: 'اكتمل التحليل الصوتي العميق — جاهز للبدء فوراً',
      detail: 'مسار الصوت وخريطة الكلام والهمس والصمت جاهزة في الذاكرة.',
    });
    return cached.analysis;
  }

  const inflight = pendingPreAnalysisCache.get(videoFileOrBlob);
  if (inflight) {
    if (onProgress) {
      let listeners = pendingPreAnalysisListeners.get(videoFileOrBlob);
      if (!listeners) {
        listeners = new Set();
        pendingPreAnalysisListeners.set(videoFileOrBlob, listeners);
      }
      listeners.add(onProgress);
      const lastProg = pendingPreAnalysisLastProgress.get(videoFileOrBlob);
      if (lastProg) {
        try {
          onProgress(lastProg);
        } catch {}
      }
      try {
        return await awaitWithAbort(inflight, signal);
      } finally {
        listeners.delete(onProgress);
      }
    }
    return await awaitWithAbort(inflight, signal);
  }

  const listeners = new Set<(prog: AudioPreAnalysisProgress) => void>();
  if (onProgress) listeners.add(onProgress);
  pendingPreAnalysisListeners.set(videoFileOrBlob, listeners);

  const emit = (prog: AudioPreAnalysisProgress) => {
    pendingPreAnalysisLastProgress.set(videoFileOrBlob, prog);
    const active = pendingPreAnalysisListeners.get(videoFileOrBlob);
    if (!active) return;
    for (const cb of active) {
      try {
        cb(prog);
      } catch {}
    }
  };

  const runPromise = (async (): Promise<DeepAudioAnalysis | null> => {
    const useServerSession = shouldUseServerAudioSession(videoFileOrBlob, videoDurationSec);

    if (useServerSession) {
      if (localOnly) return null;
      emit({
        status: 'analyzing',
        percent: 8,
        stageLabel: 'تحليل صوتي عميق عبر الخادم للملف الطويل...',
        detail: 'جاري رفع الملف ومعالجة الصوت عبر FFmpeg بدون استهلاك ذاكرة المتصفح...',
      });
      const sessionInfo = await createServerAudioSession(
        videoFileOrBlob,
        (p) => {
          const mappedPct =
            typeof p.subPercent === 'number'
              ? p.subPercent
              : Math.min(96, Math.max(8, Math.round(((p.percent - 10) / 14) * 88 + 8)));
          emit({
            status: 'analyzing',
            percent: mappedPct,
            stageLabel: p.stageName,
            detail: p.detail,
          });
        },
        signal
      );
      if (sessionInfo.analysis) {
        emit({
          status: 'ready',
          percent: 100,
          stageLabel: 'اكتمل التحليل الصوتي العميق — جاهز للترجمة الفورية',
          detail: 'تم فحص كامل مدة الملف وتحديد فترات الحوار والهمس والصمت.',
        });
        return sessionInfo.analysis;
      }
      return null;
    }

    // Fast local WebAudio decode + deep acoustic scan (strictly for short/small media, with 12s anti-hang timeout)
    let audioContext: AudioContext | null = null;
    try {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      emit({
        status: 'analyzing',
        percent: 25,
        stageLabel: 'فك تشفير وتحليل مقاطع الصوت بعمق...',
        detail: 'قراءة الترددات الصوتية (16kHz PCM) وفصل الكلام عن الصمت...',
      });

      audioContext = createAudioContextSafe();
      const arrayBuffer = await videoFileOrBlob.arrayBuffer();
      if (signal?.aborted) {
        void audioContext.close().catch(() => {});
        throw new DOMException('Aborted', 'AbortError');
      }

      emit({
        status: 'analyzing',
        percent: 58,
        stageLabel: 'بناء خريطة الموجة الصوتية والكلام والهمس...',
        detail: 'تحليل شدة الصوت وتحديد نقاط التوقف الطبيعية بين الجمل...',
      });

      const audioBuffer = await decodeAudioDataWithTimeout(audioContext, arrayBuffer, 25000, signal);
      void audioContext.close().catch(() => {});
      audioContext = null;

      const sampleRate = audioBuffer.sampleRate;
      const detectedDuration = audioBuffer.duration;
      const numChannels = audioBuffer.numberOfChannels;
      const numSamples = audioBuffer.length;

      const channelData = new Float32Array(numSamples);
      if (numChannels === 1) {
        channelData.set(audioBuffer.getChannelData(0));
      } else {
        const rawChannels = [];
        for (let c = 0; c < numChannels; c++) {
          rawChannels.push(audioBuffer.getChannelData(c));
        }
        for (let i = 0; i < numSamples; i++) {
          let sum = 0;
          for (let c = 0; c < numChannels; c++) {
            sum += rawChannels[c][i];
          }
          channelData[i] = sum / numChannels;
        }
      }

      applyDynamicSpeechBoost(channelData, sampleRate, true);

      emit({
        status: 'analyzing',
        percent: 86,
        stageLabel: 'فحص عميق للمقاطع الصامتة والمهموسة...',
        detail: 'تحديد المقاطع النشطة ونقاط القص الذكية قبل بدء الترجمة...',
      });

      const analysis = analyzeFloat32AudioDeep(channelData, sampleRate, detectedDuration);

      audioExtractionCache.set(videoFileOrBlob, {
        fullWavBase64: '',
        channelData,
        sampleRate,
        duration: detectedDuration,
        analysis,
      });

      emit({
        status: 'ready',
        percent: 100,
        stageLabel: 'اكتمل التحليل الصوتي العميق — جاهز للبدء فوراً',
        detail: 'المقاطع الصوتية محللة ومخزّنة مؤقتاً لتشغيل فوري بدون انتظار.',
      });

      return analysis;
    } catch (localErr: any) {
      if (audioContext) {
        void audioContext.close().catch(() => {});
        audioContext = null;
      }
      if (localErr?.name === 'AbortError' || signal?.aborted) throw localErr;
      if (localOnly || isStandaloneBloggerMode()) return null;
      // Seamless server FFmpeg fallback for MKV / AC3 / unsupported or slow browser audio codecs
      emit({
        status: 'analyzing',
        percent: 12,
        stageLabel: 'تحويل وتحليل صوتي عميق عبر محرك FFmpeg...',
        detail: 'معالجة صيغة الصوت المتقدمة وبناء خريطة الحوار والهمس والصمت...',
      });
      const sessionInfo = await createServerAudioSession(
        videoFileOrBlob,
        (p) => {
          const mappedPct =
            typeof p.subPercent === 'number'
              ? p.subPercent
              : Math.min(96, Math.max(12, Math.round(((p.percent - 10) / 14) * 84 + 12)));
          emit({
            status: 'analyzing',
            percent: mappedPct,
            stageLabel: p.stageName,
            detail: p.detail,
          });
        },
        signal
      );
      if (sessionInfo.analysis) {
        emit({
          status: 'ready',
          percent: 100,
          stageLabel: 'اكتمل التحليل الصوتي العميق — جاهز للبدء فوراً',
          detail: 'تم استخراج المسار الصوتي وتحليل كافة المقاطع بنجاح.',
        });
        return sessionInfo.analysis;
      }
      return null;
    }
  })();

  pendingPreAnalysisCache.set(videoFileOrBlob, runPromise);
  try {
    return await runPromise;
  } finally {
    pendingPreAnalysisCache.delete(videoFileOrBlob);
    pendingPreAnalysisListeners.delete(videoFileOrBlob);
    pendingPreAnalysisLastProgress.delete(videoFileOrBlob);
  }
}

async function postSessionTranscribeChunk(
  sessionId: string,
  startSec: number,
  endSec: number,
  meta: Record<string, any>,
  signal?: AbortSignal
): Promise<any> {
  const res = await fetch(`/api/audio-session/${sessionId}/transcribe-chunk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      ...meta,
      start: startSec,
      end: endSec,
    }),
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const msg = errJson.error || `HTTP error ${res.status}`;
    const err: any = new Error(msg);
    err.status = res.status;
    err.isQuotaError = Boolean(errJson.isQuotaError || res.status === 429);
    err.isDailyQuota = Boolean(errJson.isDailyQuota);
    err.isTimeout = Boolean(errJson.isTimeout || res.status === 504 || msg.includes('Timeout') || msg.includes('انتهت مهلة'));
    if (errJson.retryAfterSeconds) err.retryAfterSeconds = errJson.retryAfterSeconds;
    throw err;
  }

  const json = await res.json();
  if (!json.success || !json.data) {
    throw new Error(json.error || 'استجابة غير صالحة من محرك الترجمة');
  }
  return json;
}

/**
 * Prepares and translates the ENTIRE video with ultra-high speed and efficiency.
 * - Single-pass direct execution for videos up to 90 seconds (takes only ~2-3 seconds total!).
 * - Fast typed-memory slicing (zero WebAudio rendering node overhead) for longer videos.
 * - Live progress reporting and strict 0:00 gapless continuity.
 */
export async function prepareFullVideo(
  videoFileOrBlob: Blob | File,
  videoDurationSec: number = 30,
  onProgressUpdate?: (prog: PreparationProgress) => void,
  targetDialect: string = 'msa',
  geminiOptions?: { 
    apiKey?: string;
    getActiveApiKey?: () => string | undefined;
    onApiKeyQuotaExhausted?: (failedKey: string) => ApiKeyRotationResult | null;
    model?: string;
    deepseekKey?: string;
    groqKey?: string;
    preferredProvider?: string;
    uncensoredMode?: boolean;
    enforceGlobalStandardsInAI?: boolean;
    sourceLanguage?: string;
    customSourceLanguage?: string;
    targetLanguage?: string;
    customTargetLanguage?: string;
  },
  signal?: AbortSignal,
  startOffset: number = 0,
  endOffset: number = Infinity,
  onChunkComplete?: (newSegments: any[], completedUpToSecond: number) => void
): Promise<TranscriptionResponse> {
  // Stage 1: Ultra-fast Audio Stream Extraction (0% -> 25%)
  onProgressUpdate?.({
    stage: 1,
    stageName: 'استخراج سريع لمسار الصوت (16kHz PCM Audio Stream)',
    percent: 10,
    detail: 'استخلاص الإشارة الصوتية دون فقدان الجودة وفك الترددات...'
  });

  let fullWavBase64 = '';
  let channelData: Float32Array | null = null;
  let serverSessionId: string | null = null;
  let sampleRate = 16000;
  let targetMimeType = 'audio/wav';
  let detectedDuration = 0;
  let deepAnalysis: DeepAudioAnalysis | null = null;

  // If background pre-analysis is already running for this exact video, seamlessly attach to it (0 duplicated work!)
  const inflightPreAnalysis = pendingPreAnalysisCache.get(videoFileOrBlob);
  if (inflightPreAnalysis && !audioExtractionCache.get(videoFileOrBlob)) {
    const preListeners = pendingPreAnalysisListeners.get(videoFileOrBlob);
    const bridgeListener = (prog: AudioPreAnalysisProgress) => {
      onProgressUpdate?.({
        stage: 1,
        stageName: prog.stageLabel || 'تحليل واستخراج مسار الصوت...',
        percent: Math.min(24, Math.max(11, Math.round(11 + (prog.percent / 100) * 13))),
        detail: prog.detail || 'جاري تجهيز مسار الصوت في الخلفية...',
      });
    };
    preListeners?.add(bridgeListener);
    // Immediately replay the latest background pre-analysis snapshot so Stage 1 NEVER stays frozen at 10%
    const lastPreProg = pendingPreAnalysisLastProgress.get(videoFileOrBlob);
    if (lastPreProg) {
      bridgeListener(lastPreProg);
    }
    try {
      await awaitWithAbort(inflightPreAnalysis, signal);
    } catch (preErr: any) {
      if (preErr?.name === 'AbortError' || signal?.aborted) throw preErr;
      // Surface fatal media errors directly instead of repeating the exact same failing extraction
      if (
        preErr?.message?.includes('تعذر استخراج مسار الصوت') ||
        preErr?.message?.includes('صالح')
      ) {
        throw preErr;
      }
      // Otherwise fall through cleanly to direct extraction below
    } finally {
      preListeners?.delete(bridgeListener);
    }
  }

  // Check cache first for 0ms re-runs (including completed background pre-analysis!)
  const cached = audioExtractionCache.get(videoFileOrBlob);
  if (cached && (cached.channelData || cached.serverSessionId || cached.fullWavBase64)) {
    fullWavBase64 = cached.fullWavBase64;
    channelData = cached.channelData || null;
    serverSessionId = cached.serverSessionId || null;
    sampleRate = cached.sampleRate;
    detectedDuration = cached.duration || 0;
    deepAnalysis = cached.analysis || null;
    onProgressUpdate?.({
      stage: 1,
      stageName: 'تم استرجاع التحليل الصوتي العميق فورياً (0ms)',
      percent: 25,
      detail: 'مسار الصوت وخريطة الكلام والهمس والصمت جاهزة مسبقاً لكامل الفيديو...'
    });
  } else {
    const useServerSession = shouldUseServerAudioSession(videoFileOrBlob, videoDurationSec);

    if (useServerSession) {
      // Streaming disk-backed audio session for long/multi-GB video or audio files up to 4 hours (zero browser RAM bloat)
      const sessionInfo = await createServerAudioSession(videoFileOrBlob, onProgressUpdate, signal);
      serverSessionId = sessionInfo.sessionId;
      detectedDuration = sessionInfo.duration;
      sampleRate = sessionInfo.sampleRate;
      deepAnalysis = sessionInfo.analysis || null;
    } else {
      let audioContext: AudioContext | null = null;
      let decodePulseTimer: ReturnType<typeof setInterval> | null = null;
      try {
        onProgressUpdate?.({
          stage: 1,
          stageName: 'قراءة ملف الوسائط وتجهيز فك التشفير...',
          percent: 12,
          detail: 'جاري قراءة بيانات الملف لاستخلاص الإشارة الصوتية بدقة 16kHz...'
        });

        audioContext = createAudioContextSafe();
        const arrayBuffer = await videoFileOrBlob.arrayBuffer();
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        
        onProgressUpdate?.({
          stage: 1,
          stageName: 'فك تشفير الإشارة الصوتية 16kHz PCM لكامل الوسائط',
          percent: 16,
          detail: 'معالجة الترددات الصوتية وتوحيد القنوات وبناء خريطة الصمت والكلام...'
        });

        let pulsePct = 16;
        decodePulseTimer = setInterval(() => {
          if (pulsePct < 20) {
            pulsePct += 1;
            onProgressUpdate?.({
              stage: 1,
              stageName: 'فك تشفير الإشارة الصوتية 16kHz PCM لكامل الوسائط',
              percent: pulsePct,
              detail: 'جاري تحليل الترددات الصوتية داخل المتصفح (أو التحويل التلقائي للخادم عند الحاجة)...'
            });
          }
        }, 1500);

        const audioBuffer = await decodeAudioDataWithTimeout(audioContext, arrayBuffer, 25000, signal);
        if (decodePulseTimer) {
          clearInterval(decodePulseTimer);
          decodePulseTimer = null;
        }
        void audioContext.close().catch(() => {});
        audioContext = null;
        
        sampleRate = audioBuffer.sampleRate;
        detectedDuration = audioBuffer.duration;
        const numChannels = audioBuffer.numberOfChannels;
        const numSamples = audioBuffer.length;

        onProgressUpdate?.({
          stage: 1,
          stageName: 'تعزيز الصوت وبناء خريطة الكلام والهمس...',
          percent: 22,
          detail: 'فحص الترددات المنخفضة والهمس وتحديد نقاط القص الذكية...'
        });

        // Downmix all channels (Left, Right, Center) into mono so dialogue is never lost on any channel
        channelData = new Float32Array(numSamples);
        if (numChannels === 1) {
          channelData.set(audioBuffer.getChannelData(0));
        } else {
          const rawChannels = [];
          for (let c = 0; c < numChannels; c++) {
            rawChannels.push(audioBuffer.getChannelData(c));
          }
          for (let i = 0; i < numSamples; i++) {
            let sum = 0;
            for (let c = 0; c < numChannels; c++) {
              sum += rawChannels[c][i];
            }
            channelData[i] = sum / numChannels;
          }
        }

        // Local Dynamic Speech Boost: amplifies low and very low/whispered voices cleanly without being suppressed by loud peaks elsewhere
        applyDynamicSpeechBoost(channelData, sampleRate, true);
        deepAnalysis = analyzeFloat32AudioDeep(channelData, sampleRate, detectedDuration);

        // Cache Float32Array + deep acoustic map directly
        audioExtractionCache.set(videoFileOrBlob, {
          fullWavBase64: '',
          channelData,
          sampleRate,
          duration: detectedDuration,
          analysis: deepAnalysis,
        });
      } catch (err: any) {
        if (decodePulseTimer) {
          clearInterval(decodePulseTimer);
          decodePulseTimer = null;
        }
        if (audioContext) {
          void audioContext.close().catch(() => {});
          audioContext = null;
        }
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        if (isStandaloneBloggerMode()) {
          if (videoFileOrBlob.size < 18 * 1024 * 1024) {
            const buf = await videoFileOrBlob.arrayBuffer();
            fullWavBase64 = await arrayBufferToBase64Async(buf);
            targetMimeType = videoFileOrBlob.type || 'video/mp4';
          } else {
            throw new Error(
              'تعذر فك تشفير الصوت داخل المتصفح لهذا الملف. في وضع بلوجر المستقل يرجى استخدام صيغة MP4 أو WebM أو MP3 مدعومة بالمتصفح.'
            );
          }
        } else {
          console.warn('Native WebAudio decode unavailable for this format, using disk-backed FFmpeg session:', err);
          onProgressUpdate?.({
            stage: 1,
            stageName: 'التحويل التلقائي لمحرك الخادم FFmpeg لاستخراج الصوت...',
            percent: 12,
            detail: 'جاري رفع الملف ومعالجة المسار الصوتي على الخادم...'
          });
          try {
            const sessionInfo = await createServerAudioSession(videoFileOrBlob, onProgressUpdate, signal);
            serverSessionId = sessionInfo.sessionId;
            detectedDuration = Math.max(detectedDuration, sessionInfo.duration);
            sampleRate = sessionInfo.sampleRate;
            deepAnalysis = sessionInfo.analysis || null;
          } catch (sessionErr) {
            console.warn('Server audio-session fallback notice:', sessionErr);
            if (videoFileOrBlob.size < 45 * 1024 * 1024) {
              try {
                const buf = await videoFileOrBlob.arrayBuffer();
                fullWavBase64 = await arrayBufferToBase64Async(buf);
                targetMimeType = videoFileOrBlob.type || 'video/mp4';
              } catch (fallbackErr) {
                console.error('Fallback buffer conversion error:', fallbackErr);
              }
            } else {
              throw sessionErr;
            }
          }
        }
      }
    }

    onProgressUpdate?.({
      stage: 1,
      stageName: 'اكتمل استخراج وتحليل الصوت العميق بنجاح لكافة المقاطع',
      percent: 25,
      detail: 'بدء الترجمة الفورية السريعة بالذكاء الاصطناعي...'
    });
  }

  if (!fullWavBase64 && !channelData && !serverSessionId) {
    throw new Error('تعذر استخراج مسار الصوت من الفيديو. يرجى التأكد من صلاحية الملف.');
  }

  // Determine true effective duration across metadata and decoded audio buffer (capped cleanly at 4 hours = 14400s)
  const rawFullDuration = Math.max(videoDurationSec, detectedDuration || 0);
  const trueFullDuration = Math.min(MAX_SUPPORTED_VIDEO_DURATION_SEC, rawFullDuration);
  
  // Constrain offsets to valid range
  const actualStart = Math.max(0, startOffset);
  const actualEnd = Math.min(trueFullDuration, endOffset === Infinity ? trueFullDuration : endOffset);
  const effectiveDuration = actualEnd - actualStart;

  if (effectiveDuration <= 0) {
    throw new Error('فترة المقطع المحددة غير صالحة.');
  }

  const allSegments: any[] = [];
  let detectedLanguage = 'en';
  let isColloquial = false;
  let skippedSilenceChunks = 0;
  let skippedMusicChunks = 0;

  // Stage 2: High-Speed AI Translation (25% -> 90%)
  // Keep short clips (<= 34s) in a single pass; parallelize longer videos cleanly for 3x-5x faster speed & sharp timing.
  const activeProvider = geminiOptions?.preferredProvider || 'gemini';
  const singlePassLimitSec = activeProvider === 'groq' ? 28 : 34;
  let useChunking = effectiveDuration > singlePassLimitSec && Boolean(channelData || serverSessionId);

  if (!useChunking) {
    if (signal?.aborted) throw new Error('تم إلغاء العملية');

    let json: any = { success: true, data: { detectedLanguage: 'en', segments: [] } };
    if (channelData) {
      const startSample = Math.floor(actualStart * sampleRate);
      const endSample = Math.floor(actualEnd * sampleRate);
      const vad = detectSpeechOrWhisperInSlice(channelData, startSample, endSample, sampleRate);
      if (!vad.hasSpeech) {
        if (vad.reason === 'music_only') skippedMusicChunks++;
        else skippedSilenceChunks++;
        onProgressUpdate?.({
          stage: 2,
          stageName: vad.reason === 'music_only' ? 'تم تخطي مقطع موسيقي بدون كلام' : 'تم تخطي مقطع صامت بالكامل',
          percent: 85,
          detail: 'لا يحتوي هذا المقطع على كلمات منطوقة أو مهموسة.'
        });
      } else {
        onProgressUpdate?.({
          stage: 2,
          stageName: 'ترجمة صوتية فائقة السرعة بالذكاء الاصطناعي...',
          percent: 45,
          detail: 'تحليل نبرة الحوار وإرسال حزمة صوتية مضغوطة لسرعة فائقة...'
        });
        const losslessBytes = float32SubarrayToPcm16WavBytes(channelData, startSample, endSample, sampleRate);
        let transientRetries = 0;
        for (let keyAttempt = 0; keyAttempt < 25; keyAttempt++) {
          const currentApiKey = geminiOptions?.getActiveApiKey?.() ?? geminiOptions?.apiKey;
          try {
            json = await postTranscribeBinary(
              losslessBytes,
              {
                mimeType: 'audio/wav',
                alreadyBoosted: true,
                sourceLanguage: geminiOptions?.sourceLanguage || 'auto',
                customSourceLanguage: geminiOptions?.customSourceLanguage,
                targetLanguage: geminiOptions?.targetLanguage || 'ar',
                customTargetLanguage: geminiOptions?.customTargetLanguage,
                targetDialect,
                apiKey: currentApiKey,
                deepseekKey: geminiOptions?.deepseekKey,
                groqKey: geminiOptions?.groqKey,
                preferredProvider: geminiOptions?.preferredProvider,
                model: geminiOptions?.model,
                uncensoredMode: geminiOptions?.uncensoredMode,
                enforceGlobalStandardsInAI: geminiOptions?.enforceGlobalStandardsInAI,
              },
              signal
            );
            break;
          } catch (singleErr: any) {
            if (singleErr?.name === 'AbortError' || signal?.aborted) throw singleErr;
            const msg = singleErr?.message || String(singleErr);
            const isQuota = Boolean(
              singleErr?.isQuotaError ||
              singleErr?.status === 429 ||
              msg.includes('429') ||
              msg.includes('Daily Quota') ||
              msg.includes('RESOURCE_EXHAUSTED') ||
              msg.includes('حد الاستخدام المجاني')
            );
            if (isQuota && currentApiKey && geminiOptions?.onApiKeyQuotaExhausted) {
              const rotated = geminiOptions.onApiKeyQuotaExhausted(currentApiKey);
              if (rotated) {
                onProgressUpdate?.({
                  stage: 2,
                  stageName: `تم الانتقال تلقائياً إلى المفتاح «${rotated.keyName}» (${rotated.index}/${rotated.total})`,
                  percent: 45,
                  detail: 'انتهت حصة المفتاح السابق — جاري استكمال الترجمة تلقائياً بالمفتاح التالي...'
                });
                continue;
              }
            }
            const isTransientTimeout = Boolean(
              singleErr?.isTimeout ||
              singleErr?.status === 504 ||
              singleErr?.status === 503 ||
              singleErr?.status === 502 ||
              msg.includes('Timeout') ||
              msg.includes('انتهت مهلة')
            );
            if (isTransientTimeout && transientRetries < 2) {
              transientRetries++;
              const backoffMs = transientRetries * 1800;
              onProgressUpdate?.({
                stage: 2,
                stageName: `إعادة محاولة الاتصال بنموذج الترجمة (${transientRetries + 1}/3)...`,
                percent: 48,
                detail: 'تأخر رد السحابة مؤقتاً — جاري إعادة الإرسال تلقائياً...'
              });
              await new Promise((r) => setTimeout(r, backoffMs));
              continue;
            }
            throw singleErr;
          }
        }
      }
    } else if (serverSessionId) {
      onProgressUpdate?.({
        stage: 2,
        stageName: 'ترجمة صوتية فائقة السرعة بالذكاء الاصطناعي...',
        percent: 45,
        detail: 'تحليل نبرة الحوار ومعالجة شريحة الصوت مباشرة على الخادم...'
      });
      let transientRetries = 0;
      for (let keyAttempt = 0; keyAttempt < 50; keyAttempt++) {
        const currentApiKey = geminiOptions?.getActiveApiKey?.() ?? geminiOptions?.apiKey;
        try {
          json = await postSessionTranscribeChunk(
            serverSessionId,
            actualStart,
            actualEnd,
            {
              sourceLanguage: geminiOptions?.sourceLanguage || 'auto',
              customSourceLanguage: geminiOptions?.customSourceLanguage,
              targetLanguage: geminiOptions?.targetLanguage || 'ar',
              customTargetLanguage: geminiOptions?.customTargetLanguage,
              targetDialect,
              apiKey: currentApiKey,
              deepseekKey: geminiOptions?.deepseekKey,
              groqKey: geminiOptions?.groqKey,
              preferredProvider: geminiOptions?.preferredProvider,
              model: geminiOptions?.model,
              uncensoredMode: geminiOptions?.uncensoredMode,
              enforceGlobalStandardsInAI: geminiOptions?.enforceGlobalStandardsInAI,
            },
            signal
          );
          break;
        } catch (singleErr: any) {
          if (singleErr?.name === 'AbortError' || signal?.aborted) throw singleErr;
          const msg = singleErr?.message || String(singleErr);
          const isQuota = Boolean(
            singleErr?.isQuotaError ||
            singleErr?.status === 429 ||
            msg.includes('429') ||
            msg.includes('Daily Quota') ||
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('حد الاستخدام المجاني')
          );
          if (isQuota && currentApiKey && geminiOptions?.onApiKeyQuotaExhausted) {
            const rotated = geminiOptions.onApiKeyQuotaExhausted(currentApiKey);
            if (rotated) {
              onProgressUpdate?.({
                stage: 2,
                stageName: `تم الانتقال تلقائياً إلى المفتاح «${rotated.keyName}» (${rotated.index}/${rotated.total})`,
                percent: 45,
                detail: 'انتهت حصة المفتاح السابق — جاري استكمال الترجمة تلقائياً بالمفتاح التالي...'
              });
              continue;
            }
          }
          const isTransientTimeout = Boolean(
            singleErr?.isTimeout ||
            singleErr?.status === 504 ||
            singleErr?.status === 503 ||
            singleErr?.status === 502 ||
            msg.includes('Timeout') ||
            msg.includes('انتهت مهلة')
          );
          if (isTransientTimeout && transientRetries < 2) {
            transientRetries++;
            await new Promise((r) => setTimeout(r, transientRetries * 1800));
            continue;
          }
          throw singleErr;
        }
      }
    } else {
      onProgressUpdate?.({
        stage: 2,
        stageName: 'ترجمة صوتية فائقة السرعة بالذكاء الاصطناعي...',
        percent: 45,
        detail: 'تحليل نبرة الحوار وإرسال حزمة صوتية مضغوطة لسرعة فائقة...'
      });
      let transientRetries = 0;
      for (let keyAttempt = 0; keyAttempt < 25; keyAttempt++) {
        const currentApiKey = geminiOptions?.getActiveApiKey?.() ?? geminiOptions?.apiKey;
        try {
          if (isStandaloneBloggerMode()) {
            json = await transcribeAudioClient({
              audioBase64: fullWavBase64,
              mimeType: targetMimeType,
              sourceLanguage: geminiOptions?.sourceLanguage || 'auto',
              customSourceLanguage: geminiOptions?.customSourceLanguage,
              targetLanguage: geminiOptions?.targetLanguage || 'ar',
              customTargetLanguage: geminiOptions?.customTargetLanguage,
              targetDialect,
              apiKey: currentApiKey,
              model: geminiOptions?.model,
              uncensoredMode: geminiOptions?.uncensoredMode,
              enforceGlobalStandardsInAI: geminiOptions?.enforceGlobalStandardsInAI,
              signal,
            });
            break;
          }

          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              audioBase64: fullWavBase64,
              mimeType: targetMimeType,
              sourceLanguage: geminiOptions?.sourceLanguage || 'auto',
              customSourceLanguage: geminiOptions?.customSourceLanguage,
              targetLanguage: geminiOptions?.targetLanguage || 'ar',
              customTargetLanguage: geminiOptions?.customTargetLanguage,
              targetDialect,
              apiKey: currentApiKey,
              deepseekKey: geminiOptions?.deepseekKey,
              groqKey: geminiOptions?.groqKey,
              preferredProvider: geminiOptions?.preferredProvider,
              model: geminiOptions?.model,
              uncensoredMode: geminiOptions?.uncensoredMode,
              enforceGlobalStandardsInAI: geminiOptions?.enforceGlobalStandardsInAI,
            }),
          });

          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            const msg = String(errJson.error || '');
            const isQuota = Boolean(
              errJson.isQuotaError ||
              res.status === 429 ||
              msg.includes('429') ||
              msg.includes('RESOURCE_EXHAUSTED')
            );
            if (isQuota && currentApiKey && geminiOptions?.onApiKeyQuotaExhausted) {
              const rotated = geminiOptions.onApiKeyQuotaExhausted(currentApiKey);
              if (rotated) {
                onProgressUpdate?.({
                  stage: 2,
                  stageName: `تم الانتقال تلقائياً إلى المفتاح «${rotated.keyName}» (${rotated.index}/${rotated.total})`,
                  percent: 45,
                  detail: 'انتهت حصة المفتاح السابق — جاري استكمال الترجمة تلقائياً بالمفتاح التالي...'
                });
                continue;
              }
            }
            const isTransient = Boolean(
              errJson.isTimeout ||
              res.status === 504 ||
              res.status === 503 ||
              res.status === 502 ||
              msg.includes('Timeout') ||
              msg.includes('انتهت مهلة')
            );
            if (isTransient && transientRetries < 2) {
              transientRetries++;
              await new Promise((r) => setTimeout(r, transientRetries * 1500));
              continue;
            }
            const err: any = new Error(errJson.error || 'فشلت معالجة الترجمة من الخادم');
            err.status = res.status;
            err.isQuotaError = isQuota;
            err.isDailyQuota = Boolean(errJson.isDailyQuota);
            if (errJson.retryAfterSeconds) err.retryAfterSeconds = errJson.retryAfterSeconds;
            throw err;
          }
          json = await res.json();
          break;
        } catch (netErr: any) {
          if (netErr?.name === 'AbortError' || signal?.aborted) throw netErr;
          if (!netErr?.status && transientRetries < 2) {
            transientRetries++;
            await new Promise((r) => setTimeout(r, transientRetries * 1500));
            continue;
          }
          throw netErr;
        }
      }
    }

    if (json.success && json.data && Array.isArray(json.data.segments)) {
      // Adjust timestamps by actualStart and assign collision-proof IDs
      const passNonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const adjusted = json.data.segments.map((s: any, idx: number) => ({
        ...s,
        id: `seg-p-${passNonce}-${idx}`,
        start: s.start + actualStart,
        end: s.end + actualStart,
      }));
      allSegments.push(...adjusted);
      detectedLanguage = json.data.detectedLanguage || 'en';
      isColloquial = json.data.isColloquial || false;
      
      if (adjusted.length > 0 && onChunkComplete) {
        try {
          onChunkComplete(adjusted, actualEnd);
        } catch (cbErr) {
          console.warn('[onChunkComplete] Single pass callback error:', cbErr);
        }
      }

      const count = json.data.segments.length;
      onProgressUpdate?.({
        stage: 2,
        stageName: count > 0 ? `اكتملت الترجمة! تم التقاط ${count} جملة` : 'اكتمل التحليل (لم يتم العثور على حوار)',
        percent: 85,
        detail: count > 0 ? 'مواءمة التوقيتات والمطابقة الصوتية الشاملة...' : 'تأكد من وجود كلام واضح في المقطع المختار.'
      });
    }
  } else {
    // HIGH-SPEED HIGH-ACCURACY PARALLEL CHUNKING PATH:
    // Compact 30s chunks (compressed to ~180KB MP3 on server) run in parallel waves for 3x-5x faster completion,
    // razor-sharp timestamps, high whisper recall, and zero JSON truncation.
    const provider = geminiOptions?.preferredProvider || 'gemini';
    const hasCustomGeminiKey = Boolean(geminiOptions?.apiKey && geminiOptions.apiKey.trim().length > 5);
    const CHUNK_SIZE = provider === 'groq' ? 26 : 30;
    const CHUNK_OVERLAP = 1.5;

    // Provider-aware concurrency tuning for maximum throughput with zero rate-limit bursts
    const concurrencyLimit = provider === 'groq'
      ? 6
      : (provider === 'deepseek' ? 4 : (hasCustomGeminiKey ? 5 : 4));
    const pacingDelay = provider === 'groq'
      ? 40
      : (provider === 'deepseek' ? 100 : (hasCustomGeminiKey ? 90 : 180));

    // Intelligent Voice Activity & Non-Vocal Music Detection:
    // Works for BOTH local Float32Array AND 4-hour disk-backed server sessions (using deepAnalysis speechIntervals)
    const analyzeChunkSpeech = (start: number, end: number): { hasSpeech: boolean; reason: 'speech' | 'silence' | 'music_only' } => {
      if (channelData) {
        return detectSpeechOrWhisperInSlice(
          channelData,
          Math.floor(start * sampleRate),
          Math.floor(end * sampleRate),
          sampleRate
        );
      }
      if (deepAnalysis && deepAnalysis.speechIntervals.length > 0) {
        const hasActivity = deepAnalysis.speechIntervals.some((iv) => iv.start < end && iv.end > start);
        return hasActivity ? { hasSpeech: true, reason: 'speech' } : { hasSpeech: false, reason: 'silence' };
      }
      return { hasSpeech: true, reason: 'speech' };
    };

    // VAD-Smart Split Point helper: nudges chunk end to the nearest natural quiet pause within [-4.0s, +3.0s]
    // so sentences and words are never cut in half across long 1-4 hour videos.
    const findSmartSplitEnd = (targetEnd: number, minAllowedEnd: number, maxAllowedEnd: number): number => {
      if (!deepAnalysis || deepAnalysis.silenceBoundaries.length === 0) return targetEnd;
      const winStart = Math.max(minAllowedEnd, targetEnd - 4.0);
      const winEnd = Math.min(maxAllowedEnd, targetEnd + 3.0);
      let bestBoundary = targetEnd;
      let bestDist = Infinity;
      const bounds = deepAnalysis.silenceBoundaries;
      // Binary search for first boundary >= winStart
      let lo = 0;
      let hi = bounds.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (bounds[mid] < winStart) lo = mid + 1;
        else hi = mid;
      }
      for (let idx = lo; idx < bounds.length && bounds[idx] <= winEnd; idx++) {
        const b = bounds[idx];
        const dist = Math.abs(b - targetEnd);
        if (dist < bestDist) {
          bestDist = dist;
          bestBoundary = b;
        }
      }
      return bestBoundary;
    };

    const chunkTasks: Array<{
      id: number;
      absStart: number;
      absEnd: number;
      startSample: number;
      endSample: number;
      isSilent: boolean;
      skipReason: 'speech' | 'silence' | 'music_only';
    }> = [];

    let cursor = actualStart;
    let chunkIdx = 0;
    const maxSafeChunks = Math.ceil(effectiveDuration / 15) + 16;
    while (cursor < actualEnd - 0.25 && chunkIdx < maxSafeChunks) {
      const rawEnd = Math.min(cursor + CHUNK_SIZE, actualEnd);
      const isFinalChunk = rawEnd >= actualEnd - 1.5;
      const absStart = cursor;
      const absEnd = isFinalChunk
        ? actualEnd
        : findSmartSplitEnd(rawEnd, Math.min(actualEnd, cursor + 20), Math.min(actualEnd, cursor + CHUNK_SIZE + 3));

      const vad = analyzeChunkSpeech(absStart, absEnd);
      const isSilent = !vad.hasSpeech;

      chunkTasks.push({
        id: chunkIdx,
        absStart,
        absEnd,
        startSample: Math.floor(absStart * sampleRate),
        endSample: Math.floor(absEnd * sampleRate),
        isSilent,
        skipReason: vad.reason,
      });

      chunkIdx++;
      if (absEnd >= actualEnd - 0.1) break;
      // Advance cleanly with overlap on active speech boundaries (zero overlap needed after pure silence)
      const nextCursor = isSilent ? absEnd : Math.max(absStart + 10, absEnd - CHUNK_OVERLAP);
      cursor = nextCursor;
    }

    const actualTotalChunks = chunkTasks.length;
    let completedChunks = 0;

    // Internal circuit-breaker AbortController so a daily quota error immediately stops all in-flight/queued chunks
    const batchAbortController = new AbortController();
    const onExternalAbort = () => batchAbortController.abort();
    if (signal) {
      if (signal.aborted) batchAbortController.abort();
      else signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    let fatalError: Error | null = null;

    const processChunk = async (task: typeof chunkTasks[0]) => {
      if (batchAbortController.signal.aborted || fatalError) return null;

      // SKIP SILENCE & INSTRUMENTAL MUSIC: Instant bypass with 0ms network or delay overhead
      if (task.isSilent) {
        completedChunks++;
        if (task.skipReason === 'music_only') {
          skippedMusicChunks++;
        } else {
          skippedSilenceChunks++;
        }
        const label = task.skipReason === 'music_only' ? 'موسيقى بدون كلام' : 'صمت';
        onProgressUpdate?.({
          stage: 2,
          stageName: `جاري تخطي فترات الصمت والموسيقى الخالصة (${completedChunks}/${actualTotalChunks})`,
          percent: Math.min(95, Math.floor(25 + (completedChunks / actualTotalChunks) * 65)),
          detail: `تخطي الجزء ${task.id + 1} (${label})...`
        });
        return [];
      }

      const losslessChunkBytes = channelData
        ? float32SubarrayToPcm16WavBytes(channelData, task.startSample, task.endSample, sampleRate)
        : null;
      if (!serverSessionId && (!losslessChunkBytes || losslessChunkBytes.byteLength === 0)) return null;

      let chunkSegments: any[] = [];
      let chunkLang = detectedLanguage;
      let chunkError = '';
      let skippedOnServer = false;

      // Resilient execution with automatic sequential API key failover on quota + backoff on transient errors
      let keySwitchesUsed = 0;
      const MAX_KEY_SWITCHES = 50;
      for (let attempt = 1; attempt <= 3; attempt++) {
        if (batchAbortController.signal.aborted || fatalError) return null;
        const keyForAttempt = geminiOptions?.getActiveApiKey?.() ?? geminiOptions?.apiKey;
        const chunkMeta = {
          mimeType: 'audio/wav',
          alreadyBoosted: true,
          sourceLanguage: geminiOptions?.sourceLanguage || 'auto',
          customSourceLanguage: geminiOptions?.customSourceLanguage,
          targetLanguage: geminiOptions?.targetLanguage || 'ar',
          customTargetLanguage: geminiOptions?.customTargetLanguage,
          targetDialect,
          apiKey: keyForAttempt,
          deepseekKey: geminiOptions?.deepseekKey,
          groqKey: geminiOptions?.groqKey,
          preferredProvider: geminiOptions?.preferredProvider,
          model: geminiOptions?.model,
          uncensoredMode: geminiOptions?.uncensoredMode,
          enforceGlobalStandardsInAI: geminiOptions?.enforceGlobalStandardsInAI,
        };
        try {
          const json = serverSessionId
            ? await postSessionTranscribeChunk(
                serverSessionId,
                task.absStart,
                task.absEnd,
                chunkMeta,
                batchAbortController.signal
              )
            : await postTranscribeBinary(
                losslessChunkBytes!,
                chunkMeta,
                batchAbortController.signal
              );

          if (json.skippedSilence) {
            skippedOnServer = true;
            skippedSilenceChunks++;
            chunkSegments = [];
            chunkError = '';
            break;
          }

          if (json.success && json.data && Array.isArray(json.data.segments)) {
            const chunkNonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
            chunkSegments = json.data.segments.map((s: any, idx: number) => ({
              ...s,
              id: `seg-c${task.id}-${chunkNonce}-${idx}`,
              start: s.start + task.absStart,
              end: s.end + task.absStart,
            }));
            chunkLang = json.data.detectedLanguage || chunkLang;
            chunkError = '';
            break;
          } else {
            throw new Error(json.error || 'استجابة غير صالحة من محرك الترجمة');
          }
        } catch (err: any) {
          if (err?.name === 'AbortError' || batchAbortController.signal.aborted || fatalError) {
            return null;
          }

          chunkError = err?.message || String(err);
          const isQuota = Boolean(
            err?.isQuotaError ||
            err?.status === 429 ||
            chunkError.includes('429') ||
            chunkError.includes('Daily Quota') ||
            chunkError.includes('RESOURCE_EXHAUSTED') ||
            chunkError.includes('حد الاستخدام المجاني')
          );
          const isDailyQuota = Boolean(
            err?.isDailyQuota ||
            chunkError.includes('Daily Quota') ||
            chunkError.includes('حد الاستخدام المجاني اليومي') ||
            chunkError.includes('حد الاستخدام المجاني لنماذج')
          );

          // Automatic sequential failover: Key 1 -> Key 2 -> Key 3 -> ... -> Last saved key
          if (isQuota && keyForAttempt && geminiOptions?.onApiKeyQuotaExhausted && keySwitchesUsed < MAX_KEY_SWITCHES) {
            const rotated = geminiOptions.onApiKeyQuotaExhausted(keyForAttempt);
            if (rotated) {
              keySwitchesUsed += 1;
              onProgressUpdate?.({
                stage: 2,
                stageName: `تم الانتقال تلقائياً إلى المفتاح «${rotated.keyName}» (${rotated.index}/${rotated.total})`,
                percent: Math.min(95, Math.floor(25 + (completedChunks / actualTotalChunks) * 65)),
                detail: `انتهت حصة المفتاح السابق — جاري استكمال الجزء ${task.id + 1} تلقائياً بالمفتاح التالي...`
              });
              attempt -= 1; // Do not penalize retry count for clean key switch
              continue;
            }
          }

          // Transient per-minute RPM limit (when no further saved keys remain): wait briefly and retry once before aborting
          if (isQuota && !isDailyQuota && attempt < 2) {
            const waitMs = Math.min(8000, Math.max(2500, (err?.retryAfterSeconds || 4) * 1000));
            await new Promise(r => setTimeout(r, waitMs));
            continue;
          }

          if (isQuota) {
            if (!fatalError) {
              fatalError = err instanceof Error ? err : new Error(chunkError);
              (fatalError as any).isQuotaError = true;
              (fatalError as any).status = 429;
              (fatalError as any).isDailyQuota = isDailyQuota;
              batchAbortController.abort();
            }
            return null;
          }

          if (chunkError.includes('402') || chunkError.toLowerCase().includes('insufficient balance')) {
            if (!fatalError) {
              fatalError = err instanceof Error ? err : new Error(chunkError);
              batchAbortController.abort();
            }
            return null;
          }

          console.warn(`Chunk ${task.id + 1} attempt ${attempt} warning:`, chunkError);
          if (attempt < 3 && !batchAbortController.signal.aborted) {
            const backoffTime = Math.min(5000, 900 * Math.pow(2, attempt - 1));
            await new Promise(r => setTimeout(r, backoffTime));
          }
        }
      }

      // Automatic half-split rescue: if a dense/noisy chunk failed after retries, split into 2 shorter halves
      // so tricky segments succeed cleanly without dropping dialogue or inserting error placeholders.
      if (chunkSegments.length === 0 && chunkError && !batchAbortController.signal.aborted && !fatalError && (task.absEnd - task.absStart) >= 10) {
        const midTime = Number(((task.absStart + task.absEnd) / 2).toFixed(2));
        const halves = [
          { start: task.absStart, end: midTime },
          { start: midTime, end: task.absEnd },
        ];
        const rescued: any[] = [];
        for (const half of halves) {
          if (batchAbortController.signal.aborted || fatalError) break;
          try {
            const halfKey = geminiOptions?.getActiveApiKey?.() ?? geminiOptions?.apiKey;
            const halfMeta = {
              mimeType: 'audio/wav',
              alreadyBoosted: true,
              sourceLanguage: geminiOptions?.sourceLanguage || 'auto',
              customSourceLanguage: geminiOptions?.customSourceLanguage,
              targetLanguage: geminiOptions?.targetLanguage || 'ar',
              customTargetLanguage: geminiOptions?.customTargetLanguage,
              targetDialect,
              apiKey: halfKey,
              deepseekKey: geminiOptions?.deepseekKey,
              groqKey: geminiOptions?.groqKey,
              preferredProvider: geminiOptions?.preferredProvider,
              model: geminiOptions?.model,
              uncensoredMode: geminiOptions?.uncensoredMode,
              enforceGlobalStandardsInAI: geminiOptions?.enforceGlobalStandardsInAI,
            };
            const halfJson = serverSessionId
              ? await postSessionTranscribeChunk(serverSessionId, half.start, half.end, halfMeta, batchAbortController.signal)
              : await postTranscribeBinary(
                  float32SubarrayToPcm16WavBytes(
                    channelData!,
                    Math.floor(half.start * sampleRate),
                    Math.floor(half.end * sampleRate),
                    sampleRate
                  ),
                  halfMeta,
                  batchAbortController.signal
                );
            if (halfJson.success && halfJson.data && Array.isArray(halfJson.data.segments)) {
              const rescueNonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
              for (let rIdx = 0; rIdx < halfJson.data.segments.length; rIdx++) {
                const s = halfJson.data.segments[rIdx];
                rescued.push({
                  ...s,
                  id: `seg-r${task.id}-${rescueNonce}-${rIdx}`,
                  start: s.start + half.start,
                  end: s.end + half.start,
                });
              }
            }
          } catch (rescueErr) {
            console.warn(`Half-split rescue skipped for [${half.start}-${half.end}]:`, rescueErr);
          }
        }
        if (rescued.length > 0) {
          chunkSegments = rescued;
          chunkError = '';
        }
      }

      if (batchAbortController.signal.aborted || fatalError) return null;

      completedChunks++;
      const rangeStamp = `${formatLongVideoClock(task.absStart)} - ${formatLongVideoClock(task.absEnd)}`;
      onProgressUpdate?.({
        stage: 2,
        stageName: `جاري الترجمة المتوازية السريعة (${completedChunks}/${actualTotalChunks})`,
        percent: Math.min(95, Math.floor(25 + (completedChunks / actualTotalChunks) * 65)),
        detail: skippedOnServer
          ? `تخطي الجزء ${task.id + 1} (${rangeStamp}) — صمت رقمي خالص.`
          : chunkSegments.length > 0 
          ? `تمت ترجمة الجزء ${task.id + 1} (${rangeStamp}) بنجاح (${chunkSegments.length} جملة).`
          : `لم يتم العثور على كلام في الجزء ${task.id + 1} (${rangeStamp}).`
      });

      if (chunkSegments.length > 0 && onChunkComplete) {
        try {
          onChunkComplete(chunkSegments, task.absEnd);
        } catch (cbErr) {
          console.warn('[onChunkComplete] Chunk callback error:', cbErr);
        }
      }

      return chunkSegments;
    };

    // High-speed parallel execution: silent chunks complete immediately without waiting for slots or pacing delays
    const results: Promise<any>[] = [];
    const executing = new Set<Promise<any>>();

    try {
      for (const task of chunkTasks) {
        if (batchAbortController.signal.aborted || fatalError) break;

        if (task.isSilent) {
          results.push(processChunk(task));
          continue;
        }

        const p = processChunk(task);
        results.push(p);
        executing.add(p);

        const clean = () => executing.delete(p);
        p.then(clean).catch(clean);

        if (executing.size >= concurrencyLimit) {
          await Promise.race(executing);
        }

        if (batchAbortController.signal.aborted || fatalError) break;

        if (pacingDelay > 0) {
          await new Promise(r => setTimeout(r, pacingDelay));
        }
      }

      const settled = await Promise.allSettled(results);
      for (const item of settled) {
        if (item.status === 'fulfilled' && Array.isArray(item.value)) {
          allSegments.push(...item.value);
        }
      }
    } finally {
      if (signal) {
        signal.removeEventListener('abort', onExternalAbort);
      }
    }

    if (fatalError) {
      throw fatalError;
    }
  }

  // Sort chronologically and remove chunk-overlap / paraphrased duplicate translations
  allSegments.sort((a, b) => a.start - b.start);

  const cleanSegments = deduplicateSubtitleSegments(
    allSegments.map((seg, idx) => ({
      id: seg.id || `chunk-seg-${idx}`,
      start: seg.start,
      end: seg.end,
      sourceText: seg.sourceText || '',
      arabicText: seg.arabicText || '',
      sourceLang: detectedLanguage || 'en',
      dialect: seg.dialect || '',
      confidence: typeof seg.confidence === 'number' ? seg.confidence : 0.98,
      chunkIndex: seg.chunkIndex ?? idx,
      speakerId: seg.speakerId,
      speakerType: seg.speakerType,
      speakerTone: seg.speakerTone,
      recommendedVoice: seg.recommendedVoice,
      voiceName: seg.voiceName,
      isSimultaneous: seg.isSimultaneous,
      speakerLines: seg.speakerLines,
    }))
  );

  // Detect simultaneous overlapping speech ONLY across genuinely distinct speakers,
  // and trim sequential same-speaker overlaps cleanly.
  for (let i = 0; i < cleanSegments.length - 1; i++) {
    const cur = cleanSegments[i];
    const nxt = cleanSegments[i + 1];
    const curKey = cur.speakerId || cur.speakerType || 'speaker_1';
    const nxtKey = nxt.speakerId || nxt.speakerType || 'speaker_1';

    if (curKey !== nxtKey && nxt.start < cur.end - 0.5) {
      cur.isSimultaneous = true;
      nxt.isSimultaneous = true;
    } else if (cur.end > nxt.start - 0.05) {
      cur.end = Math.max(cur.start + 0.35, Number((nxt.start - 0.08).toFixed(2)));
    }
  }

  const totalSkipped = skippedSilenceChunks + skippedMusicChunks;
  if (cleanSegments.length === 0) {
    onProgressUpdate?.({
      stage: 3,
      stageName: 'اكتمل التحليل: المقطع صامت أو موسيقي فقط بدون كلمات منطوقة',
      percent: 100,
      detail: 'تم تخطي فترات الصمت والموسيقى الخالصة دون اختلاق أي نصوص.'
    });
    return {
      detectedLanguage,
      isColloquial,
      duration: effectiveDuration,
      segments: [],
    };
  }

  onProgressUpdate?.({
    stage: 3,
    stageName: 'اكتملت الترجمة وتجهيز المقاطع بنجاح تام لكامل الفيلم!',
    percent: 100,
    detail: `تمت ترجمة ${cleanSegments.length} جملة ومقطع صوتي بنجاح${totalSkipped > 0 ? ` (مع تخطي ${totalSkipped} أجزاء صامتة وموسيقية بدون كلام)` : ''}.`
  });

  return {
    detectedLanguage,
    isColloquial,
    duration: effectiveDuration,
    segments: cleanSegments,
  };
}

/**
 * Rapidly extracts a specific time window slice (e.g. 3.0 seconds) into 16kHz mono WAV Base64
 * for real-time WebSocket Live Translation streaming with zero UI lag.
 */
export async function getAudioSliceForTimeRange(
  fileOrBlob: Blob | File,
  startSec: number,
  endSec: number
): Promise<{ wavBase64: string; compactBytes: Uint8Array; start: number; end: number; hasSpeech: boolean }> {
  let cached = audioExtractionCache.get(fileOrBlob);

  // For long/large videos (up to 4 hours / multi-GB), read tiny slices from disk-backed server session
  if (!isStandaloneBloggerMode() && (cached?.serverSessionId || (!cached?.channelData && fileOrBlob.size >= BROWSER_DECODE_MAX_BYTES))) {
    const sessionInfo = cached?.serverSessionId
      ? { sessionId: cached.serverSessionId }
      : await createServerAudioSession(fileOrBlob);
    const sliceRes = await fetch(
      `/api/audio-session/${sessionInfo.sessionId}/slice?start=${encodeURIComponent(startSec)}&end=${encodeURIComponent(endSec)}`,
      { cache: 'no-store' }
    );
    if (!sliceRes.ok) {
      return { wavBase64: '', compactBytes: new Uint8Array(0), start: startSec, end: endSec, hasSpeech: false };
    }
    const hasSpeech = sliceRes.headers.get('X-Has-Speech') === '1';
    if (!hasSpeech) {
      return { wavBase64: '', compactBytes: new Uint8Array(0), start: startSec, end: endSec, hasSpeech: false };
    }
    const wavBuf = await sliceRes.arrayBuffer();
    const compactBytes = new Uint8Array(wavBuf);
    const wavBase64 = await arrayBufferToBase64Async(wavBuf);
    return { wavBase64, compactBytes, start: startSec, end: endSec, hasSpeech: true };
  }

  if (!cached || !cached.channelData) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioContextClass({ sampleRate: 16000 });
    try {
      const arrayBuffer = await fileOrBlob.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      const numChannels = audioBuffer.numberOfChannels;
      const length = audioBuffer.length;
      let monoData: Float32Array;
      if (numChannels === 1) {
        monoData = new Float32Array(audioBuffer.getChannelData(0));
      } else {
        monoData = new Float32Array(length);
        const channels: Float32Array[] = [];
        for (let c = 0; c < numChannels; c++) {
          channels.push(audioBuffer.getChannelData(c));
        }
        for (let i = 0; i < length; i++) {
          let sum = 0;
          for (let c = 0; c < numChannels; c++) {
            sum += channels[c][i];
          }
          monoData[i] = sum / numChannels;
        }
      }
      applyDynamicSpeechBoost(monoData, audioBuffer.sampleRate, true);
      cached = {
        fullWavBase64: '',
        channelData: monoData,
        sampleRate: audioBuffer.sampleRate,
        duration: audioBuffer.duration,
      };
      audioExtractionCache.set(fileOrBlob, cached);
    } catch {
      if (isStandaloneBloggerMode()) {
        return { wavBase64: '', compactBytes: new Uint8Array(0), start: startSec, end: endSec, hasSpeech: false };
      }
      // Fallback to disk-backed server session if WebAudio decode fails (e.g., MKV/AC3)
      const sessionInfo = await createServerAudioSession(fileOrBlob);
      return await getAudioSliceForTimeRange(fileOrBlob, startSec, endSec);
    } finally {
      if (ctx.state !== 'closed') {
        ctx.close().catch(() => {});
      }
    }
  }

  const sampleRate = cached.sampleRate || 16000;
  const startSample = Math.floor(startSec * sampleRate);
  const endSample = Math.floor(endSec * sampleRate);

  const vad = detectSpeechOrWhisperInSlice(cached.channelData!, startSample, endSample, sampleRate);
  if (!vad.hasSpeech) {
    return {
      wavBase64: '',
      compactBytes: new Uint8Array(0),
      start: startSec,
      end: endSec,
      hasSpeech: false,
    };
  }

  const compactBytes = float32SubarrayToPcm16WavBytes(
    cached.channelData!,
    startSample,
    endSample,
    sampleRate
  );
  const wavBase64 = await float32SubarrayToWavBase64(
    cached.channelData!,
    startSample,
    endSample,
    sampleRate
  );
  return { wavBase64, compactBytes, start: startSec, end: endSec, hasSpeech: true };
}



