import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Gauge,
  ArrowDown,
  ArrowUp,
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Play,
  RotateCcw,
  Square,
  Cloud,
  UploadCloud,
} from 'lucide-react';
import {
  runCloudSpeedTest,
  SpeedTestProgress,
  SpeedTestResult,
  ReadinessLevel,
} from '../utils/speedTest';
import { uiSounds } from '../utils/soundEffects';

interface SpeedTestModalProps {
  isOpen: boolean;
  onClose: () => void;
  lastResult: SpeedTestResult | null;
  onResultReady: (result: SpeedTestResult) => void;
}

const GAUGE_TICKS = [0, 5, 15, 30, 60, 100, 250];

/**
 * Piecewise-linear mapping so both slow (1–15 Mbps) and gigabit-class (100–250+ Mbps) links
 * occupy a clear, readable visual range on the dial.
 */
function mbpsToGaugeRatio(mbps: number): number {
  if (!Number.isFinite(mbps) || mbps <= 0) return 0;
  const maxTick = GAUGE_TICKS[GAUGE_TICKS.length - 1];
  if (mbps >= maxTick) return 1;

  for (let i = 0; i < GAUGE_TICKS.length - 1; i++) {
    const low = GAUGE_TICKS[i];
    const high = GAUGE_TICKS[i + 1];
    if (mbps >= low && mbps <= high) {
      const segStart = i / (GAUGE_TICKS.length - 1);
      const segWidth = 1 / (GAUGE_TICKS.length - 1);
      return segStart + ((mbps - low) / (high - low)) * segWidth;
    }
  }
  return 0;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}

function getReadinessStyles(level: ReadinessLevel) {
  if (level === 'optimal') {
    return {
      icon: CheckCircle2,
      textClass: 'text-[#0C822E] dark:text-[#56D364]',
      bgClass: 'bg-[#0C822E]/8 dark:bg-[#0C822E]/15 border-[#0C822E]/25 dark:border-[#56D364]/25',
    };
  }
  if (level === 'sufficient') {
    return {
      icon: AlertTriangle,
      textClass: 'text-[#B45309] dark:text-[#FBBF24]',
      bgClass: 'bg-[#D97706]/8 dark:bg-[#D97706]/15 border-[#D97706]/25 dark:border-[#FBBF24]/25',
    };
  }
  return {
    icon: XCircle,
    textClass: 'text-[#B91C1C] dark:text-[#F87171]',
    bgClass: 'bg-[#DC2626]/8 dark:bg-[#DC2626]/15 border-[#DC2626]/25 dark:border-[#F87171]/25',
  };
}

export const SpeedTestModal: React.FC<SpeedTestModalProps> = ({
  isOpen,
  onClose,
  lastResult,
  onResultReady,
}) => {
  const abortControllerRef = useRef<AbortController | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<SpeedTestProgress>({
    phase: lastResult ? 'complete' : 'idle',
    progressPercent: lastResult ? 100 : 0,
    liveMbps: lastResult ? lastResult.downloadMbps : 0,
    pingMs: lastResult ? lastResult.pingMs : null,
    jitterMs: lastResult ? lastResult.jitterMs : null,
    downloadMbps: lastResult ? lastResult.downloadMbps : null,
    uploadMbps: lastResult ? lastResult.uploadMbps : null,
    phaseLabel: lastResult
      ? 'آخر نتيجة مسجّلة في هذه الجلسة'
      : 'اضغط "ابدأ الاختبار" لقياس سرعة الاتصال بالخادم السحابي',
  });

  // Sync displayed state with lastResult when modal opens and not actively running
  useEffect(() => {
    if (isOpen && progress.phase !== 'ping' && progress.phase !== 'download' && progress.phase !== 'upload') {
      if (lastResult) {
        setProgress({
          phase: 'complete',
          progressPercent: 100,
          liveMbps: lastResult.downloadMbps,
          pingMs: lastResult.pingMs,
          jitterMs: lastResult.jitterMs,
          downloadMbps: lastResult.downloadMbps,
          uploadMbps: lastResult.uploadMbps,
          phaseLabel: 'اكتمل اختبار سرعة الاتصال بالخادم السحابي',
        });
      }
      setErrorMessage(null);
    }
  }, [isOpen, lastResult]);

  // Abort active test cleanly if modal closes or unmounts
  useEffect(() => {
    if (!isOpen && abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [isOpen]);

  // Escape key to close
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const isRunning =
    progress.phase === 'ping' || progress.phase === 'download' || progress.phase === 'upload';

  const handleStopTest = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    uiSounds.playAction();
    setProgress((prev) => ({
      ...prev,
      phase: lastResult ? 'complete' : 'idle',
      progressPercent: lastResult ? 100 : 0,
      liveMbps: lastResult ? lastResult.downloadMbps : 0,
      pingMs: lastResult ? lastResult.pingMs : null,
      jitterMs: lastResult ? lastResult.jitterMs : null,
      downloadMbps: lastResult ? lastResult.downloadMbps : null,
      uploadMbps: lastResult ? lastResult.uploadMbps : null,
      phaseLabel: 'تم إيقاف الاختبار.',
    }));
  };

  const handleClose = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    onClose();
  };

  const handleStartTest = async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setErrorMessage(null);
    uiSounds.playAction();

    try {
      const result = await runCloudSpeedTest((p) => {
        setProgress(p);
      }, controller.signal);

      abortControllerRef.current = null;
      onResultReady(result);
      uiSounds.playSuccess();
    } catch (err: any) {
      abortControllerRef.current = null;
      if (err?.name === 'AbortError') {
        return;
      }
      setErrorMessage(err?.message || 'تعذر إتمام اختبار السرعة. تحقق من اتصالك بالإنترنت وأعد المحاولة.');
      setProgress((prev) => ({
        ...prev,
        phase: 'error',
        phaseLabel: 'تعذر إتمام الاختبار',
      }));
    }
  };

  if (!isOpen) return null;

  // Dial geometry (220-degree arc from -110deg to +110deg)
  const cx = 150;
  const cy = 136;
  const radius = 104;
  const startAngle = -110;
  const endAngle = 110;
  const totalSweep = endAngle - startAngle;

  const displayedMbps =
    progress.phase === 'download' || progress.phase === 'upload'
      ? progress.liveMbps
      : progress.phase === 'complete' && lastResult
      ? lastResult.downloadMbps
      : 0;

  const gaugeRatio = mbpsToGaugeRatio(displayedMbps);
  const activeEndAngle = startAngle + Math.max(0.005, gaugeRatio) * totalSweep;
  const bgArcPath = describeArc(cx, cy, radius, startAngle, endAngle);
  const activeArcPath =
    displayedMbps > 0 ? describeArc(cx, cy, radius, startAngle, activeEndAngle) : '';

  const activeStrokeColor =
    progress.phase === 'upload'
      ? '#0EA5E9'
      : progress.phase === 'download'
      ? '#10B981'
      : '#009CE6';

  const activeMetricCaption =
    progress.phase === 'upload'
      ? 'سرعة الرفع الحالية'
      : progress.phase === 'download'
      ? 'سرعة التنزيل الحالية'
      : progress.phase === 'ping'
      ? 'قياس زمن الاستجابة'
      : lastResult
      ? 'سرعة التنزيل المقاسة'
      : 'جاهز للقياس';

  const assessment = progress.phase === 'complete' ? lastResult?.assessment || null : null;

  return (
    <div
      className="fixed inset-0 z-[20000] bg-[#041518]/75 backdrop-blur-md flex items-center justify-center p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="speed-test-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto custom-scrollbar rounded-2xl bg-[#F2FAFB] dark:bg-[#082026] border border-[#9CC8CF] dark:border-[#1E5C68] shadow-2xl text-[#062B31] dark:text-[#F0FAFB]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#CBE4E8] dark:border-[#16444D]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0D4A52] text-white flex items-center justify-center shrink-0">
              <Gauge className="w-5 h-5 text-[#38C6F4]" />
            </div>
            <div className="min-w-0">
              <h2
                id="speed-test-modal-title"
                className="text-base sm:text-lg font-extrabold text-[#062B31] dark:text-white leading-tight truncate"
              >
                اختبار سرعة الإنترنت
              </h2>
              <p className="text-xs text-[#2E5F68] dark:text-[#8DC5CE] mt-0.5 truncate">
                فحص جاهزية الاتصال للترجمة الفورية عبر السحابة ورفع الفيديوهات الكبيرة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-xl btn-fx btn-surface cursor-pointer shrink-0"
            aria-label="إغلاق نافذة اختبار سرعة الإنترنت"
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5">
          {/* Focal Anchor: Live SVG Speedometer Dial */}
          <div className="flex flex-col items-center">
            <div className="relative w-full max-w-[300px] aspect-[300/205] flex items-center justify-center">
              <svg
                viewBox="0 0 300 205"
                className="w-full h-full overflow-visible"
                role="img"
                aria-label={`مقياس السرعة: ${displayedMbps.toFixed(1)} ميجابت في الثانية`}
              >
                <defs>
                  <linearGradient id="speedGaugeGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#0D9488" />
                    <stop offset="55%" stopColor="#009CE6" />
                    <stop offset="100%" stopColor="#38BDF8" />
                  </linearGradient>
                </defs>

                {/* Base track */}
                <path
                  d={bgArcPath}
                  fill="none"
                  stroke="currentColor"
                  className="text-[#CDE5E9] dark:text-[#123942]"
                  strokeWidth="14"
                  strokeLinecap="round"
                />

                {/* Active arc */}
                {activeArcPath && (
                  <path
                    d={activeArcPath}
                    fill="none"
                    stroke={isRunning ? activeStrokeColor : 'url(#speedGaugeGrad)'}
                    strokeWidth="14"
                    strokeLinecap="round"
                    style={{ transition: 'stroke 200ms ease' }}
                  />
                )}

                {/* Scale labels */}
                {GAUGE_TICKS.map((tick, idx) => {
                  const ratio = idx / (GAUGE_TICKS.length - 1);
                  const angle = startAngle + ratio * totalSweep;
                  const outerPt = polarToCartesian(cx, cy, radius + 22, angle);
                  return (
                    <text
                      key={tick}
                      x={outerPt.x}
                      y={outerPt.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="fill-[#517E86] dark:fill-[#76B1BC] text-[10px] font-mono font-bold select-none"
                    >
                      {tick}
                    </text>
                  );
                })}
              </svg>

              {/* Center numeric readout */}
              <div className="absolute inset-x-0 bottom-3 flex flex-col items-center text-center pointer-events-none">
                <span className="text-[11px] font-semibold text-[#3B6D76] dark:text-[#8BC5CF]">
                  {activeMetricCaption}
                </span>
                <div className="flex items-baseline justify-center gap-1.5 mt-0.5" dir="ltr">
                  <span className="font-mono text-4xl sm:text-[42px] font-extrabold tracking-tight text-[#062B31] dark:text-white tabular-nums leading-none">
                    {progress.phase === 'ping' && progress.pingMs !== null
                      ? progress.pingMs
                      : displayedMbps.toFixed(1)}
                  </span>
                  <span className="font-mono text-xs font-bold text-[#3B6D76] dark:text-[#8BC5CF]">
                    {progress.phase === 'ping' ? 'ms' : 'Mbps'}
                  </span>
                </div>
              </div>
            </div>

            {/* Phase Progress Bar & Status Line */}
            <div className="w-full max-w-md space-y-2 mt-1">
              <div className="w-full h-1.5 rounded-full bg-[#D2E8EC] dark:bg-[#10343C] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-[#009CE6] to-[#0D9488] transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.max(0, progress.progressPercent))}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-[#2F5F68] dark:text-[#8FC6D0]">
                <span className="truncate font-medium">{progress.phaseLabel}</span>
                {lastResult?.connectionType && (
                  <span className="shrink-0 font-mono text-[11px] text-[#55848D] dark:text-[#6FA9B4]" dir="ltr">
                    {lastResult.connectionType}
                  </span>
                )}
              </div>
            </div>

            {/* Primary Action Button */}
            <div className="mt-4 flex items-center justify-center gap-3">
              {isRunning ? (
                <button
                  type="button"
                  onClick={handleStopTest}
                  className="px-5 py-2.5 rounded-xl text-sm font-extrabold flex items-center gap-2 cursor-pointer btn-fx btn-magenta whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>إيقاف الاختبار</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartTest}
                  className="px-6 py-2.5 rounded-xl text-sm font-extrabold flex items-center gap-2 cursor-pointer btn-fx btn-sky whitespace-nowrap shrink-0"
                >
                  {lastResult ? (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>إعادة اختبار السرعة</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>ابدأ اختبار السرعة</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Error state */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/10 text-[#991B1B] dark:text-[#FCA5A5] text-xs font-semibold flex items-center gap-2.5">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* 3-Column Metrics Strip (Hairline dividers, tabular numerals, no card nesting) */}
          <div className="grid grid-cols-3 divide-x divide-x-reverse divide-[#CBE4E8] dark:divide-[#16444D] border-y border-[#CBE4E8] dark:border-[#16444D] py-3.5">
            <div className="px-2 sm:px-4 text-center space-y-1">
              <div className="flex items-center justify-center gap-1 text-[11px] sm:text-xs font-bold text-[#32646D] dark:text-[#8BC5CF]">
                <ArrowDown className="w-3.5 h-3.5 text-[#0D9488] dark:text-[#34D399] shrink-0" />
                <span>التنزيل</span>
              </div>
              <div className="font-mono text-lg sm:text-2xl font-extrabold text-[#062B31] dark:text-white tabular-nums" dir="ltr">
                {progress.downloadMbps !== null ? progress.downloadMbps.toFixed(1) : '—'}
                <span className="text-[11px] font-semibold text-[#57868F] dark:text-[#7BB4BF] ml-1">
                  Mbps
                </span>
              </div>
            </div>

            <div className="px-2 sm:px-4 text-center space-y-1">
              <div className="flex items-center justify-center gap-1 text-[11px] sm:text-xs font-bold text-[#32646D] dark:text-[#8BC5CF]">
                <ArrowUp className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8] shrink-0" />
                <span>الرفع</span>
              </div>
              <div className="font-mono text-lg sm:text-2xl font-extrabold text-[#062B31] dark:text-white tabular-nums" dir="ltr">
                {progress.uploadMbps !== null ? progress.uploadMbps.toFixed(1) : '—'}
                <span className="text-[11px] font-semibold text-[#57868F] dark:text-[#7BB4BF] ml-1">
                  Mbps
                </span>
              </div>
            </div>

            <div className="px-2 sm:px-4 text-center space-y-1">
              <div className="flex items-center justify-center gap-1 text-[11px] sm:text-xs font-bold text-[#32646D] dark:text-[#8BC5CF]">
                <Activity className="w-3.5 h-3.5 text-[#005CB9] dark:text-[#60A5FA] shrink-0" />
                <span>الاستجابة</span>
              </div>
              <div className="font-mono text-lg sm:text-2xl font-extrabold text-[#062B31] dark:text-white tabular-nums" dir="ltr">
                {progress.pingMs !== null ? progress.pingMs : '—'}
                <span className="text-[11px] font-semibold text-[#57868F] dark:text-[#7BB4BF] ml-1">
                  ms
                </span>
              </div>
              {progress.jitterMs !== null && (
                <div className="text-[10px] font-mono text-[#5B8A93] dark:text-[#72ABB6] tabular-nums" dir="ltr">
                  Jitter ±{progress.jitterMs} ms
                </div>
              )}
            </div>
          </div>

          {/* Actionable Cloud Translation & Large Video Upload Assessment */}
          {assessment ? (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm font-bold text-[#062B31] dark:text-[#E5F7FA] leading-relaxed">
                {assessment.overallSummary}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Live Cloud Translation Verdict */}
                {(() => {
                  const st = getReadinessStyles(assessment.liveTranslation.level);
                  const StatusIcon = st.icon;
                  return (
                    <div className={`rounded-xl border p-3.5 space-y-1.5 ${st.bgClass}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#062B31] dark:text-white">
                          <Cloud className="w-4 h-4 text-[#009CE6] shrink-0" />
                          <span>الترجمة الفورية السحابية</span>
                        </div>
                        <StatusIcon className={`w-4 h-4 shrink-0 ${st.textClass}`} />
                      </div>
                      <div className={`text-xs font-extrabold ${st.textClass}`}>
                        {assessment.liveTranslation.label}
                      </div>
                      <p className="text-[11px] text-[#285760] dark:text-[#A9DAE2] leading-relaxed">
                        {assessment.liveTranslation.detail}
                      </p>
                    </div>
                  );
                })()}

                {/* Large Video Upload Verdict */}
                {(() => {
                  const st = getReadinessStyles(assessment.largeVideoUpload.level);
                  const StatusIcon = st.icon;
                  return (
                    <div className={`rounded-xl border p-3.5 space-y-1.5 ${st.bgClass}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#062B31] dark:text-white">
                          <UploadCloud className="w-4 h-4 text-[#0D9488] shrink-0" />
                          <span>رفع الفيديوهات الكبيرة</span>
                        </div>
                        <StatusIcon className={`w-4 h-4 shrink-0 ${st.textClass}`} />
                      </div>
                      <div className={`text-xs font-extrabold ${st.textClass}`}>
                        {assessment.largeVideoUpload.label}
                      </div>
                      <p className="text-[11px] text-[#285760] dark:text-[#A9DAE2] leading-relaxed">
                        {assessment.largeVideoUpload.detail}
                      </p>
                    </div>
                  );
                })()}
              </div>

              {/* Estimated Upload Times Table (Clean unboxed rows) */}
              <div className="pt-2 border-t border-[#CBE4E8] dark:border-[#16444D]">
                <div className="text-xs font-bold text-[#2F5F68] dark:text-[#8FC6D0] mb-2">
                  الوقت التقريبي لرفع الفيديو بناءً على سرعة الرفع المقاسة
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {assessment.largeVideoUpload.estimates.map((est) => (
                    <div
                      key={est.sizeMB}
                      className="rounded-lg bg-[#E4F4F6] dark:bg-[#0D2D34] px-2.5 py-2 border border-[#C3E0E5] dark:border-[#194C56]"
                    >
                      <div className="text-[11px] font-bold text-[#376A73] dark:text-[#89C2CC]">
                        {est.sizeLabel}
                      </div>
                      <div className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white mt-0.5 tabular-nums">
                        {est.formattedTime}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#31636C] dark:text-[#8AC4CE] leading-relaxed flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
              <span>يقيس الاختبار اتصالك المباشر بخادم الترجمة السحابي</span>
              <span aria-hidden="true" className="text-[#7AAAB3]">·</span>
              <span>التنزيل والرفع الفعليان</span>
              <span aria-hidden="true" className="text-[#7AAAB3]">·</span>
              <span>تقدير وقت رفع الفيديوهات الكبيرة</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
