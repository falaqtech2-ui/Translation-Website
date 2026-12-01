import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { BarChart3, Clock, FileText } from 'lucide-react';
import { SubtitleSegment } from '../types';

interface TranslationStatsSidebarProps {
  segments: SubtitleSegment[];
  duration: number;
  currentTime: number;
  theme: 'light' | 'dark';
  onSeekTo?: (seconds: number) => void;
}

interface TimelineBucket {
  index: number;
  startSec: number;
  endSec: number;
  timeLabel: string;
  rangeLabel: string;
  segmentsCount: number;
  wordsCount: number;
}

function countWords(text?: string): number {
  if (!text) return 0;
  const cleaned = text.trim();
  if (!cleaned) return 0;
  const tokens = cleaned.split(/\s+/);
  let count = 0;
  for (const token of tokens) {
    // Ignore isolated punctuation tokens
    if (/^[\p{P}\p{S}]+$/u.test(token)) continue;
    if (token.length > 0) count += 1;
  }
  return count;
}

function getSegmentTranslatedText(seg: SubtitleSegment): string {
  const direct = (seg.arabicText || '').trim();
  if (direct) return direct;
  if (Array.isArray(seg.speakerLines) && seg.speakerLines.length > 0) {
    return seg.speakerLines
      .map((line) => (line.arabicText || '').trim())
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

function formatClock(secs: number): string {
  const safe = Math.max(0, Math.floor(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatArabicDuration(totalSec: number): { main: string; sub: string } {
  const safe = Math.max(0, Math.round(totalSec));
  if (safe === 0) {
    return { main: '0 دقيقة', sub: 'بانتظار بدء الترجمة' };
  }
  if (safe < 60) {
    return { main: `${safe} ثانية`, sub: 'مقارنة بالتفريغ والترجمة اليدوية' };
  }
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    const minPart = minutes > 0 ? ` و ${minutes} د` : '';
    return {
      main: `${hours} ساعة${minPart}`,
      sub: `${Math.round(safe / 60)} دقيقة جهد يدوي مُوفَّر`,
    };
  }

  const secPart = seconds >= 10 && minutes < 10 ? ` و ${seconds} ث` : '';
  return {
    main: `${minutes} دقيقة${secPart}`,
    sub: 'مقارنة بالتفريغ والضبط اليدوي',
  };
}

export const TranslationStatsSidebar: React.FC<TranslationStatsSidebarProps> = ({
  segments,
  duration,
  currentTime,
  theme,
  onSeekTo,
}) => {
  const [chartMetric, setChartMetric] = useState<'segments' | 'words'>('segments');
  const isDark = theme === 'dark';

  const stats = useMemo(() => {
    const visibleSegments = segments.filter((seg) => !seg.isHidden);
    let translatedWords = 0;
    let sourceWords = 0;
    let maxSegEnd = 0;

    const intervals: Array<[number, number]> = [];

    for (const seg of visibleSegments) {
      translatedWords += countWords(getSegmentTranslatedText(seg));
      sourceWords += countWords(seg.sourceText);
      const s = Math.max(0, Number(seg.start) || 0);
      const e = Math.max(s, Number(seg.end) || s);
      if (e > maxSegEnd) maxSegEnd = e;
      if (e > s) intervals.push([s, e]);
    }

    // Merge overlapping intervals for exact non-inflated dialogue coverage
    intervals.sort((a, b) => a[0] - b[0]);
    let coveredDurationSec = 0;
    let curStart = -1;
    let curEnd = -1;
    for (const [s, e] of intervals) {
      if (curStart < 0) {
        curStart = s;
        curEnd = e;
      } else if (s <= curEnd) {
        curEnd = Math.max(curEnd, e);
      } else {
        coveredDurationSec += curEnd - curStart;
        curStart = s;
        curEnd = e;
      }
    }
    if (curStart >= 0) {
      coveredDurationSec += curEnd - curStart;
    }

    // Transparent manual-subtitling benchmark:
    // ~15 translated words/min (listen + translate + type) + ~6s per segment cue for timing alignment,
    // floored at 5x covered dialogue duration, minus estimated AI processing fraction.
    const manualEffortSec =
      visibleSegments.length === 0
        ? 0
        : Math.max(
            coveredDurationSec * 5,
            (translatedWords / 15) * 60 + visibleSegments.length * 6
          );
    const aiEffortSec = coveredDurationSec * 0.08;
    const timeSavedSec = Math.max(0, Math.round(manualEffortSec - aiEffortSec));

    const effectiveDuration = Math.max(duration || 0, maxSegEnd, 1);
    const bucketCount = effectiveDuration <= 180 ? 8 : effectiveDuration <= 1200 ? 10 : 12;
    const step = effectiveDuration / bucketCount;

    const buckets: TimelineBucket[] = Array.from({ length: bucketCount }, (_, i) => {
      const startSec = i * step;
      const endSec = i === bucketCount - 1 ? effectiveDuration : (i + 1) * step;
      return {
        index: i,
        startSec,
        endSec,
        timeLabel: formatClock(startSec),
        rangeLabel: `${formatClock(startSec)} – ${formatClock(endSec)}`,
        segmentsCount: 0,
        wordsCount: 0,
      };
    });

    for (const seg of visibleSegments) {
      const s = Math.max(0, Number(seg.start) || 0);
      const e = Math.max(s, Number(seg.end) || s);
      const mid = (s + e) / 2;
      const rawIdx = Math.floor(mid / step);
      const idx = Math.max(0, Math.min(bucketCount - 1, rawIdx));
      buckets[idx].segmentsCount += 1;
      buckets[idx].wordsCount += countWords(getSegmentTranslatedText(seg));
    }

    const activeBucketIndex =
      effectiveDuration > 0
        ? Math.max(0, Math.min(bucketCount - 1, Math.floor(Math.max(0, currentTime) / step)))
        : -1;

    return {
      translatedWords,
      sourceWords,
      segmentsCount: visibleSegments.length,
      coveredDurationSec: Math.round(coveredDurationSec),
      timeSavedSec,
      timeSavedFormatted: formatArabicDuration(timeSavedSec),
      buckets,
      activeBucketIndex,
    };
  }, [segments, duration, currentTime]);

  const axisColor = isDark ? '#8DC4CC' : '#2E626B';
  const gridColor = isDark ? '#184A54' : '#C5E2E7';
  const primaryBarColor =
    chartMetric === 'segments'
      ? isDark
        ? '#38C6F4'
        : '#0077B6'
      : isDark
      ? '#56D364'
      : '#0C822E';
  const activeBarColor = isDark ? '#FFB340' : '#EB8900';

  return (
    <aside
      dir="rtl"
      aria-label="إحصائيات الترجمة وتوزيع المقاطع"
      className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-sm overflow-hidden transition-colors"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-[#E5F4F7] dark:bg-[#0D3037] border-b border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#0D4A52] text-white flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white truncate">
              إحصائيات الترجمة الدقيقة
            </h3>
            <div className="flex items-center gap-1.5 text-[11px] text-[#2E626B] dark:text-[#8DC4CC] tabular-nums">
              <span>{stats.segmentsCount} مقطع</span>
              <span aria-hidden="true">·</span>
              <span>حوار مغطى {formatClock(stats.coveredDurationSec)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Two Core Accurate KPIs: Translated Words & Total Time Saved */}
        <div className="grid grid-cols-2 gap-3">
          {/* Translated Words */}
          <div className="rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#9CC8CF]/80 dark:border-[#1C5560] p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#24555D] dark:text-[#96CBD2]">
              <FileText className="w-3.5 h-3.5 text-[#005CB9] dark:text-[#38C6F4] shrink-0" />
              <span>الكلمات المترجمة</span>
            </div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-[#062B31] dark:text-white leading-tight">
              {stats.translatedWords.toLocaleString('en-US')}
            </div>
            <div className="text-[10px] text-[#2E626B] dark:text-[#8DC4CC] tabular-nums">
              {stats.sourceWords > 0
                ? `من أصل ${stats.sourceWords.toLocaleString('en-US')} كلمة أصلية`
                : 'بانتظار النصوص المترجمة'}
            </div>
          </div>

          {/* Total Time Saved */}
          <div className="rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#9CC8CF]/80 dark:border-[#1C5560] p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#24555D] dark:text-[#96CBD2]">
              <Clock className="w-3.5 h-3.5 text-[#0C822E] dark:text-[#56D364] shrink-0" />
              <span>الوقت الموفر</span>
            </div>
            <div className="text-base sm:text-lg font-extrabold tabular-nums text-[#0C822E] dark:text-[#56D364] leading-tight pt-0.5">
              {stats.timeSavedFormatted.main}
            </div>
            <div className="text-[10px] text-[#2E626B] dark:text-[#8DC4CC] leading-snug">
              {stats.timeSavedFormatted.sub}
            </div>
          </div>
        </div>

        {/* Recharts Distribution Chart */}
        <div className="space-y-2.5 pt-1 border-t border-[#9CC8CF]/60 dark:border-[#1B535E]/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#062B31] dark:text-[#ECF8FA]">
              توزيع المقاطع عبر زمن الفيديو
            </span>

            {/* Metric Switcher */}
            <div
              className="flex items-center gap-1 bg-[#DFF1F4] dark:bg-[#0E3138] p-0.5 rounded-lg border border-[#8EC1C9] dark:border-[#1E5B66]"
              role="group"
              aria-label="نوع بيانات الرسم البياني"
            >
              <button
                type="button"
                onClick={() => setChartMetric('segments')}
                className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  chartMetric === 'segments'
                    ? 'btn-fx btn-sky'
                    : 'text-[#1B4A52] dark:text-[#AEDAE0] hover:text-[#062B31] dark:hover:text-white'
                }`}
              >
                المقاطع
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('words')}
                className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  chartMetric === 'words'
                    ? 'btn-fx btn-emerald'
                    : 'text-[#1B4A52] dark:text-[#AEDAE0] hover:text-[#062B31] dark:hover:text-white'
                }`}
              >
                الكلمات
              </button>
            </div>
          </div>

          {stats.segmentsCount === 0 ? (
            <div className="h-[180px] rounded-xl border border-dashed border-[#8EC1C9] dark:border-[#1E5B66] bg-[#E5F4F7]/50 dark:bg-[#0D3037]/40 flex flex-col items-center justify-center px-4 text-center space-y-1.5">
              <BarChart3 className="w-6 h-6 text-[#5A8B94] dark:text-[#4FA2B0]" />
              <p className="text-xs font-bold text-[#062B31] dark:text-[#D5F2F6]">
                لا توجد مقاطع مترجمة بعد
              </p>
              <p className="text-[11px] text-[#2E626B] dark:text-[#8DC4CC]">
                سيظهر الرسم البياني لتوزيع المقاطع عبر زمن الفيديو تلقائياً فور بدء الترجمة.
              </p>
            </div>
          ) : (
            <div className="h-[190px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={stats.buckets}
                  margin={{ top: 8, right: 6, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                  <XAxis
                    dataKey="timeLabel"
                    tick={{ fill: axisColor, fontSize: 10, fontFamily: 'monospace' }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: axisColor, fontSize: 10, fontFamily: 'monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(56, 198, 244, 0.1)' : 'rgba(0, 119, 182, 0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const item = payload[0].payload as TimelineBucket;
                      return (
                        <div
                          dir="rtl"
                          className="rounded-xl px-3 py-2 text-xs shadow-lg border bg-white dark:bg-[#051B20] border-[#8EC1C9] dark:border-[#1E5B66] text-[#062B31] dark:text-white space-y-1"
                        >
                          <div className="font-mono font-bold text-[11px] text-[#005CB9] dark:text-[#38C6F4]" dir="ltr">
                            {item.rangeLabel}
                          </div>
                          <div className="flex items-center justify-between gap-4 tabular-nums">
                            <span className="text-[#2E626B] dark:text-[#8DC4CC]">المقاطع:</span>
                            <span className="font-extrabold">{item.segmentsCount}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 tabular-nums">
                            <span className="text-[#2E626B] dark:text-[#8DC4CC]">الكلمات:</span>
                            <span className="font-extrabold text-[#0C822E] dark:text-[#56D364]">
                              {item.wordsCount}
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey={chartMetric === 'segments' ? 'segmentsCount' : 'wordsCount'}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                    className={onSeekTo ? 'cursor-pointer' : undefined}
                    onClick={(data: any) => {
                      const targetSec = data?.payload?.startSec ?? data?.startSec;
                      if (onSeekTo && typeof targetSec === 'number') {
                        onSeekTo(targetSec);
                      }
                    }}
                  >
                    {stats.buckets.map((entry) => (
                      <Cell
                        key={`cell-${entry.index}`}
                        fill={
                          entry.index === stats.activeBucketIndex
                            ? activeBarColor
                            : primaryBarColor
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {stats.segmentsCount > 0 && (
            <div className="flex items-center justify-between gap-2 text-[10px] text-[#2E626B] dark:text-[#8DC4CC]">
              <span>اضغط على أي عمود للانتقال إلى توقيته في الفيديو</span>
              <span className="font-bold text-[#C96E00] dark:text-[#FFB340]">
                العمود البرتقالي: الموضع الحالي
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
