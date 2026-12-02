/**
 * Standalone Client-Side Gemini REST Engine for Blogger / Static Hosting
 * ----------------------------------------------------------------------
 * Runs 100% in the visitor's browser using ONLY the visitor's own Gemini API key
 * (entered at runtime and stored locally in the visitor's browser).
 * Zero backend server required; no server secrets are ever bundled or exposed.
 */

import { WORLD_LANGUAGES } from '../types';

declare global {
  interface Window {
    __TRANSLATAR_BLOGGER__?: boolean;
    __TRANSLATAR_BLOGGER_BLOG_URL__?: string;
  }
}

let runtimeBackendUnavailable = false;

export function markBackendUnavailable(): void {
  runtimeBackendUnavailable = true;
}

/**
 * Returns true when running inside a Blogger page / standalone static bundle
 * (or after detecting that no Node.js `/api/*` backend exists on the current host).
 */
export function isStandaloneBloggerMode(): boolean {
  if (runtimeBackendUnavailable) return true;
  if (import.meta.env.VITE_BLOGGER_STANDALONE === 'true') return true;
  if (typeof window !== 'undefined') {
    if (window.__TRANSLATAR_BLOGGER__ === true) return true;
    if (/\.blogspot\./i.test(window.location.hostname)) return true;
  }
  if (typeof document !== 'undefined' && document.getElementById('translatar-studio-root')) {
    return true;
  }
  return false;
}

export function cleanApiKey(rawKey?: string): string {
  if (!rawKey) return '';
  let cleaned = rawKey.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim();
  cleaned = cleaned.replace(/^GEMINI_API_KEY\s*[:=]\s*/i, '').trim();
  cleaned = cleaned.replace(/^API_KEY\s*[:=]\s*/i, '').trim();
  cleaned = cleaned.replace(/^key\s*[:=]\s*/i, '').trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

export function normalizeModelName(name?: string): string {
  if (!name) return 'gemini-4-hydrogen';
  const cleaned = name.trim().replace(/^models\//, '');
  if (
    !cleaned ||
    cleaned === 'default' ||
    cleaned === 'custom' ||
    cleaned === 'gemini-flash-latest' ||
    cleaned === 'gemini-3.8-flash' ||
    cleaned === 'gemini-1.5-flash' ||
    cleaned === 'gemini-1.5-pro' ||
    cleaned === 'gemini-2.0-flash' ||
    cleaned === 'gemini-2.0-pro'
  ) {
    return 'gemini-4-hydrogen';
  }
  if (cleaned === 'gemini-3.5-flash-lite') {
    return 'gemini-3.1-flash-lite';
  }
  return cleaned;
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const VERTEX_EXPRESS_V1BETA1_BASE = 'https://aiplatform.googleapis.com/v1beta1/publishers/google/models';
const VERTEX_EXPRESS_V1_BASE = 'https://aiplatform.googleapis.com/v1/publishers/google/models';

type ClientEndpointMode = 'gemini' | 'vertex-v1beta1' | 'vertex-v1';

// Remembers whether a given API key works via Google AI Studio (gemini) or Vertex AI Express Mode
const clientKeyEndpointMap = new Map<string, ClientEndpointMode>();
const clientKeyVerifiedModelMap = new Map<string, string>();
const ENDPOINT_CACHE_STORAGE_KEY = 'translatar_key_endpoints_v1';
const MODEL_CACHE_STORAGE_KEY = 'translatar_key_models_v1';

const VALIDATION_CANDIDATE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

function getKeyCacheTag(apiKey: string): string {
  return apiKey.slice(0, 8) + ':' + apiKey.slice(-6);
}

function loadCachedEndpoint(keyTag: string): ClientEndpointMode | undefined {
  const mem = clientKeyEndpointMap.get(keyTag);
  if (mem) return mem;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(ENDPOINT_CACHE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const val = parsed?.[keyTag];
        if (val === 'gemini' || val === 'vertex-v1beta1' || val === 'vertex-v1') {
          clientKeyEndpointMap.set(keyTag, val);
          return val;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return undefined;
}

function saveCachedEndpoint(keyTag: string, mode: ClientEndpointMode): void {
  clientKeyEndpointMap.set(keyTag, mode);
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(ENDPOINT_CACHE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      parsed[keyTag] = mode;
      localStorage.setItem(ENDPOINT_CACHE_STORAGE_KEY, JSON.stringify(parsed));
    }
  } catch {
    // ignore storage errors
  }
}

function loadCachedVerifiedModel(keyTag: string): string | undefined {
  const mem = clientKeyVerifiedModelMap.get(keyTag);
  if (mem) return mem;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(MODEL_CACHE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const val = parsed?.[keyTag];
        if (typeof val === 'string' && val.trim()) {
          clientKeyVerifiedModelMap.set(keyTag, val.trim());
          return val.trim();
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return undefined;
}

function saveCachedVerifiedModel(keyTag: string, modelName: string): void {
  const norm = normalizeModelName(modelName);
  clientKeyVerifiedModelMap.set(keyTag, norm);
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(MODEL_CACHE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      parsed[keyTag] = norm;
      localStorage.setItem(MODEL_CACHE_STORAGE_KEY, JSON.stringify(parsed));
    }
  } catch {
    // ignore storage errors
  }
}

// In-memory per-key/per-model cooldown map to avoid hammering quota-exhausted models
const clientModelCooldowns = new Map<string, { until: number; isDaily: boolean }>();

function getCooldownKey(model: string, apiKey: string): string {
  return `${apiKey.slice(-6)}:${normalizeModelName(model)}`;
}

function isModelCoolingDown(model: string, apiKey: string): boolean {
  const key = getCooldownKey(model, apiKey);
  const entry = clientModelCooldowns.get(key);
  if (!entry) return false;
  if (Date.now() > entry.until) {
    clientModelCooldowns.delete(key);
    return false;
  }
  return true;
}

function setModelCooldown(model: string, apiKey: string, durationMs: number, isDaily: boolean): void {
  clientModelCooldowns.set(getCooldownKey(model, apiKey), {
    until: Date.now() + durationMs,
    isDaily,
  });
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

function parseQuotaDetails(status: number, errMsg: string): {
  isQuota: boolean;
  isDaily: boolean;
  retryDelayMs: number | null;
  cooldownMs: number;
} {
  const isQuota =
    status === 429 ||
    errMsg.includes('429') ||
    errMsg.includes('RESOURCE_EXHAUSTED') ||
    errMsg.toLowerCase().includes('quota') ||
    errMsg.toLowerCase().includes('rate limit');

  if (!isQuota) {
    return { isQuota: false, isDaily: false, retryDelayMs: null, cooldownMs: 0 };
  }

  const retryDelayMs = parseRetryDelayMs(errMsg);
  const isDaily =
    errMsg.includes('PerDay') ||
    errMsg.includes('per day limit exceeded') ||
    errMsg.includes('GenerateRequestsPerDay') ||
    errMsg.includes('Daily Quota') ||
    (retryDelayMs !== null && retryDelayMs > 5 * 60 * 1000);

  const cooldownMs = isDaily
    ? Math.min(24 * 60 * 60 * 1000, Math.max(60 * 60 * 1000, retryDelayMs || 24 * 60 * 60 * 1000))
    : Math.min(60 * 1000, Math.max(15 * 1000, retryDelayMs || 20 * 1000));

  return { isQuota: true, isDaily, retryDelayMs, cooldownMs };
}

async function uint8ArrayToBase64(bytes: Uint8Array): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: 'application/octet-stream' });
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      resolve(dataUrl.split(',')[1] || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Wraps raw 16-bit mono PCM bytes (e.g. 24kHz from Gemini TTS) into a standard RIFF WAV container.
 */
async function wrapPcm16ToWavBase64(pcmBytes: Uint8Array, sampleRate: number = 24000): Promise<string> {
  // Already a valid RIFF WAV or MP3? Return directly
  if (
    pcmBytes.length > 12 &&
    pcmBytes[0] === 0x52 &&
    pcmBytes[1] === 0x49 &&
    pcmBytes[2] === 0x46 &&
    pcmBytes[3] === 0x46
  ) {
    return await uint8ArrayToBase64(pcmBytes);
  }

  const dataByteLen = pcmBytes.byteLength;
  const wavBuf = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(wavBuf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLen, true);

  new Uint8Array(wavBuf, 44).set(pcmBytes);
  return await uint8ArrayToBase64(new Uint8Array(wavBuf));
}

function estimateWavDurationFromBase64(base64: string, mimeType: string): number {
  try {
    const approxBytes = Math.floor((base64.length * 3) / 4);
    if (mimeType.includes('wav')) {
      // 16kHz 16-bit mono WAV = 32,000 bytes/sec
      const dur = Math.max(1, (approxBytes - 44) / 32000);
      if (dur > 0.2 && dur < 7200) return Number(dur.toFixed(2));
    }
    if (mimeType.includes('mp3')) {
      const dur = approxBytes / 8000;
      if (dur > 0.5 && dur < 7200) return Number(dur.toFixed(2));
    }
  } catch {
    // ignore
  }
  return 25;
}

function resolveTargetLanguageInstructions(
  rawTargetLanguage?: string,
  customTargetLanguage?: string,
  targetDialect: string = 'msa'
): { isArabic: boolean; targetEnglishName: string; targetLabel: string; targetInstruction: string } {
  const code = (rawTargetLanguage || 'ar').trim().toLowerCase();

  if (code === 'custom' && customTargetLanguage && customTargetLanguage.trim()) {
    const customName = customTargetLanguage.trim();
    return {
      isArabic: false,
      targetEnglishName: customName,
      targetLabel: customName,
      targetInstruction: `Translate natively, idiomatically, and accurately into ${customName}. Write ONLY in ${customName} using authentic, natural cinema subtitle phrasing.`,
    };
  }

  if (code === 'ar' || !code) {
    let targetInstruction =
      'Translate into natural, fluent Modern Standard Arabic (العربية الفصحى السلسة).';
    let targetLabel = 'Modern Standard Arabic (العربية الفصحى)';
    if (targetDialect === 'egyptian') {
      targetInstruction =
        'Translate into authentic, natural Egyptian Colloquial Arabic (اللهجة المصرية الدارجة) with genuine Egyptian everyday expressions.';
      targetLabel = 'Arabic - Egyptian Colloquial (اللهجة المصرية)';
    } else if (targetDialect === 'saudi') {
      targetInstruction =
        'Translate into authentic, natural Saudi Arabic (اللهجة السعودية الدارجة) using genuine Saudi vocabulary and everyday phrasing.';
      targetLabel = 'Arabic - Saudi Dialect (اللهجة السعودية)';
    } else if (targetDialect === 'lebanese') {
      targetInstruction =
        'Translate into authentic, natural Lebanese Arabic (اللهجة اللبنانية الدارجة) using natural conversational Lebanese phrasing.';
      targetLabel = 'Arabic - Lebanese Dialect (اللهجة اللبنانية)';
    } else if (targetDialect === 'syrian') {
      targetInstruction =
        'Translate into authentic, natural Syrian Arabic (اللهجة السورية الشامية الدارجة) in classic cinematic Arabic dubbing style.';
      targetLabel = 'Arabic - Syrian Dialect (اللهجة السورية)';
    } else if (targetDialect === 'yemeni') {
      targetInstruction =
        'Translate into authentic, natural Yemeni Arabic (اللهجة اليمنية الدارجة) using genuine Yemeni everyday vocabulary.';
      targetLabel = 'Arabic - Yemeni Dialect (اللهجة اليمنية)';
    } else if (targetDialect === 'levantine') {
      targetInstruction =
        'Translate into authentic Levantine Arabic (اللهجة الشامية - سورية / لبنانية).';
      targetLabel = 'Arabic - Levantine Dialect (اللهجة الشامية)';
    } else if (targetDialect === 'gulf') {
      targetInstruction =
        'Translate into authentic Gulf Arabic (اللهجة الخليجية الدارجة).';
      targetLabel = 'Arabic - Gulf Dialect (اللهجة الخليجية)';
    } else if (targetDialect === 'maghrebi') {
      targetInstruction =
        'Translate into clear, approachable White Maghrebi Arabic (اللهجة المغاربية البيضاء المبسطة).';
      targetLabel = 'Arabic - Maghrebi Dialect (اللهجة المغاربية)';
    } else if (targetDialect === 'auto') {
      targetInstruction =
        'Automatically choose the most natural Arabic style (MSA for documentaries/news, natural conversational Arabic for casual dialogue).';
      targetLabel = 'Arabic - Context-Adaptive Auto';
    }
    return {
      isArabic: true,
      targetEnglishName: 'Arabic',
      targetLabel,
      targetInstruction,
    };
  }

  const found = WORLD_LANGUAGES.find((l) => l.code === code);
  const englishName = found?.englishName || code;
  const nativeName = found?.nativeName || englishName;
  return {
    isArabic: false,
    targetEnglishName: englishName,
    targetLabel: `${englishName} (${nativeName})`,
    targetInstruction: `Translate natively, idiomatically, and accurately into ${englishName} (${nativeName}). Write ONLY in ${englishName} using crisp, natural cinema subtitle phrasing.`,
  };
}

const NON_SPEECH_PATTERNS: RegExp[] = [
  /^[\s.,،؛؟!…\-–—•*♪♫🎵🎶()[\]{}]+$/,
  /^(?:موسيقى|موسيقا|موسيقى تصويرية|موسيقى هادئة|موسيقى خلفية|صمت|لا يوجد كلام|لا يوجد صوت|مؤثرات صوتية|تصفيق|غناء|همهمة|غير واضح|غير مفهوم)$/i,
  /^(?:music|instrumental|background music|soundtrack|silence|no speech|no audio|inaudible|unintelligible|applause|cheering|laughter|humming|singing|sound effects?|sfx)$/i,
  /^(?:thank you for watching|thanks for watching|please subscribe|subscribe to (?:my|our|the) channel|like and subscribe|subtitles by|captions? by|transcribed by|translated by|amara\.org)[.!?\s]*$/i,
];

function isNonSpeechHallucination(text?: string): boolean {
  const cleaned = (text || '')
    .replace(/[\[(（【][^\])）】]{0,60}[\])）】]/g, ' ')
    .replace(/[♪♫🎵🎶]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return true;
  for (const rx of NON_SPEECH_PATTERNS) {
    if (rx.test(cleaned)) return true;
  }
  const tokens = cleaned.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length >= 4 && new Set(tokens).size === 1) return true;
  return false;
}

async function fetchSingleGeminiEndpoint(
  endpointType: ClientEndpointMode,
  model: string,
  apiKey: string,
  body: Record<string, unknown>,
  signal: AbortSignal
): Promise<any> {
  const normModel = encodeURIComponent(normalizeModelName(model));
  const baseUrl =
    endpointType === 'vertex-v1beta1'
      ? VERTEX_EXPRESS_V1BETA1_BASE
      : endpointType === 'vertex-v1'
      ? VERTEX_EXPRESS_V1_BASE
      : GEMINI_API_BASE;
  const url = `${baseUrl}/${normModel}:generateContent`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    signal,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMsg = data?.error?.message || `HTTP ${res.status}`;
    const err: any = new Error(apiMsg);
    err.status = res.status;
    err.reason = data?.error?.details?.[0]?.reason || data?.error?.status || '';
    throw err;
  }
  return data;
}

async function fetchGeminiJson(
  model: string,
  apiKey: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<any> {
  if (externalSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort, { once: true });

  const keyTag = apiKey.slice(0, 8) + ':' + apiKey.slice(-6);
  const cachedEndpoint = loadCachedEndpoint(keyTag);
  const isAqStyleKey = /^AQ\./i.test(apiKey);
  const defaultOrder: ClientEndpointMode[] = isAqStyleKey
    ? ['gemini', 'vertex-v1beta1', 'vertex-v1']
    : ['gemini'];
  const endpointsToTry: ClientEndpointMode[] = cachedEndpoint
    ? [cachedEndpoint, ...defaultOrder.filter((ep) => ep !== cachedEndpoint)]
    : defaultOrder;

  try {
    let lastErr: any = null;
    for (let i = 0; i < endpointsToTry.length; i++) {
      const ep = endpointsToTry[i];
      try {
        const data = await fetchSingleGeminiEndpoint(ep, model, apiKey, body, controller.signal);
        saveCachedEndpoint(keyTag, ep);
        return data;
      } catch (err: any) {
        lastErr = err;
        if (controller.signal.aborted) throw err;
        const msg = String(err?.message || '');
        const reason = String(err?.reason || '');
        const hasMore = i + 1 < endpointsToTry.length;
        const canTryNextEndpoint =
          hasMore &&
          (err?.status === 401 ||
            err?.status === 403 ||
            err?.status === 400 ||
            err?.status === 404 ||
            reason === 'ACCESS_TOKEN_TYPE_UNSUPPORTED' ||
            msg.includes('API_KEY_INVALID') ||
            msg.includes('key not valid'));
        if (canTryNextEndpoint) {
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  } catch (err: any) {
    if (timedOut && !externalSignal?.aborted) {
      const timeoutErr: any = new Error('انتهت مهلة انتظار نموذج الذكاء الاصطناعي — يرجى إعادة المحاولة.');
      timeoutErr.isTimeout = true;
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

export interface ClientKeyValidationResult {
  success: boolean;
  isConfigured?: boolean;
  isQuotaLimited?: boolean;
  cleanedKey?: string;
  verifiedModel?: string;
  message: string;
  error?: string;
}

/**
 * Validates a visitor's Gemini API key directly from the browser against Google's REST API.
 */
export async function validateGeminiKeyClient(rawKey: string): Promise<ClientKeyValidationResult> {
  if (!rawKey || rawKey === 'default') {
    return {
      success: false,
      isConfigured: false,
      message: 'في نسخة بلوجر المستقلة، يرجى إدخال مفتاح Google Gemini API المجاني الخاص بك للتشغيل.',
    };
  }

  const keyToTest = cleanApiKey(rawKey);
  if (!keyToTest || keyToTest.length < 6) {
    return {
      success: false,
      cleanedKey: keyToTest,
      message: 'يرجى نسخ ولصق مفتاح Google Gemini API كاملاً من Google AI Studio.',
    };
  }

  const keyTag = getKeyCacheTag(keyToTest);
  const cachedModel = loadCachedVerifiedModel(keyTag);
  const isAqStyleKey = /^AQ\./i.test(keyToTest);
  const baseOrder = isAqStyleKey
    ? ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite']
    : VALIDATION_CANDIDATE_MODELS;
  const candidateModels = cachedModel
    ? [cachedModel, ...baseOrder.filter((m) => m !== cachedModel)]
    : baseOrder;

  let lastErrorMsg = '';
  let sawInvalidKey = false;
  let sawPermissionDenied = false;

  for (const modelToTest of candidateModels) {
    try {
      const data = await fetchGeminiJson(
        modelToTest,
        keyToTest,
        { contents: [{ role: 'user', parts: [{ text: 'Ping' }] }] },
        12000
      );
      if (data) {
        saveCachedVerifiedModel(keyTag, modelToTest);
        return {
          success: true,
          isConfigured: true,
          cleanedKey: keyToTest,
          verifiedModel: modelToTest,
          message: `تم التحقق بنجاح! المفتاح صالح ومفعل وجاهز للترجمة الفورية (تم اختباره عبر ${modelToTest}).`,
        };
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      lastErrorMsg = msg;

      if (err?.status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota')) {
        saveCachedVerifiedModel(keyTag, modelToTest);
        return {
          success: true,
          isConfigured: true,
          isQuotaLimited: true,
          cleanedKey: keyToTest,
          verifiedModel: modelToTest,
          message: 'المفتاح موثق في Google، لكنه وصل للحد المجاني المؤقت (429) الآن. يمكنك الانتظار دقيقة أو إضافة مفتاح احتياطي.',
        };
      }

      if (msg.includes('API_KEY_INVALID') || msg.includes('key not valid') || msg.includes('not a valid API key') || err?.status === 401) {
        sawInvalidKey = true;
        if (!isAqStyleKey) {
          return {
            success: false,
            cleanedKey: keyToTest,
            error: msg,
            message: 'مفتاح API غير صحيح أو تم حذفه. افتح Google AI Studio وأنشئ مفتاحاً جديداً ثم الصقه هنا.',
          };
        }
        continue;
      }

      if (msg.includes('PERMISSION_DENIED') || err?.status === 403) {
        sawPermissionDenied = true;
        continue;
      }
    }
  }

  if (sawInvalidKey) {
    return {
      success: false,
      cleanedKey: keyToTest,
      error: lastErrorMsg,
      message: 'مفتاح API غير صحيح أو منتهي الصلاحية. تأكد من نسخ المفتاح كاملاً من Google AI Studio أو Vertex AI Studio ثم أعد المحاولة.',
    };
  }

  if (sawPermissionDenied) {
    return {
      success: false,
      cleanedKey: keyToTest,
      error: lastErrorMsg,
      message: 'هذا المفتاح مقيّد الصلاحيات أو لم تُفعّل له واجهة Gemini / Vertex AI. تأكد من صلاحيات المفتاح أو أنشئ مفتاحاً جديداً.',
    };
  }

  return {
    success: false,
    cleanedKey: keyToTest,
    error: lastErrorMsg,
    message: lastErrorMsg.includes('مهلة')
      ? 'انتهت مهلة الاتصال بخادم Google أثناء التحقق. تأكد من اتصالك بالإنترنت وحاول مرة أخرى.'
      : `تعذر الاتصال بخوادم Google عبر هذا المفتاح (${lastErrorMsg.slice(0, 120)}).`,
  };
}

export async function checkApiStatusClient(apiKey?: string): Promise<{
  configured: boolean;
  success: boolean;
  message: string;
  error?: string;
}> {
  const cleaned = cleanApiKey(apiKey);
  if (!cleaned || cleaned === 'default') {
    return {
      configured: false,
      success: false,
      message: 'الوضع المستقل (بلوجر): أضف مفتاح Gemini API المجاني الخاص بك للتشغيل.',
    };
  }
  const result = await validateGeminiKeyClient(cleaned);
  return {
    configured: true,
    success: result.success && !result.isQuotaLimited,
    message: result.message,
    error: result.error,
  };
}

export interface ClientTranscribeParams {
  audioBase64?: string;
  audioBytes?: Uint8Array;
  mimeType?: string;
  sourceLanguage?: string;
  customSourceLanguage?: string;
  targetLanguage?: string;
  customTargetLanguage?: string;
  targetDialect?: string;
  apiKey?: string;
  model?: string;
  uncensoredMode?: boolean;
  enforceGlobalStandardsInAI?: boolean;
  signal?: AbortSignal;
}

/**
 * Transcribes & translates an audio slice directly from the browser using Gemini REST API
 * with the visitor's own Gemini API key.
 */
export async function transcribeAudioClient(params: ClientTranscribeParams): Promise<{
  success: boolean;
  data: {
    detectedLanguage: string;
    sourceDialect?: string;
    duration?: number;
    segments: Array<{
      start: number;
      end: number;
      sourceText: string;
      arabicText: string;
      confidence: number;
      speakerId?: string;
      speakerType?: 'male' | 'female' | 'child' | 'elder';
      speakerTone?: string;
    }>;
  };
}> {
  const cleanedKey = cleanApiKey(params.apiKey);
  if (!cleanedKey || cleanedKey.length < 6) {
    const err: any = new Error(
      'يرجى إضافة مفتاح Google Gemini API المجاني الخاص بك أولاً لبدء الترجمة في وضع بلوجر المستقل.'
    );
    err.status = 401;
    err.isMissingKey = true;
    throw err;
  }

  const mimeType = params.mimeType || 'audio/wav';
  const audioBase64 =
    params.audioBase64 ||
    (params.audioBytes && params.audioBytes.byteLength > 0
      ? await uint8ArrayToBase64(params.audioBytes)
      : '');

  if (!audioBase64) {
    return {
      success: true,
      data: { detectedLanguage: 'en', segments: [] },
    };
  }

  const estDuration = estimateWavDurationFromBase64(audioBase64, mimeType);
  const targetLangCfg = resolveTargetLanguageInstructions(
    params.targetLanguage,
    params.customTargetLanguage,
    params.targetDialect || 'msa'
  );

  const srcLangCode = (params.sourceLanguage || 'auto').trim().toLowerCase();
  const srcLangHint =
    srcLangCode === 'auto'
      ? 'Automatically detect the spoken language(s).'
      : srcLangCode === 'custom' && params.customSourceLanguage?.trim()
      ? `The spoken language is ${params.customSourceLanguage.trim()}.`
      : `The spoken language is ${WORLD_LANGUAGES.find((l) => l.code === srcLangCode)?.englishName || srcLangCode}.`;

  const standardsRule = params.enforceGlobalStandardsInAI !== false
    ? '- Keep subtitles readable following Netflix/BBC timing: concise lines (ideally <= 42 chars per line, max 2 lines, reading speed <= 20 chars/sec) without omitting spoken meaning.'
    : '- Preserve full dialogue phrasing faithfully with crisp timestamps.';

  const verbatimRule = params.uncensoredMode
    ? '- Translate faithfully and verbatim matching the exact tone and register of the speaker without censoring or softening.'
    : '- Translate naturally and accurately matching the speaker tone.';

  const prompt = [
    `You are an expert cinema subtitle transcriber and translator. Listen carefully to the ENTIRE audio clip (duration ≈ ${estDuration}s), including soft whispers and dialogue over background music.`,
    srcLangHint,
    `Target language: ${targetLangCfg.targetLabel}. ${targetLangCfg.targetInstruction}`,
    'Rules:',
    '- Output strictly valid JSON matching the schema.',
    '- Timestamps `start` and `end` must be in seconds relative to 0.0 of this audio clip, accurate to 0.1s, strictly within [0, clip_duration], with end > start.',
    '- NEVER invent speech during pure silence or pure instrumental music. If there is no spoken human dialogue, return `"segments": []`.',
    '- Put the original spoken transcription in `sourceText` and the translated text in `arabicText` (even when target language is not Arabic).',
    '- Identify `speakerType` as one of: "male", "female", "child", "elder", and short `speakerTone` (e.g., "هادئ", "حماسي", "حزين", "طبيعي").',
    standardsRule,
    verbatimRule,
  ].join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      detectedLanguage: { type: 'STRING' },
      sourceDialect: { type: 'STRING' },
      segments: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            start: { type: 'NUMBER' },
            end: { type: 'NUMBER' },
            sourceText: { type: 'STRING' },
            arabicText: { type: 'STRING' },
            speakerId: { type: 'STRING' },
            speakerType: { type: 'STRING' },
            speakerTone: { type: 'STRING' },
            confidence: { type: 'NUMBER' },
          },
          required: ['start', 'end', 'sourceText', 'arabicText'],
        },
      },
    },
    required: ['segments'],
  };

  const safetySettings = params.uncensoredMode
    ? [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
      ]
    : undefined;

  const chosen = normalizeModelName(params.model);
  const keyTag = getKeyCacheTag(cleanedKey);
  const cachedVerifiedModel = loadCachedVerifiedModel(keyTag);
  const isAqStyleKey = /^AQ\./i.test(cleanedKey);
  const candidates: string[] = [];
  if (isAqStyleKey && cachedVerifiedModel && !candidates.includes(cachedVerifiedModel)) {
    candidates.push(cachedVerifiedModel);
  }
  if (chosen && chosen !== 'gemini-3.5-transcribe' && !candidates.includes(chosen)) {
    candidates.push(chosen);
  }
  if (cachedVerifiedModel && !candidates.includes(cachedVerifiedModel)) {
    candidates.push(cachedVerifiedModel);
  }
  const fallbackPool = isAqStyleKey
    ? ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite']
    : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  for (const fallback of fallbackPool) {
    if (!candidates.includes(fallback)) candidates.push(fallback);
  }

  let lastErr: any = null;
  let sawDailyQuota = false;
  let lastRetryAfterSec: number | undefined;

  for (const modelName of candidates) {
    if (isModelCoolingDown(modelName, cleanedKey)) {
      continue;
    }

    try {
      const requestBody: Record<string, unknown> = {
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      };
      if (safetySettings) {
        requestBody.safetySettings = safetySettings;
      }

      const rawResp = await fetchGeminiJson(modelName, cleanedKey, requestBody, 95000, params.signal);
      const textOut: string =
        rawResp?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p?.text || '')
          .join('')
          .trim() || '';

      if (!textOut) {
        return {
          success: true,
          data: { detectedLanguage: 'en', duration: estDuration, segments: [] },
        };
      }

      let parsed: any = null;
      try {
        parsed = JSON.parse(textOut);
      } catch {
        const jsonMatch = textOut.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsed = JSON.parse(jsonMatch[0]);
        }
      }

      const rawSegments = Array.isArray(parsed?.segments) ? parsed.segments : [];
      const cleanedSegments = rawSegments
        .filter((s: any) => s && typeof s.arabicText === 'string' && !isNonSpeechHallucination(s.arabicText))
        .map((s: any) => {
          const start = Math.max(0, Number(s.start) || 0);
          const end = Math.max(start + 0.3, Math.min(estDuration + 2, Number(s.end) || start + 2));
          const spType =
            s.speakerType === 'female' || s.speakerType === 'child' || s.speakerType === 'elder'
              ? s.speakerType
              : 'male';
          return {
            start: Number(start.toFixed(2)),
            end: Number(end.toFixed(2)),
            sourceText: String(s.sourceText || '').trim(),
            arabicText: String(s.arabicText || '').trim(),
            confidence: typeof s.confidence === 'number' ? s.confidence : 0.96,
            speakerId: s.speakerId ? String(s.speakerId) : undefined,
            speakerType: spType as 'male' | 'female' | 'child' | 'elder',
            speakerTone: s.speakerTone ? String(s.speakerTone) : 'طبيعي',
          };
        });

      return {
        success: true,
        data: {
          detectedLanguage: String(parsed?.detectedLanguage || 'en'),
          sourceDialect: parsed?.sourceDialect ? String(parsed.sourceDialect) : undefined,
          duration: estDuration,
          segments: cleanedSegments,
        },
      };
    } catch (err: any) {
      if (err?.name === 'AbortError' || params.signal?.aborted) throw err;
      lastErr = err;
      const errMsg = String(err?.message || err || '');
      const quotaInfo = parseQuotaDetails(err?.status || 0, errMsg);
      if (quotaInfo.isQuota) {
        setModelCooldown(modelName, cleanedKey, quotaInfo.cooldownMs, quotaInfo.isDaily);
        if (quotaInfo.isDaily) sawDailyQuota = true;
        if (quotaInfo.retryDelayMs) {
          lastRetryAfterSec = Math.ceil(quotaInfo.retryDelayMs / 1000);
        }
        continue;
      }
      if (errMsg.includes('API_KEY_INVALID') || err?.status === 401 || err?.status === 403) {
        const authErr: any = new Error(
          'مفتاح Gemini API غير صالح أو مقيّد الصلاحيات. يرجى مراجعة المفتاح في إعدادات المحرك.'
        );
        authErr.status = err?.status || 403;
        throw authErr;
      }
      // Try next fallback model on 404/500/503
      continue;
    }
  }

  if (lastErr) {
    const errMsg = String(lastErr?.message || lastErr || '');
    const quotaInfo = parseQuotaDetails(lastErr?.status || 0, errMsg);
    if (quotaInfo.isQuota || sawDailyQuota) {
      const qErr: any = new Error(
        sawDailyQuota
          ? 'تم الوصول إلى حد الاستخدام المجاني اليومي لمفتاح Gemini API (429 Daily Quota). أضف مفتاحاً احتياطياً للاستكمال الفوري.'
          : 'تم الوصول إلى الحد المؤقت لطلبات مفتاح Gemini API (429). جاري التبديل أو يمكنك المحاولة بعد قليل.'
      );
      qErr.status = 429;
      qErr.isQuotaError = true;
      qErr.isDailyQuota = sawDailyQuota || quotaInfo.isDaily;
      if (lastRetryAfterSec) qErr.retryAfterSeconds = lastRetryAfterSec;
      throw qErr;
    }
    throw lastErr;
  }

  const allCoolingErr: any = new Error(
    'جميع نماذج الترجمة وصلت للحد المؤقت على هذا المفتاح (429). أضف مفتاحاً احتياطياً أو انتظر قليلاً.'
  );
  allCoolingErr.status = 429;
  allCoolingErr.isQuotaError = true;
  allCoolingErr.isDailyQuota = sawDailyQuota;
  throw allCoolingErr;
}

export interface ClientTtsParams {
  text: string;
  voice?: string;
  speakerType?: 'male' | 'female' | 'child' | 'elder';
  speakerTone?: string;
  targetDialect?: string;
  targetLanguage?: string;
  customTargetLanguage?: string;
  apiKey?: string;
  model?: string;
}

/**
 * Generates dubbed speech WAV base64 directly from the browser via Gemini TTS REST API
 * using the visitor's own Gemini API key.
 */
export async function generateTtsClient(params: ClientTtsParams): Promise<{
  success: boolean;
  audioBase64: string | null;
  status?: number;
  isQuotaError?: boolean;
}> {
  const cleanedKey = cleanApiKey(params.apiKey);
  if (!cleanedKey || cleanedKey.length < 6 || !params.text?.trim()) {
    return { success: false, audioBase64: null };
  }

  const targetLangCfg = resolveTargetLanguageInstructions(
    params.targetLanguage,
    params.customTargetLanguage,
    params.targetDialect || 'msa'
  );

  const speakerType = params.speakerType || 'male';
  const targetVoice =
    params.voice ||
    (speakerType === 'female'
      ? 'Kore'
      : speakerType === 'child'
      ? 'Zephyr'
      : speakerType === 'elder'
      ? 'Charon'
      : 'Fenrir');

  const ttsModels: string[] = [];
  const requested = params.model ? params.model.trim().replace(/^models\//, '') : '';
  if (requested && requested !== 'default' && requested !== 'custom' && requested.includes('tts')) {
    ttsModels.push(requested);
  }
  for (const m of ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts']) {
    if (!ttsModels.includes(m)) ttsModels.push(m);
  }

  let sawQuota = false;

  for (const ttsModel of ttsModels) {
    try {
      const langPrompt = targetLangCfg.isArabic
        ? `Speak naturally in ${targetLangCfg.targetLabel}`
        : `Speak naturally in fluent ${targetLangCfg.targetEnglishName}`;
      const personaHint =
        speakerType === 'female'
          ? 'warm adult female voice'
          : speakerType === 'child'
          ? 'young lively child voice'
          : speakerType === 'elder'
          ? 'deep wise elder voice'
          : 'confident adult male voice';
      const toneHint = params.speakerTone ? `, tone: ${params.speakerTone}` : '';

      const resp = await fetchGeminiJson(
        ttsModel,
        cleanedKey,
        {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `[${langPrompt}, ${personaHint}${toneHint}]: ${params.text.trim()}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: targetVoice,
                },
              },
            },
          },
        },
        35000
      );

      const inlineData = resp?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const rawAudioBase64: string | undefined = inlineData?.data;
      const returnedMime: string = String(inlineData?.mimeType || '');

      if (rawAudioBase64) {
        if (returnedMime.includes('mp3') || returnedMime.includes('mpeg') || returnedMime.includes('wav')) {
          return { success: true, audioBase64: rawAudioBase64 };
        }
        // Parse sample rate if provided (e.g., audio/L16;codec=pcm;rate=24000)
        const rateMatch = returnedMime.match(/rate=(\d+)/i);
        const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) || 24000 : 24000;
        const pcmBytes = base64ToUint8Array(rawAudioBase64);
        const wavBase64 = await wrapPcm16ToWavBase64(pcmBytes, sampleRate);
        return { success: true, audioBase64: wavBase64 };
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (err?.status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        sawQuota = true;
      }
    }
  }

  return {
    success: false,
    audioBase64: null,
    status: sawQuota ? 429 : 500,
    isQuotaError: sawQuota,
  };
}
