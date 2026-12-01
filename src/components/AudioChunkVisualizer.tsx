import React, { useMemo, useRef, useState } from 'react';
import { 
  Cpu, Activity, Layers, Sparkles, CheckCircle2, Clock, 
  FastForward, VolumeX, Mic, MicOff, Volume2 
} from 'lucide-react';
import { WhisperConfig, SubtitleSegment, DeepAudioAnalysis, AudioPreAnalysisProgress } from '../types';

interface AudioChunkVisualizerProps {
  currentTime: number;
  duration: number;
  whisperConfig: WhisperConfig;
  activeChunkIndex: number;
  isProcessing: boolean;
  totalChunks: number;
  segments?: SubtitleSegment[];
  audioAnalysis?: DeepAudioAnalysis | null;
  audioAnalysisProgress?: AudioPreAnalysisProgress | null;
  onSeekTo?: (seconds: number) => void;
  onJumpToNextSpeech?: (targetSeconds: number) => void;
}

export const AudioChunkVisualizer: React.FC<AudioChunkVisualizerProps> = ({
  currentTime,
  duration,
  whisperConfig,
  activeChunkIndex,
  isProcessing,
  totalChunks,
  segments = [],
  audioAnalysis = null,
  audioAnalysisProgress = null,
  onSeekTo,
  onJumpToNextSpeech,
}) => {
  const step = whisperConfig.chunkDuration - whisperConfig.chunkOverlap;
  const chunkStart = Math.max(0, activeChunkIndex * step);
  const chunkEnd = Math.min(duration || 45, chunkStart + whisperConfig.chunkDuration);

  // Generate visible sliding chunk blocks around the current playhead
  const visibleChunksCount = 8;
  const baseChunk = Math.max(0, activeChunkIndex - 2);

  const waveformContainerRef = useRef<HTMLDivElement>(null);
  const [hoveredTime, setHoveredTime] = useState<number | null>(null);

  // Resolution: 96 distinct waveform bars representing timeline distribution
  const BARS_COUNT = 96;

  // Build real acoustic waveform & VAD curve from DeepAudioAnalysis when available (fallback to lightweight preview before upload)
  const { waveformBars, speechIntervals, hasRealAcousticData } = useMemo(() => {
    const bars: { 
      heightPercent: number; 
      timeStart: number; 
      timeEnd: number; 
      isTranslated: boolean;
      isSilence: boolean;
      isWhisper: boolean;
    }[] = [];

    if (audioAnalysis && audioAnalysis.waveformBins && audioAnalysis.waveformBins.length > 0) {
      for (const bin of audioAnalysis.waveformBins) {
        const hasTranslatedSegment = segments.some(
          (seg) => seg.start < bin.timeEnd && seg.end > bin.timeStart
        );
        const isSilence = !hasTranslatedSegment && bin.kind === 'silence';
        const isWhisper = !hasTranslatedSegment && bin.kind === 'whisper';
        const heightPercent = isSilence
          ? 12
          : Math.min(96, Math.max(20, Math.round(Math.pow(bin.rms, 0.45) * 112)));

        bars.push({
          heightPercent,
          timeStart: bin.timeStart,
          timeEnd: bin.timeEnd,
          isTranslated: hasTranslatedSegment,
          isSilence,
          isWhisper,
        });
      }

      return {
        waveformBars: bars,
        speechIntervals: audioAnalysis.speechIntervals.map((iv) => ({ start: iv.start, end: iv.end })),
        hasRealAcousticData: true,
      };
    }

    const validDuration = duration > 0 ? duration : 60;
    const barDuration = validDuration / BARS_COUNT;

    const intervals: { start: number; end: number }[] = [];
    let currentSpeechStart: number | null = null;

    for (let i = 0; i < BARS_COUNT; i++) {
      const timeStart = i * barDuration;
      const timeEnd = timeStart + barDuration;

      const wavePhase = Math.sin(i * 0.38) * Math.cos(i * 0.19);
      const speechRhythm = Math.sin(i * 1.65) * 0.45;
      const speechCadence = Math.sin(i * 0.85);
      
      const hasTranslatedSegment = segments.some(
        (seg) => seg.start < timeEnd && seg.end > timeStart
      );

      const rawEnergy = Math.abs(wavePhase + speechRhythm);
      const isAcousticSilence = !hasTranslatedSegment && (rawEnergy < 0.22 || speechCadence < -0.65);

      const baseHeight = isAcousticSilence 
        ? 14 + ((i * 7) % 6)
        : 32 + rawEnergy * 62;
      
      const heightPercent = Math.min(96, Math.max(12, baseHeight));

      if (!isAcousticSilence) {
        if (currentSpeechStart === null) currentSpeechStart = timeStart;
      } else {
        if (currentSpeechStart !== null) {
          intervals.push({ start: currentSpeechStart, end: timeStart });
          currentSpeechStart = null;
        }
      }

      bars.push({
        heightPercent,
        timeStart,
        timeEnd,
        isTranslated: hasTranslatedSegment,
        isSilence: isAcousticSilence,
        isWhisper: false,
      });
    }

    if (currentSpeechStart !== null) {
      intervals.push({ start: currentSpeechStart, end: validDuration });
    }

    return { waveformBars: bars, speechIntervals: intervals, hasRealAcousticData: false };
  }, [duration, segments, audioAnalysis]);

  // Calculate percentage of video already translated
  const translatedPercentage = useMemo(() => {
    if (!duration || duration <= 0 || segments.length === 0) return 0;
    // Calculate total non-overlapping translated seconds
    const sorted = [...segments].sort((a, b) => a.start - b.start);
    let totalSecs = 0;
    let currentStart = -1;
    let currentEnd = -1;

    for (const seg of sorted) {
      if (currentStart === -1) {
        currentStart = seg.start;
        currentEnd = seg.end;
      } else if (seg.start <= currentEnd) {
        currentEnd = Math.max(currentEnd, seg.end);
      } else {
        totalSecs += currentEnd - currentStart;
        currentStart = seg.start;
        currentEnd = seg.end;
      }
    }
    if (currentStart !== -1) {
      totalSecs += currentEnd - currentStart;
    }

    return Math.min(100, Math.round((totalSecs / duration) * 100));
  }, [segments, duration]);

  // Find next upcoming speech burst start point
  const nextSpeechTimestamp = useMemo(() => {
    const validDuration = duration > 0 ? duration : 60;
    // Find the first speech burst starting after current time (+ 0.5s tolerance)
    const nextInterval = speechIntervals.find((interval) => interval.start > currentTime + 0.5);
    if (nextInterval) {
      return nextInterval.start;
    }
    // Alternatively look through non-silence waveform bars
    const nextBar = waveformBars.find((bar) => !bar.isSilence && bar.timeStart > currentTime + 0.5);
    return nextBar ? nextBar.timeStart : null;
  }, [speechIntervals, waveformBars, currentTime, duration]);

  // Handle jump to next speech burst
  const handleJumpNext = () => {
    if (nextSpeechTimestamp !== null) {
      if (onJumpToNextSpeech) {
        onJumpToNextSpeech(nextSpeechTimestamp);
      } else if (onSeekTo) {
        onSeekTo(nextSpeechTimestamp);
      }
    }
  };

  // Interactive seek on waveform click
  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeekTo || !waveformContainerRef.current) return;
    const rect = waveformContainerRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, clickX / rect.width));
    const targetSeconds = percent * (duration || 60);
    onSeekTo(targetSeconds);
  };

  const handleWaveformMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!waveformContainerRef.current) return;
    const rect = waveformContainerRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, clickX / rect.width));
    setHoveredTime(percent * (duration || 60));
  };

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const playheadPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div
      dir="rtl"
      className="bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] rounded-2xl p-4 sm:p-5 shadow-sm transition-colors"
    >
      {/* Header with VAD indicators & Next Speech Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0D4A52] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-extrabold text-[#062B31] dark:text-white">
                الموجة الصوتية وكاشف الكلام التفاعلي
              </h4>
              <span className="text-[#5A8B94]" aria-hidden="true">·</span>
              <span className="text-xs text-[#0C822E] dark:text-[#56D364] font-bold tabular-nums">
                مترجم {translatedPercentage}% ({segments.length} مقطع)
              </span>
              {hasRealAcousticData && audioAnalysis && (
                <>
                  <span className="text-[#5A8B94]" aria-hidden="true">·</span>
                  <span className="text-xs text-[#0077B6] dark:text-[#38C6F4] font-bold tabular-nums">
                    حوار {formatTime(audioAnalysis.activeSpeechSec)} · صمت {formatTime(audioAnalysis.silentSec)}
                  </span>
                </>
              )}
              {!hasRealAcousticData && audioAnalysisProgress?.status === 'analyzing' && (
                <>
                  <span className="text-[#5A8B94]" aria-hidden="true">·</span>
                  <span className="text-xs text-[#0077B6] dark:text-[#38C6F4] font-bold tabular-nums">
                    جاري التحليل الصوتي العميق ({audioAnalysisProgress.percent}%)
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-[#225159] dark:text-[#96CBD2] mt-0.5">
              {hasRealAcousticData
                ? 'خريطة صوتية حقيقية لكامل الفيديو — اضغط على أي موضع للانتقال المباشر أو اقفز للجملة التالية'
                : 'اضغط على أي موضع في الموجة للانتقال المباشر، أو اقفز تلقائياً إلى الجملة المنطوقة التالية'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleJumpNext}
            disabled={nextSpeechTimestamp === null}
            className="px-3.5 py-2 rounded-xl disabled:opacity-40 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap btn-fx btn-orange"
            title="القفز فوراً لتخطي فترات الصمت والبدء من الجملة الصوتية التالية"
          >
            <FastForward className="w-3.5 h-3.5" />
            <span>القفز للجملة التالية</span>
            {nextSpeechTimestamp !== null && (
              <span className="font-mono tabular-nums text-[11px] opacity-95">
                ({formatTime(nextSpeechTimestamp)})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* INTERACTIVE ACOUSTIC WAVEFORM */}
      <div className="space-y-2 mb-4">
        <div className="flex items-center justify-between text-xs text-[#225159] dark:text-[#96CBD2] flex-wrap gap-2">
          <div className="flex items-center gap-4 text-[11px] flex-wrap">
            <span className="flex items-center gap-1.5 text-[#0C822E] dark:text-[#56D364] font-bold">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0E9435]" />
              مترجم بالفعل
            </span>
            <span className="flex items-center gap-1.5 text-[#0077B6] dark:text-[#38C6F4] font-bold">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#009CE6]" />
              حوار صوتي نشط
            </span>
            {hasRealAcousticData && (
              <span className="flex items-center gap-1.5 text-[#B45309] dark:text-[#FBBF24] font-bold">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B]" />
                همس / صوت خافت
              </span>
            )}
            <span className="flex items-center gap-1.5 text-[#3B6B73] dark:text-[#80B5BD]">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#9CC8CF] dark:bg-[#194B55]" />
              صمت أو موسيقى
            </span>
          </div>

          <div className="font-mono tabular-nums text-xs flex items-center gap-2">
            {hoveredTime !== null && (
              <span className="text-[#C96E00] dark:text-[#FFB340] font-bold">
                انتقال: {formatTime(hoveredTime)}
              </span>
            )}
            <span className="text-[#062B31] dark:text-[#E5F8FA] font-bold">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* Waveform Track */}
        <div
          ref={waveformContainerRef}
          onClick={handleWaveformClick}
          onMouseMove={handleWaveformMouseMove}
          onMouseLeave={() => setHoveredTime(null)}
          title="اضغط في أي مكان على الموجة الصوتية للانتقال مباشرة للمشهد"
          dir="ltr"
          className="relative h-14 bg-[#D8EEF1] dark:bg-[#051B20] rounded-xl border border-[#8EC1C9] dark:border-[#1E5B66] hover:border-[#0086C9] dark:hover:border-[#38C6F4] p-2 flex items-center justify-between gap-[2px] cursor-pointer group transition-colors select-none overflow-hidden"
        >
          {waveformBars.map((bar, idx) => {
            const isPassed = bar.timeEnd <= currentTime;

            return (
              <div
                key={idx}
                className="flex-1 h-full flex items-center justify-center relative pointer-events-none"
              >
                <div
                  className={`w-full rounded-full transition-all duration-150 ${
                    bar.isTranslated
                      ? 'bg-[#0E9435] dark:bg-[#4AD66D]'
                      : bar.isSilence
                      ? 'bg-[#9DCAD1]/75 dark:bg-[#184852] opacity-65'
                      : bar.isWhisper
                      ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                      : isPassed
                      ? 'bg-[#005CB9] dark:bg-[#009CE6]'
                      : 'bg-[#0086C9] dark:bg-[#38C6F4] group-hover:bg-[#0D4A52] dark:group-hover:bg-[#66DCFF]'
                  }`}
                  style={{
                    height: `${bar.heightPercent}%`,
                    minHeight: bar.isSilence ? '8%' : '14%',
                  }}
                />
              </div>
            );
          })}

          {/* Current Video Playhead Line */}
          <div
            className="absolute top-0 bottom-0 w-[2px] bg-[#D80066] dark:bg-[#FF4DA6] z-10 pointer-events-none transition-all"
            style={{ left: `${playheadPercent}%` }}
          >
            <div className="absolute -top-1 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#D80066] dark:bg-[#FF4DA6] shadow-xs" />
          </div>

          {/* Hover Scrubbing Line */}
          {hoveredTime !== null && duration > 0 && (
            <div
              className="absolute top-0 bottom-0 w-[2px] bg-[#EB8900] z-20 pointer-events-none"
              style={{ left: `${(hoveredTime / duration) * 100}%` }}
            />
          )}
        </div>
      </div>

      {/* Rolling Chunk Timeline */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-[#225159] dark:text-[#96CBD2] flex-wrap gap-2">
          <span className="flex items-center gap-1.5 font-bold">
            <Layers className="w-3.5 h-3.5 text-[#005CB9] dark:text-[#38C6F4]" />
            <span>نافذة التحليل النشطة</span>
            <span className="font-mono tabular-nums text-[#062B31] dark:text-white">
              [{duration >= 600 ? `${formatTime(chunkStart)} - ${formatTime(chunkEnd)}` : `${chunkStart.toFixed(1)}s - ${chunkEnd.toFixed(1)}s`}]
            </span>
          </span>
          <span className="font-mono tabular-nums text-[11px] font-semibold text-[#24555D] dark:text-[#96CBD2]">
            المدة {whisperConfig.chunkDuration}s · التداخل {whisperConfig.chunkOverlap}s
          </span>
        </div>

        <div
          dir="ltr"
          className="relative h-11 bg-[#D8EEF1] dark:bg-[#051B20] rounded-xl border border-[#8EC1C9] dark:border-[#1E5B66] overflow-hidden p-1 flex items-center gap-1"
        >
          {Array.from({ length: visibleChunksCount }).map((_, i) => {
            const idx = baseChunk + i;
            const cStart = idx * step;
            const cEnd = cStart + whisperConfig.chunkDuration;
            const isCurrent = idx === activeChunkIndex;
            const isPast = idx < activeChunkIndex;
            const isLookahead = idx > activeChunkIndex && idx <= activeChunkIndex + 2;

            const chunkIsTranslated = segments.some(
              (seg) => seg.start < cEnd && seg.end > cStart
            );

            return (
              <div
                key={idx}
                onClick={(e) => {
                  e.stopPropagation();
                  onSeekTo?.(cStart);
                }}
                title={`انتقال إلى المقطع #${idx + 1} (${formatTime(cStart)})`}
                className={`flex-1 h-full rounded-lg flex flex-col justify-center items-center text-[10px] font-mono tabular-nums transition-all duration-150 relative border cursor-pointer hover:-translate-y-0.5 ${
                  chunkIsTranslated
                    ? 'bg-[#0C822E] border-[#096623] text-white shadow-xs'
                    : isCurrent
                    ? 'bg-[#005CB9] border-[#004691] text-white shadow-xs'
                    : isPast
                    ? 'bg-[#F2FAFB] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] text-[#225159] dark:text-[#A4D5DC]'
                    : isLookahead
                    ? 'bg-[#CBE7EB] dark:bg-[#113C46] border-[#0086C9]/50 text-[#062B31] dark:text-[#D5F2F6]'
                    : 'bg-[#E5F4F6] dark:bg-[#092328] border-[#A7D0D7] dark:border-[#184852] text-[#3B6B73] dark:text-[#7EB2BA]'
                }`}
              >
                <div className="flex items-center gap-1">
                  <span className="font-bold">#{idx + 1}</span>
                  {chunkIsTranslated && <CheckCircle2 className="w-2.5 h-2.5 text-white" />}
                </div>
                <span className="text-[9px] opacity-90">
                  {duration >= 600 ? formatTime(cStart) : `${cStart.toFixed(0)}s-${cEnd.toFixed(0)}s`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
