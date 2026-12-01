import React, { useState, useEffect } from 'react';
import {
  WORLD_LANGUAGES,
  ARABIC_DIALECTS,
  ArabicDialect,
} from '../types';
import {
  Globe,
  ArrowLeftRight,
  Check,
  Film,
  Zap,
  Scissors,
  Radio,
  Upload,
  X,
  Gauge,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { motion } from 'motion/react';
import { uiSounds } from '../utils/soundEffects';

export interface UploadSetupSelection {
  sourceLanguage: string;
  customSourceLanguage: string;
  targetLanguage: string;
  customTargetLanguage: string;
  targetDialect: ArabicDialect;
  transcriptionMode: 'full' | 'segment' | 'live';
  segmentStart: number;
  segmentEnd: number;
  enforceGlobalStandardsInAI: boolean;
  uncensoredMode: boolean;
}

export interface VideoUploadSetupOverlayData {
  videoName: string;
  videoDuration: number;
  videoFileSize?: number;
  sourceLanguage: string;
  customSourceLanguage?: string;
  targetLanguage: string;
  customTargetLanguage?: string;
  targetDialect: ArabicDialect;
  transcriptionMode: 'full' | 'segment' | 'live';
  selectedRange: { start: number; end: number };
  enforceGlobalStandardsInAI: boolean;
  uncensoredMode: boolean;
  onStartTranslation: (selection: UploadSetupSelection) => void;
  onDismissWatchOnly: () => void;
  onReplaceVideoFile: (file: File) => void;
  onOpenSpeedTest?: () => void;
}

interface VideoUploadSetupOverlayProps {
  data: VideoUploadSetupOverlayData;
  isAnyFullscreen: boolean;
}

function formatDurationDisplay(secs: number): string {
  const safe = Math.max(0, Math.floor(secs || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatFileSizeDisplay(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseTimeInput(str: string): number | null {
  const clean = (str || '').trim();
  if (!clean) return null;
  if (!clean.includes(':')) {
    const val = parseFloat(clean);
    return !Number.isNaN(val) && val >= 0 ? val : null;
  }
  const parts = clean.split(':').map((p) => parseFloat(p));
  if (parts.some((p) => Number.isNaN(p))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function estimateProcessingTimeAr(durationSec: number): string {
  if (!durationSec || durationSec <= 0) return 'لحظات قليلة';
  // Parallel chunking processes ~10-12x faster than realtime on average
  const estSec = Math.max(10, Math.round(durationSec / 9));
  if (estSec < 60) return `حوالي ${estSec} ثانية`;
  const mins = Math.ceil(estSec / 60);
  return mins === 1 ? 'حوالي دقيقة واحدة' : `حوالي ${mins} دقائق`;
}

export const VideoUploadSetupOverlay: React.FC<VideoUploadSetupOverlayProps> = ({
  data,
  isAnyFullscreen,
}) => {
  const [sourceLanguage, setSourceLanguage] = useState<string>(data.sourceLanguage || 'auto');
  const [customSourceLanguage, setCustomSourceLanguage] = useState<string>(
    data.customSourceLanguage || ''
  );
  const [targetLanguage, setTargetLanguage] = useState<string>(data.targetLanguage || 'ar');
  const [customTargetLanguage, setCustomTargetLanguage] = useState<string>(
    data.customTargetLanguage || ''
  );
  const [targetDialect, setTargetDialect] = useState<ArabicDialect>(data.targetDialect || 'msa');
  const [mode, setMode] = useState<'full' | 'segment' | 'live'>(data.transcriptionMode || 'full');

  useEffect(() => {
    setTargetDialect(data.targetDialect || 'msa');
  }, [data.targetDialect]);

  const safeDur = Math.max(1, Math.round(data.videoDuration || 60));
  const initialEnd = Math.min(
    safeDur,
    data.selectedRange?.end && data.selectedRange.end > 0
      ? Math.round(data.selectedRange.end)
      : Math.min(safeDur, 120)
  );
  const [segmentStart, setSegmentStart] = useState<number>(
    Math.max(0, Math.round(data.selectedRange?.start || 0))
  );
  const [segmentEnd, setSegmentEnd] = useState<number>(Math.max(1, initialEnd));
  const [startText, setStartText] = useState<string>(
    formatDurationDisplay(Math.max(0, Math.round(data.selectedRange?.start || 0)))
  );
  const [endText, setEndText] = useState<string>(formatDurationDisplay(Math.max(1, initialEnd)));

  const [enforceStandards, setEnforceStandards] = useState<boolean>(
    data.enforceGlobalStandardsInAI !== false
  );
  const [uncensoredMode, setUncensoredMode] = useState<boolean>(data.uncensoredMode !== false);

  // Update duration bounds cleanly when duration finishes probing
  useEffect(() => {
    if (data.videoDuration && data.videoDuration > 0) {
      const nextDur = Math.max(1, Math.round(data.videoDuration));
      setSegmentEnd((prev) => {
        const clamped = prev > nextDur || prev <= segmentStart ? Math.min(nextDur, Math.max(60, Math.round(nextDur / 2))) : prev;
        setEndText(formatDurationDisplay(clamped));
        return clamped;
      });
    }
  }, [data.videoDuration]);

  const targetLanguageList = WORLD_LANGUAGES.filter((l) => l.code !== 'auto');
  const fileSizeLabel = formatFileSizeDisplay(data.videoFileSize);
  const activeDurationForEstimate =
    mode === 'segment' ? Math.max(1, segmentEnd - segmentStart) : data.videoDuration;

  const handleSwapLanguages = () => {
    if (sourceLanguage === 'auto') return;
    uiSounds.playAction();
    const prevSource = sourceLanguage;
    const prevCustomSource = customSourceLanguage;
    setSourceLanguage(targetLanguage);
    setCustomSourceLanguage(customTargetLanguage);
    setTargetLanguage(prevSource);
    setCustomTargetLanguage(prevCustomSource);
  };

  const applySegmentPreset = (startSec: number, endSec: number) => {
    const s = Math.max(0, Math.min(safeDur - 1, Math.round(startSec)));
    const e = Math.max(s + 1, Math.min(safeDur, Math.round(endSec)));
    setSegmentStart(s);
    setSegmentEnd(e);
    setStartText(formatDurationDisplay(s));
    setEndText(formatDurationDisplay(e));
    uiSounds.playAction();
  };

  const handleConfirmStart = () => {
    const parsedStart = parseTimeInput(startText);
    const parsedEnd = parseTimeInput(endText);
    const finalStart =
      parsedStart !== null ? Math.max(0, Math.min(safeDur - 1, parsedStart)) : segmentStart;
    const finalEnd =
      parsedEnd !== null
        ? Math.max(finalStart + 1, Math.min(safeDur, parsedEnd))
        : Math.max(finalStart + 1, segmentEnd);

    uiSounds.playAction();
    data.onStartTranslation({
      sourceLanguage,
      customSourceLanguage: customSourceLanguage.trim(),
      targetLanguage,
      customTargetLanguage: customTargetLanguage.trim(),
      targetDialect,
      transcriptionMode: mode,
      segmentStart: finalStart,
      segmentEnd: finalEnd,
      enforceGlobalStandardsInAI: enforceStandards,
      uncensoredMode,
    });
  };

  const handleReplaceFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      data.onReplaceVideoFile(file);
    }
    e.target.value = '';
  };

  const primaryCtaLabel =
    mode === 'live'
      ? 'بدء الترجمة الفورية الآن'
      : mode === 'segment'
      ? `ترجمة المقطع (${formatDurationDisplay(segmentStart)} ← ${formatDurationDisplay(segmentEnd)})`
      : 'بدء ترجمة الفيديو بالكامل';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className={`${
        isAnyFullscreen ? 'absolute inset-0 overflow-y-auto' : 'relative w-full flex-1'
      } z-[11060] bg-gradient-to-br from-[#041518]/97 via-[#072127]/97 to-[#05191E]/97 backdrop-blur-xl flex flex-col items-center justify-center p-3.5 sm:p-5 lg:p-6`}
      dir="rtl"
    >
      <motion.div
        initial={{ scale: 0.97, opacity: 0, y: 10 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.97, opacity: 0, y: 10 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className={`w-full max-w-3xl rounded-2xl bg-[#092328]/95 border border-[#1E5C68] p-4 sm:p-6 shadow-2xl space-y-4 text-right ${
          isAnyFullscreen ? 'max-h-[92vh] overflow-y-auto custom-scrollbar' : ''
        }`}
      >
        {/* Top Header: Video File Identity & Quick Actions */}
        <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[#184B55]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#0D4A52] border border-[#247380] text-[#38C6F4] flex items-center justify-center shrink-0">
              <Film className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm sm:text-base lg:text-lg font-extrabold text-white leading-snug truncate">
                إعداد ترجمة الفيديو قبل البدء
              </h3>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9BD2DB]">
                <span className="font-bold text-[#E1F7FA] max-w-[260px] sm:max-w-[360px] truncate">
                  {data.videoName}
                </span>
                {data.videoDuration > 0 && (
                  <>
                    <span aria-hidden="true" className="text-[#4B818C]">·</span>
                    <span className="font-mono tabular-nums text-[#38C6F4]" dir="ltr">
                      {formatDurationDisplay(data.videoDuration)}
                    </span>
                  </>
                )}
                {fileSizeLabel && (
                  <>
                    <span aria-hidden="true" className="text-[#4B818C]">·</span>
                    <span className="font-mono tabular-nums" dir="ltr">
                      {fileSizeLabel}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer bg-[#0D353D] hover:bg-[#134752] text-[#CBEFF5] border border-[#226472] transition-colors whitespace-nowrap"
              title="اختيار ملف فيديو آخر"
            >
              <Upload className="w-3.5 h-3.5 text-[#38C6F4]" />
              <span className="hidden sm:inline">تغيير الفيديو</span>
              <input
                type="file"
                accept="video/*"
                onChange={handleReplaceFileChange}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={data.onDismissWatchOnly}
              className="p-2 rounded-xl btn-fx btn-surface cursor-pointer"
              title="إغلاق ومشاهدة الفيديو بدون ترجمة الآن"
              aria-label="إغلاق نافذة إعداد الترجمة"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Section 1: Source Language -> Target Language with Swap */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#D5F4F8] flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#38C6F4] shrink-0" />
              <span>لغات الترجمة (من ← إلى)</span>
            </span>
            {data.videoDuration > 0 && mode !== 'live' && (
              <span className="text-[11px] text-[#8AC4CE] tabular-nums">
                الوقت التقديري للمعالجة: <strong className="text-[#E0F7FA]">{estimateProcessingTimeAr(activeDurationForEstimate)}</strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
            {/* Source Language */}
            <div className="space-y-1.5">
              <label
                htmlFor="upload-setup-source-lang"
                className="block text-[11px] font-bold text-[#95CDD6]"
              >
                الترجمة من (لغة الفيديو الأصلية)
              </label>
              <select
                id="upload-setup-source-lang"
                value={sourceLanguage}
                onChange={(e) => {
                  setSourceLanguage(e.target.value);
                  uiSounds.playAction();
                }}
                className="w-full px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-[#061A1F] text-white border border-[#1E5C68] focus:outline-none focus:border-[#38C6F4] cursor-pointer"
              >
                {WORLD_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-[#061A1F] text-white">
                    {lang.nameAr} {lang.code !== 'auto' && lang.code !== 'custom' ? `(${lang.nativeName})` : ''}
                  </option>
                ))}
              </select>
              {sourceLanguage === 'custom' && (
                <input
                  type="text"
                  value={customSourceLanguage}
                  onChange={(e) => setCustomSourceLanguage(e.target.value)}
                  placeholder="اكتب اسم لغة المصدر (مثال: الكردية، الأمازيغية...)"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#061A1F] text-white placeholder:text-[#669DA7] border border-[#1E5C68] focus:outline-none focus:border-[#38C6F4]"
                />
              )}
            </div>

            {/* Swap Button */}
            <div className="flex justify-center sm:pb-0.5">
              <button
                type="button"
                onClick={handleSwapLanguages}
                disabled={sourceLanguage === 'auto'}
                title={
                  sourceLanguage === 'auto'
                    ? 'اختر لغة مصدر محددة لتفعيل التبديل'
                    : 'عكس اتجاه الترجمة بين اللغتين'
                }
                aria-label="تبديل لغتي المصدر والهدف"
                className="p-2.5 rounded-xl bg-[#0D3840] hover:bg-[#134D58] disabled:opacity-40 disabled:cursor-not-allowed text-[#38C6F4] border border-[#226675] transition-colors cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            {/* Target Language */}
            <div className="space-y-1.5">
              <label
                htmlFor="upload-setup-target-lang"
                className="block text-[11px] font-bold text-[#95CDD6]"
              >
                الترجمة إلى (اللغة المطلوبة)
              </label>
              <select
                id="upload-setup-target-lang"
                value={targetLanguage}
                onChange={(e) => {
                  setTargetLanguage(e.target.value);
                  uiSounds.playAction();
                }}
                className="w-full px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-[#061A1F] text-white border border-[#1E5C68] focus:outline-none focus:border-[#38C6F4] cursor-pointer"
              >
                {targetLanguageList.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-[#061A1F] text-white">
                    {lang.nameAr} {lang.code !== 'custom' ? `(${lang.nativeName})` : ''}
                  </option>
                ))}
              </select>
              {targetLanguage === 'custom' && (
                <input
                  type="text"
                  value={customTargetLanguage}
                  onChange={(e) => setCustomTargetLanguage(e.target.value)}
                  placeholder="اكتب اسم اللغة المطلوبة (مثال: الصومالية، البشتو...)"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#061A1F] text-white placeholder:text-[#669DA7] border border-[#1E5C68] focus:outline-none focus:border-[#38C6F4]"
                />
              )}
            </div>
          </div>
        </div>

        {/* Section 2: Arabic Dialect Grid (Displayed when target language is Arabic) */}
        {targetLanguage === 'ar' && (
          <div className="space-y-2 pt-3 border-t border-[#184B55]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#D5F4F8] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#56D364] shrink-0" />
                <span>اختر اللهجة العربية للترجمة</span>
              </span>
              <span className="text-[11px] text-[#8AC4CE]">
                {ARABIC_DIALECTS.find((d) => d.id === targetDialect)?.name}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ARABIC_DIALECTS.map((dialect) => {
                const isSelected = targetDialect === dialect.id;
                return (
                  <button
                    key={dialect.id}
                    type="button"
                    onClick={() => {
                      setTargetDialect(dialect.id);
                      uiSounds.playAction();
                    }}
                    className={`p-2.5 rounded-xl border text-right transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'bg-[#0E4D58] border-[#38C6F4] text-white'
                        : 'bg-[#061B20] border-[#1A4E59] text-[#B7E1E8] hover:border-[#2C7888] hover:bg-[#0B2A31]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-extrabold leading-tight truncate flex items-center gap-1.5">
                        <span className="truncate">{dialect.name}</span>
                        {dialect.id === 'msa' && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#145C68] text-[#B7F2FA] shrink-0">
                            الافتراضية
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#8BBFC8] line-clamp-1">
                        {dialect.description}
                      </div>
                    </div>
                    {isSelected && (
                      <span className="w-4 h-4 rounded-full bg-[#38C6F4] text-[#041518] flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Section 3: Translation Mode + Optional Segment Range */}
        <div className="space-y-2.5 pt-3 border-t border-[#184B55]">
          <span className="block text-xs font-extrabold text-[#D5F4F8]">
            نطاق وطريقة المعالجة
          </span>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('full');
                uiSounds.playAction();
              }}
              className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'full'
                  ? 'bg-[#0D4A52] border-[#38C6F4] text-white'
                  : 'bg-[#061B20] border-[#1A4E59] text-[#A8D7DF] hover:border-[#2C7888]'
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-[#56D364] shrink-0" />
              <span>كامل الفيديو</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('segment');
                uiSounds.playAction();
              }}
              className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'segment'
                  ? 'bg-[#0D4A52] border-[#38C6F4] text-white'
                  : 'bg-[#061B20] border-[#1A4E59] text-[#A8D7DF] hover:border-[#2C7888]'
              }`}
            >
              <Scissors className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
              <span>مقطع محدد</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('live');
                uiSounds.playAction();
              }}
              className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'live'
                  ? 'bg-[#0D4A52] border-[#38C6F4] text-white'
                  : 'bg-[#061B20] border-[#1A4E59] text-[#A8D7DF] hover:border-[#2C7888]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-[#38C6F4] shrink-0" />
              <span>ترجمة فورية</span>
            </button>
          </div>

          {mode === 'segment' && (
            <div className="rounded-xl bg-[#061B20] border border-[#1B535F] p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#95CDD6]">
                    بداية المقطع (دقيقة:ثانية)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={startText}
                    onChange={(e) => {
                      setStartText(e.target.value);
                      const parsed = parseTimeInput(e.target.value);
                      if (parsed !== null) setSegmentStart(Math.max(0, Math.min(safeDur - 1, parsed)));
                    }}
                    placeholder="00:00"
                    className="w-full px-3 py-1.5 rounded-lg text-xs font-mono font-bold text-center bg-[#09252B] text-white border border-[#226270] focus:outline-none focus:border-[#38C6F4] tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#95CDD6]">
                    نهاية المقطع (دقيقة:ثانية)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={endText}
                    onChange={(e) => {
                      setEndText(e.target.value);
                      const parsed = parseTimeInput(e.target.value);
                      if (parsed !== null) setSegmentEnd(Math.max(segmentStart + 1, Math.min(safeDur, parsed)));
                    }}
                    placeholder={formatDurationDisplay(safeDur)}
                    className="w-full px-3 py-1.5 rounded-lg text-xs font-mono font-bold text-center bg-[#09252B] text-white border border-[#226270] focus:outline-none focus:border-[#38C6F4] tabular-nums"
                  />
                </div>
              </div>

              {safeDur > 60 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[#83BCC6] font-semibold">تحديد سريع:</span>
                  <button
                    type="button"
                    onClick={() => applySegmentPreset(0, Math.min(safeDur, 60))}
                    className="px-2 py-1 rounded-lg bg-[#0D353D] hover:bg-[#144C57] text-[#D2F2F7] font-bold cursor-pointer"
                  >
                    أول دقيقة
                  </button>
                  {safeDur > 180 && (
                    <button
                      type="button"
                      onClick={() => applySegmentPreset(0, Math.min(safeDur, 300))}
                      className="px-2 py-1 rounded-lg bg-[#0D353D] hover:bg-[#144C57] text-[#D2F2F7] font-bold cursor-pointer"
                    >
                      أول 5 دقائق
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => applySegmentPreset(0, Math.max(1, Math.round(safeDur / 2)))}
                    className="px-2 py-1 rounded-lg bg-[#0D353D] hover:bg-[#144C57] text-[#D2F2F7] font-bold cursor-pointer"
                  >
                    النصف الأول
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Compact Quality & Utility Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-1 text-[11px] text-[#AEDEE5]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enforceStandards}
                  onChange={(e) => setEnforceStandards(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#38C6F4] cursor-pointer"
                />
                <ShieldCheck className="w-3.5 h-3.5 text-[#56D364] shrink-0" />
                <span className="font-semibold">معايير البث العالمية (Netflix/BBC)</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={uncensoredMode}
                  onChange={(e) => setUncensoredMode(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#38C6F4] cursor-pointer"
                />
                <span className="font-semibold">ترجمة حرفية دقيقة بدون حجب</span>
              </label>
            </div>

            {data.onOpenSpeedTest && (
              <button
                type="button"
                onClick={data.onOpenSpeedTest}
                className="text-[11px] font-bold text-[#38C6F4] hover:text-[#7CE0F4] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Gauge className="w-3.5 h-3.5 shrink-0" />
                <span>فحص سرعة الإنترنت</span>
              </button>
            )}
          </div>
        </div>

        {/* Footer Actions: Primary CTA + Watch-Only Secondary */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-3.5 border-t border-[#184B55]">
          <button
            type="button"
            onClick={handleConfirmStart}
            className="flex-1 px-5 py-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer btn-fx btn-emerald whitespace-nowrap"
          >
            <Zap className="w-4 h-4 shrink-0" />
            <span>{primaryCtaLabel}</span>
          </button>

          <button
            type="button"
            onClick={data.onDismissWatchOnly}
            className="px-4 py-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer btn-fx btn-surface whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 shrink-0" />
            <span>مشاهدة الفيديو فقط</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
