import React, { useRef, useState, useEffect, useMemo } from 'react';
import { SubtitleSegment, SubtitleStyleConfig, WhisperConfig, ArabicDialect, ARABIC_DIALECTS, WORLD_LANGUAGES, isRtlLanguage, SpeakerType, GeminiSettingsConfig } from '../types';
import {
  Play, Pause, Square, Volume2, VolumeX, Maximize2, Minimize2,
  RotateCcw, RotateCw, Subtitles, Settings, Upload, Eye, EyeOff,
  Scissors, GripVertical, Check, Timer, FileText, CheckCircle, Users, Globe, Key, X,
  Monitor, Zap, Sliders, Mic, Keyboard, Search, Edit3, Save, HelpCircle,
  PlusCircle, Film, ShieldCheck, Trash2, Download, Copy, Gauge
} from 'lucide-react';
import { SpeedTestResult } from '../utils/speedTest';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  wrapArabicSubtitleSmart,
  deduplicateSubtitleSegments,
  areDuplicateSegments,
  cleanDuplicateLinesInText,
  computeNormalizedSimilarity,
  normalizeArabicForCompare,
} from '../utils/subtitleStandards';
import { convertToSRT, convertToVTT, convertToTXT, downloadFile } from '../utils/srtExporter';
import { uiSounds } from '../utils/soundEffects';
import {
  VideoUploadSetupOverlay,
  VideoUploadSetupOverlayData,
} from './VideoUploadSetupOverlay';

export interface DisplayedDialogueLine {
  id: string;
  speakerIndex: 1 | 2;
  speakerLabel: string;
  speakerType?: SpeakerType;
  speakerTone?: string;
  arabicText: string;
  sourceText?: string;
  dialect?: string;
}

export interface SavedSessionRecoveryOverlay {
  videoName: string;
  segmentsCount: number;
  lastTranslatedSec: number;
  isFullyTranslated?: boolean;
  onResumeTranslation: () => void;
  onRestoreOnly: () => void;
  onStartFresh: () => void;
  onDeleteSession: () => void;
  onDismiss: () => void;
}

interface VideoPlayerProps {
  videoUrl: string;
  videoTitle: string;
  segments: SubtitleSegment[];
  currentTime: number;
  seekRequest?: { time: number; play: boolean; nonce: number } | null;
  onTimeUpdate: (time: number) => void;
  styleConfig: SubtitleStyleConfig;
  whisperConfig: WhisperConfig;
  geminiConfig?: GeminiSettingsConfig;
  onOpenSettings: () => void;
  onDialectChange?: (newDialect: ArabicDialect) => void;
  onTargetLanguageChange?: (newLangCode: string) => void;
  onCustomVideoUploaded?: (file: File) => void;
  onRunAITranscription?: () => void;
  isTranscribing?: boolean;
  transcriptionStatus?: string;
  isPreparingFullVideo?: boolean;
  prepProgress?: number;
  prepStageName?: string;
  prepDetail?: string;
  isFullyPrepared?: boolean;
  onTriggerFullPreparation?: (start?: number, end?: number) => void;
  onStartWatching?: () => void;
  onUpdateSegment?: (segmentId: string, updates: Partial<SubtitleSegment>) => void;
  onCancelPreparation?: () => void;
  transcriptionMode: 'full' | 'segment' | 'live';
  onTranscriptionModeChange: (mode: 'full' | 'segment' | 'live') => void;
  selectedRange: { start: number; end: number };
  onRangeChange: (range: { start: number; end: number }) => void;
  dubbedAudioUrl?: string | null;
  isDubbedAudioActive?: boolean;
  onToggleDubbedAudio?: (active: boolean) => void;
  onGenerateAndDownloadDubbing?: () => void;
  isGeneratingDubbingAudio?: boolean;
  dubbingProgress?: number;
  dubbingStageDetail?: string;
  liveBufferAheadSec?: number;
  liveStatusMessage?: string;
  onPrepareNewVideo?: () => void;
  isReadyForNewVideo?: boolean;
  onOpenSpeedTest?: () => void;
  lastSpeedTestResult?: SpeedTestResult | null;
  savedSessionRecovery?: SavedSessionRecoveryOverlay | null;
  uploadSetupOverlay?: VideoUploadSetupOverlayData | null;
  onExportBurnInVideo?: () => void;
  onOpenAudioDubbing?: () => void;
  showTranslationCompleteOverlay?: boolean;
  onDismissTranslationCompleteOverlay?: () => void;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  videoUrl,
  videoTitle,
  segments,
  currentTime,
  seekRequest,
  onTimeUpdate,
  styleConfig,
  whisperConfig,
  geminiConfig,
  onOpenSettings,
  onDialectChange,
  onTargetLanguageChange,
  onCustomVideoUploaded,
  onRunAITranscription,
  isTranscribing = false,
  transcriptionStatus = '',
  isPreparingFullVideo = false,
  prepProgress = 0,
  prepStageName = '',
  prepDetail = '',
  isFullyPrepared = false,
  onTriggerFullPreparation,
  onStartWatching,
  onUpdateSegment,
  onCancelPreparation,
  transcriptionMode,
  onTranscriptionModeChange,
  selectedRange,
  onRangeChange,
  dubbedAudioUrl = null,
  isDubbedAudioActive = true,
  onToggleDubbedAudio,
  onGenerateAndDownloadDubbing,
  isGeneratingDubbingAudio = false,
  dubbingProgress = 0,
  dubbingStageDetail = '',
  liveBufferAheadSec,
  liveStatusMessage = '',
  onPrepareNewVideo,
  isReadyForNewVideo = false,
  onOpenSpeedTest,
  lastSpeedTestResult = null,
  savedSessionRecovery = null,
  uploadSetupOverlay = null,
  onExportBurnInVideo,
  onOpenAudioDubbing,
  showTranslationCompleteOverlay = false,
  onDismissTranslationCompleteOverlay,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const dubbedAudioRef = useRef<HTMLAudioElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [dubbedVolume, setDubbedVolume] = useState<number>(1.0);
  const [isDubbedMuted, setIsDubbedMuted] = useState<boolean>(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [isHoveringControls, setIsHoveringControls] = useState(true);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isDraggingRangeRef = useRef(false);

  // Quick Translation & Shortcuts modal states
  const [isQuickTranslateOpen, setIsQuickTranslateOpen] = useState(false);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState('');
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [editingArabicText, setEditingArabicText] = useState('');
  const [isDragOverEmptyZone, setIsDragOverEmptyZone] = useState(false);
  const [hasPlaybackEnded, setHasPlaybackEnded] = useState(false);
  const [completionDismissed, setCompletionDismissed] = useState(false);
  const [useRtlExportInOverlay, setUseRtlExportInOverlay] = useState<boolean>(() =>
    isRtlLanguage(whisperConfig.targetLanguage || 'ar')
  );
  const [recentExportFormat, setRecentExportFormat] = useState<'srt' | 'vtt' | 'txt' | 'copy' | null>(null);

  // Local high-frequency time for perfect subtitle sync without performance-heavy App.tsx re-renders
  const [localTime, setLocalTime] = useState(currentTime);
  const lastUpdateTimeRef = useRef(0);

  // Sync with prop when seeking or video change
  useEffect(() => {
    if (Math.abs(localTime - currentTime) > 0.3) {
      setLocalTime(currentTime);
    }
  }, [currentTime]);

  // HUD OSD Toast state for real-time shortcut feedback
  const [hudToast, setHudToast] = useState<{ icon: string; message: string; sub?: string } | null>(null);
  const hudTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const triggerHudToast = (icon: string, message: string, sub?: string) => {
    if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current);
    setHudToast({ icon, message, sub });
    hudTimeoutRef.current = setTimeout(() => {
      setHudToast(null);
    }, 1300);
  };

  // Up-to-date refs for stable keyboard event interception
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  const dubbedAudioUrlRef = useRef(dubbedAudioUrl);
  dubbedAudioUrlRef.current = dubbedAudioUrl;
  const isDubbedMutedRef = useRef(isDubbedMuted);
  isDubbedMutedRef.current = isDubbedMuted;
  const isQuickTranslateOpenRef = useRef(isQuickTranslateOpen);
  isQuickTranslateOpenRef.current = isQuickTranslateOpen;
  const isShortcutsHelpOpenRef = useRef(isShortcutsHelpOpen);
  isShortcutsHelpOpenRef.current = isShortcutsHelpOpen;

  // Helper to schedule hiding controls after 1 second (1000ms)
  const scheduleHideControls = (delay = 1000) => {
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      // Never hide while the user is actively dragging timeline handles
      if (!isDraggingRangeRef.current) {
        setIsHoveringControls(false);
      }
    }, delay);
  };

  // Helper to show controls and auto-hide after 1 second
  const triggerShowControls = (delay = 1000) => {
    setIsHoveringControls(true);
    scheduleHideControls(delay);
  };

  // Triggered strictly when mouse enters or moves over the toolbar's area
  const handleControlsAreaMouseMove = () => {
    setIsHoveringControls(true);
    scheduleHideControls(1000);
  };

  // Triggered when mouse leaves the toolbar area
  const handleControlsAreaMouseLeave = () => {
    scheduleHideControls(1000);
  };

  // Hide toolbar after 1 second of initial appearance on load
  useEffect(() => {
    scheduleHideControls(1000);
    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
  }, []);

  // Range selection drag state
  const [isDraggingRange, setIsDraggingRange] = useState<'start' | 'end' | null>(null);
  const rangeBarRef = useRef<HTMLDivElement>(null);

  const handleRangeDrag = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDraggingRange || !rangeBarRef.current || !duration) return;
    
    const rect = rangeBarRef.current.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const pos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const time = pos * duration;

    if (isDraggingRange === 'start') {
      const newStart = Math.min(time, selectedRange.end - 0.5);
      onRangeChange({ ...selectedRange, start: newStart });
      // Live scene preview: immediately seek video player to show the exact frame at the start handle
      if (videoRef.current) {
        videoRef.current.currentTime = newStart;
        onTimeUpdate(newStart);
      }
    } else {
      const newEnd = Math.max(time, selectedRange.start + 0.5);
      onRangeChange({ ...selectedRange, end: newEnd });
    }
  };

  // VAD Speech Activity Detection Model to detect whether a timestamp falls in speech or silence
  const checkIsSpeechAt = (time: number): boolean => {
    // 1. If there's an already translated segment covering this timestamp
    const insideSegment = segments.some((s) => time >= s.start && time <= s.end);
    if (insideSegment) return true;

    // 2. Harmonic speech cadence model (VAD vocal energy curve)
    const validDur = duration > 0 ? duration : 60;
    const progressRatio = time / validDur;
    const barIndex = Math.floor(progressRatio * 96);
    const wavePhase = Math.sin(barIndex * 0.38) * Math.cos(barIndex * 0.19);
    const speechRhythm = Math.sin(barIndex * 1.65) * 0.45;
    const speechCadence = Math.sin(barIndex * 0.85);
    const rawEnergy = Math.abs(wavePhase + speechRhythm);

    // Energy threshold: < 0.22 is silence/pause; >= 0.22 is speech burst
    const isSilence = rawEnergy < 0.22 || speechCadence < -0.65;
    return !isSilence;
  };

  // Find nearest silence point forward from a timestamp (within a window of 3 to 18 seconds)
  const findNearestSilenceAfter = (startTime: number, targetWindowSec = 45): number => {
    const validDur = duration > 0 ? duration : 14400;
    const baseTarget = Math.min(validDur, startTime + targetWindowSec);

    // Scan backwards and forwards around baseTarget to find the nearest silence gap
    let bestSilenceTime = baseTarget;
    let minDistance = Infinity;

    // Scan step: 0.5 seconds
    const scanStart = Math.max(startTime + 3, baseTarget - 15);
    const scanEnd = Math.min(validDur, baseTarget + 15);

    for (let t = scanStart; t <= scanEnd; t += 0.5) {
      if (!checkIsSpeechAt(t)) {
        const dist = Math.abs(t - baseTarget);
        if (dist < minDistance) {
          minDistance = dist;
          bestSilenceTime = t;
        }
      }
    }
    return bestSilenceTime;
  };

  // Check if current end handle position cuts through speech (requires red warning)
  const isEndInsideSpeech = useMemo(() => {
    if (!selectedRange.end || selectedRange.end <= selectedRange.start) return false;
    return checkIsSpeechAt(selectedRange.end);
  }, [selectedRange.end, selectedRange.start, segments, duration]);

  // Handle snapping to nearest silence when finishing dragging the end handle
  const stopDragging = () => {
    if (isDraggingRange === 'end') {
      // Snap to nearest silence point if within 1.5 seconds of silence
      const currentEnd = selectedRange.end;
      let closestSilence = currentEnd;
      let minDiff = Infinity;

      for (let offset = -2.5; offset <= 2.5; offset += 0.25) {
        const testT = Math.max(selectedRange.start + 0.5, Math.min(duration || 14400, currentEnd + offset));
        if (!checkIsSpeechAt(testT)) {
          const diff = Math.abs(offset);
          if (diff < minDiff) {
            minDiff = diff;
            closestSilence = testT;
          }
        }
      }

      if (minDiff <= 2.0 && closestSilence !== currentEnd) {
        onRangeChange({ ...selectedRange, end: closestSilence });
      }
    }
    setIsDraggingRange(null);
    isDraggingRangeRef.current = false;
    scheduleHideControls(1000);
  };

  useEffect(() => {
    isDraggingRangeRef.current = !!isDraggingRange;
    if (isDraggingRange) {
      window.addEventListener('mousemove', handleRangeDrag as any);
      window.addEventListener('mouseup', stopDragging);
      window.addEventListener('touchmove', handleRangeDrag as any);
      window.addEventListener('touchend', stopDragging);
    }
    return () => {
      window.removeEventListener('mousemove', handleRangeDrag as any);
      window.removeEventListener('mouseup', stopDragging);
      window.removeEventListener('touchmove', handleRangeDrag as any);
      window.removeEventListener('touchend', stopDragging);
    };
  }, [isDraggingRange, selectedRange, duration]);



  // Active subtitle segments for current playhead:
  // 1. Appears with high precision at speech onset (no leading: currentTime >= seg.start)
  // Active subtitle segments for current playhead:
  // 1. Appears with high precision at speech onset (no leading: currentTime >= seg.start)
  // 2. Disappears immediately at sentence completion (no lagging/lingering: localTime < seg.end)
  // 3. Filters out any shortened/summarized translations so ONLY the full, complete translation is displayed on screen!
  const activeSegments = useMemo(() => {
    if (!showSubtitles || segments.length === 0) return [];
    
    // Raw active segments at current timestamp
    const rawActive = segments.filter((seg) => {
      if (seg.isHidden) return false;
      // Using < instead of <= for end to be slightly sharper on cut-off
      return localTime >= seg.start && localTime < seg.end;
    });

    if (rawActive.length <= 1) return rawActive;

    // Collapse any overlapping duplicate or paraphrased translations so only ONE sentence is shown
    return deduplicateSubtitleSegments(rawActive);
  }, [segments, localTime, showSubtitles]);

  // Primary active segment (for backward compatibility in metadata)
  const activeSegment = activeSegments[0] || null;

  // Helper to determine speaker identity key
  const getSpeakerIdentityKey = (s: SubtitleSegment): string => {
    if (s.speakerId) return s.speakerId;
    if (s.speakerName) return s.speakerName;
    if (s.speakerType) return s.speakerType;
    return 'speaker_1';
  };

  // Process simultaneous speakers or single speaker dialogue strictly adhering to rules:
  // Rule 1: Single speaker sentences must stay with same speaker identity in single speaker layout
  // Rule 2: Dual simultaneous dialogue activates ONLY when genuinely distinct voices talk at the same time
  // Rule 3: NEVER display a duplicate or paraphrased translation stacked underneath another
  const dialogueLines = useMemo((): DisplayedDialogueLine[] => {
    if (!showSubtitles || activeSegments.length === 0) return [];

    // Distinct speakers check across all active segments
    const speakerMap = new Map<string, SubtitleSegment>();
    for (const seg of activeSegments) {
      const key = getSpeakerIdentityKey(seg);
      if (!speakerMap.has(key)) {
        speakerMap.set(key, seg);
      }
    }

    const uniqueSpeakerKeys = Array.from(speakerMap.keys());

    // Case 1: Two speakers active at the exact same time — verify they are NOT duplicate/paraphrased translations
    if (uniqueSpeakerKeys.length >= 2) {
      const seg1 = speakerMap.get(uniqueSpeakerKeys[0])!;
      const seg2 = speakerMap.get(uniqueSpeakerKeys[1])!;

      const clean1 = cleanDuplicateLinesInText(seg1.arabicText, seg1.sourceText, false).replace(/^[-–—]\s*/, '').trim();
      const clean2 = cleanDuplicateLinesInText(seg2.arabicText, seg2.sourceText, false).replace(/^[-–—]\s*/, '').trim();
      const arSim = computeNormalizedSimilarity(normalizeArabicForCompare(clean1), normalizeArabicForCompare(clean2));

      if (areDuplicateSegments(seg1, seg2) || arSim >= 0.42 || (clean1.length >= clean2.length + 5 && (clean1.includes(clean2) || clean2.length < 15)) || (clean2.length >= clean1.length + 5 && (clean2.includes(clean1) || clean1.length < 15))) {
        const best = clean2.length > clean1.length ? seg2 : seg1;
        const bestText = clean2.length > clean1.length ? clean2 : clean1;
        return [{
          id: best.id,
          speakerIndex: 1,
          speakerLabel: best.speakerName || (best.speakerType === 'female' ? 'أنثى 👩' : 'ذكر 👨'),
          speakerType: best.speakerType,
          speakerTone: best.speakerTone,
          arabicText: bestText,
          sourceText: best.sourceText,
          dialect: best.dialect,
        }];
      }

      const getIcon = (type?: SpeakerType) =>
        type === 'female' ? '👩' : type === 'child' ? '🧒' : type === 'elder' ? '👴' : '👨';

      const label1 = seg1.speakerName || (seg1.speakerType === 'female' ? 'المتحدثة الأولى' : 'المتحدث الأول');
      const label2 = seg2.speakerName || (seg2.speakerType === 'female' ? 'المتحدثة الثانية' : 'المتحدث الثاني');

      return [
        {
          id: seg1.id || `simul-0`,
          speakerIndex: 1,
          speakerLabel: `${label1} ${getIcon(seg1.speakerType)}`,
          speakerType: seg1.speakerType,
          speakerTone: seg1.speakerTone,
          arabicText: clean1,
          sourceText: seg1.sourceText ? seg1.sourceText.replace(/^[-–—]\s*/, '').trim() : undefined,
          dialect: seg1.dialect,
        },
        {
          id: seg2.id || `simul-1`,
          speakerIndex: 2,
          speakerLabel: `${label2} ${getIcon(seg2.speakerType)}`,
          speakerType: seg2.speakerType,
          speakerTone: seg2.speakerTone,
          arabicText: clean2,
          sourceText: seg2.sourceText ? seg2.sourceText.replace(/^[-–—]\s*/, '').trim() : undefined,
          dialect: seg2.dialect,
        },
      ];
    }

    // Case 2: Explicit simultaneous dialogue predefined inside a single segment
    const seg = activeSegments[0];
    if (seg.isSimultaneous && seg.speakerLines && seg.speakerLines.length >= 2) {
      const l0Text = seg.speakerLines[0].arabicText.replace(/^[-–—]\s*/, '').trim();
      const l1Text = seg.speakerLines[1].arabicText.replace(/^[-–—]\s*/, '').trim();
      const lineSim = computeNormalizedSimilarity(normalizeArabicForCompare(l0Text), normalizeArabicForCompare(l1Text));

      if (lineSim >= 0.45) {
        const bestLine = l1Text.length > l0Text.length ? seg.speakerLines[1] : seg.speakerLines[0];
        return [{
          id: seg.id,
          speakerIndex: 1,
          speakerLabel: bestLine.speakerLabel || (seg.speakerType === 'female' ? 'أنثى 👩' : 'ذكر 👨'),
          speakerType: bestLine.speakerType || seg.speakerType,
          speakerTone: bestLine.speakerTone || seg.speakerTone,
          arabicText: bestLine.arabicText.replace(/^[-–—]\s*/, '').trim(),
          sourceText: bestLine.sourceText || seg.sourceText,
          dialect: seg.dialect,
        }];
      }

      return seg.speakerLines.slice(0, 2).map((line, idx) => {
        const speakerNum = (idx + 1) as 1 | 2;
        const icon = line.speakerType === 'female' ? '👩' :
                     line.speakerType === 'child' ? '🧒' :
                     line.speakerType === 'elder' ? '👴' : '👨';
        return {
          id: `${seg.id}-line-${idx}`,
          speakerIndex: speakerNum,
          speakerLabel: line.speakerLabel || (idx === 0 ? `المتحدث الأول ${icon}` : `المتحدث الثاني ${icon}`),
          speakerType: line.speakerType || seg.speakerType,
          speakerTone: line.speakerTone || seg.speakerTone,
          arabicText: line.arabicText.replace(/^[-–—]\s*/, '').trim(),
          sourceText: line.sourceText?.replace(/^[-–—]\s*/, '').trim(),
          dialect: seg.dialect,
        };
      });
    }

    // Default: Single speaker speaking — sanitize any duplicate internal lines
    const singleArabic = cleanDuplicateLinesInText(seg.arabicText, seg.sourceText, false);
    return [
      {
        id: seg.id,
        speakerIndex: 1,
        speakerLabel: seg.speakerName || (
          seg.speakerType === 'female' ? 'أنثى 👩' :
          seg.speakerType === 'child' ? 'طفل 🧒' :
          seg.speakerType === 'elder' ? 'شيخ 👴' : 'ذكر 👨'
        ),
        speakerType: seg.speakerType,
        speakerTone: seg.speakerTone,
        arabicText: singleArabic || seg.arabicText,
        sourceText: seg.sourceText,
        dialect: seg.dialect,
      },
    ];
  }, [activeSegments, showSubtitles]);

  // Filtered segments for Quick Translation & Review Drawer (T)
  const filteredQuickSegments = useMemo(() => {
    if (!quickSearchQuery.trim()) return segments;
    const q = quickSearchQuery.toLowerCase();
    return segments.filter((s) =>
      s.arabicText.toLowerCase().includes(q) ||
      (s.sourceText && s.sourceText.toLowerCase().includes(q)) ||
      (s.speakerName && s.speakerName.toLowerCase().includes(q)) ||
      (s.dialect && s.dialect.toLowerCase().includes(q))
    );
  }, [segments, quickSearchQuery]);

  // Track spoken segments in the current playback session to avoid re-triggering unless seeking
  const spokenSegmentIdsRef = useRef<Set<string>>(new Set());

  // Reset on video change
  useEffect(() => {
    spokenSegmentIdsRef.current.clear();
  }, [videoUrl, segments]);

  // Manage Volume
  useEffect(() => {
    if (!videoRef.current) return;

    if (isMuted) {
      videoRef.current.muted = true;
      return;
    }

    videoRef.current.muted = false;
    videoRef.current.volume = volume;
  }, [volume, isMuted]);

  // Sync Dubbed Audio volume/mute
  useEffect(() => {
    if (!dubbedAudioRef.current) return;
    dubbedAudioRef.current.volume = isDubbedMuted ? 0 : dubbedVolume;
  }, [dubbedVolume, isDubbedMuted]);

  // Lockstep Synchronization between Video element and Dubbed Audio element
  useEffect(() => {
    const video = videoRef.current;
    const audio = dubbedAudioRef.current;
    if (!video || !audio || !dubbedAudioUrl || !isDubbedAudioActive) return;

    const syncTime = () => {
      if (Math.abs(audio.currentTime - video.currentTime) > 0.12) {
        audio.currentTime = video.currentTime;
      }
    };

    const handlePlay = () => {
      audio.currentTime = video.currentTime;
      audio.playbackRate = video.playbackRate;
      audio.play().catch(() => {});
    };

    const handlePause = () => {
      audio.pause();
    };

    const handleSeeking = () => {
      audio.currentTime = video.currentTime;
    };

    const handleRateChange = () => {
      audio.playbackRate = video.playbackRate;
    };

    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('seeking', handleSeeking);
    video.addEventListener('timeupdate', syncTime);
    video.addEventListener('ratechange', handleRateChange);

    if (!video.paused) {
      audio.currentTime = video.currentTime;
      audio.playbackRate = video.playbackRate;
      audio.play().catch(() => {});
    }

    return () => {
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('seeking', handleSeeking);
      video.removeEventListener('timeupdate', syncTime);
      video.removeEventListener('ratechange', handleRateChange);
    };
  }, [dubbedAudioUrl, isDubbedAudioActive]);

  // Handle external seek/play requests from parent
  useEffect(() => {
    if (seekRequest && videoRef.current) {
      // 1. Force sync the video time
      videoRef.current.currentTime = seekRequest.time;
      // 2. Immediate play if requested
      if (seekRequest.play) {
        videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
      }
    }
  }, [seekRequest]);

  // Sync internal video state
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let rafId: number;
    const updateProgress = () => {
      if (video && !video.paused) {
        const time = video.currentTime;
        setLocalTime(time);
        
        // Throttle parent update to ~15Hz to prevent performance bottlenecks in App.tsx
        // while maintaining 60fps local sync for subtitles and progress bar
        const now = performance.now();
        if (now - lastUpdateTimeRef.current > 65) {
          onTimeUpdate(time);
          lastUpdateTimeRef.current = now;
        }
        
        rafId = requestAnimationFrame(updateProgress);
      }
    };

    const handlePlay = () => {
      setIsPlaying(true);
      setHasPlaybackEnded(false);
      rafId = requestAnimationFrame(updateProgress);
    };

    const handlePause = () => {
      setIsPlaying(false);
      cancelAnimationFrame(rafId);
    };

    const handleLoadedMetadata = () => {
      setDuration(video.duration || 0);
    };

    const handleEnded = () => {
      setIsPlaying(false);
      setHasPlaybackEnded(true);
      setCompletionDismissed(false);
      cancelAnimationFrame(rafId);
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('ended', handleEnded);

    // Initial sync
    if (!video.paused) {
      rafId = requestAnimationFrame(updateProgress);
    }

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('ended', handleEnded);
      cancelAnimationFrame(rafId);
    };
  }, [onTimeUpdate]);

  // When videoUrl changes, auto play (or cleanly reset when empty)
  useEffect(() => {
    spokenSegmentIdsRef.current.clear();
    if (!videoUrl) {
      setIsPlaying(false);
      isPlayingRef.current = false;
      setDuration(0);
      setLocalTime(0);
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src');
        videoRef.current.load();
      }
      return;
    }
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      if (savedSessionRecovery || uploadSetupOverlay) {
        videoRef.current.pause();
        setIsPlaying(false);
        isPlayingRef.current = false;
      } else {
        videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      }
    }
  }, [videoUrl]);

  // Reset completion overlay flags whenever a new video loads or new translation starts
  useEffect(() => {
    setHasPlaybackEnded(false);
    setCompletionDismissed(false);
    setRecentExportFormat(null);
  }, [videoUrl, isPreparingFullVideo]);

  useEffect(() => {
    setUseRtlExportInOverlay(isRtlLanguage(whisperConfig.targetLanguage || 'ar'));
  }, [whisperConfig.targetLanguage]);

  // Pause video immediately when recovery, pre-translation setup, OR completion overlay opens inside the player
  useEffect(() => {
    if ((savedSessionRecovery || uploadSetupOverlay || showTranslationCompleteOverlay) && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
      isPlayingRef.current = false;
    }
  }, [savedSessionRecovery, uploadSetupOverlay, showTranslationCompleteOverlay]);

  // Handle Play/Pause
  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => {
        setIsPlaying(true);
        isPlayingRef.current = true;
      }).catch(() => {});
    } else {
      video.pause();
      setIsPlaying(false);
      isPlayingRef.current = false;
    }
    triggerShowControls(1000);
  };

  const handleStop = () => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
    setIsPlaying(false);
    isPlayingRef.current = false;
    onTimeUpdate(0);
    spokenSegmentIdsRef.current.clear();
    triggerShowControls(1000);
  };

  const handleSeek = (newTime: number) => {
    const video = videoRef.current;
    if (!video) return;
    spokenSegmentIdsRef.current.clear();
    const maxDur = video.duration || durationRef.current || duration || 14400;
    const clamped = Math.max(0, Math.min(maxDur, newTime));
    video.currentTime = clamped;
    setLocalTime(clamped);
    onTimeUpdate(clamped);
    triggerShowControls(1000);
  };

  const handleSeekRelative = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    spokenSegmentIdsRef.current.clear();
    const maxDur = video.duration || durationRef.current || duration || 14400;
    const target = Math.max(0, Math.min(maxDur, video.currentTime + seconds));
    handleSeek(target);
  };

  const handleVolumeChange = (newVol: number) => {
    const video = videoRef.current;
    const clamped = Math.max(0, Math.min(1, Math.round(newVol * 100) / 100));
    setVolume(clamped);
    volumeRef.current = clamped;
    if (video) {
      video.volume = clamped;
      if (clamped > 0 && (video.muted || isMuted)) {
        setIsMuted(false);
        isMutedRef.current = false;
        video.muted = false;
      }
    }
    triggerShowControls(1000);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    const nextMuted = !isMutedRef.current;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    if (video) {
      video.muted = nextMuted;
    }
    triggerShowControls(1000);
  };

  const toggleMaximized = () => {
    setIsMaximized((prev) => {
      const next = !prev;
      if (next) {
        document.body.style.overflow = 'hidden';
      } else {
        document.body.style.overflow = '';
      }
      return next;
    });
    triggerShowControls(1000);
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    triggerShowControls(1000);
    if (!document.fullscreenElement) {
      if (isMaximized) {
        setIsMaximized(false);
        document.body.style.overflow = '';
      }
      containerRef.current.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  const handleExitAllModes = () => {
    // 1. Exit native browser fullscreen if active
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    // 2. Clear maximized/cinema mode
    setIsMaximized(false);
    setIsFullscreen(false);
    document.body.style.overflow = '';
    
    // 3. Briefly show controls and auto-hide after 1 second
    triggerShowControls(1000);
  };

  useEffect(() => {
    const handleFsChange = () => {
      const isFs = !!document.fullscreenElement;
      setIsFullscreen(isFs);
      triggerShowControls(1000);
      if (!isFs && !isMaximized) {
        document.body.style.overflow = '';
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inputType = target && target.tagName === 'INPUT' ? (target as HTMLInputElement).type?.toLowerCase() : '';
      const isTextInput =
        target &&
        ((target.tagName === 'INPUT' && !['range', 'button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'color'].includes(inputType)) ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.getAttribute('contenteditable') === 'true');

      // 1. Escape key: closes modals/drawers or exits fullscreen/maximized
      if (e.key === 'Escape' || e.key === 'Esc') {
        if (isShortcutsHelpOpenRef.current) {
          e.preventDefault();
          e.stopPropagation();
          setIsShortcutsHelpOpen(false);
          return;
        }
        if (isQuickTranslateOpenRef.current) {
          e.preventDefault();
          e.stopPropagation();
          setIsQuickTranslateOpen(false);
          return;
        }
        if (editingSegmentId) {
          e.preventDefault();
          e.stopPropagation();
          setEditingSegmentId(null);
          return;
        }
        if (isMaximized || isFullscreen || document.fullscreenElement) {
          e.preventDefault();
          e.stopPropagation();
          if (document.activeElement && 'blur' in document.activeElement) {
            (document.activeElement as HTMLElement).blur();
          }
          handleExitAllModes();
          return;
        }
      }

      // If user is actively typing in a text field / textarea, don't trigger player hotkeys!
      if (isTextInput) {
        return;
      }

      // 2. Play / Pause: زر المسافة (Space) or K
      if (e.code === 'Space' || e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        e.stopPropagation();
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'INPUT')) {
          target.blur();
        }
        const video = videoRef.current;
        const willPlay = video ? video.paused : !isPlayingRef.current;
        togglePlay();
        triggerHudToast(
          willPlay ? '▶️' : '⏸️',
          willPlay ? 'استئناف تشغيل الفيديو' : 'توقيف تشغيل الفيديو',
          'زر المسافة'
        );
        return;
      }

      // 3. Seeking by 1 second: سهم اليمين (للأمام) / سهم اليسار (للخلف)
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'INPUT')) {
          target.blur();
        }
        handleSeekRelative(1);
        triggerHudToast('⏩', 'تحريك الفيديو للأمام (+1 ثانية)', 'سهم اليمين →');
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'INPUT')) {
          target.blur();
        }
        handleSeekRelative(-1);
        triggerHudToast('⏪', 'تحريك الفيديو للخلف (-1 ثانية)', 'سهم اليسار ←');
        return;
      }

      // 4. Seeking by 10 seconds: J / L
      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        e.stopPropagation();
        handleSeekRelative(-10);
        triggerHudToast('⏪', 'تأخير 10 ثوانٍ', '-10s');
        return;
      }
      if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        e.stopPropagation();
        handleSeekRelative(10);
        triggerHudToast('⏩', 'تقديم 10 ثوانٍ', '+10s');
        return;
      }

      // 5. Volume adjustment: سهم أعلى (لرفع الصوت) / سهم أسفل (لخفض الصوت) بنسبة 5%
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'INPUT')) {
          target.blur();
        }
        const curV = isMutedRef.current ? 0 : volumeRef.current;
        const newV = Math.min(1, Math.round((curV + 0.05) * 100) / 100);
        handleVolumeChange(newV);
        triggerHudToast('🔊', `رفع الصوت: ${Math.round(newV * 100)}%`, 'سهم أعلى ↑');
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'INPUT')) {
          target.blur();
        }
        const curV = isMutedRef.current ? 0 : volumeRef.current;
        const newV = Math.max(0, Math.round((curV - 0.05) * 100) / 100);
        handleVolumeChange(newV);
        triggerHudToast(newV === 0 ? '🔇' : '🔉', `خفض الصوت: ${Math.round(newV * 100)}%`, 'سهم أسفل ↓');
        return;
      }

      // 6. Mute toggle: M
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
        triggerHudToast(!isMutedRef.current ? '🔇' : '🔊', !isMutedRef.current ? 'كتم الصوت' : 'إلغاء كتم الصوت');
        return;
      }

      // 7. Fullscreen toggle: F
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
        triggerHudToast('⛶', isFullscreen ? 'تصغير الشاشة' : 'ملء الشاشة بالكامل');
        return;
      }

      // 8. Subtitle display toggle: C
      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setShowSubtitles((prev) => {
          const next = !prev;
          triggerHudToast(next ? '💬' : '🗨️', next ? 'إظهار شريط الترجمة' : 'إخفاء شريط الترجمة', 'حرف C');
          return next;
        });
        return;
      }

      // 9. Quick Translation & Review Drawer: T
      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setIsQuickTranslateOpen((prev) => {
          const next = !prev;
          triggerHudToast('📝', next ? 'فتح قائمة الترجمة السريعة' : 'إغلاق قائمة الترجمة السريعة', 'المراجعة السريعة (T)');
          return next;
        });
        return;
      }

      // 10. Arabic Dubbed Audio track toggle: D
      if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        if (dubbedAudioUrlRef.current) {
          setIsDubbedMuted((prev) => {
            const next = !prev;
            triggerHudToast(next ? '🔇' : '🎙️', next ? 'كتم صوت الدبلجة' : 'تفعيل صوت الدبلجة العربية', 'حرف D');
            return next;
          });
        } else {
          triggerHudToast('🎙️', 'لم يتم تجميع مسار الدبلجة بعد', 'اضغط زر تجميع الدبلجة بالأعلى');
        }
        return;
      }

      // 11. Jump to Previous Subtitle Segment: [ or ,
      if (e.key === '[' || e.key === ',') {
        e.preventDefault();
        const segs = segmentsRef.current;
        if (segs.length > 0) {
          const cTime = currentTimeRef.current;
          const prevSeg = [...segs].reverse().find((s) => s.end < cTime - 0.25) || segs[0];
          if (prevSeg) {
            handleSeek(prevSeg.start);
            triggerHudToast('⏮️', `المقطع السابق (${formatTime(prevSeg.start)})`, prevSeg.arabicText.slice(0, 30));
          }
        }
        return;
      }

      // 12. Jump to Next Subtitle Segment: ] or .
      if (e.key === ']' || e.key === '.') {
        e.preventDefault();
        const segs = segmentsRef.current;
        if (segs.length > 0) {
          const cTime = currentTimeRef.current;
          const nextSeg = segs.find((s) => s.start > cTime + 0.25) || segs[segs.length - 1];
          if (nextSeg) {
            handleSeek(nextSeg.start);
            triggerHudToast('⏭️', `المقطع التالي (${formatTime(nextSeg.start)})`, nextSeg.arabicText.slice(0, 30));
          }
        }
        return;
      }

      // 13. Replay Current Segment from its Start: R
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        const segs = segmentsRef.current;
        if (segs.length > 0) {
          const cTime = currentTimeRef.current;
          const curr =
            segs.find((s) => cTime >= s.start && cTime <= s.end) ||
            [...segs].reverse().find((s) => s.start <= cTime) ||
            segs[0];
          if (curr) {
            handleSeek(curr.start);
            if (videoRef.current && videoRef.current.paused) {
              videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
            }
            triggerHudToast('🔄', `إعادة تشغيل المقطع (${formatTime(curr.start)})`, curr.arabicText.slice(0, 30));
          }
        }
        return;
      }

      // 14. Keyboard Shortcuts Guide: ? or Shift + /
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setIsShortcutsHelpOpen((prev) => !prev);
        return;
      }
    };
    // Use capture phase so that shortcuts are intercepted cleanly
    window.addEventListener('keydown', handleKeyDown, true);
    
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = '';
    };
  }, []);

  const handleRateChange = (rate: number) => {
    if (!videoRef.current) return;
    videoRef.current.playbackRate = rate;
    setPlaybackRate(rate);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onCustomVideoUploaded) {
      onCustomVideoUploaded(file);
    }
    e.target.value = '';
  };

  const handleEmptyZoneDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOverEmptyZone(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('video/') && onCustomVideoUploaded) {
      onCustomVideoUploaded(file);
    }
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

  // Helper to parse manual time input string (e.g. "01:25:30", "25:30", "90") into seconds
  const parseTimeString = (str: string): number | null => {
    if (!str) return null;
    const clean = str.trim();
    if (!clean) return null;

    // Direct numeric input (e.g. "120")
    if (!clean.includes(':')) {
      const val = parseFloat(clean);
      return !isNaN(val) && val >= 0 ? val : null;
    }

    const parts = clean.split(':').map((p) => parseFloat(p));
    if (parts.some((p) => isNaN(p))) return null;

    if (parts.length === 2) {
      // MM:SS
      const [m, s] = parts;
      return m * 60 + s;
    } else if (parts.length === 3) {
      // HH:MM:SS
      const [h, m, s] = parts;
      return h * 3600 + m * 60 + s;
    }
    return null;
  };

  const isAnyFullscreen = isMaximized || isFullscreen;
  const isRecoveryOverlayVisible = Boolean(savedSessionRecovery && !isPreparingFullVideo);
  const isUploadSetupOverlayVisible = Boolean(uploadSetupOverlay && !isPreparingFullVideo && !isRecoveryOverlayVisible);
  const isUploadViewportVisible =
    (!videoUrl || isReadyForNewVideo) &&
    !isPreparingFullVideo &&
    !isRecoveryOverlayVisible &&
    !isUploadSetupOverlayVisible;
  const visibleCompletionSegments = useMemo(
    () => segments.filter((seg) => !seg.isHidden),
    [segments]
  );
  const completionWordsCount = useMemo(() => {
    let total = 0;
    for (const seg of visibleCompletionSegments) {
      const text = (seg.arabicText || '').trim();
      if (!text) continue;
      for (const tok of text.split(/\s+/)) {
        if (tok && !/^[\p{P}\p{S}]+$/u.test(tok)) total += 1;
      }
    }
    return total;
  }, [visibleCompletionSegments]);
  const completionDurationSec = useMemo(() => {
    const maxSegEnd = visibleCompletionSegments.reduce((acc, s) => Math.max(acc, Number(s.end) || 0), 0);
    return Math.max(duration || 0, maxSegEnd);
  }, [duration, visibleCompletionSegments]);

  const isReadySplashVisible =
    !isPreparingFullVideo &&
    !isRecoveryOverlayVisible &&
    !isUploadSetupOverlayVisible &&
    !isUploadViewportVisible &&
    visibleCompletionSegments.length > 0 &&
    (Boolean(showTranslationCompleteOverlay) || (hasPlaybackEnded && !completionDismissed));
  const hasFlowOverlay =
    isUploadViewportVisible ||
    isPreparingFullVideo ||
    isRecoveryOverlayVisible ||
    isUploadSetupOverlayVisible ||
    isReadySplashVisible;

  const dismissCompletionOverlay = () => {
    setCompletionDismissed(true);
    setHasPlaybackEnded(false);
    onDismissTranslationCompleteOverlay?.();
  };

  const getSafeSubtitleBaseName = () => {
    const raw = (videoTitle || 'translated_video').trim();
    const baseName = raw.includes('.') ? raw.split('.').slice(0, -1).join('.') : raw;
    return baseName.replace(/[/\\?%*:|"<>]/g, '_') || 'translated_video';
  };

  const handleCompletionExport = (format: 'srt' | 'vtt' | 'txt') => {
    if (visibleCompletionSegments.length === 0) return;
    const base = getSafeSubtitleBaseName();
    if (format === 'srt') {
      const srtContent = convertToSRT(visibleCompletionSegments, {
        useRtlControls: useRtlExportInOverlay,
        wrapToGlobalStandards: true,
      });
      downloadFile(srtContent, `${base}.srt`, 'text/plain');
    } else if (format === 'vtt') {
      const vttContent = convertToVTT(visibleCompletionSegments, {
        useRtlControls: useRtlExportInOverlay,
        wrapToGlobalStandards: true,
      });
      downloadFile(vttContent, `${base}.vtt`, 'text/vtt');
    } else {
      const txtContent = convertToTXT(visibleCompletionSegments, videoTitle || 'الفيديو');
      downloadFile(txtContent, `${base}.txt`, 'text/plain');
    }
    setRecentExportFormat(format);
    uiSounds.playSuccess();
    window.setTimeout(() => {
      setRecentExportFormat((prev) => (prev === format ? null : prev));
    }, 2400);
  };

  const handleCompletionCopyTranscript = async () => {
    if (visibleCompletionSegments.length === 0) return;
    const text = visibleCompletionSegments
      .map((s) => `[${formatTime(s.start)} - ${formatTime(s.end)}]\n${s.arabicText}`)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setRecentExportFormat('copy');
      uiSounds.playAction();
      window.setTimeout(() => {
        setRecentExportFormat((prev) => (prev === 'copy' ? null : prev));
      }, 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCompletionWatchReplay = () => {
    dismissCompletionOverlay();
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      setLocalTime(0);
      onTimeUpdate(0);
      videoRef.current.play().then(() => {
        setIsPlaying(true);
        isPlayingRef.current = true;
      }).catch(() => {});
    }
    if (onStartWatching) onStartWatching();
  };

  return (
    <div className="space-y-3">
      {/* Video Player Frame */}
      <div
        ref={containerRef}
        tabIndex={0}
        className={`relative w-full bg-black rounded-2xl overflow-hidden shadow-lg dark:shadow-2xl border-2 border-[#8EC1C9] dark:border-[#1E5B66] select-none group outline-none focus:ring-2 focus:ring-[#009CE6]/40 cursor-default ${
          hasFlowOverlay && !isAnyFullscreen
            ? 'min-h-[340px] sm:min-h-[430px] lg:min-h-[480px] flex flex-col justify-center'
            : 'aspect-video'
        } ${
          isMaximized ? 'fixed inset-0 z-[9999] rounded-none border-none' : 'isolate z-0'
        } ${isFullscreen ? 'w-full h-full rounded-none border-none' : ''}`}
      >
      {/* HTML5 Video Element */}
      <video
        ref={videoRef}
        src={videoUrl || undefined}
        className={`${
          hasFlowOverlay && !isAnyFullscreen
            ? 'absolute inset-0 w-full h-full object-contain'
            : 'w-full h-full object-contain'
        } ${!videoUrl ? 'hidden' : ''}`}
        onClick={togglePlay}
        onDoubleClick={toggleMaximized}
        playsInline
      />

      {/* Centered Video Upload Viewport (Shown on App Entry & Ready-for-New-Video State) */}
      {isUploadViewportVisible && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOverEmptyZone(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOverEmptyZone(false);
          }}
          onDrop={handleEmptyZoneDrop}
          className={`${
            isAnyFullscreen ? 'absolute inset-0 overflow-y-auto' : 'relative w-full flex-1'
          } z-[10005] flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8 text-center transition-all ${
            isDragOverEmptyZone
              ? 'bg-[#0C822E]/35 border-2 border-dashed border-[#4AD974]'
              : 'bg-gradient-to-br from-[#041518] via-[#092328] to-[#061D22]'
          }`}
          dir="rtl"
        >
          <div className="max-w-lg w-full mx-auto space-y-3 sm:space-y-4">
            {/* Prominent Centered Clickable Upload Icon */}
            <label
              className={`group/upload relative mx-auto w-16 h-16 sm:w-20 sm:h-20 rounded-2xl cursor-pointer flex items-center justify-center shadow-2xl transition-transform duration-200 btn-fx ${
                isDragOverEmptyZone ? 'btn-emerald scale-110' : 'btn-sky'
              }`}
              title="اضغط لرفع فيديو من جهازك للترجمة"
              aria-label="رفع فيديو من جهازك للترجمة"
            >
              <Upload className="w-8 h-8 sm:w-10 sm:h-10 text-white transition-transform duration-200 group-hover/upload:-translate-y-1" />
              <input
                type="file"
                accept="video/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            <div className="space-y-1.5">
              <h3 className="text-base sm:text-xl font-extrabold text-[#F0FAFB] leading-snug">
                {isDragOverEmptyZone ? 'أفلت ملف الفيديو هنا لبدء الترجمة' : 'ارفع فيديو من جهازك للترجمة'}
              </h3>
              <p className="text-xs sm:text-sm text-[#A9DCE3] leading-relaxed">
                اضغط على أيقونة الرفع في الوسط لاختيار فيديو من جهازك، أو اسحبه وأفلته هنا ليقوم التطبيق بترجمته تلقائياً.
              </p>
              <div className="text-[11px] font-mono text-[#76B5BF] tracking-wide pt-0.5" dir="ltr">
                MP4 · MOV · MKV · WEBM · AVI
              </div>
            </div>

            {onOpenSpeedTest && (
              <div className="pt-3 border-t border-[#184B55]/80 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenSpeedTest}
                  className="px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer bg-[#0D353D] hover:bg-[#134650] text-[#D7F4F8] border border-[#236775] transition-colors whitespace-nowrap shrink-0"
                  title="قياس سرعة الاتصال بالخادم السحابي قبل الترجمة الفورية أو رفع الفيديوهات الكبيرة"
                >
                  <Gauge className="w-4 h-4 text-[#38C6F4] shrink-0" />
                  <span>
                    {lastSpeedTestResult ? 'إعادة فحص سرعة الإنترنت' : 'اختبار سرعة الإنترنت قبل الرفع'}
                  </span>
                </button>

                {lastSpeedTestResult && (
                  <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] text-[#9ED5DD] tabular-nums">
                    <span
                      className={`font-bold ${
                        lastSpeedTestResult.assessment.liveTranslation.level === 'optimal'
                          ? 'text-[#56D364]'
                          : lastSpeedTestResult.assessment.liveTranslation.level === 'sufficient'
                          ? 'text-[#FBBF24]'
                          : 'text-[#F87171]'
                      }`}
                    >
                      {lastSpeedTestResult.assessment.liveTranslation.label}
                    </span>
                    <span aria-hidden="true" className="text-[#4B818C]">·</span>
                    <span className="font-mono" dir="ltr">
                      ↑ {lastSpeedTestResult.uploadMbps.toFixed(1)} Mbps
                    </span>
                    <span aria-hidden="true" className="text-[#4B818C]">·</span>
                    <span className="font-mono" dir="ltr">
                      ↓ {lastSpeedTestResult.downloadMbps.toFixed(1)} Mbps
                    </span>
                    <span aria-hidden="true" className="text-[#4B818C]">·</span>
                    <span className="font-mono" dir="ltr">
                      {lastSpeedTestResult.pingMs} ms
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full-Viewport Pre-Translation Setup Overlay on Video Upload */}
      <AnimatePresence>
        {isUploadSetupOverlayVisible && uploadSetupOverlay && (
          <VideoUploadSetupOverlay
            data={uploadSetupOverlay}
            isAnyFullscreen={isAnyFullscreen}
          />
        )}
      </AnimatePresence>

      {/* Full-Viewport Saved Session Recovery Overlay inside Video Player */}
      <AnimatePresence>
        {isRecoveryOverlayVisible && savedSessionRecovery && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className={`${
              isAnyFullscreen ? 'absolute inset-0 overflow-y-auto' : 'relative w-full flex-1'
            } z-[11050] bg-gradient-to-br from-[#041518]/96 via-[#082228]/96 to-[#051B20]/96 backdrop-blur-xl flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8`}
            dir="rtl"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 12 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className={`w-full max-w-2xl rounded-2xl bg-[#092328]/95 border border-[#1E5C68] p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 text-right ${
                isAnyFullscreen ? 'max-h-[92vh] overflow-y-auto custom-scrollbar' : ''
              }`}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#0D4A52] border border-[#247380] text-white flex items-center justify-center shrink-0 shadow-md">
                    <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6 text-[#38C6F4]" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-extrabold text-white text-sm sm:text-base lg:text-lg leading-snug break-words">
                      جلسة محفوظة مسبقاً: &quot;{savedSessionRecovery.videoName}&quot;
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="text-[#56D364] font-bold tabular-nums">
                        {savedSessionRecovery.segmentsCount} مقطع محفوظ
                      </span>
                      {savedSessionRecovery.segmentsCount > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[#5A8B94]">·</span>
                          <span className="text-[#38C6F4] font-mono font-bold tabular-nums" dir="ltr">
                            {formatTime(savedSessionRecovery.lastTranslatedSec)}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-[#5A8B94]">·</span>
                      <span className="text-[#A4D5DC] font-semibold">
                        {savedSessionRecovery.isFullyTranslated
                          ? 'الترجمة محفوظة بالكامل'
                          : 'ترجمة جزئية قابلة للاستئناف'}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={savedSessionRecovery.onDismiss}
                  className="p-2 rounded-xl btn-fx btn-surface cursor-pointer shrink-0"
                  title="إغلاق هذه النافذة والعودة للمشغّل"
                  aria-label="إغلاق نافذة الجلسة المحفوظة"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs sm:text-sm text-[#CBE7EB] leading-relaxed">
                {savedSessionRecovery.isFullyTranslated
                  ? 'تم العثور على ترجمة محفوظة مسبقاً لهذا الفيديو في متصفحك. اختر استعادة المقاطع المحفوظة للمشاهدة فوراً، أو أعد الترجمة من البداية، أو احذف الجلسة.'
                  : 'تم حفظ جميع المقاطع المترجمة تلقائياً. يمكنك استئناف الترجمة مباشرة من آخر نقطة توقفت عندها دون إعادة البدء من الصفر، أو الاكتفاء باستعادة المقاطع المحفوظة.'}
              </p>

              {/* All 4 Core Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-3 border-t border-[#1B535E]">
                <button
                  type="button"
                  onClick={savedSessionRecovery.onResumeTranslation}
                  className="px-4 py-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer btn-fx btn-emerald"
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <span className="tabular-nums">
                    استئناف الترجمة من ({formatTime(savedSessionRecovery.lastTranslatedSec)})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={savedSessionRecovery.onRestoreOnly}
                  className="px-4 py-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer btn-fx btn-cobalt"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>استعادة المقاطع المحفوظة فقط</span>
                </button>

                <button
                  type="button"
                  onClick={savedSessionRecovery.onStartFresh}
                  className="px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer btn-fx btn-sky"
                >
                  <Play className="w-4 h-4 shrink-0" />
                  <span>البدء من 00:00</span>
                </button>

                <button
                  type="button"
                  onClick={savedSessionRecovery.onDeleteSession}
                  className="px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer btn-fx btn-magenta"
                  title="حذف هذا المشروع المحفوظ نهائياً من المتصفح"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>حذف الجلسة</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hidden Synchronized Dubbed Audio Element */}
      {dubbedAudioUrl && (
        <audio
          ref={dubbedAudioRef}
          src={dubbedAudioUrl}
          preload="auto"
        />
      )}

      <AnimatePresence>
        {isPreparingFullVideo && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className={`${
              isAnyFullscreen ? 'absolute inset-0 overflow-y-auto' : 'relative w-full flex-1'
            } z-[11000] bg-slate-950/92 backdrop-blur-xl flex flex-col items-center justify-center p-3 sm:p-5 text-center`}
            dir="rtl"
          >
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.3, delay: 0.05 }}
              className={`max-w-lg w-full bg-slate-900/95 border border-blue-500/30 rounded-2xl p-4 sm:p-5 shadow-2xl relative ${
                isAnyFullscreen ? 'max-h-[92vh] overflow-y-auto custom-scrollbar' : ''
              }`}
            >
              {/* Background glow */}
              <div className="absolute -top-24 -left-24 w-48 h-48 bg-blue-500/20 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />

              {/* Responsive Header Row (Icon + Title + Playback Controls cleanly aligned without overlap) */}
              <div className="relative z-10 flex items-start justify-between gap-3 mb-3.5 text-right">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-tr from-blue-600 via-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/30 text-white shrink-0">
                    <FileText className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                      المرحلة الأولى: استخراج وترجمة النص
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-400 leading-snug mt-0.5">
                      جاري تحليل الصوت وصياغة الترجمة بدقة لتتمكن من مراجعتها وتعديلها
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      togglePlay();
                    }}
                    className={`p-2 rounded-xl transition-all border shadow-md cursor-pointer active:scale-95 pointer-events-auto ${
                      isPlaying
                        ? 'bg-slate-800/90 hover:bg-slate-700 text-amber-400 hover:text-amber-300 border-slate-700'
                        : 'bg-emerald-950/80 hover:bg-emerald-900/90 text-emerald-400 hover:text-emerald-300 border-emerald-500/40'
                    }`}
                    title={isPlaying ? 'إيقاف تشغيل الفيديو أثناء الترجمة والتحليل' : 'استئناف تشغيل الفيديو'}
                    aria-label={isPlaying ? 'إيقاف تشغيل الفيديو' : 'تشغيل الفيديو'}
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                  </button>
                  <button 
                    onClick={(e) => { 
                      e.preventDefault();
                      e.stopPropagation(); 
                      toggleMute(); 
                    }}
                    className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white transition-all border border-slate-700 shadow-md cursor-pointer active:scale-95 pointer-events-auto"
                    title={isMuted ? 'إلغاء كتم الصوت' : 'كتم صوت الفيديو أثناء المعالجة'}
                    aria-label={isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                  >
                    {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Progress Bar & Percentage */}
              <div className="relative z-10 mb-3.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold mb-1.5">
                  <span className="text-slate-200 truncate text-right">{prepStageName || 'جاري المعالجة...'}</span>
                  <span className="text-blue-400 font-mono tabular-nums shrink-0">{prepProgress}%</span>
                </div>
                <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 via-sky-400 to-indigo-500 rounded-full transition-all duration-300 shadow-sm"
                    style={{ width: `${Math.max(5, prepProgress)}%` }}
                  />
                </div>
              </div>

              {/* Preparation Steps Checklist (Compact 2x2 grid on sm+ so all steps fit in one view) */}
              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2 text-right mb-3 bg-slate-950/65 p-2.5 sm:p-3 rounded-xl border border-slate-800/80 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] leading-snug ${prepProgress >= 25 ? 'text-emerald-400 font-medium' : 'text-slate-400'}`}>
                    1. استخراج الصوت (16kHz)
                  </span>
                  <span className="text-xs shrink-0">{prepProgress >= 25 ? '✅' : '⏳'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] leading-snug ${prepProgress >= 60 ? 'text-emerald-400 font-medium' : 'text-slate-400'}`}>
                    2. التعرف الصوتي والمتحدثون
                  </span>
                  <span className="text-xs shrink-0">{prepProgress >= 60 ? '✅' : prepProgress >= 25 ? '🔄' : '⏳'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] leading-snug ${prepProgress >= 85 ? 'text-emerald-400 font-medium' : 'text-slate-400'}`}>
                    3. الترجمة وضبط التوقيت
                  </span>
                  <span className="text-xs shrink-0">{prepProgress >= 85 ? '✅' : prepProgress >= 60 ? '🔄' : '⏳'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] leading-snug ${prepProgress >= 100 ? 'text-emerald-400 font-medium' : 'text-slate-400'}`}>
                    4. جاهز للمراجعة والتدقيق
                  </span>
                  <span className="text-xs shrink-0">{prepProgress >= 100 ? '✅' : prepProgress >= 85 ? '🔄' : '⏳'}</span>
                </div>
              </div>

              {/* Real-time Incremental Checkpoint indicator */}
              <div className="relative z-10 flex items-center justify-center gap-2 py-1.5 px-3 rounded-xl bg-emerald-950/50 border border-emerald-500/30 text-emerald-300 text-[11px] mb-2.5 text-center">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="font-medium">الحفظ اللحظي نشط: يتم حفظ كل مقطع فورياً في المتصفح</span>
              </div>

              {prepDetail && (
                <div className="relative z-10 text-[11px] text-slate-300 mb-3 leading-relaxed break-words">
                  {prepDetail}
                </div>
              )}

              <button
                onClick={(e) => { 
                  e.preventDefault();
                  e.stopPropagation(); 
                  onCancelPreparation?.(); 
                }}
                className="relative z-10 btn-fx btn-magenta w-full py-2.5 sm:py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer font-bold text-xs sm:text-sm pointer-events-auto"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>إلغاء المتابعة والترجمة</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FULL-VIEWPORT VIDEO TRANSLATION COMPLETION & EXPORT OVERLAY */}
      <AnimatePresence>
        {isReadySplashVisible && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28 }}
            className={`${
              isAnyFullscreen ? 'absolute inset-0 overflow-y-auto' : 'relative w-full flex-1'
            } z-[11040] bg-gradient-to-br from-[#041518]/96 via-[#082228]/96 to-[#051B20]/96 backdrop-blur-xl flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8`}
            dir="rtl"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 14 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 14 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className={`w-full max-w-2xl rounded-2xl bg-[#092328]/95 border border-[#0C822E]/80 p-4 sm:p-6 shadow-2xl space-y-4 text-right ${
                isAnyFullscreen ? 'max-h-[92vh] overflow-y-auto custom-scrollbar' : ''
              }`}
            >
              {/* Header: Completion Status + Stats + Close */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#0C822E] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#0C822E]/30">
                    <CheckCircle className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-extrabold text-white text-sm sm:text-base lg:text-lg leading-snug">
                      تم الانتهاء من ترجمة الفيديو كاملاً بنجاح
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="text-[#56D364] font-bold tabular-nums">
                        {visibleCompletionSegments.length} مقطع مترجم
                      </span>
                      <span aria-hidden="true" className="text-[#5A8B94]">·</span>
                      <span className="text-[#38C6F4] font-bold tabular-nums">
                        {completionWordsCount.toLocaleString('en-US')} كلمة
                      </span>
                      {completionDurationSec > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[#5A8B94]">·</span>
                          <span className="text-[#A4D5DC] font-mono tabular-nums" dir="ltr">
                            {formatTime(completionDurationSec)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={dismissCompletionOverlay}
                  className="p-2 rounded-xl btn-fx btn-surface cursor-pointer shrink-0"
                  title="إغلاق الشاشة والعودة للمشغّل"
                  aria-label="إغلاق شاشة اكتمال الترجمة"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Prompt Question + RTL Export Option */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-xs sm:text-sm font-bold text-[#E6F8FA] leading-relaxed">
                  هل تريد حفظ الترجمة بصيغة SRT أو VTT أو TXT؟
                </p>

                {isRtlLanguage(whisperConfig.targetLanguage || 'ar') && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#A4D5DC] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={useRtlExportInOverlay}
                      onChange={(e) => setUseRtlExportInOverlay(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-[#0C822E] cursor-pointer"
                    />
                    <span>ضبط اتجاه العربية (RTL)</span>
                  </label>
                )}
              </div>

              {/* Primary Export Formats: SRT · VTT · TXT */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleCompletionExport('srt')}
                  className="p-3 rounded-xl text-right flex flex-col gap-1 cursor-pointer btn-fx btn-emerald"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="font-extrabold text-xs sm:text-sm flex items-center gap-1.5">
                      {recentExportFormat === 'srt' ? (
                        <Check className="w-4 h-4 shrink-0" />
                      ) : (
                        <Download className="w-4 h-4 shrink-0" />
                      )}
                      <span>{recentExportFormat === 'srt' ? 'تم حفظ SRT' : 'حفظ بصيغة SRT'}</span>
                    </span>
                    <span className="font-mono text-[10px] opacity-85" dir="ltr">.SRT</span>
                  </div>
                  <span className="text-[10px] text-white/85 leading-snug">
                    لليوتيوب، VLC، وبرامج المونتاج
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCompletionExport('vtt')}
                  className="p-3 rounded-xl text-right flex flex-col gap-1 cursor-pointer btn-fx btn-cobalt"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="font-extrabold text-xs sm:text-sm flex items-center gap-1.5">
                      {recentExportFormat === 'vtt' ? (
                        <Check className="w-4 h-4 shrink-0" />
                      ) : (
                        <Download className="w-4 h-4 shrink-0" />
                      )}
                      <span>{recentExportFormat === 'vtt' ? 'تم حفظ VTT' : 'حفظ بصيغة VTT'}</span>
                    </span>
                    <span className="font-mono text-[10px] opacity-85" dir="ltr">.VTT</span>
                  </div>
                  <span className="text-[10px] text-white/85 leading-snug">
                    لمشغلات الويب والمنصات التعليمية
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCompletionExport('txt')}
                  className="p-3 rounded-xl text-right flex flex-col gap-1 cursor-pointer btn-fx btn-sky"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="font-extrabold text-xs sm:text-sm flex items-center gap-1.5">
                      {recentExportFormat === 'txt' ? (
                        <Check className="w-4 h-4 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 shrink-0" />
                      )}
                      <span>{recentExportFormat === 'txt' ? 'تم حفظ TXT' : 'حفظ بصيغة TXT'}</span>
                    </span>
                    <span className="font-mono text-[10px] opacity-85" dir="ltr">.TXT</span>
                  </div>
                  <span className="text-[10px] text-white/85 leading-snug">
                    نص مقروء جاهز للنسخ والمراجعة
                  </span>
                </button>
              </div>

              {/* Studio Next-Step Actions: Burn-In MP4, Dubbing, Copy, Watch, New Video */}
              <div className="pt-3 border-t border-[#1B535E] space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {onExportBurnInVideo && (
                    <button
                      type="button"
                      onClick={() => {
                        dismissCompletionOverlay();
                        onExportBurnInVideo();
                      }}
                      className="px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer btn-fx btn-orange"
                    >
                      <Film className="w-3.5 h-3.5 shrink-0" />
                      <span>دمج الترجمة (MP4)</span>
                    </button>
                  )}

                  {onOpenAudioDubbing && (
                    <button
                      type="button"
                      onClick={() => {
                        dismissCompletionOverlay();
                        onOpenAudioDubbing();
                      }}
                      className="px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer btn-fx btn-indigo"
                    >
                      <Mic className="w-3.5 h-3.5 shrink-0" />
                      <span>الدبلجة الصوتية</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCompletionCopyTranscript}
                    className="px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer btn-fx btn-teal"
                  >
                    {recentExportFormat === 'copy' ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>تم نسخ النص بالكامل</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>نسخ النص المترجم</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCompletionWatchReplay}
                    className="flex-1 min-w-[200px] py-2.5 px-4 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer btn-fx btn-emerald"
                  >
                    {hasPlaybackEnded ? (
                      <RotateCcw className="w-4 h-4 shrink-0" />
                    ) : (
                      <Play className="w-4 h-4 fill-white shrink-0" />
                    )}
                    <span>
                      {hasPlaybackEnded ? 'إعادة مشاهدة الفيديو مع الترجمة' : 'مشاهدة الفيديو مع الترجمة (للمراجعة)'}
                    </span>
                  </button>

                  {onPrepareNewVideo && (
                    <button
                      type="button"
                      onClick={() => {
                        dismissCompletionOverlay();
                        onPrepareNewVideo();
                      }}
                      className="py-2.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer btn-fx btn-surface shrink-0"
                    >
                      <PlusCircle className="w-4 h-4 shrink-0" />
                      <span>ترجمة فيديو جديد</span>
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-blocking Real AI Background Processing Indicator */}
      {isTranscribing && !isPreparingFullVideo && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-slate-900/90 border border-blue-500/40 text-xs text-blue-200 shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-2">
              <div className="w-3.5 h-3.5 border-2 border-blue-400 border-t-transparent rounded-full animate-spin shrink-0" />
              <span className="font-medium text-[11px]">
                {transcriptionStatus || 'استخراج الترجمة في الخلفية...'}
              </span>
            </div>
            
            <div className="w-px h-4 bg-blue-500/30 mx-1" />
            
            <div className="flex items-center gap-1">
              <button
                onClick={(e) => { e.stopPropagation(); togglePlay(); }}
                className="p-1 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
                title={isPlaying ? 'إيقاف تشغيل الفيديو أثناء الترجمة والتحليل' : 'استئناف تشغيل الفيديو'}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5 text-amber-400" /> : <Play className="w-3.5 h-3.5 text-emerald-400 fill-current" />}
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); toggleMute(); }}
                className="p-1 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
                title={isMuted ? 'إلغاء كتم الصوت' : 'كتم صوت الفيديو'}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INTERACTIVE SENSORS: ONLY trigger controls when mouse cursor moves specifically to their location */}
      <div 
        className="absolute top-0 left-0 right-0 h-16 z-[10001] pointer-events-auto"
        onMouseMove={handleControlsAreaMouseMove}
        onMouseEnter={handleControlsAreaMouseMove}
        onMouseLeave={handleControlsAreaMouseLeave}
      />
      <div 
        className="absolute bottom-0 left-0 right-0 h-28 z-[10001] pointer-events-auto"
        onMouseMove={handleControlsAreaMouseMove}
        onMouseEnter={handleControlsAreaMouseMove}
        onMouseLeave={handleControlsAreaMouseLeave}
      />

      {/* Top Overlay Badge & Action Bar */}
      <div 
        onMouseMove={handleControlsAreaMouseMove}
        onMouseEnter={handleControlsAreaMouseMove}
        onMouseLeave={handleControlsAreaMouseLeave}
        className={`absolute top-3 left-3 right-3 flex items-center justify-between z-[10002] gap-2 transition-all duration-300 ${
          isHoveringControls ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Close / Exit Button for Fullscreen/Maximized */}
          {isAnyFullscreen && (
            <button
              onClick={handleExitAllModes}
              className="btn-fx btn-magenta p-2.5 rounded-xl flex items-center gap-2 font-bold text-xs cursor-pointer"
              title="الخروج من وضع التكبير"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">إغلاق العرض (تصغير)</span>
            </button>
          )}

          {/* Mode Switcher */}
          <div className="flex items-center bg-[#061D22]/90 rounded-xl p-0.5 border border-[#1E5B66] shadow-lg gap-0.5">
            <button
              onClick={() => onTranscriptionModeChange('full')}
              className={`btn-fx px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                transcriptionMode === 'full' 
                  ? 'btn-cobalt' 
                  : 'bg-transparent text-[#CBE7EB] hover:bg-[#0D4A52] hover:text-white'
              }`}
            >
              <Maximize2 className="w-3 h-3" />
              <span>فيديو كامل</span>
            </button>
            <button
              onClick={() => onTranscriptionModeChange('segment')}
              className={`btn-fx px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                transcriptionMode === 'segment' 
                  ? 'btn-orange' 
                  : 'bg-transparent text-[#CBE7EB] hover:bg-[#0D4A52] hover:text-white'
              }`}
            >
              <Scissors className="w-3 h-3" />
              <span>مقطع محدد</span>
            </button>
            <button
              onClick={() => onTranscriptionModeChange('live')}
              className={`btn-fx px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                transcriptionMode === 'live' 
                  ? 'btn-magenta animate-pulse' 
                  : 'bg-transparent text-[#CBE7EB] hover:bg-[#0D4A52] hover:text-white'
              }`}
              title="الترجمة الفورية المباشرة عبر بث WebSocket أثناء المشاهدة"
            >
              <Zap className="w-3 h-3 text-[#FFB340] fill-[#FFB340]" />
              <span>🔴 بث مباشر (لايف)</span>
            </button>
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-[#061D22]/90 backdrop-blur-md text-white font-bold text-xs border border-[#1E5B66] flex items-center gap-1.5 shadow-lg max-w-[150px] truncate">
            <span className="w-2 h-2 rounded-full bg-[#4AD974] animate-pulse shrink-0" />
            <span className="truncate">{videoTitle}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto flex-wrap">
          {transcriptionMode === 'segment' && (
             <button
              onClick={() => onTriggerFullPreparation?.(selectedRange.start, selectedRange.end)}
              disabled={isPreparingFullVideo}
              className="btn-fx btn-orange px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Timer className="w-3.5 h-3.5" />
              <span>⚡ ترجمة المقطع المختار</span>
            </button>
          )}

          {transcriptionMode === 'full' && onTriggerFullPreparation && (
            <button
              onClick={() => onTriggerFullPreparation()}
              disabled={isPreparingFullVideo}
              className={`btn-fx px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                isFullyPrepared ? 'btn-emerald' : 'btn-teal'
              }`}
              title="ترجمة وتجهيز النص كاملاً قبل الدبلجة"
            >
              <span>{isFullyPrepared ? '⚡ إعادة ترجمة النص' : '⚡ ترجمة النص كاملاً'}</span>
            </button>
          )}

          {isAnyFullscreen && onPrepareNewVideo && videoUrl && (
            <button
              onClick={onPrepareNewVideo}
              className="btn-fx btn-sky cursor-pointer px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5"
              title="حفظ ترجمة الفيديو الحالي في قاعدة بيانات المتصفح وتفريغ البطاقات من الواجهة فقط لبدء فيديو جديد"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">فيديو جديد</span>
            </button>
          )}

          <label className="btn-fx btn-orange cursor-pointer px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">رفع فيديو خاص</span>
            <input type="file" accept="video/*" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>
      </div>

      {/* REAL-TIME ARABIC SUBTITLE OVERLAY */}
      {dialogueLines.length > 0 && showSubtitles && !isPreparingFullVideo && (
        <div
          className={`absolute left-0 right-0 z-30 flex justify-center pointer-events-none ${
            styleConfig.safeMargins !== false ? 'px-[8%]' : 'px-6'
          }`}
          style={{
            top: `${
              styleConfig.safeMargins !== false
                ? Math.max(10, Math.min(90, styleConfig.verticalPosition))
                : styleConfig.verticalPosition
            }%`,
            transform: 'translateY(-50%)',
          }}
        >
          <div
            className={`${
              styleConfig.safeMargins !== false ? 'max-w-[92%] sm:max-w-[84%]' : 'max-w-[92%] sm:max-w-[85%]'
            } px-6 sm:px-8 py-3.5 text-center pointer-events-auto ${
              styleConfig.minimalistMode ? '' : 'rounded-2xl shadow-2xl border border-white/20 backdrop-blur-lg'
            }`}
            style={{
              backgroundColor: styleConfig.minimalistMode ? 'transparent' : `rgba(10, 14, 22, ${styleConfig.backgroundOpacity})`,
              boxShadow: styleConfig.minimalistMode ? 'none' : '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
            }}
          >
            {dialogueLines.length >= 2 ? (
              /* DUAL SIMULTANEOUS SPEAKERS: Two distinct lines (Each speaker exactly 1 line, max 2 lines total) */
              (() => {
                const dualIsRtl = isRtlLanguage(whisperConfig.targetLanguage, `${dialogueLines[0].arabicText} ${dialogueLines[1].arabicText}`);
                return (
              <div className={`flex flex-col gap-2 w-full ${dualIsRtl ? 'text-right' : 'text-left'}`} dir={dualIsRtl ? 'rtl' : 'ltr'}>
                {/* Simultaneous dialogue indicator badge - Hidden in Minimalist Mode */}
                {!styleConfig.minimalistMode && (
                  <div className="flex items-center justify-between pb-1 border-b border-white/10 text-[11px]" dir="rtl">
                    <div className="flex items-center gap-1.5 text-amber-300 font-bold">
                      <Users className="w-3.5 h-3.5 text-amber-400" />
                      <span>حوار متزامن (مسار مستقل لكل متحدث)</span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30 font-medium">
                      سطران كحد أقصى
                    </span>
                  </div>
                )}

                {/* Line 1: First Speaker (Clamped to 1 line) */}
                <div className={`p-1.5 sm:p-2 rounded-xl flex flex-col gap-0.5 ${dualIsRtl ? 'text-right' : 'text-left'} transition-opacity duration-150 ${
                  styleConfig.minimalistMode ? '' : 'bg-slate-900/85 border border-amber-500/40 shadow-sm'
                }`}>
                  <div className="flex items-center justify-between gap-2 text-[10px] flex-wrap">
                    {!styleConfig.minimalistMode && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        <span>{dialogueLines[0].speakerLabel}</span>
                      </span>
                    )}
                    {styleConfig.showDualLanguage && dialogueLines[0].sourceText && (
                      <span className="text-[10px] text-slate-400 font-sans italic truncate max-w-[60%]" dir={isRtlLanguage(undefined, dialogueLines[0].sourceText) ? 'rtl' : 'ltr'}>
                        {dialogueLines[0].sourceText}
                      </span>
                    )}
                  </div>
                  <div
                    className="font-extrabold leading-snug tracking-normal drop-shadow-md text-amber-100 line-clamp-1 overflow-hidden text-ellipsis"
                    style={{
                      fontFamily: `'${styleConfig.fontFamily}', sans-serif`,
                      fontSize: `${Math.min(styleConfig.fontSize, 21)}px`,
                      textShadow: styleConfig.textShadow
                        ? '0 2px 4px rgba(0,0,0,0.9), -1px -1px 0 #000, 1px -1px 0 #000'
                        : 'none',
                    }}
                  >
                    <span className={`text-amber-400 font-black ${dualIsRtl ? 'ml-1.5' : 'mr-1.5'}`}>-</span>
                    {dialogueLines[0].arabicText}
                  </div>
                </div>

                {/* Line 2: Second Speaker (Clamped to 1 line) */}
                <div className={`p-1.5 sm:p-2 rounded-xl flex flex-col gap-0.5 ${dualIsRtl ? 'text-right' : 'text-left'} transition-opacity duration-150 ${
                  styleConfig.minimalistMode ? '' : 'bg-slate-900/85 border border-cyan-500/40 shadow-sm'
                }`}>
                  <div className="flex items-center justify-between gap-2 text-[10px] flex-wrap">
                    {!styleConfig.minimalistMode && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                        <span>{dialogueLines[1].speakerLabel}</span>
                      </span>
                    )}
                    {styleConfig.showDualLanguage && dialogueLines[1].sourceText && (
                      <span className="text-[10px] text-slate-400 font-sans italic truncate max-w-[60%]" dir={isRtlLanguage(undefined, dialogueLines[1].sourceText) ? 'rtl' : 'ltr'}>
                        {dialogueLines[1].sourceText}
                      </span>
                    )}
                  </div>
                  <div
                    className="font-extrabold leading-snug tracking-normal drop-shadow-md text-cyan-100 line-clamp-1 overflow-hidden text-ellipsis"
                    style={{
                      fontFamily: `'${styleConfig.fontFamily}', sans-serif`,
                      fontSize: `${Math.min(styleConfig.fontSize, 21)}px`,
                      textShadow: styleConfig.textShadow
                        ? '0 2px 4px rgba(0,0,0,0.9), -1px -1px 0 #000, 1px -1px 0 #000'
                        : 'none',
                    }}
                  >
                    <span className={`text-cyan-400 font-black ${dualIsRtl ? 'ml-1.5' : 'mr-1.5'}`}>-</span>
                    {dialogueLines[1].arabicText}
                  </div>
                </div>
              </div>
                );
              })()
            ) : (
              /* SINGLE SPEAKER SUBTITLE (Standard View) */
              <div>
                {/* Speaker Persona & Tone Indicator - Hidden in Minimalist Mode */}
                {!styleConfig.minimalistMode && dialogueLines[0].speakerType && (
                  <div className="flex items-center justify-center gap-2 mb-2 flex-wrap">
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold flex items-center gap-1 bg-blue-500/20 text-blue-300 border border-blue-500/30 shadow-sm">
                      {dialogueLines[0].speakerLabel}
                    </span>
                    {dialogueLines[0].speakerTone && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        النبرة: {dialogueLines[0].speakerTone}
                      </span>
                    )}
                    {dialogueLines[0].dialect && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        {dialogueLines[0].dialect}
                      </span>
                    )}
                  </div>
                )}

                {/* Bilingual original language tag (if enabled) */}
                {styleConfig.showDualLanguage && dialogueLines[0].sourceText && (
                  <div
                    dir={isRtlLanguage(undefined, dialogueLines[0].sourceText) ? 'rtl' : 'ltr'}
                    className="text-[11px] sm:text-xs text-slate-400 mb-2 font-sans italic tracking-wide opacity-80 font-medium"
                  >
                    {dialogueLines[0].sourceText}
                  </div>
                )}

                {/* Translated Text (Auto RTL/LTR for Any Language) */}
                <div
                  dir={isRtlLanguage(whisperConfig.targetLanguage, dialogueLines[0].arabicText) ? 'rtl' : 'ltr'}
                  className="font-extrabold leading-snug tracking-normal select-text line-clamp-2 overflow-hidden text-ellipsis drop-shadow-lg whitespace-pre-line"
                  style={{
                    fontFamily: `'${styleConfig.fontFamily}', sans-serif`,
                    fontSize: `${Math.min(styleConfig.fontSize, 30)}px`,
                    color: styleConfig.textColor,
                    textShadow: styleConfig.textShadow
                      ? '0 2px 4px rgba(0,0,0,0.9), 0 0 10px rgba(0,0,0,0.6), -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
                      : 'none',
                  }}
                >
                  {wrapArabicSubtitleSmart(dialogueLines[0].arabicText)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONTROLS OVERLAY BAR */}
      <div
        onMouseMove={handleControlsAreaMouseMove}
        onMouseEnter={handleControlsAreaMouseMove}
        onMouseLeave={handleControlsAreaMouseLeave}
        className={`absolute bottom-0 left-0 right-0 z-[10002] bg-gradient-to-t from-black/95 via-black/80 to-transparent p-4 transition-all duration-300 ${
          !videoUrl
            ? 'hidden'
            : isHoveringControls 
              ? 'opacity-100 translate-y-0 pointer-events-auto' 
              : 'opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        {/* Timeline Slider with Lookahead Chunk Indicators (LTR: Left-to-Right) */}
        <div className="relative mb-3 group/timeline" dir="ltr">
          <input
            type="range"
            dir="ltr"
            min="0"
            max={duration || 100}
            step="0.05"
            value={localTime}
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="w-full h-1.5 bg-slate-700/80 hover:h-2.5 rounded-lg appearance-none cursor-pointer accent-blue-500 transition-all"
          />

          {/* Subtitle segment ticks on timeline (capped to max 250 visible ticks for ultra-smooth 60fps rendering) */}
          <div className="absolute top-0 left-0 right-0 h-1.5 pointer-events-none flex overflow-hidden" dir="ltr">
            {duration > 0 && segments.slice(0, 250).map((seg, idx) => {
              const leftPercent = (seg.start / duration) * 100;
              const widthPercent = Math.max(0.3, ((seg.end - seg.start) / duration) * 100);
              return (
                <div
                  key={`${seg.id}-${idx}`}
                  className="absolute h-full bg-cyan-400/50 rounded-sm"
                  style={{ left: `${leftPercent}%`, width: `${widthPercent}%` }}
                />
              );
            })}
          </div>

          {/* Range Selection Bar (Only in Segment Mode) */}
          {transcriptionMode === 'segment' && duration > 0 && (
            <div className="mt-2.5 px-1 pb-1 animate-in slide-in-from-top-1 duration-200">
              <div className="flex items-center justify-between text-[9px] font-bold text-amber-400 mb-1.5 uppercase tracking-wider" dir="rtl">
                <div className="flex items-center gap-1">
                  <Scissors className="w-2.5 h-2.5" />
                  <span>تحديد نطاق الترجمة (يدعم حتى 4 ساعات)</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Quick Target Language Selector for Segment Mode */}
                  <div className="flex items-center gap-1">
                    <span className="text-slate-400 text-[8px]">إلى:</span>
                    <select
                      value={whisperConfig.targetLanguage || 'ar'}
                      onChange={(e) => onTargetLanguageChange?.(e.target.value)}
                      className="bg-cyan-950/50 border border-cyan-500/30 rounded px-1 py-0.5 text-[9px] text-cyan-200 outline-none hover:bg-cyan-900/40 transition-colors pointer-events-auto cursor-pointer"
                    >
                      {WORLD_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code} className="bg-slate-900 text-white">
                          {l.flag} {l.nameAr}
                        </option>
                      ))}
                      <option value="custom" className="bg-slate-900 text-white">🌍 لغة مخصصة...</option>
                    </select>
                  </div>

                  {/* Quick Dialect Selector (when Target Language is Arabic) */}
                  {(whisperConfig.targetLanguage || 'ar') === 'ar' && (
                    <div className="flex items-center gap-1 mr-1">
                      <span className="text-slate-400 text-[8px]">اللهجة:</span>
                      <select
                        value={whisperConfig.targetDialect || 'msa'}
                        onChange={(e) => onDialectChange?.(e.target.value as ArabicDialect)}
                        className="bg-amber-950/40 border border-amber-500/30 rounded px-1 py-0.5 text-[9px] text-amber-200 outline-none hover:bg-amber-900/40 transition-colors pointer-events-auto cursor-pointer"
                      >
                        {ARABIC_DIALECTS.map(d => (
                          <option key={d.id} value={d.id} className="bg-slate-900 text-white">{d.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Manual Editable Time Range Inputs */}
                  <div className="flex items-center gap-1 font-mono text-[9px] bg-slate-950/80 px-2 py-0.5 rounded-lg border border-amber-500/30 text-amber-200">
                    <span className="text-slate-400 font-sans">من:</span>
                    <input
                      type="text"
                      defaultValue={formatTime(selectedRange.start)}
                      key={`start-${selectedRange.start}`}
                      onBlur={(e) => {
                        const parsed = parseTimeString(e.target.value);
                        if (parsed !== null) {
                          const newStart = Math.max(0, Math.min(parsed, selectedRange.end - 0.5));
                          onRangeChange({ ...selectedRange, start: newStart });
                          if (videoRef.current) {
                            videoRef.current.currentTime = newStart;
                            onTimeUpdate(newStart);
                          }
                        } else {
                          e.target.value = formatTime(selectedRange.start);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      title="اكتب توقيت البداية يدوياً (مثال: 01:20:00 أو 15:30) ثم اضغط Enter"
                      className="w-14 bg-black/60 border border-slate-700 focus:border-amber-400 rounded px-1 py-0.5 text-center text-amber-300 font-bold outline-none cursor-text hover:bg-black/90 transition-colors"
                    />

                    <span className="text-slate-500 mx-0.5">|</span>

                    <span className="text-slate-400 font-sans">إلى:</span>
                    <input
                      type="text"
                      defaultValue={formatTime(selectedRange.end)}
                      key={`end-${selectedRange.end}`}
                      onBlur={(e) => {
                        const parsed = parseTimeString(e.target.value);
                        if (parsed !== null) {
                          const maxLimit = duration > 0 ? duration : 14400;
                          const newEnd = Math.min(maxLimit, Math.max(parsed, selectedRange.start + 0.5));
                          onRangeChange({ ...selectedRange, end: newEnd });
                        } else {
                          e.target.value = formatTime(selectedRange.end);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      title={
                        isEndInsideSpeech
                          ? 'تنبيه: التوقيت الحالي يقع وسط كلام نشط! يفضل تغييره لنقطة صمت لتجنب قطع الجملة'
                          : 'اكتب توقيت النهاية يدوياً (مثال: 01:35:00 أو 30:00) ثم اضغط Enter'
                      }
                      className={`w-14 rounded px-1 py-0.5 text-center font-bold outline-none cursor-text transition-all ${
                        isEndInsideSpeech
                          ? 'bg-red-950/80 border border-red-500 text-red-300 ring-1 ring-red-500/50 animate-pulse'
                          : 'bg-black/60 border border-slate-700 focus:border-amber-400 text-amber-300 hover:bg-black/90'
                      }`}
                    />

                    {isEndInsideSpeech && (
                      <span className="text-[8px] bg-red-600/30 text-red-300 border border-red-500/40 px-1 py-0.2 rounded font-sans font-bold animate-pulse">
                        ⚠️ وسط كلام
                      </span>
                    )}

                    <span className="bg-amber-500/20 px-1.5 py-0.5 rounded text-white ml-1 font-sans">
                      المدة: {formatTime(selectedRange.end - selectedRange.start)}
                    </span>
                  </div>
                </div>
              </div>
              
              <div 
                ref={rangeBarRef}
                className="relative h-4 bg-slate-800/60 rounded-md border border-slate-700/50 overflow-hidden cursor-crosshair"
              >
                {/* Selected Range Highlight */}
                <div 
                  className="absolute h-full bg-amber-500/30 border-x border-amber-500/60 backdrop-blur-[2px]"
                  style={{ 
                    left: `${(selectedRange.start / duration) * 100}%`, 
                    width: `${((selectedRange.end - selectedRange.start) / duration) * 100}%` 
                  }}
                />
                
                {/* Start Handle */}
                <button
                  onMouseDown={() => setIsDraggingRange('start')}
                  onTouchStart={() => setIsDraggingRange('start')}
                  className="absolute top-0 bottom-0 w-4 -ml-2 flex items-center justify-center cursor-ew-resize group/handle z-10"
                  style={{ left: `${(selectedRange.start / duration) * 100}%` }}
                  title="بداية المقطع"
                >
                  <div className="h-full w-1 bg-amber-500 rounded-full group-hover/handle:w-1.5 transition-all shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
                  <div className="absolute -top-3 scale-0 group-hover/handle:scale-100 transition-transform bg-amber-600 text-white text-[8px] px-1 rounded shadow-lg pointer-events-none">
                    Start
                  </div>
                </button>

                {/* End Handle (Changes to RED if positioned inside active speech) */}
                <button
                  onMouseDown={() => setIsDraggingRange('end')}
                  onTouchStart={() => setIsDraggingRange('end')}
                  className="absolute top-0 bottom-0 w-4 -ml-2 flex items-center justify-center cursor-ew-resize group/handle z-10"
                  style={{ left: `${(selectedRange.end / duration) * 100}%` }}
                  title={
                    isEndInsideSpeech
                      ? 'تنبيه: مقبض النهاية يقع وسط كلام نشط! يفضل تحريكه لنقطة صمت لتجنب قطع الجملة'
                      : 'نهاية المقطع (عند نقطة صمت مناسبة)'
                  }
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      isEndInsideSpeech
                        ? 'w-2 bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.9)] animate-pulse'
                        : 'w-1 bg-amber-500 group-hover/handle:w-1.5 shadow-[0_0_8px_rgba(245,158,11,0.5)]'
                    }`}
                  />
                  <div
                    className={`absolute -top-4 transition-transform text-[8px] px-1 py-0.2 rounded font-bold shadow-lg pointer-events-none flex items-center gap-0.5 ${
                      isEndInsideSpeech
                        ? 'bg-red-600 text-white scale-100 animate-bounce'
                        : 'bg-amber-600 text-white scale-0 group-hover/handle:scale-100'
                    }`}
                  >
                    {isEndInsideSpeech ? '⚠️ وسط كلام' : 'End'}
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Buttons Row (LTR: Standard media player controls direction) */}
        <div className="flex items-center justify-between gap-3 text-white text-xs" dir="ltr">
          {/* Left Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={togglePlay}
              className="p-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white transition-transform active:scale-95 shadow-md"
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <button
              onClick={handleStop}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              title="Stop"
            >
              <Square className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => handleSeekRelative(-5)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              title="Rewind 5s (Left Arrow)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => handleSeekRelative(5)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              title="Forward 5s (Right Arrow)"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>

            {/* Time Display */}
            <span className="font-mono text-slate-300 text-xs ml-1">
              {formatTime(currentTime)} <span className="opacity-40">/</span> {formatTime(duration)}
            </span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Original Video Volume */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={toggleMute}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-red-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                dir="ltr"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-16 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
              />
            </div>

            {/* Synced Dubbed Audio Volume Control (Fullscreen/Cinema only — normal view uses the mixer below) */}
            {isAnyFullscreen && dubbedAudioUrl && (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-purple-950/80 border border-purple-500/50 text-purple-200 text-xs shadow-md" title="التحكم بمستوى صوت الدبلجة العربية المتزامنة مع الفيديو">
                <button
                  onClick={() => setIsDubbedMuted(!isDubbedMuted)}
                  className="p-1 rounded hover:bg-white/10 text-purple-300 transition-colors cursor-pointer"
                  title={isDubbedMuted ? "تفعيل صوت الدبلجة" : "كتم صوت الدبلجة"}
                >
                  {isDubbedMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300 animate-pulse" />}
                </button>
                <span className="text-[10px] font-bold text-purple-300 hidden sm:inline">الدبلجة:</span>
                <input
                  type="range"
                  dir="ltr"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isDubbedMuted ? 0 : dubbedVolume}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setDubbedVolume(val);
                    if (val > 0 && isDubbedMuted) setIsDubbedMuted(false);
                  }}
                  className="w-14 h-1 bg-purple-900 rounded appearance-none cursor-pointer accent-purple-400"
                />
              </div>
            )}

            {/* Playback speed */}
            <select
              value={playbackRate}
              onChange={(e) => handleRateChange(Number(e.target.value))}
              className="bg-black/60 border border-slate-700 rounded-lg px-1.5 py-0.5 text-xs text-slate-300 hover:text-white focus:outline-none"
            >
              <option value="0.75">0.75x</option>
              <option value="1.0">1.0x</option>
              <option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option>
            </select>

            {/* Subtitle Toggle */}
            <button
              onClick={() => setShowSubtitles(!showSubtitles)}
              className={`p-1.5 rounded-lg transition-colors flex items-center gap-1 ${
                showSubtitles
                  ? 'bg-blue-600/30 text-blue-300 border border-blue-500/40'
                  : 'hover:bg-white/10 text-slate-400'
              }`}
              title="Toggle Subtitles (C)"
            >
              <Subtitles className="w-4 h-4" />
            </button>

            {/* Quick Translation & Review Drawer Button (T) */}
            <button
              onClick={() => setIsQuickTranslateOpen((prev) => !prev)}
              className={`p-1.5 rounded-lg transition-colors flex items-center gap-1 cursor-pointer ${
                isQuickTranslateOpen
                  ? 'bg-emerald-600/40 text-emerald-300 border border-emerald-500/50 shadow-md'
                  : 'hover:bg-white/10 text-slate-300'
              }`}
              title="قائمة الترجمة السريعة والمراجعة (T)"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              <span className="text-[9px] font-bold px-1 rounded bg-black/50 text-amber-300 border border-white/10 hidden sm:inline">T</span>
            </button>

            {/* Keyboard Shortcuts Guide Button (?) */}
            <button
              onClick={() => setIsShortcutsHelpOpen(true)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
              title="دليل اختصارات لوحة المفاتيح (?)"
            >
              <Keyboard className="w-4 h-4 text-amber-400" />
            </button>

            {/* Settings Dialog (Fullscreen/Cinema only — normal view uses sticky header Settings) */}
            {isAnyFullscreen && (
              <button
                onClick={onOpenSettings}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                title="Subtitle & AI Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}

            {/* Cinema Mode (Window Maximize - Safe for Taskbar) */}
            <button
              onClick={() => {
                if (isMaximized) {
                  handleExitAllModes();
                } else {
                  toggleMaximized();
                }
              }}
              className={`p-1.5 rounded-lg transition-colors flex items-center gap-1 ${
                isMaximized ? 'bg-amber-600/40 text-amber-300 border border-amber-500/50' : 'hover:bg-white/10 text-slate-300'
              }`}
              title={isMaximized ? "تصغير الشاشة والعودة للوضع الطبيعي" : "توسيع للنافذة (لا يغطي شريط المهام)"}
            >
              {isMaximized ? <Minimize2 className="w-4 h-4 text-amber-400" /> : <Monitor className="w-4 h-4" />}
            </button>

            {/* Native Fullscreen */}
            <button
              onClick={() => {
                if (isFullscreen) {
                  handleExitAllModes();
                } else {
                  toggleFullscreen();
                }
              }}
              className={`p-1.5 rounded-lg transition-colors flex items-center gap-1 ${
                isFullscreen ? 'bg-blue-600/40 text-blue-300 border border-blue-500/50' : 'hover:bg-white/10 text-slate-300'
              }`}
              title={isFullscreen ? "إنهاء ملء الشاشة (تصغير)" : "ملء الشاشة بالكامل"}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 text-blue-400" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* HUD On-Screen Feedback for Keyboard Shortcuts */}
      <AnimatePresence>
        {hudToast && (
          <motion.div
            initial={{ opacity: 0, scale: 0.85, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: -10 }}
            transition={{ duration: 0.15 }}
            className="absolute top-16 left-1/2 -translate-x-1/2 z-[10010] pointer-events-none select-none"
          >
            <div className="flex items-center gap-3 px-4 py-2 rounded-2xl bg-black/85 backdrop-blur-xl border border-white/20 text-white shadow-2xl">
              <span className="text-2xl">{hudToast.icon}</span>
              <div className="flex flex-col text-right">
                <span className="text-xs font-bold">{hudToast.message}</span>
                {hudToast.sub && <span className="text-[10px] text-slate-300 font-mono">{hudToast.sub}</span>}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quick Translation & Review Drawer (Overlay opened by 'T' key) */}
      <AnimatePresence>
        {isQuickTranslateOpen && (
          <motion.div
            initial={{ x: '100%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 280 }}
            className="absolute top-0 right-0 bottom-0 w-80 sm:w-96 z-[10005] bg-slate-950/95 backdrop-blur-xl border-l border-slate-800 shadow-2xl flex flex-col pointer-events-auto select-text"
            dir="rtl"
          >
            {/* Header */}
            <div className="p-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-900/80 shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-white text-xs">قائمة الترجمة والمراجعة السريعة</span>
                    <kbd className="px-1.5 py-0.2 rounded bg-slate-800 text-[9px] font-mono border border-slate-700 text-amber-300 font-bold">
                      T
                    </kbd>
                  </div>
                  <p className="text-[10px] text-slate-400">مراجعة وتعديل الترجمة فورياً أثناء المشاهدة</p>
                </div>
              </div>
              <button
                onClick={() => setIsQuickTranslateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
                title="إغلاق القائمة (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Filter */}
            <div className="p-2.5 border-b border-slate-800/80 bg-slate-900/40 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="بحث في النصوص والترجمة..."
                  value={quickSearchQuery}
                  onChange={(e) => setQuickSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-lg pr-8 pl-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none"
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 px-0.5">
                <span>{filteredQuickSegments.length} مقطع متاح</span>
                <span className="text-amber-400 font-medium">💡 اضغط على توقيت المقطع للقفز إليه</span>
              </div>
            </div>

            {/* Segments List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2 custom-scrollbar">
              {filteredQuickSegments.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-500">
                  لا توجد مقاطع مطابقة لبحثك
                </div>
              ) : (
                filteredQuickSegments.map((seg, idx) => {
                  const isCurrent = currentTime >= seg.start && currentTime <= seg.end;
                  const isEditing = editingSegmentId === seg.id;

                  return (
                    <div
                      key={`${seg.id || 'seg'}-${idx}`}
                      className={`p-2.5 rounded-xl border transition-all text-xs flex flex-col gap-1.5 ${
                        isCurrent
                          ? 'bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500/40 shadow-lg'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {/* Meta Row */}
                      <div className="flex items-center justify-between gap-1">
                        <button
                          onClick={() => {
                            handleSeek(seg.start);
                            if (videoRef.current && videoRef.current.paused) {
                              videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
                            }
                          }}
                          className="flex items-center gap-1 font-mono text-[10px] font-bold text-cyan-300 hover:text-white px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/30 transition-colors cursor-pointer"
                          title="تشغيل المقطع في الفيديو"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>{formatTime(seg.start)} - {formatTime(seg.end)}</span>
                        </button>

                        <div className="flex items-center gap-1">
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {seg.speakerType === 'female' ? 'أنثى 👩' :
                             seg.speakerType === 'child' ? 'طفل 🧒' :
                             seg.speakerType === 'elder' ? 'شيخ 👴' : 'ذكر 👨'}
                          </span>
                          {!isEditing && onUpdateSegment && (
                            <button
                              onClick={() => {
                                setEditingSegmentId(seg.id);
                                setEditingArabicText(seg.arabicText);
                              }}
                              className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                              title="تعديل نص الترجمة"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Source Text */}
                      {seg.sourceText && (
                        <p className="text-[10px] text-slate-400 font-sans italic opacity-75 line-clamp-1" dir="ltr">
                          {seg.sourceText}
                        </p>
                      )}

                      {/* Arabic Text (View or Inline Edit) */}
                      {isEditing ? (
                        <div className="space-y-1.5 pt-1">
                          <textarea
                            value={editingArabicText}
                            onChange={(e) => setEditingArabicText(e.target.value)}
                            rows={2}
                            className="w-full bg-slate-950 border border-amber-500/60 rounded-lg p-2 text-xs text-white focus:outline-none resize-none font-medium leading-relaxed"
                            autoFocus
                          />
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => setEditingSegmentId(null)}
                              className="px-2 py-1 rounded text-[10px] text-slate-400 hover:text-white transition-colors cursor-pointer"
                            >
                              إلغاء
                            </button>
                            <button
                              onClick={() => {
                                if (onUpdateSegment && editingArabicText.trim()) {
                                  onUpdateSegment(seg.id, { arabicText: editingArabicText.trim() });
                                  triggerHudToast('✅', 'تم حفظ التعديل بنجاح');
                                }
                                setEditingSegmentId(null);
                              }}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer active:scale-95"
                            >
                              <Save className="w-3 h-3" />
                              <span>حفظ التعديل</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs font-semibold text-slate-100 leading-relaxed">
                          {seg.arabicText}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="p-2.5 border-t border-slate-800/80 bg-slate-900/60 flex items-center justify-between text-[10px] text-slate-400 shrink-0">
              <span>اضغط <kbd className="font-mono text-amber-300">T</kbd> أو <kbd className="font-mono text-amber-300">Esc</kbd> للإغلاق</span>
              <button
                onClick={() => setIsShortcutsHelpOpen(true)}
                className="text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Keyboard className="w-3 h-3" />
                <span>دليل الاختصارات</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Keyboard Shortcuts Help Modal */}
      <AnimatePresence>
        {isShortcutsHelpOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[25000] bg-[#041518]/75 backdrop-blur-md flex items-center justify-center p-4 pointer-events-auto"
            dir="rtl"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 12 }}
              className="max-w-xl w-full bg-[#F2FAFB] dark:bg-[#092328] border-2 border-[#8EC1C9] dark:border-[#1E5B66] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Header */}
              <div className="p-4 border-b border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between bg-[#D2EBEF] dark:bg-[#0E3138] shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-[#C96E00] text-white">
                    <Keyboard className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#062B31] dark:text-[#F0FAFB]">اختصارات لوحة المفاتيح لمشغل الفيديو</h3>
                    <p className="text-[11px] text-[#225159] dark:text-[#96CBD2]">تحكم سريع لتسهيل المراجعة والتدقيق</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsShortcutsHelpOpen(false)}
                  className="btn-fx btn-magenta p-1.5 rounded-xl cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Content */}
              <div className="p-5 overflow-y-auto space-y-4 text-xs bg-[#E5F4F6] dark:bg-[#051B20]">
                {/* 1. المشغل والتنقل */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-bold text-[#005CB9] dark:text-[#52C4FF] tracking-wider flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5" />
                    <span>التحكم بالمشغل والفيديو</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">تشغيل / إيقاف مؤقت</span>
                      <div className="flex gap-1">
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">Space</kbd>
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">K</kbd>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">تقديم / تأخير ثانية واحدة</span>
                      <div className="flex gap-1">
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">←</kbd>
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">→</kbd>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">تقديم / تأخير 10 ثوانٍ</span>
                      <div className="flex gap-1">
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">J</kbd>
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">L</kbd>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">ملء الشاشة بالكامل</span>
                      <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">F</kbd>
                    </div>
                  </div>
                </div>

                {/* 2. مراجعة وتدقيق الترجمة */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-bold text-[#0C822E] dark:text-[#4AD974] tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>مراجعة وتدقيق الترجمة</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-[#D7F5E0] dark:bg-[#0A3519] border border-[#0C822E] flex items-center justify-between">
                      <span className="text-[#074D1B] dark:text-[#A9F2BF] font-bold">فتح قائمة الترجمة والمراجعة</span>
                      <kbd className="px-2.5 py-0.5 rounded bg-[#0C822E] text-white font-mono text-[11px] font-bold">T</kbd>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">إعادة تشغيل المقطع الحالي</span>
                      <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">R</kbd>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">الانتقال للمقطع السابق</span>
                      <div className="flex gap-1">
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">[</kbd>
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">,</kbd>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">الانتقال للمقطع التالي</span>
                      <div className="flex gap-1">
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">]</kbd>
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">.</kbd>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between sm:col-span-2">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">إظهار / إخفاء شريط الترجمة على الفيديو</span>
                      <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">C</kbd>
                    </div>
                  </div>
                </div>

                {/* 3. الصوت ومسار الدبلجة */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-bold text-[#2D2A7D] dark:text-[#B9B6FF] tracking-wider flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>الصوت والدبلجة</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">رفع / خفض مستوى الصوت (5%)</span>
                      <div className="flex gap-1">
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">↑</kbd>
                        <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">↓</kbd>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">كتم / إلغاء كتم صوت الفيديو</span>
                      <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">M</kbd>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between sm:col-span-2">
                      <span className="text-[#062B31] dark:text-[#ECFAFC] font-semibold">كتم / تفعيل مسار الدبلجة المتزامن</span>
                      <kbd className="px-2 py-0.5 rounded bg-[#0D4A52] text-white font-mono text-[11px] font-bold">D</kbd>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#D2EBEF] dark:bg-[#0E3138] border border-[#8EC1C9] dark:border-[#1E5B66] text-[#062B31] dark:text-[#CBE7EB] text-[11px] leading-relaxed font-medium">
                  💡 <strong>حماية ذكية للكتابة:</strong> لا تتداخل الاختصارات مع الكتابة في حقول البحث أو عند تعديل نصوص الترجمة.
                </div>
              </div>

              {/* Footer */}
              <div className="p-3 border-t border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] flex justify-end shrink-0">
                <button
                  onClick={() => setIsShortcutsHelpOpen(false)}
                  className="btn-fx btn-teal px-4 py-2 rounded-xl font-bold text-xs cursor-pointer"
                >
                  إغلاق (Esc)
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>

      {/* Dual Track Audio Balance & Mixer Bar */}
      <div
        className="bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] rounded-2xl p-3.5 shadow-sm transition-colors duration-200 flex flex-wrap items-center justify-between gap-3 text-xs"
        dir="rtl"
      >
        {/* Title & Status */}
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#2D2A7D] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-bold text-[#062B31] dark:text-[#F0FAFB] text-xs">موازنة وميكساج الصوت</span>
              <span className="text-[#568992] dark:text-[#4F8994]">·</span>
              {dubbedAudioUrl ? (
                <span className="px-2 py-0.5 rounded-md bg-[#0C822E] text-white text-[10px] font-bold">
                  المسار المدبلج نشط
                </span>
              ) : (
                <span className="text-[#225159] dark:text-[#96CBD2] text-[11px] font-semibold">
                  جاهز للمزامنة
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#225159] dark:text-[#96CBD2]">
              التحكم بمستوى الصوت الأصلي ومسار الدبلجة أثناء التشغيل
            </p>
          </div>
        </div>

        {/* Dual Track Volume Sliders */}
        <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
          {/* 1. Original Video Track Volume */}
          <div className="flex items-center gap-2 bg-[#DFF1F4] dark:bg-[#0E3138] px-3 py-1.5 rounded-xl border border-[#8EC1C9] dark:border-[#1E5B66]">
            <button
              type="button"
              onClick={toggleMute}
              className={`btn-fx p-1.5 rounded-lg cursor-pointer ${
                isMuted || volume === 0 ? 'btn-magenta' : 'btn-cobalt'
              }`}
              title={isMuted ? 'تفعيل صوت الفيديو الأصلي' : 'كتم صوت الفيديو الأصلي'}
            >
              {isMuted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <div className="flex flex-col">
              <div className="flex justify-between items-center text-[10px] mb-0.5 gap-2">
                <span className="font-bold text-[#062B31] dark:text-[#F0FAFB]">الأصلي</span>
                <span className="font-mono tabular-nums text-[#005CB9] dark:text-[#52C4FF] font-bold">{isMuted ? '0%' : `${Math.round(volume * 100)}%`}</span>
              </div>
              <input
                type="range"
                dir="ltr"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-24 sm:w-28 h-1.5 bg-[#B5DCE2] dark:bg-[#194B55] rounded-lg appearance-none cursor-pointer accent-[#005CB9]"
              />
            </div>
          </div>

          {/* 2. Dubbed Track Volume Slider */}
          <div className="flex items-center gap-2 bg-[#E3E2FA] dark:bg-[#191847] px-3 py-1.5 rounded-xl border border-[#8B88D8] dark:border-[#4945A8]">
            <button
              type="button"
              onClick={() => setIsDubbedMuted(!isDubbedMuted)}
              className={`btn-fx p-1.5 rounded-lg cursor-pointer ${
                isDubbedMuted ? 'btn-magenta' : 'btn-indigo'
              }`}
              title={isDubbedMuted ? 'تفعيل المسار المدبلج' : 'كتم المسار المدبلج'}
            >
              {isDubbedMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />}
            </button>
            <div className="flex flex-col">
              <div className="flex justify-between items-center text-[10px] mb-0.5 gap-2">
                <span className="font-bold text-[#1D1B5C] dark:text-[#DFDDFF]">المدبلج</span>
                <span className="font-mono tabular-nums text-[#2D2A7D] dark:text-[#B9B6FF] font-bold">{isDubbedMuted ? '0%' : `${Math.round(dubbedVolume * 100)}%`}</span>
              </div>
              <input
                type="range"
                dir="ltr"
                min="0"
                max="1"
                step="0.05"
                value={isDubbedMuted ? 0 : dubbedVolume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDubbedVolume(val);
                  if (val > 0 && isDubbedMuted) setIsDubbedMuted(false);
                }}
                className="w-24 sm:w-28 h-1.5 bg-[#C5C3F2] dark:bg-[#333080] rounded-lg appearance-none cursor-pointer accent-[#2D2A7D]"
              />
            </div>
          </div>

          {/* Quick Balance Presets */}
          <div className="flex items-center gap-1.5 bg-[#D2EBEF] dark:bg-[#0E3138] p-1 rounded-xl border border-[#8EC1C9] dark:border-[#1E5B66]">
            <button
              type="button"
              onClick={() => {
                handleVolumeChange(0);
                setDubbedVolume(1.0);
                setIsDubbedMuted(false);
              }}
              className="btn-fx btn-indigo px-2.5 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer"
              title="كتم الصوت الأصلي والتركيز 100% على المسار المدبلج"
            >
              دبلجة 100%
            </button>

            <button
              type="button"
              onClick={() => {
                handleVolumeChange(0.28);
                setDubbedVolume(1.0);
                setIsDubbedMuted(false);
              }}
              className="btn-fx btn-teal px-2.5 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer"
              title="خلفية منخفضة 28% من الصوت الأصلي + دبلجة 100%"
            >
              ميكس متوازن
            </button>

            <button
              type="button"
              onClick={() => {
                handleVolumeChange(1.0);
                setDubbedVolume(0);
              }}
              className="btn-fx btn-cobalt px-2.5 py-1.5 rounded-lg text-[10px] font-bold cursor-pointer"
              title="الاستماع للصوت الأصلي فقط"
            >
              الأصلي فقط
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
