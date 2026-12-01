import { SubtitleSegment, SubtitleStyleConfig, isRtlLanguage } from '../types';
import { cleanDialogueLine } from './srtExporter';
import {
  wrapArabicSubtitleSmart,
  deduplicateSubtitleSegments,
  cleanDuplicateLinesInText,
} from './subtitleStandards';

export interface BurnInExportOptions {
  videoBlobOrUrl: Blob | string;
  videoTitle: string;
  segments: SubtitleSegment[];
  styleConfig: SubtitleStyleConfig;
  onProgress: (percent: number, statusText: string) => void;
  onComplete: (downloadUrl: string, fileName: string) => void;
  onError: (errorMsg: string) => void;
  abortSignal?: AbortSignal;
}

/**
 * Render video with burned-in Arabic subtitles frame-by-frame or chunked using HTML5 Canvas & MediaRecorder
 */
export async function burnInSubtitlesAndExport(options: BurnInExportOptions): Promise<void> {
  const {
    videoBlobOrUrl,
    videoTitle,
    segments,
    styleConfig,
    onProgress,
    onComplete,
    onError,
    abortSignal,
  } = options;

  if (segments.length === 0) {
    onError('لا توجد مقاطع مترجمة لحرقها على الفيديو.');
    return;
  }

  const videoElement = document.createElement('video');
  videoElement.crossOrigin = 'anonymous';
  videoElement.muted = true;
  videoElement.playsInline = true;

  let objectUrlToRevoke: string | null = null;
  if (videoBlobOrUrl instanceof Blob) {
    objectUrlToRevoke = URL.createObjectURL(videoBlobOrUrl);
    videoElement.src = objectUrlToRevoke;
  } else {
    videoElement.src = videoBlobOrUrl;
  }

  onProgress(5, 'جاري قراءة أبعاد وترميز الفيديو...');

  const cleanup = () => {
    try {
      videoElement.pause();
      videoElement.removeAttribute('src');
      videoElement.load();
      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    } catch {}
  };

  if (abortSignal) {
    abortSignal.addEventListener('abort', () => {
      cleanup();
      onError('تم إلغاء عملية التصدير من قبل المستخدم.');
    });
  }

  // Wait for metadata
  await new Promise<void>((resolve, reject) => {
    videoElement.onloadedmetadata = () => resolve();
    videoElement.onerror = () => reject(new Error('تعذر قراءة بيانات الفيديو للبدء في الدمج.'));
  });

  const duration = videoElement.duration || 60;
  const width = videoElement.videoWidth || 1280;
  const height = videoElement.videoHeight || 720;

  // Setup offscreen canvas with target dimensions
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    cleanup();
    onError('تعذر إنشاء بيئة الرسم للرسوميات (2D Context).');
    return;
  }

  // Setup MediaStream & MediaRecorder
  const canvasStream = canvas.captureStream(30);

  // Capture original audio stream if available
  let combinedStream: MediaStream = canvasStream;
  let audioContext: AudioContext | null = null;
  try {
    const audioStream = (videoElement as any).captureStream
      ? (videoElement as any).captureStream()
      : (videoElement as any).mozCaptureStream
      ? (videoElement as any).mozCaptureStream()
      : null;

    if (audioStream && audioStream.getAudioTracks().length > 0) {
      combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioStream.getAudioTracks(),
      ]);
    }
  } catch {
    // If captureStream audio is restricted, proceed with video stream
  }

  // Find optimal mime type
  const mimeTypes = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=h264',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ];
  let selectedMime = mimeTypes.find((mime) => MediaRecorder.isTypeSupported(mime)) || '';

  let recorder: MediaRecorder;
  try {
    recorder = selectedMime
      ? new MediaRecorder(combinedStream, {
          mimeType: selectedMime,
          videoBitsPerSecond: 4_500_000, // 4.5 Mbps crisp high quality
        })
      : new MediaRecorder(combinedStream);
  } catch (err: any) {
    cleanup();
    onError(`متصفحك لا يدعم تسجيل الوسائط: ${err.message}`);
    return;
  }

  const recordedChunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      recordedChunks.push(e.data);
    }
  };

  recorder.onstop = () => {
    cleanup();
    const finalBlob = new Blob(recordedChunks, {
      type: selectedMime.includes('mp4') ? 'video/mp4' : 'video/webm',
    });
    const downloadUrl = URL.createObjectURL(finalBlob);
    const safeTitle = (videoTitle || 'translated_movie')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_');
    const ext = selectedMime.includes('mp4') ? 'mp4' : 'webm';
    const finalFileName = `${safeTitle}_with_subtitles.${ext}`;

    onProgress(100, 'اكتمل إنتاج الفيديو بنجاح!');
    onComplete(downloadUrl, finalFileName);
  };

  recorder.start(1000); // 1-second chunks

  // Render loop
  onProgress(10, 'جاري بدء طباعة الترجمة على الإطارات بدقة عالية...');

  // Configure text styles relative to canvas resolution
  const scale = width / 1280;
  const scaledFontSize = Math.max(18, Math.round(styleConfig.fontSize * scale * 1.15));

  const drawFrame = () => {
    if (videoElement.paused || videoElement.ended) return;

    // 1. Draw raw video frame
    ctx.drawImage(videoElement, 0, 0, width, height);

    const currentTime = videoElement.currentTime;

    // 2. Find active subtitle segments for currentTime with exact synchronization & deduplication
    const active = deduplicateSubtitleSegments(
      segments.filter((s) => !s.isHidden && currentTime >= s.start && currentTime <= s.end)
    );

    if (active.length > 0) {
      let lines: string[] = [];
      let dualText: string | null = null;

      // Check for genuinely distinct speakers active at currentTime
      const speakerMap = new Map<string, typeof active[0]>();
      for (const s of active) {
        const key = s.speakerId || s.speakerName || s.speakerType || 'speaker_1';
        if (!speakerMap.has(key)) speakerMap.set(key, s);
      }
      const distinctSpeakers = Array.from(speakerMap.values());

      if (distinctSpeakers.length >= 2) {
        // Dual simultaneous speakers: Speaker 1 on Line 1, Speaker 2 on Line 2 (max 2 lines total)
        lines = distinctSpeakers.slice(0, 2).map((s) => `- ${cleanDialogueLine(s.arabicText)}`);
        if (styleConfig.showDualLanguage) {
          dualText = distinctSpeakers.slice(0, 2).map((s) => s.sourceText ? `- ${cleanDialogueLine(s.sourceText)}` : '').filter(Boolean).join(' | ');
        }
      } else {
        const activeSeg = distinctSpeakers[0] || active[0];
        if (activeSeg.isSimultaneous && activeSeg.speakerLines && activeSeg.speakerLines.length >= 2) {
          lines = activeSeg.speakerLines.slice(0, 2).map((sl) => `- ${cleanDialogueLine(sl.arabicText)}`);
          if (styleConfig.showDualLanguage) {
            dualText = activeSeg.speakerLines.slice(0, 2).map((sl) => sl.sourceText ? `- ${cleanDialogueLine(sl.sourceText)}` : '').filter(Boolean).join(' | ');
          }
        } else {
          const singleArabic = cleanDuplicateLinesInText(activeSeg.arabicText, activeSeg.sourceText, false);
          lines = wrapArabicSubtitleSmart(singleArabic).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 2);
          dualText = styleConfig.showDualLanguage && activeSeg.sourceText ? activeSeg.sourceText.trim() : null;
        }
      }

      // Font setup with automatic RTL/LTR direction detection
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = isRtlLanguage(undefined, lines.join(' ')) ? 'rtl' : 'ltr';

      const useSafeMargins = styleConfig.safeMargins !== false;
      const safeVerticalPct = useSafeMargins
        ? Math.max(10, Math.min(90, styleConfig.verticalPosition))
        : styleConfig.verticalPosition;

      const posX = width / 2;
      const posY = height * (safeVerticalPct / 100);

      ctx.font = `bold ${scaledFontSize}px '${styleConfig.fontFamily || 'Cairo'}', 'Amiri', 'Tajawal', sans-serif`;

      // Measure text for background box
      const lineHeight = scaledFontSize * 1.35;
      const totalTextHeight = lines.length * lineHeight + (dualText ? scaledFontSize * 0.9 : 0);

      let maxLineWidth = 0;
      for (const line of lines) {
        const m = ctx.measureText(line);
        if (m.width > maxLineWidth) maxLineWidth = m.width;
      }
      if (dualText) {
        ctx.font = `italic ${Math.round(scaledFontSize * 0.65)}px sans-serif`;
        const dm = ctx.measureText(dualText);
        if (dm.width > maxLineWidth) maxLineWidth = dm.width;
        ctx.font = `bold ${scaledFontSize}px '${styleConfig.fontFamily || 'Cairo'}', sans-serif`;
      }

      const paddingX = Math.round(28 * scale);
      const paddingY = Math.round(14 * scale);
      const maxAllowedBoxWidth = useSafeMargins ? width * 0.84 : width * 0.92;
      const boxWidth = Math.min(maxAllowedBoxWidth, maxLineWidth + paddingX * 2);
      const boxHeight = totalTextHeight + paddingY * 2;
      const boxX = posX - boxWidth / 2;
      const boxY = Math.max(
        useSafeMargins ? height * 0.05 : 4,
        Math.min(height - boxHeight - (useSafeMargins ? height * 0.05 : 4), posY - boxHeight / 2)
      );

      // Draw semi-transparent rounded subtitle background box
      if (!styleConfig.minimalistMode) {
        ctx.save();
        ctx.fillStyle = `rgba(10, 14, 22, ${styleConfig.backgroundOpacity || 0.85})`;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
        ctx.shadowBlur = Math.round(15 * scale);
        roundRect(ctx, boxX, boxY, boxWidth, boxHeight, Math.round(12 * scale));
        ctx.fill();

        // Subtle border
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = Math.max(1, Math.round(1.5 * scale));
        roundRect(ctx, boxX, boxY, boxWidth, boxHeight, Math.round(12 * scale));
        ctx.stroke();
        ctx.restore();
      }

      // Draw dual language line if enabled
      let textCurrentY = boxY + paddingY + lineHeight / 2;
      if (dualText) {
        ctx.save();
        ctx.font = `italic 500 ${Math.round(scaledFontSize * 0.6)}px sans-serif`;
        ctx.fillStyle = 'rgba(203, 213, 225, 0.85)'; // slate-300
        ctx.fillText(dualText, posX, textCurrentY);
        ctx.restore();
        textCurrentY += Math.round(scaledFontSize * 0.85);
      }

      // Draw Arabic Translated Lines
      ctx.save();
      ctx.font = `bold ${scaledFontSize}px '${styleConfig.fontFamily || 'Cairo'}', 'Amiri', 'Tajawal', sans-serif`;
      ctx.fillStyle = styleConfig.textColor || '#ffffff';

      if (styleConfig.textShadow) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
        ctx.shadowBlur = Math.round(6 * scale);
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.round(2 * scale);
      }

      for (const line of lines) {
        ctx.fillText(line, posX, textCurrentY);
        textCurrentY += lineHeight;
      }
      ctx.restore();
    }

    // Update Progress
    const currentPercent = Math.min(99, Math.round((videoElement.currentTime / duration) * 90) + 10);
    onProgress(
      currentPercent,
      `جاري حرق الترجمة... (${formatTimestamp(videoElement.currentTime)} / ${formatTimestamp(duration)})`
    );

    if (abortSignal?.aborted) return;

    // Continue frame capture
    if (!videoElement.ended && !videoElement.paused) {
      requestAnimationFrame(drawFrame);
    }
  };

  videoElement.onended = () => {
    onProgress(98, 'جاري وضع اللمسات النهائية وتغليف ملف الفيديو...');
    setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    }, 500);
  };

  try {
    // Start fast reproduction playback
    await videoElement.play();
    requestAnimationFrame(drawFrame);
  } catch (err: any) {
    cleanup();
    onError(`تعذر بدء تشغيل الفيديو أثناء المعالجة: ${err.message}`);
  }
}

// Canvas rounded rectangle helper
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (w < 2 * r) r = w / 2;
  if (h < 2 * r) r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function formatTimestamp(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}
