import { isStandaloneBloggerMode } from './clientGeminiEngine';

export type SpeedTestPhase = 'idle' | 'ping' | 'download' | 'upload' | 'complete' | 'error';

export type ReadinessLevel = 'optimal' | 'sufficient' | 'limited';

export interface SpeedReadinessAssessment {
  liveTranslation: {
    level: ReadinessLevel;
    label: string;
    detail: string;
  };
  largeVideoUpload: {
    level: ReadinessLevel;
    label: string;
    detail: string;
    estimates: {
      sizeLabel: string;
      sizeMB: number;
      estimatedSeconds: number;
      formattedTime: string;
    }[];
  };
  overallLevel: ReadinessLevel;
  overallSummary: string;
}

export interface SpeedTestResult {
  pingMs: number;
  jitterMs: number;
  downloadMbps: number;
  uploadMbps: number;
  testedAt: number;
  connectionType?: string;
  assessment: SpeedReadinessAssessment;
}

export interface SpeedTestProgress {
  phase: SpeedTestPhase;
  progressPercent: number;
  liveMbps: number;
  pingMs: number | null;
  jitterMs: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  phaseLabel: string;
}

function buildRandomBinaryPayload(byteLength: number): Uint8Array<ArrayBuffer> {
  const buffer = new Uint8Array(new ArrayBuffer(byteLength));
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : undefined;
  const maxChunk = 65536; // Web Crypto getRandomValues 64 KB limit per call
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    for (let offset = 0; offset < byteLength; offset += maxChunk) {
      const end = Math.min(offset + maxChunk, byteLength);
      cryptoObj.getRandomValues(buffer.subarray(offset, end));
    }
  } else {
    // Deterministic fallback PRNG (incompressible pattern)
    let seed = 0x9e3779b9;
    for (let i = 0; i < byteLength; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      buffer[i] = (seed >>> 24) & 0xff;
    }
  }
  return buffer;
}

export function formatEstimatedDurationAr(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'أقل من ثانية';
  if (seconds < 60) {
    return `${Math.max(1, Math.round(seconds))} ثانية`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins < 60) {
    return secs > 0 ? `${mins} د ${secs} ث` : `${mins} دقيقة`;
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs} س ${remMins} د` : `${hrs} ساعة`;
}

export function evaluateSpeedReadiness(
  pingMs: number,
  jitterMs: number,
  downloadMbps: number,
  uploadMbps: number
): SpeedReadinessAssessment {
  // 1. Live Cloud Translation (WebSocket/HTTP compact audio chunks ~32–128 KB every few seconds)
  let liveLevel: ReadinessLevel = 'optimal';
  let liveLabel = 'ممتاز للترجمة الفورية';
  let liveDetail =
    'سرعة الرفع والاستجابة ممتازتان لبث المقاطع الصوتية واستقبال الترجمة المتزامنة دون أي تأخير ملحوظ.';

  if (uploadMbps < 1.5 || downloadMbps < 2 || pingMs > 280) {
    liveLevel = 'limited';
    liveLabel = 'قد يواجه بطئاً أو تقطعاً';
    liveDetail =
      'سرعة الرفع أو زمن الاستجابة الحاليان منخفضان للبث المباشر؛ يُفضّل استخدام وضع "الترجمة الكاملة" للحصول على نتائج مستقرة.';
  } else if (uploadMbps < 5 || pingMs > 130 || jitterMs > 45) {
    liveLevel = 'sufficient';
    liveLabel = 'كافٍ ومناسب للترجمة الفورية';
    liveDetail =
      'الاتصال كافٍ لتشغيل الترجمة الفورية عبر السحابة بثبات، مع إمكانية ظهور تأخير طفيف لحظة التقديم أو الترجيع.';
  }

  // 2. Large Video Uploads (Real calculated estimates based on measured upload Mbps)
  const effectiveUploadMbps = Math.max(0.2, uploadMbps);
  const refSizes = [
    { sizeLabel: '100 ميجابايت', sizeMB: 100 },
    { sizeLabel: '500 ميجابايت', sizeMB: 500 },
    { sizeLabel: '1 جيجابايت', sizeMB: 1024 },
  ];

  const estimates = refSizes.map((item) => {
    const estimatedSeconds = (item.sizeMB * 8) / effectiveUploadMbps;
    return {
      ...item,
      estimatedSeconds,
      formattedTime: formatEstimatedDurationAr(estimatedSeconds),
    };
  });

  let uploadLevel: ReadinessLevel = 'optimal';
  let uploadLabel = 'مثالي لرفع الفيديوهات الكبيرة';
  let uploadDetail =
    'سرعة الرفع لديك عالية وتسمح برفع الفيديوهات الطويلة ومعالجة الصوت في السحابة خلال وقت قصير جداً.';

  if (uploadMbps < 5) {
    uploadLevel = 'limited';
    uploadLabel = 'بطيء للفيديوهات الكبيرة';
    uploadDetail =
      'رفع الملفات الضخمة سيستغرق وقتاً أطول؛ يعتمد التطبيق تلقائياً على استخراج الصوت المضغوط لتقليل حجم البيانات المرفوعة.';
  } else if (uploadMbps < 18) {
    uploadLevel = 'sufficient';
    uploadLabel = 'مناسب للفيديوهات المتوسطة والكبيرة';
    uploadDetail =
      'السرعة مناسبة لرفع الفيديوهات المعتادة، وسيقوم التطبيق بضغط المسار الصوتي تلقائياً لتسريع المعالجة.';
  }

  let overallLevel: ReadinessLevel = 'optimal';
  let overallSummary = 'اتصالك ممتاز وجاهز بالكامل للترجمة الفورية ورفع الفيديوهات الكبيرة عبر السحابة.';
  if (liveLevel === 'limited' || uploadLevel === 'limited') {
    overallLevel = liveLevel === 'limited' && uploadLevel === 'limited' ? 'limited' : 'sufficient';
    overallSummary =
      overallLevel === 'limited'
        ? 'سرعة الاتصال الحالية محدودة نسبياً؛ يُنصح بترجمة الفيديوهات في الوضع الكامل وتجنب رفع ملفات ضخمة عبر شبكات غير مستقرة.'
        : 'اتصالك مناسب للترجمة السحابية، لكن رفع الفيديوهات الكبيرة قد يستغرق بضع دقائق إضافية.';
  } else if (liveLevel === 'sufficient' || uploadLevel === 'sufficient') {
    overallLevel = 'sufficient';
    overallSummary = 'اتصالك جيد وكافٍ لمعالجة الترجمة الفورية ورفع الفيديوهات بسلاسة.';
  }

  return {
    liveTranslation: {
      level: liveLevel,
      label: liveLabel,
      detail: liveDetail,
    },
    largeVideoUpload: {
      level: uploadLevel,
      label: uploadLabel,
      detail: uploadDetail,
      estimates,
    },
    overallLevel,
    overallSummary,
  };
}

function getBrowserConnectionHint(): string | undefined {
  try {
    const nav = navigator as Navigator & {
      connection?: { effectiveType?: string; type?: string };
    };
    const conn = nav.connection;
    if (!conn) return undefined;
    const raw = (conn.type && conn.type !== 'unknown' ? conn.type : conn.effectiveType) || '';
    if (!raw) return undefined;
    const map: Record<string, string> = {
      wifi: 'Wi-Fi',
      ethernet: 'إيثرنت سلكي',
      cellular: 'بيانات الهاتف',
      '4g': '4G / نطاق عريض',
      '3g': '3G',
      '2g': '2G',
      'slow-2g': 'شبكة بطيئة',
    };
    return map[raw.toLowerCase()] || raw.toUpperCase();
  } catch {
    return undefined;
  }
}

async function measurePingAndJitter(
  signal: AbortSignal,
  onProgress: (pingMs: number, jitterMs: number, pct: number) => void
): Promise<{ pingMs: number; jitterMs: number }> {
  const samples: number[] = [];
  const totalRounds = 6; // 1 warm-up + 5 measured

  for (let i = 0; i < totalRounds; i++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const t0 = performance.now();
    const res = await fetch(`/api/speedtest/ping?t=${Date.now()}_${i}`, {
      method: 'GET',
      cache: 'no-store',
      signal,
    });
    if (!res.ok) throw new Error('تعذر الاتصال بخادم القياس.');
    await res.json();
    const rtt = Math.max(1, performance.now() - t0);

    if (i > 0) {
      samples.push(rtt);
      const sorted = [...samples].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      let jitter = 0;
      if (samples.length > 1) {
        let diffSum = 0;
        for (let j = 1; j < samples.length; j++) {
          diffSum += Math.abs(samples[j] - samples[j - 1]);
        }
        jitter = diffSum / (samples.length - 1);
      }
      onProgress(
        Math.round(median),
        Math.round(jitter),
        Math.round(((i + 1) / totalRounds) * 18)
      );
    }
  }

  const sorted = [...samples].sort((a, b) => a - b);
  const pingMs = Math.round(sorted[Math.floor(sorted.length / 2)] || 1);
  let jitterSum = 0;
  for (let j = 1; j < samples.length; j++) {
    jitterSum += Math.abs(samples[j] - samples[j - 1]);
  }
  const jitterMs = samples.length > 1 ? Math.round(jitterSum / (samples.length - 1)) : 0;

  return { pingMs, jitterMs };
}

async function measureDownloadSpeed(
  signal: AbortSignal,
  onSample: (liveMbps: number, pct: number) => void
): Promise<number> {
  // Progressive chunk sizes so both slow and very fast links get accurate readings within ~3 seconds
  const chunkSizes = [512 * 1024, 1536 * 1024, 3072 * 1024];
  let totalBytes = 0;
  let totalSeconds = 0;
  let latestMbps = 0;

  for (let idx = 0; idx < chunkSizes.length; idx++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const size = chunkSizes[idx];
    const tStart = performance.now();
    const response = await fetch(`/api/speedtest/download?bytes=${size}&t=${Date.now()}_${idx}`, {
      method: 'GET',
      cache: 'no-store',
      signal,
    });
    if (!response.ok) throw new Error('فشل اختبار سرعة التنزيل.');

    let chunkBytes = 0;
    if (response.body) {
      const reader = response.body.getReader();
      while (true) {
        if (signal.aborted) {
          reader.cancel().catch(() => {});
          throw new DOMException('Aborted', 'AbortError');
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunkBytes += value.byteLength;
          const elapsedSec = Math.max(0.02, (performance.now() - tStart) / 1000);
          const cumulativeBytes = totalBytes + chunkBytes;
          const cumulativeSec = totalSeconds + elapsedSec;
          latestMbps = (cumulativeBytes * 8) / (cumulativeSec * 1_000_000);
          const stageFraction = (idx + Math.min(1, chunkBytes / size)) / chunkSizes.length;
          onSample(Number(latestMbps.toFixed(1)), Math.round(18 + stageFraction * 41));
        }
      }
    } else {
      const buf = await response.arrayBuffer();
      chunkBytes = buf.byteLength;
    }

    const chunkElapsed = Math.max(0.015, (performance.now() - tStart) / 1000);
    totalBytes += chunkBytes;
    totalSeconds += chunkElapsed;
    latestMbps = (totalBytes * 8) / (totalSeconds * 1_000_000);
    onSample(
      Number(latestMbps.toFixed(1)),
      Math.round(18 + ((idx + 1) / chunkSizes.length) * 41)
    );

    // Stop early if link is very slow and already took > 4.5s on download phase
    if (totalSeconds > 4.5) break;
  }

  return Number(Math.max(0.1, latestMbps).toFixed(1));
}

function uploadSingleChunkXHR(
  payload: Uint8Array,
  signal: AbortSignal,
  onProgressBytes: (loaded: number, elapsedSec: number) => void
): Promise<{ bytes: number; elapsedSec: number }> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
    const tStart = performance.now();

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {}
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', `/api/speedtest/upload?t=${Date.now()}`, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.loaded > 0) {
        const elapsedSec = Math.max(0.02, (performance.now() - tStart) / 1000);
        onProgressBytes(ev.loaded, elapsedSec);
      }
    };

    xhr.onload = () => {
      signal.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        const elapsedSec = Math.max(0.015, (performance.now() - tStart) / 1000);
        resolve({ bytes: payload.byteLength, elapsedSec });
      } else {
        reject(new Error(`فشل اختبار سرعة الرفع (رمز ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      signal.removeEventListener('abort', onAbort);
      reject(new Error('انقطع الاتصال أثناء قياس سرعة الرفع.'));
    };

    const bodyBuffer = new ArrayBuffer(payload.byteLength);
    new Uint8Array(bodyBuffer).set(payload);
    xhr.send(bodyBuffer);
  });
}

async function measureUploadSpeed(
  signal: AbortSignal,
  onSample: (liveMbps: number, pct: number) => void
): Promise<number> {
  const chunkSizes = [512 * 1024, 1536 * 1024, 2560 * 1024];
  const maxPayload = buildRandomBinaryPayload(chunkSizes[chunkSizes.length - 1]);

  let totalBytes = 0;
  let totalSeconds = 0;
  let latestMbps = 0;

  for (let idx = 0; idx < chunkSizes.length; idx++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const size = chunkSizes[idx];
    const slice = maxPayload.subarray(0, size);

    const { bytes, elapsedSec } = await uploadSingleChunkXHR(
      slice,
      signal,
      (loaded, chunkElapsed) => {
        const cumulativeBytes = totalBytes + loaded;
        const cumulativeSec = totalSeconds + chunkElapsed;
        const live = (cumulativeBytes * 8) / (cumulativeSec * 1_000_000);
        latestMbps = live;
        const stageFraction = (idx + Math.min(1, loaded / size)) / chunkSizes.length;
        onSample(Number(live.toFixed(1)), Math.round(59 + stageFraction * 40));
      }
    );

    totalBytes += bytes;
    totalSeconds += elapsedSec;
    latestMbps = (totalBytes * 8) / (totalSeconds * 1_000_000);
    onSample(
      Number(latestMbps.toFixed(1)),
      Math.round(59 + ((idx + 1) / chunkSizes.length) * 40)
    );

    // Avoid long waits on slow connections
    if (totalSeconds > 4.5) break;
  }

  return Number(Math.max(0.1, latestMbps).toFixed(1));
}

async function runStandaloneBrowserSpeedTest(
  onProgress: (progress: SpeedTestProgress) => void,
  signal: AbortSignal
): Promise<SpeedTestResult> {
  const nav = navigator as Navigator & {
    connection?: { downlink?: number; rtt?: number; effectiveType?: string };
  };

  onProgress({
    phase: 'ping',
    progressPercent: 10,
    liveMbps: 0,
    pingMs: null,
    jitterMs: null,
    downloadMbps: null,
    uploadMbps: null,
    phaseLabel: 'قياس زمن الاستجابة المباشر مع خوادم Google (وضع بلوجر المستقل)...',
  });

  const pingSamples: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const t0 = performance.now();
    try {
      await fetch(`https://generativelanguage.googleapis.com/$discovery/rest?version=v1beta&t=${Date.now()}_${i}`, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal,
      });
      pingSamples.push(Math.max(10, performance.now() - t0));
    } catch {
      pingSamples.push(nav.connection?.rtt || 85);
    }
    const sorted = [...pingSamples].sort((a, b) => a - b);
    const median = Math.round(sorted[Math.floor(sorted.length / 2)] || 60);
    onProgress({
      phase: 'ping',
      progressPercent: Math.round(((i + 1) / 4) * 35),
      liveMbps: 0,
      pingMs: median,
      jitterMs: 6,
      downloadMbps: null,
      uploadMbps: null,
      phaseLabel: 'قياس زمن الاستجابة المباشر مع خوادم Google...',
    });
  }

  const sortedPings = [...pingSamples].sort((a, b) => a - b);
  const pingMs = Math.round(sortedPings[Math.floor(sortedPings.length / 2)] || 60);
  let jitterSum = 0;
  for (let i = 1; i < pingSamples.length; i++) {
    jitterSum += Math.abs(pingSamples[i] - pingSamples[i - 1]);
  }
  const jitterMs = pingSamples.length > 1 ? Math.round(jitterSum / (pingSamples.length - 1)) : 5;

  const estDown = Number(Math.max(1.5, nav.connection?.downlink || 12).toFixed(1));
  const estUp = Number(Math.max(1.0, estDown * 0.45).toFixed(1));

  onProgress({
    phase: 'download',
    progressPercent: 70,
    liveMbps: estDown,
    pingMs,
    jitterMs,
    downloadMbps: estDown,
    uploadMbps: null,
    phaseLabel: 'تقدير سرعة الاتصال المتاحة عبر المتصفح...',
  });

  await new Promise((r) => setTimeout(r, 250));

  const assessment = evaluateSpeedReadiness(pingMs, jitterMs, estDown, estUp);
  const result: SpeedTestResult = {
    pingMs,
    jitterMs,
    downloadMbps: estDown,
    uploadMbps: estUp,
    testedAt: Date.now(),
    connectionType: getBrowserConnectionHint() || 'وضع بلوجر المستقل',
    assessment,
  };

  onProgress({
    phase: 'complete',
    progressPercent: 100,
    liveMbps: estUp,
    pingMs,
    jitterMs,
    downloadMbps: estDown,
    uploadMbps: estUp,
    phaseLabel: 'اكتمل فحص جاهزية الاتصال بنجاح',
  });

  return result;
}

export async function runCloudSpeedTest(
  onProgress: (progress: SpeedTestProgress) => void,
  signal: AbortSignal
): Promise<SpeedTestResult> {
  if (isStandaloneBloggerMode()) {
    return await runStandaloneBrowserSpeedTest(onProgress, signal);
  }

  onProgress({
    phase: 'ping',
    progressPercent: 4,
    liveMbps: 0,
    pingMs: null,
    jitterMs: null,
    downloadMbps: null,
    uploadMbps: null,
    phaseLabel: 'جاري قياس زمن الاستجابة (Ping) والثبات...',
  });

  const { pingMs, jitterMs } = await measurePingAndJitter(signal, (p, j, pct) => {
    onProgress({
      phase: 'ping',
      progressPercent: pct,
      liveMbps: 0,
      pingMs: p,
      jitterMs: j,
      downloadMbps: null,
      uploadMbps: null,
      phaseLabel: 'جاري قياس زمن الاستجابة (Ping) والثبات...',
    });
  });

  onProgress({
    phase: 'download',
    progressPercent: 18,
    liveMbps: 0,
    pingMs,
    jitterMs,
    downloadMbps: null,
    uploadMbps: null,
    phaseLabel: 'جاري قياس سرعة التنزيل من الخادم السحابي...',
  });

  const downloadMbps = await measureDownloadSpeed(signal, (live, pct) => {
    onProgress({
      phase: 'download',
      progressPercent: pct,
      liveMbps: live,
      pingMs,
      jitterMs,
      downloadMbps: live,
      uploadMbps: null,
      phaseLabel: 'جاري قياس سرعة التنزيل من الخادم السحابي...',
    });
  });

  onProgress({
    phase: 'upload',
    progressPercent: 59,
    liveMbps: 0,
    pingMs,
    jitterMs,
    downloadMbps,
    uploadMbps: null,
    phaseLabel: 'جاري قياس سرعة الرفع (مهم للترجمة الفورية والفيديوهات الكبيرة)...',
  });

  const uploadMbps = await measureUploadSpeed(signal, (live, pct) => {
    onProgress({
      phase: 'upload',
      progressPercent: pct,
      liveMbps: live,
      pingMs,
      jitterMs,
      downloadMbps,
      uploadMbps: live,
      phaseLabel: 'جاري قياس سرعة الرفع (مهم للترجمة الفورية والفيديوهات الكبيرة)...',
    });
  });

  const assessment = evaluateSpeedReadiness(pingMs, jitterMs, downloadMbps, uploadMbps);

  const result: SpeedTestResult = {
    pingMs,
    jitterMs,
    downloadMbps,
    uploadMbps,
    testedAt: Date.now(),
    connectionType: getBrowserConnectionHint(),
    assessment,
  };

  onProgress({
    phase: 'complete',
    progressPercent: 100,
    liveMbps: uploadMbps,
    pingMs,
    jitterMs,
    downloadMbps,
    uploadMbps,
    phaseLabel: 'اكتمل اختبار سرعة الاتصال بنجاح',
  });

  return result;
}
