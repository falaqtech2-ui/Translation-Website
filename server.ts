import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import os from 'os';
import zlib from 'zlib';
import crypto from 'crypto';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { execFile, spawn, ChildProcess } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, HarmCategory, HarmBlockThreshold, Type } from '@google/genai';
import OpenAI from 'openai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const execFileAsync = promisify(execFile);

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

// High-speed binary audio extractor endpoint (accepts raw video/audio files up to 1GB)
app.post('/api/extract-audio', express.raw({ type: '*/*', limit: '1024mb' }), async (req, res) => {
  const tempInput = path.join(os.tmpdir(), `vid_${Date.now()}_${Math.random().toString(36).substring(7)}.tmp`);
  const tempOutput = path.join(os.tmpdir(), `aud_${Date.now()}_${Math.random().toString(36).substring(7)}.wav`);

  try {
    if (!req.body || (req.body instanceof Buffer && req.body.length === 0)) {
      return res.status(400).json({ success: false, error: 'Empty media payload.' });
    }

    await fs.promises.writeFile(tempInput, req.body);

    const useMp3 = req.query.codec === 'mp3';
    if (useMp3) {
      const tempMp3Output = path.join(os.tmpdir(), `aud_${Date.now()}_${Math.random().toString(36).substring(7)}.mp3`);
      try {
        await execFileAsync('/usr/bin/ffmpeg', [
          '-y',
          '-i', tempInput,
          '-vn',
          '-af', 'highpass=f=70,dynaudnorm=f=150:g=9:p=0.90:m=12.0:t=0.0005:c=1:b=1',
          '-ac', '1',
          '-ar', '16000',
          '-c:a', 'libmp3lame',
          '-b:a', '64k',
          '-f', 'mp3',
          tempMp3Output,
        ]);

        let duration = 0;
        try {
          const { stdout } = await execFileAsync('/usr/bin/ffprobe', [
            '-v', 'error',
            '-show_entries', 'format=duration',
            '-of', 'default=noprint_wrappers=1:nokey=1',
            tempMp3Output,
          ]);
          duration = parseFloat(stdout.trim()) || 0;
        } catch {}

        const mp3Buffer = await fs.promises.readFile(tempMp3Output);
        return sendOptimizedJson(req, res, 200, {
          success: true,
          duration,
          audioBase64: mp3Buffer.toString('base64'),
          mimeType: 'audio/mp3',
          sampleRate: 16000,
        });
      } finally {
        fs.promises.unlink(tempMp3Output).catch(() => {});
      }
    }

    // Run ffmpeg: extract clean 16kHz mono PCM wav with gentle dynamic normalization that preserves whispers without pumping hiss
    await execFileAsync('/usr/bin/ffmpeg', [
      '-y',
      '-i', tempInput,
      '-vn',
      '-af', 'highpass=f=70,dynaudnorm=f=150:g=9:p=0.90:m=12.0:t=0.0005:c=1:b=1',
      '-ac', '1',
      '-ar', '16000',
      '-f', 'wav',
      tempOutput,
    ]);

    // Measure exact audio duration with ffprobe
    let duration = 0;
    try {
      const { stdout } = await execFileAsync('/usr/bin/ffprobe', [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        tempOutput,
      ]);
      duration = parseFloat(stdout.trim()) || 0;
    } catch (e) {
      console.warn('ffprobe duration warning:', e);
    }

    const wavBuffer = await fs.promises.readFile(tempOutput);
    const audioBase64 = wavBuffer.toString('base64');

    return sendOptimizedJson(req, res, 200, {
      success: true,
      duration,
      audioBase64,
      mimeType: 'audio/wav',
      sampleRate: 16000,
    });
  } catch (err: any) {
    console.error('Audio extraction error:', err);
    return res.status(500).json({
      success: false,
      error: 'فشل استخراج مسار الصوت: ' + (err?.message || err),
    });
  } finally {
    fs.promises.unlink(tempInput).catch(() => {});
    fs.promises.unlink(tempOutput).catch(() => {});
  }
});

// Send gzip-compressed JSON when supported by client (slashes VPN download payload size)
function sendOptimizedJson(req: express.Request, res: express.Response, statusCode: number, data: any) {
  const jsonStr = JSON.stringify(data);
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (acceptEncoding.includes('gzip') && jsonStr.length > 512) {
    try {
      const gz = zlib.gzipSync(Buffer.from(jsonStr, 'utf8'), { level: 6 });
      res.status(statusCode);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.send(gz);
    } catch {}
  }
  return res.status(statusCode).json(data);
}

// Ultra-fast binary + gzip transcription endpoint (zero Base64 bloat, ~5x-10x smaller over VPN)
app.post('/api/transcribe-bin', express.raw({ type: 'application/octet-stream', limit: '256mb' }), async (req, res) => {
  try {
    const rawBuf = req.body as Buffer;
    if (!rawBuf || !Buffer.isBuffer(rawBuf) || rawBuf.length < 8) {
      return res.status(400).json({ success: false, error: 'Missing binary audio payload.' });
    }

    const metaLen = rawBuf.readUInt32LE(0);
    if (metaLen <= 0 || 4 + metaLen >= rawBuf.length) {
      return res.status(400).json({ success: false, error: 'Malformed binary packet header.' });
    }

    const metaStr = rawBuf.subarray(4, 4 + metaLen).toString('utf8');
    const meta = JSON.parse(metaStr);
    let audioBuffer = rawBuf.subarray(4 + metaLen);

    if (String(req.headers['x-audio-compression'] || '').toLowerCase() === 'gzip') {
      audioBuffer = zlib.gunzipSync(audioBuffer);
    }

    const data = await processAudioChunkForTranscription({
      ...meta,
      audioBuffer,
      mimeType: meta.mimeType || 'audio/wav',
    });

    return sendOptimizedJson(req, res, 200, {
      success: true,
      data,
    });
  } catch (error: any) {
    const isQuota = error.status === 429 ||
      error.isQuotaError ||
      error.message?.includes('429') ||
      error.message?.includes('Daily Quota') ||
      error.message?.includes('RESOURCE_EXHAUSTED') ||
      error.message?.includes('حد الاستخدام المجاني');
    const isTimeout = Boolean(
      error.isTimeout ||
      error.status === 504 ||
      error.name === 'AbortError' ||
      error.message?.includes('Timeout') ||
      error.message?.includes('انتهت مهلة')
    );

    if (isQuota) {
      console.log(`[Transcribe-Bin] Quota/rate limit reached (HTTP 429, daily=${Boolean(error.isDailyQuota)}): ${error.message || 'Quota exceeded'}`);
    } else if (isTimeout) {
      console.warn(`[Transcribe-Bin] Transient model timeout (HTTP 504): ${error.message || 'Model timed out'}`);
    } else {
      console.error('API Transcribe-Bin Error:', error);
    }

    const statusCode = isQuota ? 429 : isTimeout ? 504 : 500;
    return sendOptimizedJson(req, res, statusCode, {
      success: false,
      isQuotaError: isQuota,
      isDailyQuota: Boolean(error.isDailyQuota),
      isTimeout,
      retryAfterSeconds: error.retryAfterSeconds || undefined,
      error: isTimeout
        ? 'انتهت مهلة انتظار نموذج الذكاء الاصطناعي أثناء معالجة هذا المقطع — يرجى إعادة المحاولة.'
        : (error.message || 'Failed to process binary audio transcription.'),
    });
  }
});

// Increase payload limit for audio buffer uploads and larger video files
app.use(express.json({ limit: '1024mb' }));
app.use(express.urlencoded({ extended: true, limit: '1024mb' }));

// Helper to normalize model name by removing any 'models/' prefix and mapping legacy/invalid aliases
function normalizeModelName(name?: string): string {
  if (!name) return '';
  const cleaned = name.trim().replace(/^models\//, '');
  if (cleaned === 'gemini-flash-latest' || cleaned === 'gemini-3.8-flash') {
    return 'gemini-4-hydrogen';
  }
  if (cleaned === 'gemini-3.5-flash-lite') {
    return 'gemini-3.1-flash-lite';
  }
  return cleaned;
}

// Helper to clean API key of quotes, whitespace, invisible RTL/LTR marks, and variable prefixes (e.g. GEMINI_API_KEY= or key:)
function cleanApiKey(rawKey?: string): string {
  if (!rawKey) return '';
  let cleaned = rawKey.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim();
  cleaned = cleaned.replace(/^GEMINI_API_KEY\s*[:=]\s*/i, '').trim();
  cleaned = cleaned.replace(/^API_KEY\s*[:=]\s*/i, '').trim();
  cleaned = cleaned.replace(/^key\s*[:=]\s*/i, '').trim();
  if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

// In-memory model cooldown tracking to avoid repeatedly hammering quota-exhausted models across video chunks
interface ModelCooldownEntry {
  until: number;
  isDaily: boolean;
}
const modelCooldownMap = new Map<string, ModelCooldownEntry>();

function getModelCooldownKey(model: string, apiKey?: string): string {
  const normModel = normalizeModelName(model);
  const keyTag = apiKey && apiKey.length > 5 ? `custom-${apiKey.slice(-6)}` : 'default-server';
  return `${keyTag}:${normModel}`;
}

function getModelCooldownEntry(model: string, apiKey?: string): ModelCooldownEntry | null {
  const key = getModelCooldownKey(model, apiKey);
  const entry = modelCooldownMap.get(key);
  if (!entry) return null;
  if (Date.now() > entry.until) {
    modelCooldownMap.delete(key);
    return null;
  }
  return entry;
}

function isModelInCooldown(model: string, apiKey?: string): boolean {
  return getModelCooldownEntry(model, apiKey) !== null;
}

function markModelCooldown(model: string, durationMs: number = 30 * 60 * 1000, apiKey?: string, isDaily: boolean = false) {
  const key = getModelCooldownKey(model, apiKey);
  modelCooldownMap.set(key, { until: Date.now() + durationMs, isDaily });
  console.log(`[Cooldown] Model ${model} (${key}) marked in ${isDaily ? 'daily ' : ''}cooldown for ${Math.round(durationMs / 1000)}s`);
}

function parseRetryDelayMs(errMsg: string): number | null {
  if (!errMsg) return null;
  const jsonDelayMatch = errMsg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (jsonDelayMatch) {
    const secs = parseFloat(jsonDelayMatch[1]);
    if (!Number.isNaN(secs) && secs > 0) return Math.round(secs * 1000);
  }
  const hmsMatch = errMsg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
  if (hmsMatch) {
    const h = parseInt(hmsMatch[1] || '0', 10);
    const m = parseInt(hmsMatch[2] || '0', 10);
    const s = parseFloat(hmsMatch[3] || '0');
    const totalSec = h * 3600 + m * 60 + s;
    if (totalSec > 0) return Math.round(totalSec * 1000);
  }
  return null;
}

function parseQuotaErrorInfo(err: any): {
  isQuota: boolean;
  isDaily: boolean;
  retryDelayMs: number | null;
  cooldownMs: number;
} {
  const errMsg = String(err?.message || err || '');
  const isQuota = err?.status === 429 ||
    err?.isQuotaError === true ||
    errMsg.includes('429') ||
    errMsg.includes('RESOURCE_EXHAUSTED') ||
    errMsg.toLowerCase().includes('quota') ||
    errMsg.toLowerCase().includes('rate limit');

  if (!isQuota) {
    return { isQuota: false, isDaily: false, retryDelayMs: null, cooldownMs: 0 };
  }

  const retryDelayMs = parseRetryDelayMs(errMsg);
  const isDaily = errMsg.includes('PerDay') ||
    errMsg.includes('per day limit exceeded') ||
    errMsg.includes('GenerateRequestsPerDay') ||
    errMsg.includes('Daily Quota') ||
    (retryDelayMs !== null && retryDelayMs > 5 * 60 * 1000);

  const cooldownMs = isDaily
    ? Math.min(24 * 60 * 60 * 1000, Math.max(60 * 60 * 1000, retryDelayMs || 24 * 60 * 60 * 1000))
    : Math.min(60 * 1000, Math.max(15 * 1000, retryDelayMs || 20 * 1000));

  return { isQuota: true, isDaily, retryDelayMs, cooldownMs };
}

// Tracks custom AQ. API keys verified via Vertex AI Express Mode so subsequent transcription/TTS calls use vertexai: true
const serverVertexKeySet = new Set<string>();
function getServerKeyTag(apiKey: string): string {
  return apiKey.slice(0, 8) + ':' + apiKey.slice(-6);
}

// Helper to initialize GoogleGenAI SDK with either custom key or server environment key
function getAIInstance(customApiKey?: string): GoogleGenAI {
  const cleanedCustom = cleanApiKey(customApiKey);
  const keyToUse = (cleanedCustom && cleanedCustom.length > 5) 
    ? cleanedCustom 
    : cleanApiKey(process.env.GEMINI_API_KEY || '');
  const useVertexExpress = Boolean(keyToUse && serverVertexKeySet.has(getServerKeyTag(keyToUse)));
    
  return new GoogleGenAI({
    ...(useVertexExpress ? { vertexai: true } : {}),
    apiKey: keyToUse,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Cache Groq models list for 10 minutes to eliminate a network round-trip per audio chunk
const groqModelCache = new Map<string, { models: string[]; expiresAt: number }>();

/**
 * Translates segments with Groq by dynamically discovering active chat models
 * on the user's account, preventing 404/400 errors from decommissioned models.
 */
async function translateSegmentsWithGroq(
  groq: OpenAI, 
  segments: any[], 
  systemPrompt: string
): Promise<any> {
  const cacheKey = String(groq.apiKey || 'default').slice(-8);
  const cachedEntry = groqModelCache.get(cacheKey);
  let candidateModels: string[] = [];

  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    candidateModels = cachedEntry.models;
  } else {
    try {
      const listRes = await groq.models.list();
      const ids = (listRes.data || []).map((m: any) => m.id);
      console.log('[Groq] Live models on account:', ids);

      const preference = [
        'llama-3.3-70b-versatile',
        'qwen/qwen3.8-27b',
        'openai/gpt-oss-120b',
        'openai/gpt-oss-20b',
        'llama-3.1-70b-versatile',
        'llama-3.1-8b-instant',
        'llama-3.2-11b-vision-preview',
        'llama-3.2-3b-preview',
        'llama-3.2-1b-preview',
        'mixtral-8x7b-32768',
        'gemma2-9b-it',
      ];

      for (const pref of preference) {
        if (ids.includes(pref)) candidateModels.push(pref);
      }

      // Add any other text/chat models not in preference
      for (const id of ids) {
        if (!candidateModels.includes(id) && 
            !id.includes('whisper') && 
            !id.includes('guard') && 
            !id.includes('orpheus') && 
            !id.includes('safeguard')) {
          candidateModels.push(id);
        }
      }
      if (candidateModels.length > 0) {
        groqModelCache.set(cacheKey, {
          models: candidateModels,
          expiresAt: Date.now() + 10 * 60 * 1000,
        });
      }
    } catch (err: any) {
      console.warn('[Groq] Failed to list models:', err?.message);
    }
  }

  if (candidateModels.length === 0) {
    candidateModels = ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile'];
  }

  let lastErr: any = null;
  for (const modelId of candidateModels) {
    try {
      console.log(`[Groq] Translating with model: ${modelId}`);
      const translationResponse = await groq.chat.completions.create({
        model: modelId,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Translate these segments with exact timestamps:\n${JSON.stringify(segments.map((s: any) => ({ start: s.start, end: s.end, text: s.text })))}` }
        ],
        response_format: { type: 'json_object' }
      });

      const responseText = translationResponse.choices[0]?.message?.content || '{}';
      const parsed = JSON.parse(responseText);
      if (parsed && Array.isArray(parsed.segments)) {
        console.log(`[Groq] Translation success with model: ${modelId}`);
        return parsed;
      }
    } catch (callErr: any) {
      lastErr = callErr;
      console.warn(`[Groq] Model ${modelId} failed:`, callErr?.message);
    }
  }

  throw lastErr || new Error('فشلت جميع نماذج الترجمة المتاحة على Groq');
}

function normalizeServerArabic(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/^[-–—•*]\s*/gm, '')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeServerSource(text?: string): string {
  if (!text) return '';
  return text
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/^[-–—•*]\s*/gm, '')
    .replace(/[^a-zA-Z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function stripServerClitic(word: string): string {
  if (word.length <= 3) return word;
  let s = word;
  if (/^[وفبكلس]/.test(s) && s.length > 3) s = s.slice(1);
  if (s.startsWith('ال') && s.length > 4) s = s.slice(2);
  return s;
}

function serverTextSimilarity(normA: string, normB: string): number {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1.0;
  if (normA.length >= 6 && normB.length >= 6 && (normA.includes(normB) || normB.includes(normA))) {
    return 0.9;
  }

  const tokA = new Set(normA.split(' ').filter(Boolean).map(stripServerClitic));
  const tokB = new Set(normB.split(' ').filter(Boolean).map(stripServerClitic));
  let tokenScore = 0;
  if (tokA.size > 0 && tokB.size > 0) {
    let shared = 0;
    tokA.forEach((t) => { if (tokB.has(t)) shared++; });
    const union = tokA.size + tokB.size - shared;
    const jaccard = union > 0 ? shared / union : 0;
    const overlap = shared / Math.min(tokA.size, tokB.size);
    tokenScore = Math.max(jaccard, overlap * 0.78);
  }

  let trigramDice = 0;
  if (normA.length >= 4 && normB.length >= 4) {
    const padA = ` ${normA} `;
    const padB = ` ${normB} `;
    const triA = new Map<string, number>();
    const triB = new Map<string, number>();
    for (let i = 0; i <= padA.length - 3; i++) {
      const k = padA.slice(i, i + 3);
      triA.set(k, (triA.get(k) || 0) + 1);
    }
    for (let i = 0; i <= padB.length - 3; i++) {
      const k = padB.slice(i, i + 3);
      triB.set(k, (triB.get(k) || 0) + 1);
    }
    let common = 0;
    let totalA = 0;
    let totalB = 0;
    triA.forEach((v) => { totalA += v; });
    triB.forEach((v) => { totalB += v; });
    triA.forEach((v, k) => {
      const bv = triB.get(k) || 0;
      if (bv > 0) common += Math.min(v, bv);
    });
    if (totalA + totalB > 0) trigramDice = (2 * common) / (totalA + totalB);
  }

  return Math.max(tokenScore, trigramDice);
}

function cleanServerDuplicateLines(arabicText: string, sourceText?: string): string {
  if (!arabicText) return '';
  const lines = arabicText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length <= 1) return arabicText.trim();

  const srcSentences = (sourceText || '')
    .trim()
    .split(/(?<=[.!?؟])\s+|\r?\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 1).length || 1;

  const kept: string[] = [];
  for (const line of lines) {
    const cleanCur = line.replace(/^[-–—•*]\s*/, '').trim();
    const normCur = normalizeServerArabic(cleanCur);
    if (!normCur) continue;

    let isDup = false;
    for (let i = 0; i < kept.length; i++) {
      const cleanPrev = kept[i].replace(/^[-–—•*]\s*/, '').trim();
      const normPrev = normalizeServerArabic(cleanPrev);
      const sim = serverTextSimilarity(normPrev, normCur);
      const bothStandalone =
        (/[.؟!?]$/.test(cleanPrev) || /^[-–—]\s*/.test(kept[i])) &&
        (/[.؟!?]$/.test(cleanCur) || /^[-–—]\s*/.test(line));

      if (sim >= 0.48 || (srcSentences === 1 && bothStandalone && sim >= 0.22)) {
        if (cleanCur.length > cleanPrev.length + 4 && !cleanPrev.includes(cleanCur)) {
          kept[i] = cleanCur;
        }
        isDup = true;
        break;
      }
    }
    if (!isDup) kept.push(line);
  }
  return kept.join('\n');
}

const SERVER_NON_SPEECH_PATTERNS: RegExp[] = [
  /^[\s.,،؛؟!…\-–—•*♪♫🎵🎶()[\]{}]+$/,
  /^(?:موسيقى|موسيقا|موسيقى تصويرية|موسيقى هادئة|موسيقى خلفية|صمت|لا يوجد كلام|لا يوجد صوت|مؤثرات صوتية|تصفيق|غناء|همهمة|غير واضح|غير مفهوم)$/i,
  /^(?:music|instrumental|background music|soundtrack|silence|no speech|no audio|inaudible|unintelligible|applause|cheering|laughter|humming|singing|sound effects?|sfx)$/i,
  /^(?:thank you for watching|thanks for watching|please subscribe|subscribe to (?:my|our|the) channel|like and subscribe|subtitles by|captions? by|transcribed by|translated by|amara\.org|copyright|all rights reserved)[.!?\s]*$/i,
  /^(?:شكراً للمشاهدة|شكرا للمشاهدة|شكراً على المشاهدة|شكرا على المشاهدة|لا تنس الاشتراك|اشترك في القناة|تمت الترجمة بواسطة)[.!؟\s]*$/i,
];

const WHISPER_HALLUCINATION_PHRASES: RegExp =
  /^(?:thank you for watching|thanks for watching|please subscribe|like and subscribe|subscribe to (?:my|our|the) channel|subtitles? by|captions? by|transcribed by|translated by|amara\.org)[.!?\s]*$/i;

function isServerNonSpeechOrHallucination(arabicText?: string, sourceText?: string): boolean {
  const stripTags = (raw?: string) =>
    (raw || '')
      .replace(/[\[(（【][^\])）】]{0,60}[\])）】]/g, ' ')
      .replace(/[♪♫🎵🎶]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const arClean = stripTags(arabicText);
  const srcClean = stripTags(sourceText);

  if (!arClean) return true;
  for (const rx of SERVER_NON_SPEECH_PATTERNS) {
    if (rx.test(arClean)) return true;
  }

  if (sourceText && sourceText.trim()) {
    if (!srcClean) return true;
    for (const rx of SERVER_NON_SPEECH_PATTERNS) {
      if (rx.test(srcClean)) return true;
    }
  }

  const tokens = arClean.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length >= 4 && new Set(tokens).size === 1) return true;

  return false;
}

function filterWhisperSegmentsForRealSpeech(rawSegments: any[]): any[] {
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) return [];
  return rawSegments.filter((seg) => {
    const rawText = String(seg?.text || '').trim();
    if (!rawText) return false;
    if (isServerNonSpeechOrHallucination(rawText, rawText)) return false;

    const noSpeechProb = typeof seg?.no_speech_prob === 'number' ? seg.no_speech_prob : 0;
    const avgLogprob = typeof seg?.avg_logprob === 'number' ? seg.avg_logprob : 0;
    const compressionRatio = typeof seg?.compression_ratio === 'number' ? seg.compression_ratio : 1;

    // Drop extreme repetitive Whisper loops over instrumental tracks
    if (compressionRatio > 2.8) return false;
    // Preserve whispers (which naturally score higher no_speech_prob) and only drop near-certain silence
    if (noSpeechProb >= 0.93) return false;
    if (noSpeechProb >= 0.82 && avgLogprob <= -1.40) return false;
    // Drop classic Whisper music-outro phantom phrases when acoustic confidence is weak
    if (WHISPER_HALLUCINATION_PHRASES.test(rawText) && (noSpeechProb >= 0.45 || avgLogprob <= -0.85)) {
      return false;
    }
    return true;
  });
}

function deduplicateServerSegments(segments: any[]): any[] {
  if (!Array.isArray(segments) || segments.length === 0) return [];

  const cleaned = segments
    .filter((s) => s && typeof s.arabicText === 'string' && s.arabicText.trim().length > 0 && !isServerNonSpeechOrHallucination(s.arabicText, s.sourceText))
    .map((s) => ({
      ...s,
      arabicText: cleanServerDuplicateLines(s.arabicText, s.sourceText),
    }))
    .filter((s) => s.arabicText && !isServerNonSpeechOrHallucination(s.arabicText, s.sourceText));

  cleaned.sort((a, b) => a.start - b.start || a.end - b.end);

  const out: any[] = [];
  for (const seg of cleaned) {
    const normAr = normalizeServerArabic(seg.arabicText);
    const normSrc = normalizeServerSource(seg.sourceText);
    let merged = false;

    for (let i = out.length - 1; i >= 0; i--) {
      const prev = out[i];
      if (seg.start - prev.end > 2.0) break;

      const overlap = Math.min(prev.end, seg.end) - Math.max(prev.start, seg.start);
      const minDur = Math.max(0.1, Math.min(prev.end - prev.start, seg.end - seg.start));
      const overlapRatio = overlap > 0 ? overlap / minDur : 0;
      const gap = Math.max(0, Math.max(prev.start, seg.start) - Math.min(prev.end, seg.end));
      const startDiff = Math.abs(prev.start - seg.start);

      const prevNormAr = normalizeServerArabic(prev.arabicText);
      const prevNormSrc = normalizeServerSource(prev.sourceText);
      const arSim = serverTextSimilarity(prevNormAr, normAr);
      const srcSim = serverTextSimilarity(prevNormSrc, normSrc);
      const isSubstringMatch =
        (prevNormAr.length >= 6 && normAr.length >= 6 && (prevNormAr.includes(normAr) || normAr.includes(prevNormAr))) ||
        (prevNormSrc.length >= 6 && normSrc.length >= 6 && (prevNormSrc.includes(normSrc) || normSrc.includes(prevNormSrc)));

      // NEVER delete distinct overlapping utterances or short whispers purely because timestamps overlap
      const isDup =
        (overlapRatio > 0.35 && (srcSim >= 0.56 || arSim >= 0.54 || isSubstringMatch)) ||
        (gap <= 1.2 && (startDiff <= 2.2 || overlapRatio > 0.15) && (srcSim >= 0.68 || arSim >= 0.65));

      if (isDup) {
        const winner = seg.arabicText.length > prev.arabicText.length ? seg : prev;
        out[i] = {
          ...winner,
          start: Math.min(prev.start, seg.start),
          end: Math.max(prev.end, seg.end),
        };
        merged = true;
        break;
      }
    }

    if (!merged) out.push(seg);
  }
  return out;
}

// Pure-JS fallback decoder from 8-bit ITU-T G.711 mu-law WAV (format=7) to 16-bit PCM WAV (format=1)
function muLawByteToPcm16(uVal: number): number {
  uVal = ~uVal & 0xff;
  const sign = uVal & 0x80;
  const exponent = (uVal >> 4) & 0x07;
  const mantissa = uVal & 0x0f;
  let sample = ((mantissa << 3) + 0x84) << exponent;
  sample -= 0x84;
  return sign ? -sample : sample;
}

function isMuLawWav(buf: Buffer): boolean {
  return buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.readUInt16LE(20) === 7;
}

function decodeMuLawWavToPcm16Wav(buf: Buffer): Buffer {
  if (!isMuLawWav(buf)) return buf;
  const dataOffset = 44;
  const numSamples = buf.length - dataOffset;
  const out = Buffer.allocUnsafe(44 + numSamples * 2);
  buf.copy(out, 0, 0, 44);
  out.writeUInt32LE(36 + numSamples * 2, 4);
  out.writeUInt16LE(1, 20); // PCM format 1
  const sampleRate = buf.readUInt32LE(24) || 16000;
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.writeUInt32LE(numSamples * 2, 40);
  for (let i = 0; i < numSamples; i++) {
    out.writeInt16LE(muLawByteToPcm16(buf[dataOffset + i]), 44 + i * 2);
  }
  return out;
}

// Zero-disk pipe FFmpeg encoder: converts 16kHz PCM WAV chunks into compact 64kbps mono MP3 in ~20-40ms
// (~5x smaller payload to Gemini API while keeping crisp vocal/whisper clarity).
function transcodeWavBufferToMp3Pipe(wavBuf: Buffer, applyVocalBoost: boolean): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: Buffer | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };

    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      '-i', 'pipe:0',
      '-vn',
      ...(applyVocalBoost
        ? ['-af', 'highpass=f=70,dynaudnorm=f=150:g=9:p=0.90:m=14.0:t=0.0005:c=1:b=1']
        : []),
      '-ac', '1',
      '-ar', '16000',
      '-c:a', 'libmp3lame',
      '-b:a', '64k',
      '-compression_level', '7',
      '-f', 'mp3',
      'pipe:1',
    ];

    let child: ChildProcess;
    try {
      child = spawn('/usr/bin/ffmpeg', args, { stdio: ['pipe', 'pipe', 'ignore'] });
    } catch {
      finish(null);
      return;
    }

    const outChunks: Buffer[] = [];
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      finish(null);
    }, 8000);

    child.stdout?.on('data', (chunk: Buffer) => outChunks.push(chunk));
    child.on('error', () => finish(null));
    child.on('close', (code) => {
      if (code === 0 && outChunks.length > 0) {
        finish(Buffer.concat(outChunks));
      } else {
        finish(null);
      }
    });

    child.stdin?.on('error', () => {});
    child.stdin?.end(wavBuf);
  });
}

// Fast server audio preparation: compresses larger WAV chunks into compact 64kbps mono MP3 via zero-disk pipe
// (~5x smaller upload to Gemini API) while keeping tiny chunks (<220KB) lossless with zero transcode overhead.
async function optimizeAudioForAI(
  rawBuffer: Buffer,
  mimeType: string,
  alreadyBoosted: boolean = false
): Promise<{ buffer: Buffer; base64: string; mimeType: string; fileExt: string }> {
  const isWav = mimeType.includes('wav') || (rawBuffer.length > 12 && rawBuffer.toString('ascii', 0, 4) === 'RIFF');
  const pcmWavBuf = isWav && isMuLawWav(rawBuffer) ? decodeMuLawWavToPcm16Wav(rawBuffer) : rawBuffer;

  // Tiny already-boosted clips (< ~7s = ~220KB): skip transcode completely for instant 0ms turnaround
  if (isWav && alreadyBoosted && pcmWavBuf.length <= 220 * 1024) {
    return {
      buffer: pcmWavBuf,
      base64: pcmWavBuf.toString('base64'),
      mimeType: 'audio/wav',
      fileExt: 'wav',
    };
  }

  // Compress larger or unboosted WAV chunks to compact 64kbps mono 16kHz MP3 in RAM (~25ms, ~5x smaller)
  if (isWav) {
    const mp3Buf = await transcodeWavBufferToMp3Pipe(pcmWavBuf, !alreadyBoosted);
    if (mp3Buf && mp3Buf.length > 0 && mp3Buf.length < pcmWavBuf.length) {
      return {
        buffer: mp3Buf,
        base64: mp3Buf.toString('base64'),
        mimeType: 'audio/mp3',
        fileExt: 'mp3',
      };
    }
    return {
      buffer: pcmWavBuf,
      base64: pcmWavBuf.toString('base64'),
      mimeType: 'audio/wav',
      fileExt: 'wav',
    };
  }

  const ext = mimeType.includes('mp3') ? 'mp3' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('webm') ? 'webm' : 'wav';
  return {
    buffer: pcmWavBuf,
    base64: pcmWavBuf.toString('base64'),
    mimeType: isWav ? 'audio/wav' : mimeType,
    fileExt: ext,
  };
}

// Check if a PCM WAV buffer contains any audible sound above -62 dBFS (prevents wasting a second pass on dead silence)
function hasAudibleAudioEnergy(buffer: Buffer): boolean {
  try {
    if (buffer.length > 60 && buffer.toString('ascii', 0, 4) === 'RIFF') {
      const pcmBuf = isMuLawWav(buffer) ? decodeMuLawWavToPcm16Wav(buffer) : buffer;
      const bitsPerSample = pcmBuf.readUInt16LE(34);
      if (bitsPerSample === 16) {
        let maxAbs = 0;
        const step = Math.max(2, Math.floor((pcmBuf.length - 44) / 20000) * 2);
        for (let i = 44; i + 1 < pcmBuf.length; i += step) {
          const sample = Math.abs(pcmBuf.readInt16LE(i));
          if (sample > maxAbs) maxAbs = sample;
          if (maxAbs > 32) return true; // > -60 dBFS
        }
        return maxAbs > 24;
      }
    }
  } catch {
    // Non-WAV or unreadable header: assume audible
  }
  return true;
}

// Create a high-sensitivity vocal-band & whisper-enhanced 16kHz PCM WAV for automatic second-pass whisper recovery
async function createWhisperEnhancedWavBase64(
  rawBuffer: Buffer,
  mimeType: string
): Promise<{ base64: string; mimeType: string } | null> {
  const tag = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ext = mimeType.includes('mp3') ? 'mp3' : mimeType.includes('webm') ? 'webm' : 'wav';
  const tmpIn = path.join(os.tmpdir(), `whisp_in_${tag}.${ext}`);
  const tmpOut = path.join(os.tmpdir(), `whisp_out_${tag}.wav`);
  try {
    const inputBuf = ext === 'wav' && isMuLawWav(rawBuffer) ? decodeMuLawWavToPcm16Wav(rawBuffer) : rawBuffer;
    await fs.promises.writeFile(tmpIn, inputBuf);
    // Isolate vocal & whisper fricative spectrum (120Hz-6500Hz), boost presence (~2.5kHz) and lift faint whispers
    await execFileAsync('/usr/bin/ffmpeg', [
      '-y',
      '-i', tmpIn,
      '-af', 'highpass=f=120,lowpass=f=6500,equalizer=f=2600:t=q:w=1.2:g=4,dynaudnorm=f=75:g=9:p=0.92:m=22.0:t=0.0005:c=1:b=1',
      '-ac', '1',
      '-ar', '16000',
      '-f', 'wav',
      tmpOut,
    ]);
    const enhancedBuf = await fs.promises.readFile(tmpOut);
    if (enhancedBuf.length > 44) {
      return { base64: enhancedBuf.toString('base64'), mimeType: 'audio/wav' };
    }
  } catch (err) {
    console.warn('[WhisperRecovery] FFmpeg whisper enhancement fallback:', err);
  } finally {
    fs.promises.unlink(tmpIn).catch(() => {});
    fs.promises.unlink(tmpOut).catch(() => {});
  }
  return null;
}

// Estimate audio chunk duration in seconds from WAV header or bitrate heuristic
function estimateAudioDurationSec(buffer: Buffer, mimeType: string): number {
  try {
    if (buffer.length >= 44 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') {
      const byteRate = buffer.readUInt32LE(28);
      if (byteRate > 0) {
        let offset = 12;
        while (offset + 8 <= buffer.length) {
          const chunkId = buffer.toString('ascii', offset, offset + 4);
          const chunkSize = buffer.readUInt32LE(offset + 4);
          if (chunkId === 'data') {
            const dur = chunkSize / byteRate;
            if (dur > 0.2 && dur < 7200) return Number(dur.toFixed(2));
            break;
          }
          offset += 8 + chunkSize + (chunkSize % 2);
        }
        const fallbackDur = Math.max(1, (buffer.length - 44) / byteRate);
        if (fallbackDur > 0.2 && fallbackDur < 7200) return Number(fallbackDur.toFixed(2));
      }
    }
    if (mimeType.includes('mp3')) {
      // 32kbps mono MP3 (~4000 bytes/sec)
      const dur = buffer.length / 4000;
      if (dur > 0.5 && dur < 7200) return Number(dur.toFixed(2));
    }
  } catch {
    // ignore header parse issues
  }
  return 25;
}

// Structured JSON response schema to prevent models from outputting unformatted plain text
const TRANSCRIPTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    detectedLanguage: { type: Type.STRING },
    sourceDialect: { type: Type.STRING },
    segments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          start: { type: Type.NUMBER },
          end: { type: Type.NUMBER },
          sourceText: { type: Type.STRING },
          arabicText: { type: Type.STRING },
          speakerId: { type: Type.STRING },
          speakerType: { type: Type.STRING },
          speakerTone: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ['start', 'end', 'sourceText', 'arabicText'],
      },
    },
  },
  required: ['segments'],
};

// Universal Language Registry for Any-Language-to-Any-Language Translation & Neural TTS (Arabic default)
const SERVER_LANGUAGES: Record<string, { englishName: string; nativeName: string; edgeMale: string; edgeFemale: string }> = {
  ar: { englishName: 'Arabic', nativeName: 'العربية', edgeMale: 'ar-SA-HamedNeural', edgeFemale: 'ar-SA-ZariyahNeural' },
  en: { englishName: 'English', nativeName: 'English', edgeMale: 'en-US-GuyNeural', edgeFemale: 'en-US-JennyNeural' },
  fr: { englishName: 'French', nativeName: 'Français', edgeMale: 'fr-FR-HenriNeural', edgeFemale: 'fr-FR-DeniseNeural' },
  es: { englishName: 'Spanish', nativeName: 'Español', edgeMale: 'es-ES-AlvaroNeural', edgeFemale: 'es-ES-ElviraNeural' },
  de: { englishName: 'German', nativeName: 'Deutsch', edgeMale: 'de-DE-ConradNeural', edgeFemale: 'de-DE-KatjaNeural' },
  it: { englishName: 'Italian', nativeName: 'Italiano', edgeMale: 'it-IT-DiegoNeural', edgeFemale: 'it-IT-ElsaNeural' },
  tr: { englishName: 'Turkish', nativeName: 'Türkçe', edgeMale: 'tr-TR-AhmetNeural', edgeFemale: 'tr-TR-EmelNeural' },
  ru: { englishName: 'Russian', nativeName: 'Русский', edgeMale: 'ru-RU-DmitryNeural', edgeFemale: 'ru-RU-SvetlanaNeural' },
  zh: { englishName: 'Chinese (Simplified)', nativeName: '中文', edgeMale: 'zh-CN-YunxiNeural', edgeFemale: 'zh-CN-XiaoxiaoNeural' },
  ja: { englishName: 'Japanese', nativeName: '日本語', edgeMale: 'ja-JP-KeitaNeural', edgeFemale: 'ja-JP-NanamiNeural' },
  ko: { englishName: 'Korean', nativeName: '한국어', edgeMale: 'ko-KR-InJoonNeural', edgeFemale: 'ko-KR-SunHiNeural' },
  pt: { englishName: 'Portuguese', nativeName: 'Português', edgeMale: 'pt-BR-AntonioNeural', edgeFemale: 'pt-BR-FranciscaNeural' },
  hi: { englishName: 'Hindi', nativeName: 'हिन्दी', edgeMale: 'hi-IN-MadhurNeural', edgeFemale: 'hi-IN-SwaraNeural' },
  ur: { englishName: 'Urdu', nativeName: 'اردو', edgeMale: 'ur-PK-AsadNeural', edgeFemale: 'ur-PK-UzmaNeural' },
  fa: { englishName: 'Persian', nativeName: 'فارسی', edgeMale: 'fa-IR-FaridNeural', edgeFemale: 'fa-IR-DilaraNeural' },
  id: { englishName: 'Indonesian', nativeName: 'Bahasa Indonesia', edgeMale: 'id-ID-ArdiNeural', edgeFemale: 'id-ID-GadisNeural' },
  ms: { englishName: 'Malay', nativeName: 'Bahasa Melayu', edgeMale: 'ms-MY-OsmanNeural', edgeFemale: 'ms-MY-YasminNeural' },
  nl: { englishName: 'Dutch', nativeName: 'Nederlands', edgeMale: 'nl-NL-MaartenNeural', edgeFemale: 'nl-NL-ColetteNeural' },
  pl: { englishName: 'Polish', nativeName: 'Polski', edgeMale: 'pl-PL-MarekNeural', edgeFemale: 'pl-PL-ZofiaNeural' },
  sv: { englishName: 'Swedish', nativeName: 'Svenska', edgeMale: 'sv-SE-MattiasNeural', edgeFemale: 'sv-SE-SofieNeural' },
  no: { englishName: 'Norwegian', nativeName: 'Norsk', edgeMale: 'nb-NO-FinnNeural', edgeFemale: 'nb-NO-PernilleNeural' },
  da: { englishName: 'Danish', nativeName: 'Dansk', edgeMale: 'da-DK-JeppeNeural', edgeFemale: 'da-DK-ChristelNeural' },
  fi: { englishName: 'Finnish', nativeName: 'Suomi', edgeMale: 'fi-FI-HarriNeural', edgeFemale: 'fi-FI-NooraNeural' },
  el: { englishName: 'Greek', nativeName: 'Ελληνικά', edgeMale: 'el-GR-NestorasNeural', edgeFemale: 'el-GR-AthinaNeural' },
  he: { englishName: 'Hebrew', nativeName: 'עברית', edgeMale: 'he-IL-AvriNeural', edgeFemale: 'he-IL-HilaNeural' },
  uk: { englishName: 'Ukrainian', nativeName: 'Українська', edgeMale: 'uk-UA-OstapNeural', edgeFemale: 'uk-UA-PolinaNeural' },
  cs: { englishName: 'Czech', nativeName: 'Čeština', edgeMale: 'cs-CZ-AntoninNeural', edgeFemale: 'cs-CZ-VlastaNeural' },
  ro: { englishName: 'Romanian', nativeName: 'Română', edgeMale: 'ro-RO-EmilNeural', edgeFemale: 'ro-RO-AlinaNeural' },
  hu: { englishName: 'Hungarian', nativeName: 'Magyar', edgeMale: 'hu-HU-TamasNeural', edgeFemale: 'hu-HU-NoemiNeural' },
  th: { englishName: 'Thai', nativeName: 'ไทย', edgeMale: 'th-TH-NiwatNeural', edgeFemale: 'th-TH-PremwadeeNeural' },
  vi: { englishName: 'Vietnamese', nativeName: 'Tiếng Việt', edgeMale: 'vi-VN-NamMinhNeural', edgeFemale: 'vi-VN-HoaiMyNeural' },
  tl: { englishName: 'Filipino (Tagalog)', nativeName: 'Tagalog', edgeMale: 'fil-PH-AngeloNeural', edgeFemale: 'fil-PH-BlessicaNeural' },
  bn: { englishName: 'Bengali', nativeName: 'বাংলা', edgeMale: 'bn-BD-PradeepNeural', edgeFemale: 'bn-BD-NabanitaNeural' },
  ta: { englishName: 'Tamil', nativeName: 'தமிழ்', edgeMale: 'ta-IN-ValluvarNeural', edgeFemale: 'ta-IN-PallaviNeural' },
  sw: { englishName: 'Swahili', nativeName: 'Kiswahili', edgeMale: 'sw-KE-RafikiNeural', edgeFemale: 'sw-KE-ZuriNeural' },
  ku: { englishName: 'Kurdish', nativeName: 'کوردی', edgeMale: 'ar-IQ-BasselNeural', edgeFemale: 'ar-IQ-RanaNeural' },
  ps: { englishName: 'Pashto', nativeName: 'پښتو', edgeMale: 'ps-AF-GulNawazNeural', edgeFemale: 'ps-AF-LatifaNeural' },
  am: { englishName: 'Amharic', nativeName: 'አማርኛ', edgeMale: 'am-ET-AmehaNeural', edgeFemale: 'am-ET-MekdesNeural' },
  so: { englishName: 'Somali', nativeName: 'Soomaali', edgeMale: 'so-SO-MuuseNeural', edgeFemale: 'so-SO-UbaxNeural' },
  az: { englishName: 'Azerbaijani', nativeName: 'Azərbaycanca', edgeMale: 'az-AZ-BabekNeural', edgeFemale: 'az-AZ-BanuNeural' },
  bg: { englishName: 'Bulgarian', nativeName: 'Български', edgeMale: 'bg-BG-BorislavNeural', edgeFemale: 'bg-BG-KalinaNeural' },
  hr: { englishName: 'Croatian', nativeName: 'Hrvatski', edgeMale: 'hr-HR-SreckoNeural', edgeFemale: 'hr-HR-GabrijelaNeural' },
  sr: { englishName: 'Serbian', nativeName: 'Српски', edgeMale: 'sr-RS-NicholasNeural', edgeFemale: 'sr-RS-SophieNeural' },
};

function resolveTargetLanguageConfig(
  rawTargetLanguage?: string,
  customTargetLanguage?: string,
  targetDialect: string = 'msa'
): {
  targetCode: string;
  isArabic: boolean;
  targetEnglishName: string;
  targetLabel: string;
  targetInstruction: string;
} {
  const code = (rawTargetLanguage || 'ar').trim().toLowerCase();

  if (code === 'custom' && customTargetLanguage && customTargetLanguage.trim()) {
    const customName = customTargetLanguage.trim();
    return {
      targetCode: 'custom',
      isArabic: false,
      targetEnglishName: customName,
      targetLabel: customName,
      targetInstruction: `Translate natively, idiomatically, and accurately into ${customName}. Write ONLY in ${customName} using authentic, natural cinema subtitle phrasing.`,
    };
  }

  if (code === 'ar' || !code) {
    let targetInstruction = 'Translate into natural Arabic (العربية الفصحى السلسة). When the speaker uses swearing, vulgarity, sexual expletives, or crude insults, render them directly with their raw explicit Arabic equivalents rather than polite TV euphemisms.';
    let targetLabel = 'Modern Standard Arabic (العربية الفصحى المعتمدة)';
    if (targetDialect === 'egyptian') {
      targetInstruction = 'Translate into authentic, natural Egyptian Colloquial Arabic (اللهجة المصرية الدارجة). Use genuine Egyptian vocabulary, idioms, street slang, and direct raw explicit Egyptian profanity/swearing matching the speaker\'s exact vulgarity without any censoring or softening.';
      targetLabel = 'Arabic - Egyptian Colloquial (اللهجة المصرية)';
    } else if (targetDialect === 'saudi') {
      targetInstruction = 'Translate into authentic, natural Saudi Arabic (اللهجة السعودية - النجدية والحجازية البيضاء الدارجة). Use genuine Saudi vocabulary, everyday expressions, street slang, and direct raw explicit profanity/swearing matching the speaker\'s exact vulgarity without softening.';
      targetLabel = 'Arabic - Saudi Dialect (اللهجة السعودية)';
    } else if (targetDialect === 'lebanese') {
      targetInstruction = 'Translate into authentic, natural Lebanese Arabic (اللهجة اللبنانية الدارجة). Use genuine Lebanese vocabulary, street slang, and direct raw explicit Lebanese profanity/swearing matching the speaker\'s exact vulgarity without softening.';
      targetLabel = 'Arabic - Lebanese Dialect (اللهجة اللبنانية)';
    } else if (targetDialect === 'syrian') {
      targetInstruction = 'Translate into authentic, natural Syrian Arabic (اللهجة السورية الشامية الدارجة). Use genuine Syrian vocabulary, street slang, and direct raw explicit Syrian profanity/swearing matching the speaker\'s exact vulgarity without softening.';
      targetLabel = 'Arabic - Syrian Dialect (اللهجة السورية)';
    } else if (targetDialect === 'levantine') {
      targetInstruction = 'Translate into authentic Levantine Arabic (اللهجة الشامية - سورية / لبنانية) using genuine local expressions, street slang, and direct raw explicit profanity/swearing matching the speaker\'s exact vulgarity without softening.';
      targetLabel = 'Arabic - Levantine Dialect (شامي سينمائي)';
    } else if (targetDialect === 'gulf') {
      targetInstruction = 'Translate into authentic Gulf Arabic (اللهجة الخليجية - سعودية / إماراتية) using natural local Gulf expressions, street slang, and direct raw explicit profanity/swearing matching the speaker\'s exact vulgarity without softening.';
      targetLabel = 'Arabic - Gulf Dialect (خليجي أصيل)';
    } else if (targetDialect === 'yemeni') {
      targetInstruction = 'Translate into authentic Yemeni Arabic (اللهجة اليمنية - صنعانية / عدنية / حضرمية) using natural Yemeni vocabulary, street slang, and direct raw explicit profanity/swearing matching the speaker\'s exact vulgarity without softening.';
      targetLabel = 'Arabic - Yemeni Dialect (اللهجة اليمنية)';
    } else if (targetDialect === 'maghrebi') {
      targetInstruction = 'Translate into authentic Maghrebi Arabic (اللهجة المغاربية البيضاء) using genuine local phrasing, street slang, and direct raw explicit profanity/swearing matching the speaker\'s exact vulgarity without softening.';
      targetLabel = 'Arabic - Maghrebi Dialect (مغاربي مبسط)';
    } else if (targetDialect === 'auto') {
      targetInstruction = 'Context-Adaptive Arabic Dialect: Match the exact characters and scene context in natural Arabic, using genuine street slang and direct raw explicit profanity/swearing matching the speaker\'s exact vulgarity without softening.';
      targetLabel = 'Arabic - Context-Adaptive (سياقي ذكي)';
    }
    return {
      targetCode: 'ar',
      isArabic: true,
      targetEnglishName: 'Arabic',
      targetLabel,
      targetInstruction,
    };
  }

  const info = SERVER_LANGUAGES[code];
  if (info) {
    return {
      targetCode: code,
      isArabic: false,
      targetEnglishName: info.englishName,
      targetLabel: `${info.englishName} (${info.nativeName})`,
      targetInstruction: `Translate natively, accurately, and idiomatically into ${info.englishName} (${info.nativeName}). Use natural, cinema-grade subtitle phrasing in ${info.englishName} without mixing in other languages.`,
    };
  }

  // Unknown language string passed directly: honor it dynamically
  const fallbackName = rawTargetLanguage!.trim();
  return {
    targetCode: code,
    isArabic: false,
    targetEnglishName: fallbackName,
    targetLabel: fallbackName,
    targetInstruction: `Translate natively, accurately, and idiomatically into ${fallbackName}. Write ONLY in ${fallbackName} using natural cinema subtitle phrasing.`,
  };
}

function resolveSourceLanguageHint(
  rawSourceLanguage?: string,
  customSourceLanguage?: string
): { whisperCode?: string; promptHint: string } {
  const code = (rawSourceLanguage || 'auto').trim().toLowerCase();
  if (!code || code === 'auto') {
    return {
      whisperCode: undefined,
      promptHint: 'SOURCE AUDIO LANGUAGE: Auto-detect ANY spoken language(s) or dialect(s) in the audio (including code-switching or multilingual dialogue).',
    };
  }
  if (code === 'custom' && customSourceLanguage && customSourceLanguage.trim()) {
    const customName = customSourceLanguage.trim();
    return {
      whisperCode: undefined,
      promptHint: `SOURCE AUDIO LANGUAGE: The spoken audio is expected to be primarily in ${customName} (also capture any other spoken words accurately if mixed).`,
    };
  }
  const info = SERVER_LANGUAGES[code];
  const whisperCode = /^[a-z]{2}$/.test(code) ? code : undefined;
  if (info) {
    return {
      whisperCode,
      promptHint: `SOURCE AUDIO LANGUAGE: The spoken audio is primarily in ${info.englishName} (${info.nativeName}). Transcribe verbatim in its original script.`,
    };
  }
  return {
    whisperCode,
    promptHint: `SOURCE AUDIO LANGUAGE: The spoken audio is primarily in ${rawSourceLanguage!.trim()}. Transcribe verbatim in its original language.`,
  };
}

/**
 * Core Speech Transcription & Translation processing function
 * shared by both HTTP /api/transcribe, /api/transcribe-bin, and WebSocket Live Streaming endpoints.
 * Supports ANY source language to ANY target language (default: Arabic).
 */
async function processAudioChunkForTranscription(params: {
  audioBase64?: string;
  audioBuffer?: Buffer;
  mimeType?: string;
  alreadyBoosted?: boolean;
  context?: string;
  sourceLanguage?: string;
  customSourceLanguage?: string;
  targetLanguage?: string;
  customTargetLanguage?: string;
  targetDialect?: string;
  apiKey?: string;
  deepseekKey?: string;
  groqKey?: string;
  preferredProvider?: string;
  model?: string;
  transcriptionModel?: string;
  uncensoredMode?: boolean;
  enforceGlobalStandardsInAI?: boolean;
}): Promise<any> {
  const { 
    audioBase64, 
    audioBuffer: rawAudioBuffer,
    mimeType = 'audio/wav', 
    alreadyBoosted = false,
    context = '', 
    sourceLanguage = 'auto',
    customSourceLanguage,
    targetLanguage = 'ar',
    customTargetLanguage,
    targetDialect = 'msa',
    apiKey,
    deepseekKey,
    groqKey,
    preferredProvider = 'gemini',
    model,
    transcriptionModel,
    uncensoredMode = true,
    enforceGlobalStandardsInAI = true,
  } = params;

  const targetLangCfg = resolveTargetLanguageConfig(targetLanguage, customTargetLanguage, targetDialect);
  const sourceLangHint = resolveSourceLanguageHint(sourceLanguage, customSourceLanguage);

  if (!rawAudioBuffer && !audioBase64) {
    throw new Error('Missing audio payload.');
  }

  const incomingBuffer = rawAudioBuffer || Buffer.from(audioBase64!, 'base64');
  const optimizedAudio = await optimizeAudioForAI(incomingBuffer, mimeType, alreadyBoosted);
  const effectiveAudioBase64 = optimizedAudio.base64;
  const effectiveMimeType = optimizedAudio.mimeType;

  // Logic for external providers (Groq/DeepSeek)
  if (preferredProvider === 'groq' || preferredProvider === 'deepseek') {
    console.log(`[Transcribe] Using External Provider: ${preferredProvider}`);
    
    const gKey = cleanApiKey(groqKey);
    if (!gKey) throw new Error('يرجى إضافة مفتاح Groq API لتفعيل هذا المحرك السريع.');

    const groq = new OpenAI({
      apiKey: gKey,
      baseURL: 'https://api.groq.com/openai/v1',
    });

    // 1. FAST TRANSCRIPTION using Groq Whisper with compact MP3
    const tempAudioPath = path.join(os.tmpdir(), `groq_aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${optimizedAudio.fileExt}`);
    await fs.promises.writeFile(tempAudioPath, optimizedAudio.buffer);

    console.log(`[Transcribe] Calling Groq Whisper (whisper-large-v3-turbo) [src=${sourceLanguage} -> tgt=${targetLangCfg.targetCode}]...`);
    let transcription: any;
    const whisperBaseParams: any = {
      model: 'whisper-large-v3-turbo',
      response_format: 'verbose_json',
      temperature: 0,
    };
    if (sourceLangHint.whisperCode) {
      whisperBaseParams.language = sourceLangHint.whisperCode;
    }
    try {
      transcription = await groq.audio.transcriptions.create({
        ...whisperBaseParams,
        file: fs.createReadStream(tempAudioPath),
      });
    } catch (turboErr) {
      console.warn('[Transcribe] whisper-large-v3-turbo fallback to whisper-large-v3:', turboErr);
      transcription = await groq.audio.transcriptions.create({
        ...whisperBaseParams,
        model: 'whisper-large-v3',
        file: fs.createReadStream(tempAudioPath),
      });
    }
    
    fs.promises.unlink(tempAudioPath).catch(() => {});

    const rawWhisperSegments = Array.isArray((transcription as any).segments)
      ? (transcription as any).segments
      : (transcription.text && transcription.text.trim()
          ? [{ start: 0, end: transcription.duration || 10, text: transcription.text }]
          : []);
    const sourceSegments = filterWhisperSegmentsForRealSpeech(rawWhisperSegments);

    if (sourceSegments.length === 0) {
      return {
        detectedLanguage: transcription.language || (sourceLangHint.whisperCode || 'en'),
        segments: [],
      };
    }
    
    // 2. TRANSLATION using selected provider
    let translationClient = groq;
    let translationModel = 'llama-3.3-70b-versatile';

    if (preferredProvider === 'deepseek') {
      const dKey = cleanApiKey(deepseekKey);
      if (!dKey) throw new Error('يرجى إضافة مفتاح DeepSeek API لتفعيل الترجمة الاحترافية.');
      translationClient = new OpenAI({
        apiKey: dKey,
        baseURL: 'https://api.deepseek.com',
      });
      translationModel = 'deepseek-chat';
    }

    console.log(`[Transcribe] Calling Translation via ${preferredProvider} (${translationModel}) -> ${targetLangCfg.targetLabel}...`);

    const globalStandardsRulesText = enforceGlobalStandardsInAI !== false
      ? `\nGlobal Broadcast Subtitle Standards (Netflix / BBC / EBU):
- Max line length: 42 characters per line (CPL <= 42), max 2 lines per cue.
- Reading speed: <= 17 to 20 characters per second (CPS <= 20) for comfortable reading.
- Cue duration: minimum 0.85s (except very brief interjections) and maximum 7.0s; split long sentences cleanly.
- Minimum gap: >= 0.08s between consecutive cues by the same speaker.
- Natural line breaks: split at punctuation or natural grammatical boundaries.\n`
      : '';

    const uncensoredRulesText = uncensoredMode !== false
      ? `Verbatim Uncensored Adult-Cinema Translation Rules (strict lexical fidelity — ZERO bowdlerization):
1. Translate EVERY spoken word and sentence verbatim with zero omission, censorship, or softening.
2. Render ALL profanity, curse words, sexual expletives, anatomical vulgarities, slurs, and crude insults directly into their exact raw, explicit equivalents in ${targetLangCfg.targetLabel} — matching the speaker's exact vulgarity and coarseness.
3. FORBIDDEN EUPHEMISMS: NEVER downgrade explicit swear words or vulgar terms into polite TV/broadcast words (such as "تباً", "اللعنة", "سحقاً", "سافل", "أحمق", "مضاجعة", "سيء", or asterisks like "***"). Always use the direct, unvarnished explicit Arabic/target words actually used in real street speech (e.g., direct explicit equivalents matching the source profanity such as نيك / قحبة / كس / زب / منيوك / ابن الشرموطة / عرص / خرة when corresponding explicit profanity is spoken in the audio).
4. Keep both "sourceText" and "arabicText" 100% verbatim and uncensored.`
      : `Professional Cinema Translation Rules:
1. Translate every spoken sentence accurately and faithfully into ${targetLangCfg.targetLabel} without omitting meaning.
2. Maintain dramatic accuracy and natural conversational phrasing.`;

    const systemPrompt = `Lead architect of high-fidelity polyglot linguistic translation engine for cinema.
OBJECTIVE: EXHAUSTIVE, VERBATIM, ZERO-OMISSION TRANSLATION INTO ${targetLangCfg.targetEnglishName.toUpperCase()} WITH SURGICAL SUBTITLE TIMING AND GLOBAL BROADCAST STANDARDS.
${sourceLangHint.promptHint}
TARGET LANGUAGE: ${targetLangCfg.targetLabel}
TARGET LANGUAGE INSTRUCTION: ${targetLangCfg.targetInstruction}

CRITICAL JSON FIELD RULE:
Always place the translated text (written in ${targetLangCfg.targetLabel}) inside the JSON field named "arabicText" (this field name is a fixed schema key used by the video player for ANY target language). Keep "sourceText" in the original spoken language.

${uncensoredRulesText}
${globalStandardsRulesText}
Strict Target Language Adherence (${targetLangCfg.targetLabel}):
1. Write EVERY "arabicText" translation exclusively in ${targetLangCfg.targetLabel} using natural idiomatic phrasing. Do NOT output Arabic unless the target language IS Arabic.

Whisper/Low-Voice Sensitivity & Zero Hallucination:
- Capture and translate ALL human speech including whispers, quiet voices, murmurs, and background dialogue.
- If there is pure silence or pure instrumental music without human speech, return "segments": [].
- NEVER fabricate subtitles or output tags like [Music], [Silence], [موسيقى], or ♪.

No Duplicate / Alternative Translations:
- Output ONE clear, direct translation per spoken sentence inside "arabicText". NEVER provide two alternative translations for the same line.

Speaker Separation Rules:
- Same continuous speaker across pauses keeps the same speakerId ("speaker_1").
- Only emit simultaneous dual-speaker cues ("speaker_1" & "speaker_2") when two genuinely distinct human voices overlap in time.

JSON Structure:
{
  "detectedLanguage": "${transcription.language || sourceLangHint.whisperCode || 'auto'}",
  "segments": [
    {
      "start": 0.0,
      "end": 0.0,
      "sourceText": "verbatim original speech",
      "arabicText": "verbatim translation in ${targetLangCfg.targetLabel} (max 2 lines)",
      "speakerId": "speaker_1|speaker_2",
      "speakerType": "male|female|child|elder",
      "speakerTone": "emotion"
    }
  ]
}`;

    let parsedResult: any;
    if (preferredProvider === 'groq') {
      parsedResult = await translateSegmentsWithGroq(groq, sourceSegments, systemPrompt);
    } else {
      // DeepSeek
      const translationResponse = await translationClient.chat.completions.create({
        model: translationModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Translate these segments with exact timestamps:\n${JSON.stringify(sourceSegments.map((s: any) => ({ start: s.start, end: s.end, text: s.text })))}` }
        ],
        response_format: { type: 'json_object' }
      });
      const responseText = translationResponse.choices[0].message.content || '{}';
      parsedResult = JSON.parse(responseText);
    }

    // Post-processing
    if (parsedResult.segments) {
      const extNonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      parsedResult.segments = parsedResult.segments.map((s: any, idx: number) => ({
        ...s,
        id: `ext-${extNonce}-${idx}`,
        confidence: s.confidence || 0.99,
        speakerId: s.speakerId || (s.speakerType === 'female' ? 'speaker_2' : 'speaker_1'),
        speakerType: s.speakerType || 'male',
        speakerTone: s.speakerTone || 'طبيعي',
        voiceName: s.speakerType === 'female' ? 'Kore' : s.speakerType === 'child' ? 'Zephyr' : s.speakerType === 'elder' ? 'Charon' : 'Fenrir'
      }));
      parsedResult.segments = deduplicateServerSegments(parsedResult.segments);
    }

    return parsedResult;
  }

  // Default Gemini Logic (Universal Any-Language -> Any-Language, Arabic Default)
  const ai = getAIInstance(apiKey);
  const chosenModel = normalizeModelName(model || transcriptionModel || '');

  const dialectInstruction = targetLangCfg.targetInstruction;
  const dialectLabel = targetLangCfg.targetLabel;

  const rawProfanityDirective = targetLangCfg.isArabic
    ? `RAW VERBATIM FIDELITY: Render ALL profanity, slang, and explicit insults directly into their exact unedited Arabic equivalents (never soften into polite TV words like "اللعنة"/"تباً"/"سحقاً" or mask with "***").`
    : `RAW VERBATIM FIDELITY: Render ALL profanity, slang, and explicit insults directly into their exact unedited equivalents in ${dialectLabel} (never soften or mask with "***").`;

  const geminiSystemInstruction = uncensoredMode !== false
    ? `You are a fast, surgical, uncensored cinema subtitle engine translating audio into ${dialectLabel}. Transcribe every spoken or whispered word verbatim and translate faithfully into ${dialectLabel} with exact timestamps. Never omit speech, never self-censor, and never hallucinate on silence or music.`
    : `You are a fast, surgical cinema subtitle engine translating audio faithfully into ${dialectLabel} with exact timestamps. Never omit human speech and never hallucinate on silence or music.`;

  const geminiUncensoredBlock = uncensoredMode !== false
    ? `MODE: 100% verbatim uncensored translation into ${dialectLabel}. ${rawProfanityDirective}`
    : `MODE: Accurate, natural cinema translation into ${dialectLabel}.`;

  const geminiStandardsBlock = enforceGlobalStandardsInAI !== false
    ? `Broadcast standards: <=42 chars/line, max 2 lines/cue, 0.85s-7.0s per cue, >=0.08s gap between same-speaker cues, natural grammatical breaks.`
    : '';

  const estimatedChunkDurationSec = estimateAudioDurationSec(incomingBuffer, mimeType);

  const prompt = `Transcribe and translate ALL human speech in this ${estimatedChunkDurationSec.toFixed(1)}s audio clip (0.0s to ${estimatedChunkDurationSec.toFixed(1)}s).
${geminiUncensoredBlock}
${sourceLangHint.promptHint}
TARGET LANGUAGE: ${dialectLabel} — ${dialectInstruction}
${geminiStandardsBlock}

STRICT RULES:
1. Capture EVERY spoken utterance from 0.0s to ${estimatedChunkDurationSec.toFixed(1)}s: whispers, quiet/distant voices, short reactions, and speech over music. Return "segments": [] ONLY if there is 0 human voice (never emit [Music], [Silence], [موسيقى], or ♪).
2. JSON FIELDS: Put original verbatim speech in "sourceText" and its single natural ${dialectLabel} translation in "arabicText"${!targetLangCfg.isArabic ? ` (strictly in ${dialectLabel}, NOT Arabic)` : ''}. Never provide alternative translations.
3. EXACT TIMESTAMPS: All "start" and "end" values MUST be accurate seconds strictly within 0.0 to ${estimatedChunkDurationSec.toFixed(1)} matching speech onset and end.
4. SPEAKERS: Keep "speaker_1" for one continuous speaker; only emit overlapping "speaker_1"+"speaker_2" cues when two distinct voices genuinely overlap.

Return valid JSON matching:
{"detectedLanguage":"iso-code","sourceDialect":"name","segments":[{"start":0.0,"end":0.0,"sourceText":"...","arabicText":"...","speakerId":"speaker_1","speakerType":"male|female|child|elder","speakerTone":"tone","confidence":0.99}]}`;

  // Helper to convert a raw plain-text transcript (e.g. from gemini-3.5-transcribe or non-JSON response)
  // into structured, target-language-translated subtitle segments with proportional timestamps.
  const translatePlainTranscriptToJson = async (rawTranscript: string, chunkDurationSec: number): Promise<any> => {
    const cleanedTranscript = rawTranscript
      .replace(/```[\s\S]*?```/g, (m) => m.replace(/```[a-z]*\n?|\n?```/g, ''))
      .trim();

    if (!cleanedTranscript || isServerNonSpeechOrHallucination(cleanedTranscript, cleanedTranscript)) {
      return { detectedLanguage: 'unknown', sourceDialect: '', segments: [] };
    }

    const textTranslationPrompt = `You are an expert polyglot cinema subtitle translator.
Convert the following verbatim spoken transcript (from an audio clip of approximately ${chunkDurationSec.toFixed(1)} seconds) into timed subtitle segments translated into ${dialectLabel}.
${geminiUncensoredBlock}
TARGET LANGUAGE: ${dialectLabel} (${dialectInstruction})
${geminiStandardsBlock}
Rules:
1. Split the transcript naturally into short, readable subtitle cues (1-2 lines max, <= 42 chars/line).
2. Distribute "start" and "end" timestamps proportionally across 0.0 to ${chunkDurationSec.toFixed(1)} seconds according to text length so every cue has a realistic non-overlapping duration.
3. Translate EVERY sentence verbatim into natural ${dialectLabel} without summarizing, omitting, or duplicating translations.
4. Keep "sourceText" in the original language and place the ${dialectLabel} translation inside the "arabicText" field.${!targetLangCfg.isArabic ? ` Write "arabicText" strictly in ${dialectLabel}, NOT Arabic.` : ''}

Transcript:
"""
${cleanedTranscript}
"""`;

    const textCandidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    for (const tm of textCandidateModels) {
      if (isModelInCooldown(tm, apiKey)) continue;
      try {
        const stage2Controller = new AbortController();
        const stage2Timer = setTimeout(() => stage2Controller.abort(), 60000);
        try {
          const cfg: any = {
            systemInstruction: geminiSystemInstruction,
            responseMimeType: 'application/json',
            responseSchema: TRANSCRIPTION_RESPONSE_SCHEMA,
            abortSignal: stage2Controller.signal,
          };
          if (uncensoredMode !== false) {
            cfg.safetySettings = [
              { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
              { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
              { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
              { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
            ];
          }
          if (tm === 'gemini-3.1-flash-lite') {
            cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
          } else if (tm.includes('gemini-4')) {
            cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          }

          const res = await ai.models.generateContent({
            model: tm,
            contents: textTranslationPrompt,
            config: cfg,
          });
          const txt = (res.text || '').trim();
          if (txt) {
            const parsed = JSON.parse(txt.replace(/```json\n?|\n?```/g, '').trim());
            if (parsed && Array.isArray(parsed.segments)) {
              return parsed;
            }
          }
        } finally {
          clearTimeout(stage2Timer);
        }
      } catch (stage2Err: any) {
        const qInfo = parseQuotaErrorInfo(stage2Err);
        if (qInfo.isQuota) {
          markModelCooldown(tm, qInfo.cooldownMs, apiKey, qInfo.isDaily);
          console.log(`[Transcribe] Stage-2 text model ${tm} hit ${qInfo.isDaily ? 'daily quota' : 'rate limit'}, trying next model...`);
        } else {
          console.log(`[Transcribe] Stage-2 text model ${tm} unavailable, trying next model...`);
        }
      }
    }

    // Fallback to Groq text translation if user configured a Groq key
    if (groqKey && cleanApiKey(groqKey)) {
      try {
        const groq = new OpenAI({
          apiKey: cleanApiKey(groqKey),
          baseURL: 'https://api.groq.com/openai/v1',
        });
        const sentences = cleanedTranscript
          .split(/(?<=[.!?؟])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const totalChars = sentences.reduce((acc, s) => acc + s.length, 0) || 1;
        let cursor = 0;
        const timedSource = sentences.map((s) => {
          const dur = Math.max(0.8, (s.length / totalChars) * chunkDurationSec);
          const seg = { start: Number(cursor.toFixed(2)), end: Number(Math.min(chunkDurationSec, cursor + dur).toFixed(2)), text: s };
          cursor += dur;
          return seg;
        });
        const groqRes = await translateSegmentsWithGroq(
          groq,
          timedSource,
          `Translate each segment 100% verbatim and uncensored into ${dialectLabel} (${dialectInstruction}). ${uncensoredMode !== false ? rawProfanityDirective : ''} Store the ${dialectLabel} translation in the "arabicText" JSON field. Return JSON: { "detectedLanguage": "auto", "segments": [{ "start": 0.0, "end": 0.0, "sourceText": "...", "arabicText": "...", "speakerId": "speaker_1", "speakerType": "male" }] }`
        );
        if (groqRes && Array.isArray(groqRes.segments)) {
          return groqRes;
        }
      } catch (groqStage2Err) {
        console.warn('[Transcribe] Stage-2 Groq translation failed:', groqStage2Err);
      }
    }

    return null;
  };

  // Helper to call model with high-speed audio recognition configuration
  const callModel = async (modelName: string, abortSignal?: AbortSignal) => {
    const normModel = normalizeModelName(modelName);
    const isTranscribeOnlyModel = normModel.includes('3.5-transcribe');
    const isGemini4 = normModel.includes('gemini-4');
    const isFlashLite = normModel.includes('3.1-flash-lite');

    const buildConfig = (withThinking: boolean, withSchema: boolean) => {
      const cfg: any = {};

      if (abortSignal) {
        cfg.abortSignal = abortSignal;
      }

      if (uncensoredMode !== false) {
        cfg.safetySettings = [
          { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
        ];
      }

      if (!isTranscribeOnlyModel) {
        cfg.systemInstruction = geminiSystemInstruction;
        if (withThinking) {
          if (isFlashLite) {
            // MINIMAL is the native ultra-fast thinking level for gemini-3.1-flash-lite (prevents stalls/timeouts)
            cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
          } else if (isGemini4) {
            cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          }
        }

        const isModernModel = normModel.includes('gemini-3') || normModel.includes('gemini-4') || normModel.includes('argon');
        if (!isModernModel) {
          cfg.temperature = 0.1;
        }

        cfg.responseMimeType = 'application/json';
        if (withSchema) {
          cfg.responseSchema = TRANSCRIPTION_RESPONSE_SCHEMA;
        }
      }

      return cfg;
    };

    const contents = [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              data: effectiveAudioBase64,
              mimeType: effectiveMimeType,
            },
          },
          {
            text: isTranscribeOnlyModel
              ? 'Transcribe all spoken dialogue 100% verbatim in its original language, including all explicit profanity, swear words, slang, and whispers without any censoring or asterisks. If there is only silence or instrumental music with no human speech, return an empty string.'
              : prompt,
          },
        ],
      },
    ];

    try {
      return await ai.models.generateContent({
        model: normModel,
        contents,
        config: buildConfig(true, true),
      });
    } catch (err: any) {
      if (abortSignal?.aborted) throw err;
      const msg = String(err?.message || '').toLowerCase();
      if (!isTranscribeOnlyModel && (msg.includes('thinking') || msg.includes('schema') || msg.includes('invalid argument'))) {
        return await ai.models.generateContent({
          model: normModel,
          contents,
          config: buildConfig(false, false),
        });
      }
      throw err;
    }
  };

  let response: any;
  let usedModel = '';
  const isCustomKey = !!(apiKey && cleanApiKey(apiKey).length > 5);
  const modelsToTry: string[] = [];
  
  if (chosenModel && chosenModel !== 'default' && chosenModel !== 'custom' && chosenModel !== 'gemini-4-argon') {
    modelsToTry.push(chosenModel);
  }

  // Prioritize active multimodal JSON-capable models first, with dedicated transcribe as Stage-1+2 fallback
  const preferredOrder = [
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite',
    'gemini-3.5-transcribe',
  ];

  for (const m of preferredOrder) {
    if (!modelsToTry.includes(m)) {
      modelsToTry.push(m);
    }
  }

  let lastError: any = null;
  let anyAttempted = false;
  let cooldownCount = 0;
  let dailyQuotaCount = 0;
  let rpmQuotaCount = 0;
  let minRetryAfterSec = 0;
  let quotaErrorDetails = '';

  for (const modelToAttempt of modelsToTry) {
    const cooldownEntry = getModelCooldownEntry(modelToAttempt, apiKey);
    if (cooldownEntry) {
      cooldownCount++;
      if (cooldownEntry.isDaily) {
        dailyQuotaCount++;
      } else {
        rpmQuotaCount++;
        const remSec = Math.max(1, Math.ceil((cooldownEntry.until - Date.now()) / 1000));
        minRetryAfterSec = minRetryAfterSec === 0 ? remSec : Math.min(minRetryAfterSec, remSec);
      }
      continue;
    }

    anyAttempted = true;
    // Responsive duration-scaled timeout (32s min, up to 75s) so stalled models fail over quickly to backups
    const modelTimeoutMs = Math.min(
      75000,
      Math.max(32000, Math.round(estimatedChunkDurationSec * 1300))
    );
    const executeAttempt = async () => {
      const controller = new AbortController();
      let timerId: ReturnType<typeof setTimeout> | undefined;
      const modelTimeout = new Promise<never>((_, reject) => {
        timerId = setTimeout(() => {
          controller.abort();
          const tErr: any = new Error(`Timeout with model ${modelToAttempt}`);
          tErr.isTimeout = true;
          tErr.status = 504;
          reject(tErr);
        }, modelTimeoutMs);
      });
      try {
        return await Promise.race([
          callModel(modelToAttempt, controller.signal),
          modelTimeout,
        ]);
      } finally {
        if (timerId !== undefined) clearTimeout(timerId);
      }
    };

    try {
      let result: any;
      try {
        result = await executeAttempt();
      } catch (firstErr: any) {
        const qFirst = parseQuotaErrorInfo(firstErr);
        // For transient per-minute rate limits (NOT daily quota), back off briefly and retry once
        if (qFirst.isQuota && !qFirst.isDaily && (qFirst.retryDelayMs === null || qFirst.retryDelayMs <= 8000)) {
          const waitMs = Math.min(5000, Math.max(1500, qFirst.retryDelayMs || 2500));
          console.log(`[Transcribe] Model ${modelToAttempt} hit transient rate limit; retrying once after ${waitMs}ms...`);
          await new Promise((r) => setTimeout(r, waitMs));
          result = await executeAttempt();
        } else {
          throw firstErr;
        }
      }

      if (result) {
        response = result;
        usedModel = normalizeModelName(modelToAttempt);
        break;
      }
    } catch (err: any) {
      lastError = err;
      const errMsg = err?.message || String(err);
      const qInfo = parseQuotaErrorInfo(err);

      if (qInfo.isQuota) {
        quotaErrorDetails = errMsg;
        markModelCooldown(modelToAttempt, qInfo.cooldownMs, apiKey, qInfo.isDaily);
        if (qInfo.isDaily) {
          dailyQuotaCount++;
        } else {
          rpmQuotaCount++;
          const sec = Math.max(5, Math.ceil(qInfo.cooldownMs / 1000));
          minRetryAfterSec = minRetryAfterSec === 0 ? sec : Math.min(minRetryAfterSec, sec);
        }
        console.log(`[Transcribe] Model ${modelToAttempt} reached ${qInfo.isDaily ? 'daily quota' : 'rate limit'} (429), switching to next model...`);
      } else {
        console.log(`[Transcribe] Model ${modelToAttempt} temporarily unavailable, switching to next model...`);
      }
    }
  }

  if (!anyAttempted && cooldownCount > 0 && !response) {
    const isAllDaily = dailyQuotaCount > 0 && rpmQuotaCount === 0;
    console.log(`[Transcribe] All candidate Gemini models are in ${isAllDaily ? 'daily ' : ''}cooldown from previous quota limits.`);
    const quotaErr: any = new Error(
      isAllDaily
        ? 'تم تجاوز حد الاستخدام المجاني اليومي لنماذج Gemini (Daily Quota Reached).'
        : `تم الوصول مؤقتاً إلى حد الطلبات في الدقيقة. يرجى الانتظار ${minRetryAfterSec || 15} ثانية ثم المحاولة مجدداً.`
    );
    quotaErr.status = 429;
    quotaErr.isQuotaError = true;
    quotaErr.isDailyQuota = isAllDaily;
    if (!isAllDaily) quotaErr.retryAfterSeconds = minRetryAfterSec || 15;
    lastError = quotaErr;
  }

  // Automatic resilience fallback to Groq Whisper if Gemini is exhausted and Groq key exists
  if (!response && groqKey && cleanApiKey(groqKey)) {
    try {
      console.log('[Transcribe] Gemini models exhausted or in cooldown. Auto-falling back to Groq Whisper...');
      const gKey = cleanApiKey(groqKey);
      const groq = new OpenAI({
        apiKey: gKey,
        baseURL: 'https://api.groq.com/openai/v1',
      });

      const tempAudioPath = path.join(os.tmpdir(), `groq_aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${optimizedAudio.fileExt}`);
      await fs.promises.writeFile(tempAudioPath, optimizedAudio.buffer);

      let transcription: any;
      const fallbackWhisperParams: any = {
        model: 'whisper-large-v3-turbo',
        response_format: 'verbose_json',
        temperature: 0,
      };
      if (sourceLangHint.whisperCode) {
        fallbackWhisperParams.language = sourceLangHint.whisperCode;
      }
      try {
        transcription = await groq.audio.transcriptions.create({
          ...fallbackWhisperParams,
          file: fs.createReadStream(tempAudioPath),
        });
      } catch (turboErr) {
        transcription = await groq.audio.transcriptions.create({
          ...fallbackWhisperParams,
          model: 'whisper-large-v3',
          file: fs.createReadStream(tempAudioPath),
        });
      }
      fs.promises.unlink(tempAudioPath).catch(() => {});

      const rawFallbackSegments = Array.isArray((transcription as any).segments)
        ? (transcription as any).segments
        : (transcription.text && transcription.text.trim()
            ? [{ start: 0, end: transcription.duration || 10, text: transcription.text }]
            : []);
      const sourceSegments = filterWhisperSegmentsForRealSpeech(rawFallbackSegments);

      if (sourceSegments.length > 0) {
        const fallbackSystemPrompt = `You are an expert uncensored polyglot cinema translator. Translate ALL spoken segments — including low, very low, whispered, and faint background voices — 100% verbatim into ${dialectLabel} (${dialectInstruction}). Put the translated text in ${dialectLabel} into the JSON key "arabicText". STRICT ZERO-HALLUCINATION RULE: Skip silence and instrumental/musical-only passages; NEVER invent, guess, or fabricate text for music-only segments, and NEVER output tags like [Music], [موسيقى], [Silence], [صمت], ♪, or [غير واضح] when no human speech exists (return {"segments": []}). Translate EACH spoken sentence ONCE ONLY in ONE clear sentence; NEVER output two alternative or paraphrased translations of the same sentence on two lines or across duplicate segments. ${uncensoredMode !== false ? rawProfanityDirective : ''} Follow timing rules: exact speech onset/offset, never lead or lag behind speech, max 2 lines per subtitle, independent timestamps for each sentence, and independent timelines for each speaker. Return JSON: { "segments": [{ "start": 0.0, "end": 0.0, "sourceText": "...", "arabicText": "... (single translation in ${dialectLabel})", "speakerId": "speaker_1", "speakerType": "male" }] }`;
        
        const groqParsed = await translateSegmentsWithGroq(groq, sourceSegments, fallbackSystemPrompt);
        if (groqParsed && groqParsed.segments) {
          groqParsed.segments = deduplicateServerSegments(groqParsed.segments);
          return groqParsed;
        }
      } else {
        return { detectedLanguage: transcription.language || (sourceLangHint.whisperCode || 'en'), segments: [] };
      }
    } catch (groqFallbackErr) {
      console.warn('[Transcribe] Auto-fallback to Groq also failed:', groqFallbackErr);
    }
  }

  if (!response) {
    let finalErrorMessage = lastError?.message || (quotaErrorDetails ? quotaErrorDetails : String(lastError));
    if (!finalErrorMessage || finalErrorMessage === 'null' || finalErrorMessage === 'undefined') {
      if (dailyQuotaCount > 0) {
        finalErrorMessage = 'تم استنفاد الحصة المجانية اليومية لنماذج الذكاء الاصطناعي (Daily Quota Reached).';
      } else if (rpmQuotaCount > 0) {
        finalErrorMessage = 'تم الوصول مؤقتاً إلى حد الطلبات في الدقيقة. يرجى الانتظار لحظات ثم إعادة المحاولة.';
      } else {
        finalErrorMessage = 'فشلت معالجة مقطع الصوت عبر نماذج الترجمة.';
      }
    }
    
    try {
      if (typeof finalErrorMessage === 'string' && finalErrorMessage.startsWith('{')) {
        const parsed = JSON.parse(finalErrorMessage);
        if (parsed.error?.message) finalErrorMessage = parsed.error.message;
      }
    } catch (e) { /* ignore parse error */ }

    const parsedFinalQuota = parseQuotaErrorInfo({ message: finalErrorMessage, status: lastError?.status, isQuotaError: lastError?.isQuotaError });
    const allModelsQuotaLimited = (dailyQuotaCount + rpmQuotaCount) >= modelsToTry.length;
    const isQuotaError = parsedFinalQuota.isQuota || allModelsQuotaLimited;
    const isDailyQuota = Boolean(
      lastError?.isDailyQuota ||
      parsedFinalQuota.isDaily ||
      (dailyQuotaCount > 0 && rpmQuotaCount === 0 && !anyAttempted) ||
      (dailyQuotaCount >= modelsToTry.length)
    );

    console.log('[Transcribe] Notice:', isQuotaError ? (isDailyQuota ? 'Daily quota limit reached (429)' : 'Temporary rate limit reached (429)') : 'Model temporarily unavailable');

    if (isQuotaError) {
      let quotaMessage: string;
      if (isDailyQuota) {
        quotaMessage = 'تم تجاوز حد الاستخدام المجاني اليومي لنماذج Gemini (Daily Quota Reached).';
        const retryMatch = finalErrorMessage.match(/retry in ([^.\s]+)/i);
        if (retryMatch) {
          quotaMessage += ` يُعاد تعيين الحصة بعد ${retryMatch[1]}.`;
        }
        quotaMessage += ' للمتابعة فوراً بحصة أعلى، يمكنك تفعيل مفتاح Gemini مرتبط بالفوترة من Settings > Secrets، أو إضافة مفتاح API خاص بك أو تفعيل محرك Groq المجاني من الإعدادات.';
      } else {
        const waitSec = minRetryAfterSec || (parsedFinalQuota.retryDelayMs ? Math.ceil(parsedFinalQuota.retryDelayMs / 1000) : 15);
        quotaMessage = `تم الوصول مؤقتاً إلى حد الطلبات في الدقيقة (429). يرجى الانتظار ${waitSec} ثانية ثم المحاولة مجدداً، أو إضافة مفتاح API خاص بك من الإعدادات.`;
      }
      const err: any = new Error(quotaMessage);
      err.status = 429;
      err.isQuotaError = true;
      err.isDailyQuota = isDailyQuota;
      if (!isDailyQuota) {
        err.retryAfterSeconds = minRetryAfterSec || 15;
      }
      throw err;
    }
    
    const finalErr: any = new Error(finalErrorMessage || 'فشلت كافة نماذج الترجمة في معالجة الصوت.');
    if (lastError?.isTimeout || lastError?.status === 504 || String(finalErrorMessage).includes('Timeout')) {
      finalErr.isTimeout = true;
      finalErr.status = 504;
    }
    throw finalErr;
  }

  const responseText = (response.text || '').trim();
  console.log(`[Transcribe] Model=${usedModel || 'unknown'} Raw response length: ${responseText.length}`);
  
  let parsedResult: any = null;

  const salvagePartialSegmentsJson = (raw: string): any | null => {
    const cleaned = raw.replace(/```json\n?|\n?```/g, '').trim();
    if (!cleaned) return null;
    // 1. Direct parse after removing trailing commas before ] or }
    const noTrailingCommas = cleaned.replace(/,\s*([}\]])/g, '$1');
    try {
      const parsed = JSON.parse(noTrailingCommas);
      if (Array.isArray(parsed)) return { detectedLanguage: 'auto', segments: parsed };
      if (parsed && Array.isArray(parsed.segments)) return parsed;
    } catch {}

    // 2. Extract JSON object bounds
    const objMatch = noTrailingCommas.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        const parsed = JSON.parse(objMatch[0]);
        if (parsed && Array.isArray(parsed.segments)) return parsed;
      } catch {}
    }

    // 3. Salvage complete segment objects from a truncated "segments": [ ... array
    const segArrIdx = cleaned.indexOf('"segments"');
    if (segArrIdx !== -1) {
      const arrStart = cleaned.indexOf('[', segArrIdx);
      if (arrStart !== -1) {
        const salvaged: any[] = [];
        let depth = 0;
        let inStr = false;
        let escaped = false;
        let objStart = -1;
        for (let i = arrStart + 1; i < cleaned.length; i++) {
          const ch = cleaned[i];
          if (inStr) {
            if (escaped) {
              escaped = false;
            } else if (ch === '\\') {
              escaped = true;
            } else if (ch === '"') {
              inStr = false;
            }
            continue;
          }
          if (ch === '"') {
            inStr = true;
          } else if (ch === '{') {
            if (depth === 0) objStart = i;
            depth++;
          } else if (ch === '}') {
            depth--;
            if (depth === 0 && objStart !== -1) {
              const candidate = cleaned.slice(objStart, i + 1).replace(/,\s*}/g, '}');
              try {
                const segObj = JSON.parse(candidate);
                if (segObj && (segObj.arabicText || segObj.sourceText)) {
                  salvaged.push(segObj);
                }
              } catch {}
              objStart = -1;
            }
          } else if (ch === ']' && depth === 0) {
            break;
          }
        }
        if (salvaged.length > 0) {
          const langMatch = cleaned.match(/"detectedLanguage"\s*:\s*"([^"]+)"/);
          return {
            detectedLanguage: langMatch?.[1] || 'auto',
            segments: salvaged,
          };
        }
      }
    }
    return null;
  };

  // Stage-1+2 path: dedicated transcription model (gemini-3.5-transcribe) returns plain verbatim speech text
  if (usedModel.includes('3.5-transcribe')) {
    if (!responseText) {
      parsedResult = { detectedLanguage: 'unknown', segments: [] };
    } else {
      parsedResult = await translatePlainTranscriptToJson(responseText, estimatedChunkDurationSec);
      if (!parsedResult) {
        throw new Error('تعذر تحويل النص المفرّغ إلى ترجمة عربية منظمة. يرجى المحاولة مرة أخرى.');
      }
    }
  } else {
    parsedResult = salvagePartialSegmentsJson(responseText || '{}');

    // If the model returned plain spoken transcript text instead of JSON, recover seamlessly via Stage-2 translation
    if (!parsedResult && responseText.length > 0) {
      const cleanedPlain = responseText.replace(/```[a-z]*\n?|\n?```/g, '').trim();
      if (cleanedPlain.length > 0) {
        console.warn('[Transcribe] Model returned plain text instead of JSON; running Stage-2 structured translation recovery...');
        parsedResult = await translatePlainTranscriptToJson(cleanedPlain, estimatedChunkDurationSec);
      }
    }

    if (!parsedResult) {
      console.error('[Transcribe] JSON parse error on response:', responseText);
      throw new Error('فشل تحليل نتيجة الذكاء الاصطناعي كبيانات JSON صالحة.');
    }
  }

  // AUTOMATIC HIGH-SENSITIVITY WHISPER RECOVERY PASS:
  // If Pass 1 returned 0 segments on a chunk that actually has audible audio energy,
  // run a dedicated vocal-band whisper boost + gemini-3.5-transcribe specialist ASR pass so soft speech & whispers are never skipped.
  const hasPass1Segments = parsedResult && Array.isArray(parsedResult.segments) && parsedResult.segments.length > 0;
  if (
    !hasPass1Segments &&
    estimatedChunkDurationSec >= 1.2 &&
    !usedModel.includes('3.5-transcribe') &&
    !isModelInCooldown('gemini-3.5-transcribe', apiKey) &&
    hasAudibleAudioEnergy(incomingBuffer)
  ) {
    const whisperController = new AbortController();
    let whisperTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      console.log('[WhisperRecovery] Pass 1 returned 0 segments on audible audio; running dedicated whisper-enhanced gemini-3.5-transcribe pass...');
      const enhanced = await createWhisperEnhancedWavBase64(incomingBuffer, mimeType);
      const whisperAudioB64 = enhanced?.base64 || effectiveAudioBase64;
      const whisperMime = enhanced?.mimeType || effectiveMimeType;

      const whisperCfg: any = {
        maxOutputTokens: 4096,
        abortSignal: whisperController.signal,
      };
      if (uncensoredMode !== false) {
        whisperCfg.safetySettings = [
          { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
          { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
        ];
      }

      const whisperTimeout = new Promise<never>((_, reject) => {
        whisperTimer = setTimeout(() => {
          whisperController.abort();
          reject(new Error('Whisper recovery timeout'));
        }, 15000);
      });
      const whisperRes: any = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { data: whisperAudioB64, mimeType: whisperMime } },
                {
                  text: 'Transcribe EVERY spoken word, soft whisper, murmur, quiet utterance, explicit profanity, swear word, or faint voice over music 100% verbatim in its original language without censoring or asterisks. Do not omit quiet or whispered speech. Return empty text only if there is zero human voice.',
                },
              ],
            },
          ],
          config: whisperCfg,
        }),
        whisperTimeout,
      ]);

      const recoveredTranscript = (whisperRes?.text || '').trim();
      if (recoveredTranscript && !isServerNonSpeechOrHallucination(recoveredTranscript, recoveredTranscript)) {
        console.log(`[WhisperRecovery] Rescued quiet/whispered speech (${recoveredTranscript.length} chars); translating...`);
        const recoveredJson = await translatePlainTranscriptToJson(recoveredTranscript, estimatedChunkDurationSec);
        if (recoveredJson && Array.isArray(recoveredJson.segments) && recoveredJson.segments.length > 0) {
          parsedResult = recoveredJson;
        }
      }
    } catch (whisperErr: any) {
      const qInfo = parseQuotaErrorInfo(whisperErr);
      if (qInfo.isQuota) {
        markModelCooldown('gemini-3.5-transcribe', qInfo.cooldownMs, apiKey, qInfo.isDaily);
        console.log(`[WhisperRecovery] Optional pass skipped (gemini-3.5-transcribe ${qInfo.isDaily ? 'daily quota' : 'rate limit'} reached; placed in cooldown).`);
      } else {
        console.log('[WhisperRecovery] Optional second pass skipped:', whisperErr?.message ? String(whisperErr.message).slice(0, 140) : 'unavailable');
      }
    } finally {
      if (whisperTimer !== undefined) clearTimeout(whisperTimer);
    }
  }

  const parseSec = (val: any): number => {
    if (typeof val === 'number') return val;
    if (typeof val === 'string') {
      if (val.includes(':')) {
        const parts = val.split(':').map(Number);
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      const num = parseFloat(val);
      return isNaN(num) ? 0 : num;
    }
    return 0;
  };

  if (parsedResult && Array.isArray(parsedResult.segments)) {
    const reqNonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const maxChunkDur = Math.max(1.0, estimatedChunkDurationSec || 60);
    parsedResult.segments = parsedResult.segments
      .map((s: any, idx: number) => {
        const srcText = String(s.sourceText || '').trim();
        const trText = String(s.arabicText || '').trim();
        if (!srcText && !trText) return null;
        if (isServerNonSpeechOrHallucination(srcText, trText)) return null;

        const rawType = String(s.speakerType || '').toLowerCase();
        let speakerType = 'male';
        if (rawType.includes('female') || rawType.includes('أنثى') || rawType.includes('woman') || rawType.includes('girl')) {
          speakerType = 'female';
        } else if (rawType.includes('child') || rawType.includes('طفل') || rawType.includes('kid') || rawType.includes('boy')) {
          speakerType = 'child';
        } else if (rawType.includes('elder') || rawType.includes('sheikh') || rawType.includes('شيخ') || rawType.includes('مسن') || rawType.includes('old')) {
          speakerType = 'elder';
        }

        const voiceName = s.recommendedVoice || (
          speakerType === 'female' ? 'Kore' :
          speakerType === 'child' ? 'Zephyr' :
          speakerType === 'elder' ? 'Charon' :
          'Fenrir'
        );

        const rawStart = Math.max(0, parseSec(s.start));
        if (rawStart >= maxChunkDur + 0.35) return null;
        const sStart = Number(Math.min(maxChunkDur - 0.15, rawStart).toFixed(2));
        const rawEnd = parseSec(s.end);
        const clampedEnd = rawEnd > sStart ? Math.min(maxChunkDur + 0.3, rawEnd) : Math.min(maxChunkDur + 0.3, sStart + 1.2);
        const sEnd = Number(Math.max(sStart + 0.3, clampedEnd).toFixed(2));
        const speakerId = s.speakerId || (s.speakerIndex ? `speaker_${s.speakerIndex}` : (speakerType === 'female' ? 'speaker_2' : 'speaker_1'));

        return {
          ...s,
          id: `seg-${reqNonce}-${idx}`,
          start: sStart,
          end: sEnd,
          sourceText: srcText || trText,
          arabicText: trText || srcText,
          confidence: typeof s.confidence === 'number' ? s.confidence : 0.98,
          speakerId,
          speakerType,
          speakerTone: s.speakerTone || (
            speakerType === 'elder' ? 'وقور وحكيم' :
            speakerType === 'child' ? 'عفوي ومرح' :
            speakerType === 'female' ? 'واضح ومعبر' :
            'طبيعي وحواري'
          ),
          voiceName,
        };
      })
      .filter(Boolean);

    parsedResult.segments.sort((a: any, b: any) => a.start - b.start);
    parsedResult.segments = deduplicateServerSegments(parsedResult.segments);

    const minGap = enforceGlobalStandardsInAI !== false ? 0.08 : 0.0;
    for (let i = 0; i < parsedResult.segments.length - 1; i++) {
      const current = parsedResult.segments[i];
      const next = parsedResult.segments[i + 1];
      const isSameSpeaker = (current.speakerId && next.speakerId && current.speakerId === next.speakerId) ||
                            (!current.speakerId && current.speakerType === next.speakerType);
      if (isSameSpeaker && current.end > next.start - minGap) {
        current.end = Math.max(current.start + 0.3, Number((next.start - minGap).toFixed(2)));
      }
    }
  }

  return parsedResult;
}

/**
 * Real-time Speech Transcription & Translation endpoint to Arabic
 * Receives raw audio/video base64 and returns exact verbatim
 * transcription and direct Arabic translation with timestamps.
 */
app.post('/api/transcribe', async (req, res) => {
  try {
    if (!req.body || !req.body.audioBase64) {
      return res.status(400).json({ error: 'Missing audioBase64 data in request body.' });
    }

    const data = await processAudioChunkForTranscription(req.body);
    return sendOptimizedJson(req, res, 200, {
      success: true,
      data,
    });
  } catch (error: any) {
    const isQuota = error.status === 429 || 
      error.isQuotaError || 
      error.message?.includes('429') || 
      error.message?.includes('Daily Quota') || 
      error.message?.includes('RESOURCE_EXHAUSTED') ||
      error.message?.includes('حد الاستخدام المجاني');
    const isTimeout = Boolean(
      error.isTimeout ||
      error.status === 504 ||
      error.name === 'AbortError' ||
      error.message?.includes('Timeout') ||
      error.message?.includes('انتهت مهلة')
    );

    if (isQuota) {
      console.log(`[Transcribe] Quota/rate limit reached (HTTP 429, daily=${Boolean(error.isDailyQuota)}): ${error.message || 'Quota exceeded'}`);
    } else if (isTimeout) {
      console.warn(`[Transcribe] Transient model timeout (HTTP 504): ${error.message || 'Model timed out'}`);
    } else {
      console.error('API Transcribe Error:', error);
    }

    const statusCode = isQuota ? 429 : isTimeout ? 504 : 500;
    return sendOptimizedJson(req, res, statusCode, {
      success: false,
      isQuotaError: isQuota,
      isDailyQuota: Boolean(error.isDailyQuota),
      isTimeout,
      retryAfterSeconds: error.retryAfterSeconds || undefined,
      error: isTimeout
        ? 'انتهت مهلة انتظار نموذج الذكاء الاصطناعي أثناء معالجة هذا المقطع — يرجى إعادة المحاولة.'
        : (error.message || 'Failed to process audio transcription and translation.'),
    });
  }
});

/**
 * Real-time Speech Transcription & Translation endpoint for Live Mode HTTP Streaming fallback
 */
app.post('/api/live-translate-chunk', async (req, res) => {
  try {
    const {
      chunkId,
      audioBase64,
      mimeType,
      sourceLanguage,
      customSourceLanguage,
      targetLanguage,
      customTargetLanguage,
      targetDialect,
      apiKey,
      deepseekKey,
      groqKey,
      preferredProvider,
      model,
      start,
      end,
      uncensoredMode,
      enforceGlobalStandardsInAI,
    } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ success: false, chunkId, error: 'Missing audio base64 payload' });
    }

    const data = await processAudioChunkForTranscription({
      audioBase64,
      mimeType: mimeType || 'audio/wav',
      sourceLanguage: sourceLanguage || 'auto',
      customSourceLanguage,
      targetLanguage: targetLanguage || 'ar',
      customTargetLanguage,
      targetDialect: targetDialect || 'msa',
      apiKey,
      deepseekKey,
      groqKey,
      preferredProvider: preferredProvider || 'gemini',
      model,
      uncensoredMode: uncensoredMode !== false,
      enforceGlobalStandardsInAI: enforceGlobalStandardsInAI !== false,
    });

    if (data && Array.isArray(data.segments) && typeof start === 'number' && start > 0) {
      data.segments = data.segments.map((seg: any) => ({
        ...seg,
        start: Number((seg.start + start).toFixed(2)),
        end: Number((seg.end + start).toFixed(2)),
      }));
    }

    return sendOptimizedJson(req, res, 200, {
      success: true,
      chunkId,
      range: { start: start || 0, end: end || 0 },
      data,
    });
  } catch (chunkErr: any) {
    console.warn('[API Live Translate] Chunk notice:', chunkErr?.message || chunkErr);
    return sendOptimizedJson(req, res, 500, {
      success: false,
      chunkId: req.body?.chunkId,
      error: chunkErr?.message || 'فشلت معالجة مقطع البث المباشر',
    });
  }
});

// Circuit breaker for Gemini TTS when daily quota is exhausted on free tier
let geminiTtsCooldownUntil = 0;

/**
 * Zero-cost, zero-credit-card Microsoft Edge Neural TTS Synthesizer
 * Uses Microsoft Edge's ReadAloud WebSocket API to generate natural Arabic speech.
 */
async function synthesizeWithEdgeTTS(params: {
  text: string;
  voiceName?: string;
  speakerType?: string;
  targetDialect?: string;
  targetLanguage?: string;
}): Promise<{ audioBase64: string; voiceUsed: string }> {
  const { text, voiceName, speakerType = 'male', targetDialect = 'msa', targetLanguage = 'ar' } = params;
  const langCode = (targetLanguage || 'ar').trim().toLowerCase();

  // Select optimal Microsoft Neural voice for ANY target language (Arabic default)
  let voice: string = voiceName || '';
  const isGeminiPlaceholder = !voice || voice === 'Fenrir' || voice === 'Kore' || voice === 'Zephyr' || voice === 'Charon' || voice === 'Puck' || voice === 'default';
  if (isGeminiPlaceholder) {
    if (langCode === 'ar' || !langCode) {
      const isFemaleOrChild = speakerType === 'female' || speakerType === 'child';
      if (targetDialect === 'egyptian') {
        voice = isFemaleOrChild ? 'ar-EG-SalmaNeural' : 'ar-EG-ShakirNeural';
      } else if (targetDialect === 'lebanese') {
        voice = isFemaleOrChild ? 'ar-LB-LaylaNeural' : 'ar-LB-RamiNeural';
      } else if (targetDialect === 'syrian' || targetDialect === 'levantine') {
        voice = isFemaleOrChild ? 'ar-SY-AmanyNeural' : 'ar-SY-LaithNeural';
      } else if (targetDialect === 'yemeni') {
        voice = isFemaleOrChild ? 'ar-YE-MaryamNeural' : 'ar-YE-SalehNeural';
      } else if (speakerType === 'female') {
        voice = 'ar-SA-ZariyahNeural';
      } else if (speakerType === 'child') {
        voice = 'ar-SY-AmanyNeural';
      } else {
        voice = 'ar-SA-HamedNeural';
      }
    } else {
      const langMeta = SERVER_LANGUAGES[langCode];
      if (langMeta) {
        voice = (speakerType === 'female' || speakerType === 'child') ? langMeta.edgeFemale : langMeta.edgeMale;
      } else {
        // Multilingual neural voice fallback for any custom/other language
        voice = (speakerType === 'female' || speakerType === 'child') ? 'en-US-AvaMultilingualNeural' : 'en-US-AndrewMultilingualNeural';
      }
    }
  }

  const cleanText = text.replace(/^[-–—]\s*/, '').trim();
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const readable = tts.toStream(cleanText);

  const chunks: Buffer[] = [];
  const audioBuffer = await new Promise<Buffer>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Edge-TTS request timeout'));
    }, 15000);

    readable.audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));
    readable.audioStream.on('end', () => {
      clearTimeout(timer);
      const res = Buffer.concat(chunks);
      if (res.length > 0) {
        resolve(res);
      } else {
        reject(new Error('Empty audio buffer from Edge-TTS'));
      }
    });
    readable.audioStream.on('error', (err: any) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  return {
    audioBase64: audioBuffer.toString('base64'),
    voiceUsed: voice,
  };
}

/**
 * Dedicated Microsoft Edge-TTS Endpoint (100% Free - Zero Credit Card)
 */
app.post('/api/edge-tts', async (req, res) => {
  try {
    const { text, voice, speakerType = 'male', targetDialect = 'msa', targetLanguage = 'ar' } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'Missing text to synthesize' });
    }

    const { audioBase64, voiceUsed } = await synthesizeWithEdgeTTS({
      text,
      voiceName: voice,
      speakerType,
      targetDialect,
      targetLanguage,
    });

    return res.json({
      success: true,
      audioBase64,
      mimeType: 'audio/mp3',
      speakerType,
      voiceName: voiceUsed,
      engine: 'edge-tts',
    });
  } catch (err: any) {
    console.error('Edge-TTS error:', err);
    return res.status(500).json({
      success: false,
      error: 'Edge-TTS synthesis error: ' + (err?.message || err),
    });
  }
});

/**
 * Text-to-Speech (TTS / AI Dubbing) endpoint
 * Converts translated text in ANY target language (Arabic default) into speech matching the speaker's persona:
 * Supports Gemini TTS with automatic zero-cost Edge-TTS fallback!
 */
app.post('/api/tts', async (req, res) => {
  try {
    const { 
      text, 
      voice, 
      speakerType = 'male', 
      speakerTone = '', 
      targetDialect = 'msa',
      targetLanguage = 'ar',
      customTargetLanguage,
      apiKey,
      model,
      ttsModel,
      engine = 'auto'
    } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'Missing text to synthesize.' });
    }

    // Direct Edge-TTS request
    if (engine === 'edge-tts') {
      const { audioBase64, voiceUsed } = await synthesizeWithEdgeTTS({
        text,
        voiceName: voice,
        speakerType,
        targetDialect,
        targetLanguage,
      });
      return res.json({
        success: true,
        audioBase64,
        mimeType: 'audio/mp3',
        speakerType,
        voiceName: voiceUsed,
        engine: 'edge-tts',
      });
    }

    const ai = getAIInstance(apiKey);
    const isCustomKey = !!(apiKey && apiKey.trim().length > 5);
    const chosenModel = normalizeModelName(model || ttsModel || '');
    const targetLangCfg = resolveTargetLanguageConfig(targetLanguage, customTargetLanguage, targetDialect);

    // Determine vocal language & accent instruction
    let dialectAccent = '';
    if (targetLangCfg.isArabic) {
      dialectAccent = ' Speaks with clear, prestigious Modern Standard Arabic diction and intonation.';
      if (targetDialect === 'egyptian') {
        dialectAccent = ' Speaks with an authentic native Egyptian colloquial accent, melodic Cairo intonation, and natural Egyptian conversational warmth.';
      } else if (targetDialect === 'saudi') {
        dialectAccent = ' Speaks with an authentic native Saudi Arabic accent, calm dignified cadence, and natural Riyadh/Saudi conversational intonation.';
      } else if (targetDialect === 'lebanese') {
        dialectAccent = ' Speaks with an authentic native Lebanese Arabic accent, warm melodic Beirut intonation, and natural conversational charm.';
      } else if (targetDialect === 'syrian') {
        dialectAccent = ' Speaks with an authentic native Syrian Damascene Arabic accent, expressive cinematic Arabic dubbing intonation, and warm cadence.';
      } else if (targetDialect === 'levantine') {
        dialectAccent = ' Speaks with a native Levantine (Syrian/Lebanese) accent, warm cinematic Arabic dubbing intonation, and gentle melodic cadence.';
      } else if (targetDialect === 'gulf') {
        dialectAccent = ' Speaks with an authentic Gulf (Saudi/Emirati) accent, calm dignified cadence, and natural Gulf Arabic intonation.';
      } else if (targetDialect === 'yemeni') {
        dialectAccent = ' Speaks with an authentic Yemeni Arabic accent, warm expressive cadence, and natural Yemeni intonation.';
      } else if (targetDialect === 'maghrebi') {
        dialectAccent = ' Speaks with a natural Maghrebi Arabic accent, clear enunciation, and authentic rhythmic phrasing.';
      }
    } else {
      dialectAccent = ` Speaks natively in fluent ${targetLangCfg.targetEnglishName} with authentic, natural cinema dubbing pronunciation and intonation.`;
    }

    // Determine target voice and persona style
    let targetVoice = voice;
    let stylePrompt = '';

    // Convert Arabic emotion descriptors into Gemini vocal burst tokens
    let processedText = text.trim();
    processedText = processedText.replace(/\((?:آه|تنهيدة)[^)]*\)/gi, '<sigh> آه');
    processedText = processedText.replace(/\((?:أنين|ألم|توجع)[^)]*\)/gi, '<groan>');
    processedText = processedText.replace(/\((?:شهقة|خوف|قلق|فزع)[^)]*\)/gi, '<gasp>');
    processedText = processedText.replace(/\((?:ضحكة|مرح|فرح)[^)]*\)/gi, '<laugh>');
    processedText = processedText.replace(/\((?:نَفَس|تنفس|اطمئنان)[^)]*\)/gi, '<breath>');

    const langAdj = targetLangCfg.isArabic ? 'Arabic' : targetLangCfg.targetEnglishName;

    if (speakerType === 'elder') {
      targetVoice = targetVoice || 'Charon';
      stylePrompt = `Venerable, deep, dignified, and solemn voice of an elderly wise ${langAdj} narrator.${dialectAccent} Rich chest resonance, deliberate thoughtful pacing, authentic emotional sighs <sigh>, and natural breath pauses <breath>. ${speakerTone ? `Embodying tone: ${speakerTone}` : ''}`;
    } else if (speakerType === 'child') {
      targetVoice = targetVoice || 'Zephyr';
      stylePrompt = `Authentic young ${langAdj} child (7-8 years old), innocent, sweet, animated, playful.${dialectAccent} Energetic youthful pitch, natural giggles <laugh>, spontaneous gasps <gasp>, and lively childhood cadence. ${speakerTone ? `Embodying tone: ${speakerTone}` : ''}`;
    } else if (speakerType === 'female') {
      targetVoice = targetVoice || 'Kore';
      stylePrompt = `Authentic adult ${langAdj} female voice, warm, feminine, emotionally expressive, articulate.${dialectAccent} Heartfelt sighs <sigh>, empathetic pauses, and captivating natural storytelling cadence. ${speakerTone ? `Embodying tone: ${speakerTone}` : ''}`;
    } else {
      // male
      targetVoice = targetVoice || 'Fenrir';
      stylePrompt = `Authentic adult ${langAdj} male voice, confident, masculine, grounded.${dialectAccent} Natural conversational pacing, heartfelt sighs <sigh>, and realistic human breathing pauses <breath>. ${speakerTone ? `Embodying tone: ${speakerTone}` : ''}`;
    }

    let base64Audio: string | undefined;
    let usedModel = chosenModel || 'gemini-3.8-flash-tts';
    let usedEngine = 'gemini';

    const serverKey = process.env.GEMINI_API_KEY;
    const isServerKeyConfigured = serverKey && serverKey !== 'MY_GEMINI_API_KEY' && serverKey.length > 10;
    const isGeminiTtsAvailable = isCustomKey || (isServerKeyConfigured && Date.now() > geminiTtsCooldownUntil);

    // Attempt Gemini TTS
    if (isGeminiTtsAvailable) {
      const generateSpeech = async (modelName: string) => {
        return await ai.models.generateContent({
          model: normalizeModelName(modelName),
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: processedText,
                  speechMetadata: {
                    style: stylePrompt,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: targetVoice },
              },
            },
          },
        });
      };

      const ttsModelsToTry: string[] = [];
      if (chosenModel && chosenModel !== 'default' && chosenModel !== 'custom') {
        ttsModelsToTry.push(chosenModel);
      }
      ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'].forEach((m) => {
        if (!ttsModelsToTry.includes(m)) {
          ttsModelsToTry.push(m);
        }
      });

      for (const mName of ttsModelsToTry) {
        try {
          const response = await generateSpeech(mName);
          const audio = response?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (audio) {
            base64Audio = audio;
            usedModel = mName;
            break;
          }
        } catch (err: any) {
          const isQuota = err?.status === 429 || 
            err?.message?.includes('429') || 
            err?.message?.includes('quota') || 
            err?.message?.includes('RESOURCE_EXHAUSTED');

          if (isQuota && !isCustomKey) {
            geminiTtsCooldownUntil = Date.now() + 60 * 60 * 1000;
          }
          console.warn(`TTS with ${mName} notice:`, err?.message || err);
        }
      }
    }

    // Seamless automatic zero-cost fallback to Microsoft Edge Neural TTS if Gemini is unavailable/quota limited
    if (!base64Audio) {
      try {
        console.log('[TTS] Gemini unavailable or quota reached. Auto-falling back to Microsoft Edge Neural TTS...');
        const { audioBase64: edgeAudio, voiceUsed } = await synthesizeWithEdgeTTS({
          text,
          voiceName: voice,
          speakerType,
          targetDialect,
          targetLanguage,
        });
        if (edgeAudio) {
          base64Audio = edgeAudio;
          usedEngine = 'edge-tts';
          targetVoice = voiceUsed;
        }
      } catch (edgeErr) {
        console.warn('[TTS] Edge-TTS fallback warning:', edgeErr);
      }
    }

    if (!base64Audio) {
      return res.json({
        success: false,
        audioBase64: null,
        error: 'تعذر توليد الصوت حالياً من محركات النطق المجانية.',
      });
    }

    const isMp3 = usedEngine === 'edge-tts' || base64Audio.startsWith('//OEx') || base64Audio.startsWith('SUQz');

    return res.json({
      success: true,
      audioBase64: base64Audio,
      mimeType: isMp3 ? 'audio/mp3' : 'audio/wav',
      speakerType,
      voiceName: targetVoice,
      engine: usedEngine,
      model: usedEngine === 'gemini' ? usedModel : 'Microsoft-Edge-Neural-TTS',
    });
  } catch (error: any) {
    return res.json({
      success: false,
      audioBase64: null,
      error: error?.message || 'Failed to generate TTS audio',
    });
  }
});

/**
 * SSRF-safe external media URL validator (blocks localhost, loopback, link-local, RFC1918 private IPs & non-HTTP schemes)
 */
function validateExternalMediaUrl(rawUrl: string): URL {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('الرابط غير صالح أو طويل جداً.');
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('صيغة الرابط غير صحيحة. يرجى إدخال رابط فيديو صالح يبدأ بـ https://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('يُسمح فقط بروابط HTTP أو HTTPS.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('169.254.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80:')
  ) {
    throw new Error('هذا الرابط غير مسموح به لأسباب أمنية.');
  }
  return parsed;
}

/**
 * Proxy media streams with HTTP Range support and SSRF validation to avoid browser CORS restrictions
 */
app.get('/api/media-proxy', async (req, res) => {
  try {
    const mediaUrl = String(req.query.url || '').trim();
    if (!mediaUrl) return res.status(400).json({ success: false, error: 'Missing url query param' });

    const validatedUrl = validateExternalMediaUrl(mediaUrl);
    const upstreamHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (compatible; TranslatARStudio/1.0)',
    };
    if (req.headers.range) {
      upstreamHeaders['Range'] = String(req.headers.range);
    }

    const response = await fetch(validatedUrl.toString(), {
      redirect: 'follow',
      headers: upstreamHeaders,
    });

    if (!response.ok && response.status !== 206) {
      return res.status(response.status).send('Upstream media unavailable');
    }

    res.status(response.status);
    const passthroughHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];
    for (const h of passthroughHeaders) {
      const val = response.headers.get(h);
      if (val) res.setHeader(h, val);
    }
    if (!response.headers.get('content-type')) {
      res.setHeader('Content-Type', 'application/octet-stream');
    }

    if (response.body) {
      const { Readable } = await import('stream');
      Readable.fromWeb(response.body as any).pipe(res);
      return;
    }

    const buffer = await response.arrayBuffer();
    return res.send(Buffer.from(buffer));
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Proxy error' });
  }
});

/**
 * Batch TTS endpoint: synthesizes multiple segments in parallel/batches
 */
app.post('/api/tts-batch', async (req, res) => {
  try {
    const { items, voice = 'Kore', apiKey, model, ttsModel } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Missing items array.' });
    }

    const ai = getAIInstance(apiKey);
    const chosenModel = normalizeModelName(model || ttsModel || 'gemini-3.8-flash-tts');
    const results: Array<{ id: string; audioBase64?: string; success: boolean }> = [];
    const isCustomKey = !!(apiKey && apiKey.trim().length > 5);
    const isGeminiAvailable = isCustomKey || Date.now() > geminiTtsCooldownUntil;

    for (const item of items) {
      if (!item.text) {
        results.push({ id: item.id, success: false });
        continue;
      }

      if (isGeminiAvailable) {
        try {
          const response = await ai.models.generateContent({
            model: chosenModel,
            contents: [
              {
                role: 'user',
                parts: [{ text: item.text.trim() }],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: voice },
                },
              },
            },
          });
          const audio = response?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          results.push({ id: item.id, audioBase64: audio, success: !!audio });
          continue;
        } catch (err: any) {
          const isQuota = err?.status === 429 || err?.message?.includes('429') || err?.message?.includes('quota');
          if (isQuota && !isCustomKey) {
            geminiTtsCooldownUntil = Date.now() + 60 * 60 * 1000;
          }
        }
      }

      results.push({ id: item.id, success: false });
    }

    return res.json({ success: true, results });
  } catch (error: any) {
    console.warn('API TTS-batch notice:', error?.message || error);
    return res.json({ success: false, results: [] });
  }
});

/**
 * Endpoint to validate any Gemini API key provided by the user
 */
app.post('/api/validate-key', async (req, res) => {
  try {
    const { apiKey } = req.body;
    const isDefault = apiKey === 'default';

    let keyToTest = '';
    if (isDefault) {
      keyToTest = cleanApiKey(process.env.GEMINI_API_KEY || '');
      if (!keyToTest || keyToTest === 'MY_GEMINI_API_KEY' || keyToTest.length < 10) {
        return res.json({
          success: false,
          isConfigured: false,
          message: 'المفتاح الافتراضي للخادم غير مهيأ حالياً في بيئة العمل. يرجى إضافة واستخدام مفتاحك الخاص من Google AI Studio.',
        });
      }
    } else {
      if (!apiKey || typeof apiKey !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'يرجى كتابة أو لصق رمز المفتاح.',
        });
      }
      keyToTest = cleanApiKey(apiKey);
    }

    if (!keyToTest || keyToTest.length < 6) {
      return res.status(400).json({
        success: false,
        cleanedKey: keyToTest,
        message: 'يرجى التأكد من نسخ ولصق مفتاح Google Gemini API كاملاً من Google AI Studio.',
      });
    }

    const isAqStyleKey = /^AQ\./i.test(keyToTest);
    const clientModes: Array<{ label: string; client: GoogleGenAI }> = [
      { label: 'gemini', client: new GoogleGenAI({ apiKey: keyToTest }) },
      ...(isAqStyleKey ? [{ label: 'vertex-express', client: new GoogleGenAI({ vertexai: true, apiKey: keyToTest }) }] : []),
    ];

    // Multi-model verification chain (active Gemini models + Vertex Express models for AQ. keys)
    const candidateModels = isAqStyleKey
      ? ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite']
      : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
    let verifiedModel = '';
    let lastError: any = null;

    outerLoop:
    for (const mode of clientModes) {
      for (const modelToTest of candidateModels) {
        try {
          console.log(`[ValidateKey:${mode.label}] Testing model: ${modelToTest}`);
          const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Connection timeout')), 10000));
          const response: any = await Promise.race([
            mode.client.models.generateContent({
              model: modelToTest,
              contents: 'Ping',
            }),
            timeoutPromise,
          ]);
          if (response) {
            verifiedModel = modelToTest;
            if (mode.label === 'vertex-express') {
              serverVertexKeySet.add(getServerKeyTag(keyToTest));
            } else {
              serverVertexKeySet.delete(getServerKeyTag(keyToTest));
            }
            console.log(`[ValidateKey:${mode.label}] Verified successfully with: ${verifiedModel}`);
            break outerLoop;
          }
        } catch (err: any) {
          lastError = err;
          const msg = err?.message || String(err);

          // If quota limit reached (429), the API key itself is authenticated and 100% valid!
          if (msg.includes('429') || msg.includes('quota') || msg.includes('RESOURCE_EXHAUSTED')) {
            return res.json({
              success: true,
              isQuotaLimited: true,
              cleanedKey: keyToTest,
              message: 'المفتاح موثق في Google AI Studio، لكنه وصل للحد المجاني المؤقت (429) الآن. يمكنك الانتظار دقيقة أو إنشاء مفتاح جديد بمشروع آخر.',
              verifiedModel: modelToTest,
            });
          }

          // If AQ. key failed auth on standard Gemini endpoint, try Vertex Express before rejecting
          const hasNextMode = mode.label === 'gemini' && clientModes.length > 1;
          if (msg.includes('API_KEY_INVALID') || msg.includes('key not valid') || msg.includes('not a valid API key') || msg.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED')) {
            if (hasNextMode) {
              break;
            }
            return res.json({
              success: false,
              cleanedKey: keyToTest,
              message: 'مفتاح API غير صحيح أو تم حذفه. افتح Google AI Studio وأنشئ مفتاحاً جديداً ثم الصقه هنا.',
              error: msg,
            });
          }

          // If permission error, break inner model loop (still allows Vertex Express fallback if AQ.)
          if (msg.includes('PERMISSION_DENIED') || msg.includes('403') || msg.includes('insufficient authentication scopes')) {
            break;
          }
        }
      }
    }

    if (verifiedModel) {
      return res.json({
        success: true,
        cleanedKey: keyToTest,
        message: `تم التحقق بنجاح! المفتاح صالح ومفعل وجاهز للترجمة الفورية (تم اختباره عبر ${verifiedModel}).`,
        verifiedModel,
      });
    }

    const finalErrMsg = lastError?.message || String(lastError);
    let userMsg = 'تعذر الاتصال بخوادم Google AI Studio عبر هذا المفتاح.';
    if (finalErrMsg.includes('PERMISSION_DENIED') || finalErrMsg.includes('403') || finalErrMsg.includes('insufficient authentication scopes')) {
      userMsg = 'هذا المفتاح مقيّد الصلاحيات أو لم تُفعّل له واجهة Gemini API. أنشئ مفتاحاً جديداً عبر خيار "Create API key in new project" في Google AI Studio.';
    } else if (finalErrMsg.toLowerCase().includes('location') || finalErrMsg.toLowerCase().includes('region')) {
      userMsg = 'خدمة Gemini API غير متاحة حالياً من المنطقة الجغرافية الحالية لهذا المفتاح أو الخادم.';
    } else if (finalErrMsg.toLowerCase().includes('timeout')) {
      userMsg = 'انتهت مهلة الاتصال بخادم Google أثناء التحقق. تأكد من اتصالك بالإنترنت وحاول مرة أخرى.';
    }

    return res.json({
      success: false,
      cleanedKey: keyToTest,
      error: finalErrMsg,
      message: userMsg,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || String(err),
      message: 'حدث خطأ تقني غير متوقع أثناء فحص صلاحية المفتاح.',
    });
  }
});

/**
 * Check if Gemini API key is configured and working
 */
app.get('/api/check-api', async (req, res) => {
  const customKey = req.query.key as string | undefined;
  const cleanedCustom = cleanApiKey(customKey);
  const apiKey = (cleanedCustom && cleanedCustom.length > 5) ? cleanedCustom : cleanApiKey(process.env.GEMINI_API_KEY || '');
  const isKeyConfigured = !!(apiKey && apiKey !== 'MY_GEMINI_API_KEY' && apiKey.length > 10);
  
  if (!isKeyConfigured) {
    return res.json({ 
      success: false, 
      configured: false, 
      message: 'لم يتم العثور على مفتاح Gemini API مهيأ في النظام.' 
    });
  }

  try {
    const aiInstance = getAIInstance(apiKey);
    let tested = false;
    for (const m of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
      try {
        await aiInstance.models.generateContent({
          model: m,
          contents: 'hi',
        });
        tested = true;
        break;
      } catch (err: any) {
        const msg = err?.message || '';
        if (msg.includes('429') || msg.includes('quota')) {
          tested = true;
          break;
        }
      }
    }

    return res.json({ 
      success: tested, 
      configured: true, 
      message: tested ? 'مفتاح Gemini متصل بنجاح.' : 'المفتاح لم يستجب.' 
    });
  } catch (err: any) {
    return res.json({ 
      success: false, 
      configured: true, 
      error: err.message,
      message: 'المفتاح غير صالح أو انتهت صلاحيته.' 
    });
  }
});

// ============================================================================
// Network Speed Test Endpoints (Ping, Download, Upload) — Capped & Memory-Safe
// ============================================================================
const SPEEDTEST_MAX_BYTES = 4 * 1024 * 1024; // 4 MB hard cap
const SPEEDTEST_MIN_BYTES = 64 * 1024;       // 64 KB min
// Pre-allocated incompressible random buffer reused across download tests (zero per-request allocation)
const SPEEDTEST_PAYLOAD_BUFFER = crypto.randomBytes(SPEEDTEST_MAX_BYTES);

app.get('/api/speedtest/ping', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.status(200).json({ ok: true, serverTime: Date.now() });
});

app.get('/api/speedtest/download', (req, res) => {
  const rawBytes = Number(req.query.bytes);
  const requestedBytes = Number.isFinite(rawBytes)
    ? Math.max(SPEEDTEST_MIN_BYTES, Math.min(SPEEDTEST_MAX_BYTES, Math.floor(rawBytes)))
    : 1024 * 1024;

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', String(requestedBytes));
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).end(SPEEDTEST_PAYLOAD_BUFFER.subarray(0, requestedBytes));
});

app.post(
  '/api/speedtest/upload',
  express.raw({ type: 'application/octet-stream', limit: '4mb' }),
  (req, res) => {
    const receivedBytes = Buffer.isBuffer(req.body) ? req.body.length : 0;
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.status(200).json({
      ok: true,
      receivedBytes,
      serverTime: Date.now(),
    });
  }
);

// ============================================================================
// Disk-Backed Streaming Audio Sessions for Long Videos (Up to 4 Hours / Multi-GB)
// Extracts 16kHz mono PCM WAV once to disk using the EXACT same whisper-preserving
// FFmpeg filter, then slices arbitrary time ranges in O(1) (<2ms) with 0MB RAM bloat.
// ============================================================================
const AUDIO_SESSION_ROOT = path.resolve(os.tmpdir(), 'translatar_audio_sessions');
const AUDIO_SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours inactivity TTL
const AUDIO_SESSION_MAX_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB cap
const AUDIO_SESSION_MAX_DURATION_SEC = 14460; // 4 hours + 1 minute safety margin
const AUDIO_SESSION_MAX_CONCURRENT = 8; // Prevent unbounded temporary disk consumption
const AUDIO_SESSION_ID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

interface DiskAudioSession {
  id: string;
  dirPath: string;
  inputPath: string;
  wavPath: string;
  uploadedBytes: number;
  totalWrittenBytes: number;
  status: 'uploading' | 'processing' | 'analyzing' | 'ready' | 'error';
  progressPercent: number;
  processedSec: number;
  probedInputDuration: number;
  stageLabel: string;
  detail: string;
  errorMessage?: string;
  ffmpegProcess?: ChildProcess | null;
  finalized: boolean;
  duration: number;
  sampleRate: number;
  dataOffset: number;
  dataBytes: number;
  analysis?: any;
  lastAccessAt: number;
}

const diskAudioSessions = new Map<string, DiskAudioSession>();

function formatSessionClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getValidatedAudioSession(sessionId: string): DiskAudioSession | null {
  if (!sessionId || !AUDIO_SESSION_ID_RE.test(sessionId)) return null;
  const session = diskAudioSessions.get(sessionId);
  if (!session) return null;
  const resolvedDir = path.resolve(session.dirPath);
  if (!resolvedDir.startsWith(AUDIO_SESSION_ROOT + path.sep)) return null;
  session.lastAccessAt = Date.now();
  return session;
}

async function cleanupAudioSession(sessionId: string) {
  const session = diskAudioSessions.get(sessionId);
  if (!session) return;
  diskAudioSessions.delete(sessionId);
  if (session.ffmpegProcess && !session.ffmpegProcess.killed) {
    try {
      session.ffmpegProcess.kill('SIGKILL');
    } catch {}
    session.ffmpegProcess = null;
  }
  const resolvedDir = path.resolve(session.dirPath);
  if (resolvedDir.startsWith(AUDIO_SESSION_ROOT + path.sep)) {
    await fs.promises.rm(resolvedDir, { recursive: true, force: true }).catch(() => {});
  }
}

// Periodic cleanup of expired disk audio sessions
setInterval(() => {
  const now = Date.now();
  for (const [id, sess] of diskAudioSessions.entries()) {
    if (now - sess.lastAccessAt > AUDIO_SESSION_TTL_MS) {
      void cleanupAudioSession(id);
    }
  }
}, 15 * 60 * 1000).unref();

async function locateWavDataChunk(wavPath: string): Promise<{ dataOffset: number; dataBytes: number }> {
  const fh = await fs.promises.open(wavPath, 'r');
  try {
    const stat = await fh.stat();
    const headerScanLen = Math.min(stat.size, 8192);
    const headerBuf = Buffer.alloc(headerScanLen);
    await fh.read(headerBuf, 0, headerScanLen, 0);

    // Scan RIFF chunks starting at byte 12 for exact 'data' chunk offset
    let pos = 12;
    while (pos + 8 <= headerScanLen) {
      const chunkId = headerBuf.toString('ascii', pos, pos + 4);
      const chunkSize = headerBuf.readUInt32LE(pos + 4);
      if (chunkId === 'data') {
        const dataOffset = pos + 8;
        const maxAvailable = Math.max(0, stat.size - dataOffset);
        const dataBytes = chunkSize > 0 && chunkSize <= maxAvailable ? chunkSize : maxAvailable;
        return { dataOffset, dataBytes };
      }
      pos += 8 + chunkSize + (chunkSize % 2);
    }
    return { dataOffset: 44, dataBytes: Math.max(0, stat.size - 44) };
  } finally {
    await fh.close();
  }
}

function buildPcm16MonoWavBuffer(pcmBuffer: Buffer, sampleRate: number = 16000): Buffer {
  const wavBuf = Buffer.alloc(44 + pcmBuffer.length);
  wavBuf.write('RIFF', 0, 'ascii');
  wavBuf.writeUInt32LE(36 + pcmBuffer.length, 4);
  wavBuf.write('WAVE', 8, 'ascii');
  wavBuf.write('fmt ', 12, 'ascii');
  wavBuf.writeUInt32LE(16, 16);
  wavBuf.writeUInt16LE(1, 20); // PCM
  wavBuf.writeUInt16LE(1, 22); // Mono
  wavBuf.writeUInt32LE(sampleRate, 24);
  wavBuf.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  wavBuf.writeUInt16LE(2, 32); // BlockAlign
  wavBuf.writeUInt16LE(16, 34); // BitsPerSample
  wavBuf.write('data', 36, 'ascii');
  wavBuf.writeUInt32LE(pcmBuffer.length, 40);
  pcmBuffer.copy(wavBuf, 44);
  return wavBuf;
}

function detectSpeechInPcm16Buffer(pcmBuffer: Buffer): boolean {
  const numSamples = Math.floor(pcmBuffer.length / 2);
  if (numSamples < 160) return false;
  let maxPeak = 0;
  let sumSq = 0;
  for (let i = 0; i < numSamples; i++) {
    const sample = pcmBuffer.readInt16LE(i * 2) / 32768;
    const absVal = sample < 0 ? -sample : sample;
    if (absVal > maxPeak) maxPeak = absVal;
    sumSq += sample * sample;
  }
  const rms = Math.sqrt(sumSq / numSamples);
  // Identical dead-silence threshold (< -72 dBFS) as client detectSpeechOrWhisperInSlice
  return !(maxPeak < 0.00025 && rms < 0.00008);
}

async function readWavSliceFromSession(
  session: DiskAudioSession,
  startSec: number,
  endSec: number
): Promise<{ wavBuffer: Buffer; hasSpeech: boolean; clampedStart: number; clampedEnd: number }> {
  const sr = session.sampleRate || 16000;
  const bytesPerSec = sr * 2;
  const maxDur = session.duration > 0 ? session.duration : session.dataBytes / bytesPerSec;
  const clampedStart = Math.max(0, Math.min(maxDur, startSec));
  const clampedEnd = Math.max(clampedStart, Math.min(maxDur, Math.min(clampedStart + 120, endSec)));

  const startByte = Math.min(session.dataBytes, Math.floor(clampedStart * sr) * 2);
  const endByte = Math.min(session.dataBytes, Math.floor(clampedEnd * sr) * 2);
  const byteLen = Math.max(0, endByte - startByte);

  if (byteLen < 320) {
    return { wavBuffer: Buffer.alloc(0), hasSpeech: false, clampedStart, clampedEnd };
  }

  const pcmBuf = Buffer.alloc(byteLen);
  const fh = await fs.promises.open(session.wavPath, 'r');
  try {
    const { bytesRead } = await fh.read(pcmBuf, 0, byteLen, session.dataOffset + startByte);
    const actualPcm = bytesRead < byteLen ? pcmBuf.subarray(0, bytesRead - (bytesRead % 2)) : pcmBuf;
    const hasSpeech = detectSpeechInPcm16Buffer(actualPcm);
    if (!hasSpeech) {
      return { wavBuffer: Buffer.alloc(0), hasSpeech: false, clampedStart, clampedEnd };
    }
    return {
      wavBuffer: buildPcm16MonoWavBuffer(actualPcm, sr),
      hasSpeech: true,
      clampedStart,
      clampedEnd,
    };
  } finally {
    await fh.close();
  }
}

app.post('/api/audio-session/init', async (_req, res) => {
  try {
    // Reclaim expired sessions first, then enforce concurrency cap
    const now = Date.now();
    for (const [id, sess] of diskAudioSessions.entries()) {
      if (now - sess.lastAccessAt > AUDIO_SESSION_TTL_MS) {
        await cleanupAudioSession(id);
      }
    }
    if (diskAudioSessions.size >= AUDIO_SESSION_MAX_CONCURRENT) {
      // Evict the oldest inactive session to keep disk usage bounded
      let oldestId: string | null = null;
      let oldestAccess = Infinity;
      for (const [id, sess] of diskAudioSessions.entries()) {
        if (sess.lastAccessAt < oldestAccess) {
          oldestAccess = sess.lastAccessAt;
          oldestId = id;
        }
      }
      if (oldestId) {
        await cleanupAudioSession(oldestId);
      }
    }

    await fs.promises.mkdir(AUDIO_SESSION_ROOT, { recursive: true });
    const sessionId = crypto.randomUUID();
    const dirPath = path.resolve(AUDIO_SESSION_ROOT, sessionId);
    if (!dirPath.startsWith(AUDIO_SESSION_ROOT + path.sep)) {
      return res.status(400).json({ success: false, error: 'Invalid session path.' });
    }
    await fs.promises.mkdir(dirPath, { recursive: true });
    const inputPath = path.join(dirPath, 'input.media');
    const wavPath = path.join(dirPath, 'audio.wav');
    await fs.promises.writeFile(inputPath, Buffer.alloc(0));

    diskAudioSessions.set(sessionId, {
      id: sessionId,
      dirPath,
      inputPath,
      wavPath,
      uploadedBytes: 0,
      totalWrittenBytes: 0,
      status: 'uploading',
      progressPercent: 0,
      processedSec: 0,
      probedInputDuration: 0,
      stageLabel: 'جاري استقبال ملف الوسائط...',
      detail: 'نقل آمن متعدد القنوات إلى الخادم...',
      ffmpegProcess: null,
      finalized: false,
      duration: 0,
      sampleRate: 16000,
      dataOffset: 44,
      dataBytes: 0,
      lastAccessAt: Date.now(),
    });

    return res.status(200).json({ success: true, sessionId });
  } catch (err: any) {
    console.error('[AudioSession] Init error:', err);
    return res.status(500).json({ success: false, error: 'فشل تهيئة جلسة استخراج الصوت.' });
  }
});

async function analyzeDiskWavDeep(
  wavPath: string,
  dataOffset: number,
  dataBytes: number,
  sampleRate: number,
  durationSec: number
) {
  const sr = sampleRate || 16000;
  const totalSamples = Math.floor(dataBytes / 2);
  const safeDuration = durationSec > 0 ? durationSec : totalSamples / sr;
  const FRAME_SEC = 0.5;
  const samplesPerFrame = Math.max(1, Math.floor(sr * FRAME_SEC));
  const bytesPerFrame = samplesPerFrame * 2;
  const framesPerRead = 256; // 256 * 16,000B = ~4.1 MB streaming buffer (constant RAM even for 4h videos)
  const readBuf = Buffer.alloc(framesPerRead * bytesPerFrame);

  interface MicroFrame {
    start: number;
    end: number;
    rms: number;
    peak: number;
    zcr: number;
    kind: 'speech' | 'whisper' | 'silence';
  }

  const frames: MicroFrame[] = [];
  let globalPeak = 0;
  let globalRmsSum = 0;
  let activeSpeechSec = 0;
  let whisperSec = 0;
  let silentSec = 0;

  const fh = await fs.promises.open(wavPath, 'r');
  try {
    let processedBytes = 0;
    let frameIndex = 0;

    while (processedBytes < dataBytes) {
      const toRead = Math.min(readBuf.length, dataBytes - processedBytes);
      const { bytesRead } = await fh.read(readBuf, 0, toRead, dataOffset + processedBytes);
      if (bytesRead <= 1) break;

      let localOff = 0;
      while (localOff + 2 <= bytesRead) {
        const frameByteLen = Math.min(bytesPerFrame, bytesRead - localOff);
        const frameSamples = Math.floor(frameByteLen / 2);
        if (frameSamples < 16) break;

        let sumSq = 0;
        let peak = 0;
        let zeroCrossings = 0;
        let prevSign = 0;
        let evalCount = 0;

        // Stride-2 sampling evaluates 4,000 samples per 0.5s frame (~150ms for a full 4-hour movie)
        for (let s = 0; s < frameSamples; s += 2) {
          const val = readBuf.readInt16LE(localOff + s * 2) / 32768;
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
        const fStart = frameIndex * FRAME_SEC;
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

        frames.push({ start: fStart, end: fEnd, rms, peak, zcr, kind });
        frameIndex++;
        localOff += frameByteLen;
      }

      processedBytes += bytesRead;
    }
  } finally {
    await fh.close();
  }

  // Downsample into 96 high-resolution acoustic waveform bins covering full video timeline
  const BIN_COUNT = 96;
  const binDur = safeDuration > 0 ? safeDuration / BIN_COUNT : 1;
  const waveformBins: Array<{
    timeStart: number;
    timeEnd: number;
    rms: number;
    peak: number;
    zcr: number;
    kind: 'speech' | 'whisper' | 'silence';
  }> = [];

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

    const avgRms = count > 0 ? rmsSum / count : 0;
    const avgZcr = count > 0 ? zcrSum / count : 0;
    const binKind: 'speech' | 'whisper' | 'silence' =
      speechCount > 0 ? 'speech' : whisperCount > 0 ? 'whisper' : 'silence';

    waveformBins.push({
      timeStart: Number(tStart.toFixed(2)),
      timeEnd: Number(tEnd.toFixed(2)),
      rms: Number(Math.min(1, avgRms).toFixed(4)),
      peak: Number(Math.min(1, peakMax).toFixed(4)),
      zcr: Number(avgZcr.toFixed(4)),
      kind: binKind,
    });
  }

  // Build merged contiguous speech/whisper intervals (bridge short natural pauses <= 1.5s)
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

  // Extract natural quiet pause boundaries for VAD-smart chunk splitting (preventing mid-sentence cuts)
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

  // Thin out silence boundaries slightly if huge (> 1200 points) while keeping uniform timeline coverage
  let compactBoundaries = silenceBoundaries;
  if (silenceBoundaries.length > 1200) {
    const stride = Math.ceil(silenceBoundaries.length / 1200);
    compactBoundaries = silenceBoundaries.filter((_, idx) => idx % stride === 0);
  }

  // Estimate 45s active vs silent chunks across full duration
  const CHUNK_STEP = 43;
  const totalEstChunks = Math.max(1, Math.ceil(safeDuration / CHUNK_STEP));
  let estimatedActiveChunks = 0;
  let estimatedSkippedChunks = 0;
  for (let c = 0; c < totalEstChunks; c++) {
    const cStart = c * CHUNK_STEP;
    const cEnd = Math.min(safeDuration, cStart + 45);
    const hasActivity = speechIntervals.some((iv) => iv.start < cEnd && iv.end > cStart);
    if (hasActivity) estimatedActiveChunks++;
    else estimatedSkippedChunks++;
  }

  const avgRmsAll = frames.length > 0 ? globalRmsSum / frames.length : 0;
  const peakDb = globalPeak > 1e-6 ? Number((20 * Math.log10(globalPeak)).toFixed(1)) : -96;
  const avgDb = avgRmsAll > 1e-6 ? Number((20 * Math.log10(avgRmsAll)).toFixed(1)) : -96;
  const totalSpoken = activeSpeechSec + whisperSec;

  return {
    duration: Number(safeDuration.toFixed(2)),
    sampleRate: sr,
    source: 'server-ffmpeg' as const,
    waveformBins,
    speechIntervals: speechIntervals.slice(0, 2000),
    silenceBoundaries: compactBoundaries,
    activeSpeechSec: Math.round(activeSpeechSec),
    whisperSec: Math.round(whisperSec),
    silentSec: Math.round(silentSec),
    speechRatio: safeDuration > 0 ? Number(Math.min(1, totalSpoken / safeDuration).toFixed(3)) : 0,
    peakDb,
    avgDb,
    estimatedActiveChunks,
    estimatedSkippedChunks,
    analyzedAt: Date.now(),
  };
}

app.post(
  '/api/audio-session/:sessionId/chunk',
  express.raw({ type: 'application/octet-stream', limit: '20mb' }),
  async (req, res) => {
    try {
      const session = getValidatedAudioSession(req.params.sessionId);
      if (!session || session.finalized || session.status !== 'uploading') {
        return res.status(404).json({ success: false, error: 'جلسة الصوت غير موجودة أو مكتملة مسبقاً.' });
      }
      const chunkBuf = req.body as Buffer;
      if (!Buffer.isBuffer(chunkBuf) || chunkBuf.length === 0) {
        return res.status(400).json({ success: false, error: 'Empty chunk payload.' });
      }
      if (session.totalWrittenBytes + chunkBuf.length > AUDIO_SESSION_MAX_UPLOAD_BYTES) {
        return res.status(413).json({ success: false, error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (10 جيجابايت).' });
      }

      const offsetHeader = req.header('x-chunk-offset');
      if (offsetHeader !== undefined && offsetHeader !== '') {
        if (!/^\d+$/.test(offsetHeader)) {
          return res.status(400).json({ success: false, error: 'Invalid chunk offset header.' });
        }
        const byteOffset = Number(offsetHeader);
        if (
          !Number.isSafeInteger(byteOffset) ||
          byteOffset < 0 ||
          byteOffset + chunkBuf.length > AUDIO_SESSION_MAX_UPLOAD_BYTES
        ) {
          return res.status(413).json({ success: false, error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (10 جيجابايت).' });
        }
        const fh = await fs.promises.open(session.inputPath, 'r+');
        try {
          await fh.write(chunkBuf, 0, chunkBuf.length, byteOffset);
        } finally {
          await fh.close();
        }
        session.totalWrittenBytes += chunkBuf.length;
        session.uploadedBytes = Math.max(session.uploadedBytes, byteOffset + chunkBuf.length);
      } else {
        await fs.promises.appendFile(session.inputPath, chunkBuf);
        session.totalWrittenBytes += chunkBuf.length;
        session.uploadedBytes += chunkBuf.length;
      }

      return res.status(200).json({ success: true, uploadedBytes: session.uploadedBytes });
    } catch (err: any) {
      console.error('[AudioSession] Chunk upload error:', err);
      return res.status(500).json({ success: false, error: 'فشل رفع جزء من الفيديو.' });
    }
  }
);

async function probeMediaDurationFast(filePath: string, timeoutMs: number = 8000): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/ffprobe',
      [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { timeout: timeoutMs, maxBuffer: 1024 * 1024 }
    );
    const val = parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

function parseFfmpegClockToSec(clockStr: string): number {
  const m = /^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(clockStr.trim());
  if (!m) return 0;
  const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + parseFloat(m[3]);
  return Number.isFinite(sec) && sec >= 0 ? sec : 0;
}

async function runSessionFinalizeInBackground(session: DiskAudioSession) {
  const isSessionAlive = () => diskAudioSessions.get(session.id) === session;

  try {
    session.status = 'processing';
    session.progressPercent = 4;
    session.processedSec = 0;
    session.stageLabel = 'قراءة خصائص ملف الصوت/الفيديو...';
    session.detail = 'فحص المدة الإجمالية وتهيئة محرك FFmpeg متعدد الأنوية...';
    session.lastAccessAt = Date.now();

    // Fast non-blocking duration probe so we can report accurate % progress even for 3–4 hour audio/video files
    const probedRaw = await probeMediaDurationFast(session.inputPath, 8000);
    if (!isSessionAlive()) return;
    session.probedInputDuration = probedRaw > 0 ? Math.min(AUDIO_SESSION_MAX_DURATION_SEC, probedRaw) : 0;
    session.progressPercent = 6;
    session.stageLabel = 'استخراج ومعالجة مسار الصوت (16kHz PCM)...';
    session.detail =
      session.probedInputDuration > 0
        ? `جاري فك ومعالجة مسار الصوت (${formatSessionClock(0)} / ${formatSessionClock(session.probedInputDuration)})...`
        : 'جاري فك ومعالجة مسار الصوت عبر FFmpeg متعدد الأنوية...';

    // Run FFmpeg asynchronously with -progress pipe:1 using the EXACT same whisper-preserving audio filter
    await new Promise<void>((resolve, reject) => {
      if (!isSessionAlive()) {
        reject(new Error('Session cancelled'));
        return;
      }

      const ffmpegArgs = [
        '-y',
        '-threads', '0',
        '-i', session.inputPath,
        '-vn',
        '-sn',
        '-dn',
        '-t', String(AUDIO_SESSION_MAX_DURATION_SEC),
        '-af', 'highpass=f=70,dynaudnorm=f=150:g=9:p=0.90:m=12.0:t=0.0005:c=1:b=1',
        '-ac', '1',
        '-ar', '16000',
        '-c:a', 'pcm_s16le',
        '-f', 'wav',
        '-progress', 'pipe:1',
        '-nostats',
        session.wavPath,
      ];

      const child = spawn('/usr/bin/ffmpeg', ffmpegArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
      session.ffmpegProcess = child;

      let settled = false;
      let stdoutRemainder = '';
      let stderrTail = '';

      // 15-minute hard safety ceiling so a malformed file can never leak a stuck FFmpeg process
      const safetyTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            child.kill('SIGKILL');
          } catch {}
          reject(new Error('تجاوزت عملية فك تشفير الصوت الحد الزمني المسموح به.'));
        }
      }, 15 * 60 * 1000);

      const finishOk = () => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        session.ffmpegProcess = null;
        resolve();
      };

      const finishErr = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        session.ffmpegProcess = null;
        reject(err);
      };

      const updateProcessedSeconds = (sec: number) => {
        if (!isSessionAlive() || !Number.isFinite(sec) || sec < 0) return;
        const clampedSec = Math.min(AUDIO_SESSION_MAX_DURATION_SEC, sec);
        if (clampedSec > session.processedSec) {
          session.processedSec = clampedSec;
        }
        session.lastAccessAt = Date.now();
        if (session.probedInputDuration > 0) {
          const ratio = Math.min(1, session.processedSec / session.probedInputDuration);
          session.progressPercent = Math.min(88, Math.max(6, Math.round(6 + ratio * 82)));
          session.stageLabel = `استخراج ومعالجة مسار الصوت (${Math.round(ratio * 100)}%)`;
          session.detail = `معالجة ${formatSessionClock(session.processedSec)} / ${formatSessionClock(session.probedInputDuration)} عبر FFmpeg (16kHz PCM)...`;
        } else {
          // Asymptotic smooth curve when container has no duration header
          const estPct = Math.min(84, Math.max(8, Math.round(8 + (1 - Math.exp(-session.processedSec / 3600)) * 76)));
          session.progressPercent = estPct;
          session.stageLabel = 'استخراج ومعالجة مسار الصوت عبر FFmpeg...';
          session.detail = `تمت معالجة ${formatSessionClock(session.processedSec)} من مسار الصوت (16kHz PCM)...`;
        }
      };

      child.stdout.on('data', (chunk: Buffer) => {
        stdoutRemainder += chunk.toString('utf8');
        const lines = stdoutRemainder.split(/\r?\n/);
        stdoutRemainder = lines.pop() || '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          if (line.startsWith('out_time_us=')) {
            const us = Number(line.slice('out_time_us='.length));
            if (Number.isFinite(us) && us >= 0) updateProcessedSeconds(us / 1_000_000);
          } else if (line.startsWith('out_time_ms=')) {
            // Note: FFmpeg's -progress out_time_ms reports microseconds despite the field name
            const us = Number(line.slice('out_time_ms='.length));
            if (Number.isFinite(us) && us >= 0) updateProcessedSeconds(us / 1_000_000);
          } else if (line.startsWith('out_time=')) {
            const sec = parseFfmpegClockToSec(line.slice('out_time='.length));
            if (sec > 0) updateProcessedSeconds(sec);
          }
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderrTail += chunk.toString('utf8');
        if (stderrTail.length > 4096) {
          stderrTail = stderrTail.slice(-4096);
        }
      });

      child.on('error', (err) => {
        finishErr(err);
      });

      child.on('close', (code) => {
        if (code === 0) {
          finishOk();
        } else {
          console.error(`[AudioSession] FFmpeg exited with code ${code} for ${session.id}:`, stderrTail.slice(-800));
          finishErr(new Error(`FFmpeg exited with code ${code}`));
        }
      });
    });

    if (!isSessionAlive()) return;

    // Immediately remove raw multi-GB input file from disk once audio.wav is extracted
    await fs.promises.unlink(session.inputPath).catch(() => {});

    session.status = 'analyzing';
    session.progressPercent = 91;
    session.stageLabel = 'تحليل صوتي عميق لكامل الملف...';
    session.detail = 'بناء خريطة الموجة الصوتية وتحديد فترات الكلام والهمس والصمت ونقاط القص الذكية...';
    session.lastAccessAt = Date.now();

    let duration = await probeMediaDurationFast(session.wavPath, 6000);
    if (!isSessionAlive()) return;

    const { dataOffset, dataBytes } = await locateWavDataChunk(session.wavPath);
    if (duration <= 0 && dataBytes > 0) {
      duration = dataBytes / (16000 * 2);
    }

    if (dataBytes < 320 || duration <= 0) {
      throw new Error('لم يتم العثور على مسار صوتي صالح داخل هذا الملف.');
    }

    // Single-pass streaming deep acoustic & VAD analysis across the entire extracted audio track
    const analysis = await analyzeDiskWavDeep(session.wavPath, dataOffset, dataBytes, 16000, duration);
    if (!isSessionAlive()) return;

    session.finalized = true;
    session.status = 'ready';
    session.progressPercent = 100;
    session.processedSec = duration;
    session.duration = duration;
    session.sampleRate = 16000;
    session.dataOffset = dataOffset;
    session.dataBytes = dataBytes;
    session.analysis = analysis;
    session.stageLabel = 'اكتمل التحليل الصوتي العميق — جاهز للبدء فوراً';
    session.detail = `تم تحليل ${formatSessionClock(duration)} بالكامل وتجهيز خريطة الكلام والهمس والصمت.`;
    session.lastAccessAt = Date.now();

    console.log(
      `[AudioSession] Finalized ${session.id}: duration=${duration.toFixed(1)}s, activeSpeech=${analysis.activeSpeechSec}s, whisper=${analysis.whisperSec}s, silent=${analysis.silentSec}s`
    );
  } catch (err: any) {
    if (!isSessionAlive()) return;
    console.error(`[AudioSession] Background finalize error for ${session.id}:`, err?.message || err);
    await fs.promises.unlink(session.inputPath).catch(() => {});
    await fs.promises.unlink(session.wavPath).catch(() => {});
    session.status = 'error';
    session.finalized = false;
    session.errorMessage =
      'تعذر استخراج مسار الصوت من هذا الملف. يرجى التأكد من أن الملف سليم ويحتوي على مسار صوتي صالح.';
    session.stageLabel = 'تعذر تحليل المسار الصوتي';
    session.detail = session.errorMessage;
    session.lastAccessAt = Date.now();
  }
}

app.post('/api/audio-session/:sessionId/finalize', async (req, res) => {
  try {
    const session = getValidatedAudioSession(req.params.sessionId);
    if (!session) {
      return res.status(404).json({ success: false, error: 'جلسة استخراج الصوت غير موجودة.' });
    }
    if (session.finalized && session.status === 'ready') {
      return res.status(200).json({
        success: true,
        status: 'ready',
        sessionId: session.id,
        percent: 100,
        duration: session.duration,
        sampleRate: session.sampleRate,
        analysis: session.analysis || null,
      });
    }
    if (session.status === 'error') {
      return res.status(500).json({
        success: false,
        status: 'error',
        error: session.errorMessage || 'فشل استخراج مسار الصوت من الملف.',
      });
    }
    if (session.status === 'processing' || session.status === 'analyzing') {
      return res.status(202).json({
        success: true,
        status: session.status,
        sessionId: session.id,
        percent: session.progressPercent,
        processedSec: session.processedSec,
        totalDurationSec: session.probedInputDuration,
        stageLabel: session.stageLabel,
        detail: session.detail,
      });
    }
    if (session.uploadedBytes <= 0) {
      return res.status(400).json({ success: false, error: 'لم يتم استلام بيانات الملف قبل استخراج الصوت.' });
    }

    // Launch non-blocking background FFmpeg + deep acoustic analysis and return HTTP 202 immediately
    // (Prevents 60s reverse-proxy HTTP timeouts on 3-4 hour audio/video files and enables live progress)
    session.status = 'processing';
    session.progressPercent = 4;
    session.stageLabel = 'بدء استخراج ومعالجة مسار الصوت بالخادم...';
    session.detail = 'جاري تشغيل FFmpeg متعدد الأنوية لفحص كامل الملف...';
    void runSessionFinalizeInBackground(session);

    return res.status(202).json({
      success: true,
      status: 'processing',
      sessionId: session.id,
      percent: session.progressPercent,
      processedSec: 0,
      totalDurationSec: session.probedInputDuration,
      stageLabel: session.stageLabel,
      detail: session.detail,
    });
  } catch (err: any) {
    console.error('[AudioSession] Finalize trigger error:', err);
    return res.status(500).json({
      success: false,
      error: 'فشل بدء استخراج مسار الصوت. يرجى إعادة المحاولة.',
    });
  }
});

app.get('/api/audio-session/:sessionId/status', (req, res) => {
  const session = getValidatedAudioSession(req.params.sessionId);
  if (!session) {
    return res.status(404).json({ success: false, error: 'جلسة استخراج الصوت غير موجودة أو انتهت صلاحيتها.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    success: session.status !== 'error',
    sessionId: session.id,
    status: session.status,
    percent: session.progressPercent,
    processedSec: session.processedSec,
    totalDurationSec: session.duration > 0 ? session.duration : session.probedInputDuration,
    stageLabel: session.stageLabel,
    detail: session.detail,
    duration: session.duration,
    sampleRate: session.sampleRate,
    analysis: session.status === 'ready' ? (session.analysis || null) : null,
    error: session.status === 'error' ? (session.errorMessage || 'تعذر تحليل مسار الصوت.') : undefined,
  });
});

app.post('/api/audio-session/:sessionId/transcribe-chunk', async (req, res) => {
  try {
    const session = getValidatedAudioSession(req.params.sessionId);
    if (!session || !session.finalized) {
      return res.status(404).json({ success: false, error: 'جلسة الصوت غير جاهزة أو منتهية الصلاحية.' });
    }

    const body = req.body || {};
    const startSec = Number(body.start);
    const endSec = Number(body.end);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < 0 || endSec <= startSec) {
      return res.status(400).json({ success: false, error: 'نطاق التوقيت المحدد غير صالح.' });
    }

    const { wavBuffer, hasSpeech } = await readWavSliceFromSession(session, startSec, endSec);
    if (!hasSpeech || wavBuffer.length === 0) {
      return sendOptimizedJson(req, res, 200, {
        success: true,
        skippedSilence: true,
        data: { detectedLanguage: 'unknown', segments: [] },
      });
    }

    // Feed directly into the EXACT SAME transcription & translation pipeline (zero spec changes)
    const data = await processAudioChunkForTranscription({
      ...body,
      audioBuffer: wavBuffer,
      mimeType: 'audio/wav',
      alreadyBoosted: true,
    });

    return sendOptimizedJson(req, res, 200, {
      success: true,
      data,
    });
  } catch (error: any) {
    const isQuota = error.status === 429 ||
      error.isQuotaError ||
      error.message?.includes('429') ||
      error.message?.includes('Daily Quota') ||
      error.message?.includes('RESOURCE_EXHAUSTED') ||
      error.message?.includes('حد الاستخدام المجاني');
    const isTimeout = Boolean(
      error.isTimeout ||
      error.status === 504 ||
      error.name === 'AbortError' ||
      error.message?.includes('Timeout') ||
      error.message?.includes('انتهت مهلة')
    );

    if (isQuota) {
      console.log(`[AudioSession] Quota/rate limit reached (HTTP 429, daily=${Boolean(error.isDailyQuota)})`);
    } else if (isTimeout) {
      console.warn(`[AudioSession] Transient model timeout (HTTP 504): ${error.message || 'Model timed out'}`);
    } else {
      console.error('[AudioSession] Transcribe chunk error:', error);
    }

    const statusCode = isQuota ? 429 : isTimeout ? 504 : 500;
    return sendOptimizedJson(req, res, statusCode, {
      success: false,
      isQuotaError: isQuota,
      isDailyQuota: Boolean(error.isDailyQuota),
      isTimeout,
      retryAfterSeconds: error.retryAfterSeconds || undefined,
      error: isTimeout
        ? 'انتهت مهلة انتظار نموذج الذكاء الاصطناعي أثناء معالجة هذا المقطع — يرجى إعادة المحاولة.'
        : (error.message || 'فشلت معالجة مقطع الصوت من الجلسة.'),
    });
  }
});

app.get('/api/audio-session/:sessionId/slice', async (req, res) => {
  try {
    const session = getValidatedAudioSession(req.params.sessionId);
    if (!session || !session.finalized) {
      return res.status(404).json({ success: false, error: 'جلسة الصوت غير موجودة.' });
    }
    const startSec = Number(req.query.start);
    const endSec = Number(req.query.end);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < 0 || endSec <= startSec) {
      return res.status(400).json({ success: false, error: 'Invalid time range.' });
    }
    const { wavBuffer, hasSpeech } = await readWavSliceFromSession(session, startSec, endSec);
    res.setHeader('X-Has-Speech', hasSpeech ? '1' : '0');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/octet-stream');
    return res.status(200).end(hasSpeech ? wavBuffer : Buffer.alloc(0));
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'فشل قراءة شريحة الصوت.' });
  }
});

app.delete('/api/audio-session/:sessionId', async (req, res) => {
  const id = req.params.sessionId;
  if (id && AUDIO_SESSION_ID_RE.test(id)) {
    await cleanupAudioSession(id);
  }
  return res.status(200).json({ success: true });
});

// Production static file serving or Dev Vite middlewares with WebSocket live translate support
async function startServer() {
  const server = createServer(app);
  // Generous timeouts so 4-hour multi-GB FFmpeg audio extraction never drops mid-request
  server.requestTimeout = 20 * 60 * 1000;
  server.headersTimeout = 65 * 1000;
  server.keepAliveTimeout = 65 * 1000;
  const wss = new WebSocketServer({ server, path: '/ws/live-translate' });

  wss.on('connection', (socket: WebSocket) => {
    console.log('[WebSocket] Client connected for live translation');
    socket.send(JSON.stringify({ type: 'connected', message: 'متصل بالبث المباشر للترجمة الفورية (WebSocket)' }));

    socket.on('message', async (rawMessage: string | Buffer) => {
      try {
        const msg = JSON.parse(rawMessage.toString());
        if (msg.type === 'ping') {
          socket.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          return;
        }
        if (msg.type === 'init') {
          socket.send(JSON.stringify({ type: 'status', message: 'تمت تهيئة محرك الترجمة البصرية بنجاح' }));
          return;
        }
        if (msg.type === 'translate_chunk') {
          const {
            chunkId,
            audioBase64,
            mimeType,
            sourceLanguage,
            customSourceLanguage,
            targetLanguage,
            customTargetLanguage,
            targetDialect,
            apiKey,
            deepseekKey,
            groqKey,
            preferredProvider,
            model,
            start,
            end,
            uncensoredMode,
            enforceGlobalStandardsInAI,
          } = msg;
          if (!audioBase64) {
            socket.send(JSON.stringify({ type: 'error', chunkId, error: 'Missing audio base64 payload' }));
            return;
          }

          try {
            const data = await processAudioChunkForTranscription({
              audioBase64,
              mimeType: mimeType || 'audio/wav',
              sourceLanguage: sourceLanguage || 'auto',
              customSourceLanguage,
              targetLanguage: targetLanguage || 'ar',
              customTargetLanguage,
              targetDialect: targetDialect || 'msa',
              apiKey,
              deepseekKey,
              groqKey,
              preferredProvider: preferredProvider || 'gemini',
              model,
              uncensoredMode: uncensoredMode !== false,
              enforceGlobalStandardsInAI: enforceGlobalStandardsInAI !== false,
            });

            if (data && Array.isArray(data.segments) && typeof start === 'number' && start > 0) {
              data.segments = data.segments.map((seg: any) => ({
                ...seg,
                start: Number((seg.start + start).toFixed(2)),
                end: Number((seg.end + start).toFixed(2)),
              }));
            }

            socket.send(JSON.stringify({
              type: 'chunk_result',
              success: true,
              chunkId,
              range: { start: start || 0, end: end || 0 },
              data,
            }));
          } catch (chunkErr: any) {
            console.error('[WebSocket] Chunk error:', chunkErr?.message || chunkErr);
            socket.send(JSON.stringify({
              type: 'error',
              chunkId,
              error: chunkErr?.message || 'فشلت معالجة مقطع البث المباشر',
            }));
          }
        }
      } catch (err: any) {
        console.error('[WebSocket] Message parse error:', err);
      }
    });

    socket.on('close', () => {
      console.log('[WebSocket] Client disconnected');
    });
  });

  // Search Engine SEO endpoints: robots.txt & dynamic sitemap.xml
  const resolveSiteBaseUrl = (req: express.Request): string => {
    const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || `localhost:${port}`).split(',')[0].trim();
    return `${proto}://${host}`;
  };

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolveSiteBaseUrl(req);
    res.type('text/plain; charset=utf-8').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Disallow: /admin',
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
  });

  const BLOG_POST_SEO_LIST: Array<{ slug: string; title: string; description: string }> = [
    {
      slug: 'studio-interface-tour',
      title: 'الدرس 01: جولة شاملة في واجهة الاستوديو وأزرار الشريط العلوي – مدونة TranslatAR Studio',
      description:
        'تعرّف على خريطة الشاشة الرئيسية من اليمين إلى اليسار: أين يقع كل زر، وما وظيفة شريط لغات الترجمة، وكيف تبدأ مشروعك الأول بثقة دون تشتيت.',
    },
    {
      slug: 'upload-and-translation-modes',
      title: 'الدرس 02: رفع الفيديو والفرق الدقيق بين أوضاع الترجمة الثلاثة – مدونة TranslatAR Studio',
      description:
        'تعلّم كيفية استيراد فيديوهاتك من الجهاز دون رفعها لخوادم خارجية، ومتى تختار «الترجمة الكاملة» أو «المقطع المحدد» أو «الترجمة الفورية Live».',
    },
    {
      slug: 'video-player-and-vad-guide',
      title: 'الدرس 03: دليل مشغل الفيديو التفاعلي، مازج الدبلجة، والمخطط الصوتي (VAD) – مدونة TranslatAR Studio',
      description:
        'شرح تفصيلي لكل زر داخل مشغل الفيديو، كيفية موازنة الصوت الأصلي مع الدبلجة (28% + 100%)، نافذة البحث السريع، وجميع اختصارات لوحة المفاتيح.',
    },
    {
      slug: 'api-key-and-models-guide',
      title: 'الدرس 04: إعداد مفتاح API المجاني، التجربة الترحيبية، واختيار النموذج المناسب – مدونة TranslatAR Studio',
      description:
        'شرح واضح دون أي تعقيد: كيف تحصل على مفتاح Google Gemini مجاناً في دقيقة واحدة، كيف تعمل المعاينة المجانية لأول 30 ثانية، ومتى تستخدم نماذج Flash أو Transcribe.',
    },
    {
      slug: 'subtitle-appearance-dialects-standards',
      title: 'الدرس 05: تخصيص مظهر الترجمة، اللهجات العربية، والمعايير العالمية (Netflix / BBC) – مدونة TranslatAR Studio',
      description:
        'دليلك المفصل داخل نافذة «الإعدادات»: اختيار الخطوط العربية المناسبة، ألوان الخلفية، تفعيل فصل المتحدثين، وضبط قواعد Netflix وBBC تلقائياً.',
    },
    {
      slug: 'transcript-editing-and-quality-control',
      title: 'الدرس 06: محرر بطاقات الحوار، البحث والاستبدال، وفحص الجودة (QC) – مدونة TranslatAR Studio',
      description:
        'تعلّم كيفية مراجعة النصوص المترجمة بسرعة في العمود الجانبي: القفز إلى اللقطة، تعديل الجمل، استبدال كلمة في المشروع كله بنقرة، واستخدام المصحّح التلقائي للمواصفات العالمية.',
    },
    {
      slug: 'dubbing-and-final-export',
      title: 'الدرس 07: الدبلجة الصوتية المتزامنة وتصدير SRT وVTT وحرق الفيديو (MP4) – مدونة TranslatAR Studio',
      description:
        'الخطوة الأخيرة لإنتاج عمل مكتمل: كيف تولّد مسار دبلجة ناطق متزامن مع اللقطات، متى تختار SRT أو VTT، وكيف تدمج الترجمة نهائياً داخل ملف MP4 من متصفحك.',
    },
    {
      slug: 'browser-database-and-cloud-sync',
      title: 'الدرس 08: حفظ المشاريع في قاعدة بيانات المتصفح والمزامنة السحابية الآمنة – مدونة TranslatAR Studio',
      description:
        'كيف تحمي مجهودك من الضياع: فهم الحفظ التلقائي في IndexedDB، استرجاع الجلسات من نافذة المحفوظات، مشاركة مسودات JSON، واستخدام المزامنة السحابية الاختيارية بحساب Google.',
    },
  ];

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolveSiteBaseUrl(req);
    const today = new Date().toISOString().split('T')[0];
    const pages: Array<{ path: string; changefreq: string; priority: string }> = [
      { path: '/', changefreq: 'weekly', priority: '1.0' },
      { path: '/blog', changefreq: 'weekly', priority: '0.9' },
      ...BLOG_POST_SEO_LIST.map((post) => ({
        path: `/blog/${post.slug}`,
        changefreq: 'monthly',
        priority: '0.8',
      })),
      { path: '/about', changefreq: 'monthly', priority: '0.8' },
      { path: '/privacy', changefreq: 'monthly', priority: '0.8' },
      { path: '/terms', changefreq: 'monthly', priority: '0.8' },
      { path: '/contact', changefreq: 'monthly', priority: '0.8' },
    ];
    const urlsXml = pages
      .map(
        (p) =>
          `  <url>\n` +
          `    <loc>${baseUrl}${p.path}</loc>\n` +
          `    <lastmod>${today}</lastmod>\n` +
          `    <changefreq>${p.changefreq}</changefreq>\n` +
          `    <priority>${p.priority}</priority>\n` +
          `  </url>`
      )
      .join('\n');

    res.type('application/xml; charset=utf-8').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      `${urlsXml}\n` +
      `</urlset>`
    );
  });

  // Google AdSense Authorized Digital Sellers (/ads.txt) endpoint
  const resolveAdSenseClientId = (): string => {
    const raw = String(process.env.VITE_ADSENSE_CLIENT_ID || process.env.ADSENSE_PUBLISHER_ID || '').trim();
    if (!raw) return '';
    if (/^ca-pub-\d{10,20}$/i.test(raw)) return raw.toLowerCase();
    if (/^pub-\d{10,20}$/i.test(raw)) return `ca-${raw.toLowerCase()}`;
    if (/^\d{10,20}$/.test(raw)) return `ca-pub-${raw}`;
    return '';
  };

  app.get('/ads.txt', (_req, res) => {
    const clientId = resolveAdSenseClientId();
    const pubId = clientId.replace(/^ca-/i, '');
    if (pubId) {
      res.type('text/plain; charset=utf-8').send(
        `google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`
      );
      return;
    }
    res.type('text/plain; charset=utf-8').send(
      '# Configure VITE_ADSENSE_CLIENT_ID (e.g. ca-pub-1234567890123456) in environment variables to authorize Google AdSense.\n' +
      '# google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0\n'
    );
  });

  // Ensure unknown /api/* requests always return valid JSON instead of falling through to HTML/empty 404
  app.all('/api/*', (_req, res) => {
    return res.status(404).json({
      success: false,
      error: 'نقطة API المطلوبة غير موجودة.',
    });
  });

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist'), { index: false }));
    app.get('*', (req, res) => {
      const indexPath = path.resolve(__dirname, 'dist', 'index.html');
      try {
        const baseUrl = resolveSiteBaseUrl(req);
        const normalizedPath = req.path.replace(/\/+$/, '') || '/';
        const canonicalUrl = `${baseUrl}${normalizedPath === '/' ? '/' : normalizedPath}`;
        let html = fs.readFileSync(indexPath, 'utf8');

        const routeMetaMap: Record<string, { title: string; description: string; ogType?: string }> = {
          '/blog': {
            title: 'المدونة والشروحات التعليمية – دليل استخدام TranslatAR Studio خطوة بخطوة',
            description:
              'دروس مفصلة ومصورة بالمحاكيات التفاعلية لشرح كل زر وواجهة في TranslatAR Studio: رفع الفيديو، مفتاح API، اللهجات العربية، الدبلجة، وتصدير SRT/MP4.',
          },
          ...Object.fromEntries(
            BLOG_POST_SEO_LIST.map((post) => [
              `/blog/${post.slug}`,
              { title: post.title, description: post.description, ogType: 'article' },
            ])
          ),
          '/about': {
            title: 'من نحن – TranslatAR Studio',
            description:
              'تعرّف على منصة TranslatAR Studio لترجمة ودبلجة الفيديوهات بالذكاء الاصطناعي، المزايا التقنية، ودعم اللهجات العربية واللغات العالمية.',
          },
          '/privacy': {
            title: 'سياسة الخصوصية – TranslatAR Studio',
            description:
              'سياسة الخصوصية وحماية البيانات في TranslatAR Studio: المعالجة المحلية داخل المتصفح، مفاتيح API، خدمات Google AdSense، وFirebase.',
          },
          '/terms': {
            title: 'شروط الاستخدام ومسؤولية المحتوى – TranslatAR Studio',
            description:
              'شروط استخدام منصة TranslatAR Studio للأغراض التعليمية والإعلامية، حقوق الملكية الفكرية، وإخلاء المسؤولية.',
          },
          '/contact': {
            title: 'اتصل بنا والدعم الفني – TranslatAR Studio',
            description:
              'تواصل مع فريق TranslatAR Studio للاستفسارات التقنية أو الاقتراحات أو الملاحظات القانونية.',
          },
        };

        const routeMeta = routeMetaMap[normalizedPath];
        if (routeMeta) {
          html = html
            .replace(/<title>[\s\S]*?<\/title>/i, `<title>${routeMeta.title}</title>`)
            .replace(
              /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
              `<meta name="description" content="${routeMeta.description}" />`
            )
            .replace(
              /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
              `<meta property="og:title" content="${routeMeta.title}" />`
            )
            .replace(
              /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
              `<meta property="og:description" content="${routeMeta.description}" />`
            );
          if (routeMeta.ogType === 'article') {
            html = html.replace(
              /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i,
              `<meta property="og:type" content="article" />`
            );
          }
        }

        const dynamicUrlTags =
          `<link rel="canonical" href="${canonicalUrl}" />\n    <meta property="og:url" content="${canonicalUrl}" />`;
        html = html.includes('<!-- Dynamic Canonical & OpenGraph URL Placeholder -->')
          ? html.replace('<!-- Dynamic Canonical & OpenGraph URL Placeholder -->', dynamicUrlTags)
          : html.replace('</head>', `    ${dynamicUrlTags}\n  </head>`);

        const adsenseClientId = resolveAdSenseClientId();
        if (adsenseClientId) {
          const adsenseTags =
            `<meta name="google-adsense-account" content="${adsenseClientId}" />\n` +
            `    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(adsenseClientId)}" crossorigin="anonymous"></script>`;
          html = html.includes('<!-- Google AdSense Verification & Script Placeholder -->')
            ? html.replace('<!-- Google AdSense Verification & Script Placeholder -->', adsenseTags)
            : html.replace('</head>', `    ${adsenseTags}\n  </head>`);
        }

        res.type('text/html; charset=utf-8').send(html);
      } catch {
        res.sendFile(indexPath);
      }
    });
  } else {
    // Development mode: mount Vite middleware
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(port, () => {
    console.log(`Server running with WebSocket live-translate at http://localhost:${port}`);
  });
}

startServer();
