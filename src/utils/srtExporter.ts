import { SubtitleSegment } from '../types';
import {
  wrapArabicSubtitleSmart,
  SUBTITLE_STANDARDS,
  deduplicateSubtitleSegments,
  computeNormalizedSimilarity,
  normalizeArabicForCompare,
} from './subtitleStandards';

export interface ResolvedSubtitleCue {
  start: number;
  end: number;
  lines: string[];
}

export interface SubtitleExportOptions {
  useRtlControls?: boolean;        // Embed Unicode RLE/PDF & RLM controls for VLC / PotPlayer / Premiere RTL accuracy
  wrapToGlobalStandards?: boolean; // Apply 42 CPL + balanced 2-line Arabic syntactic wrapping
}

/**
 * Wraps an Arabic line with Unicode RLE (\u202B) and PDF (\u202C) so punctuation
 * and leading dialogue dashes (- ) render cleanly from Right-to-Left in external media players.
 */
function applyRtlBidiEmbedding(line: string): string {
  if (!line) return '';
  // Check if line contains Arabic script
  if (/[\u0600-\u06FF]/.test(line)) {
    return `\u202B${line}\u202C`;
  }
  return line;
}

/**
 * Clean up individual dialogue text:
 * - Removes metadata markers like [تلقائي: ذكر]
 * - Strips redundant character names or leading bullet/dash marks
 */
export function cleanDialogueLine(raw: string): string {
  if (!raw) return '';
  let cleaned = raw.trim();
  // Strip metadata tags e.g. [تلقائي: ذكر], (نبرة: حماسية)
  cleaned = cleaned.replace(/\[[^\]]*(?:تلقائي|نبرة|صوت|متحدث|speaker)[^\]]*\]/gi, '').trim();
  // Strip speaker prefixes like "المتحدث الأول: ", "سيليا (أنثى): ", "توم: " if followed by colon
  cleaned = cleaned.replace(/^(?:المتحدث\s*(?:الأول|الثاني|الثالث|\d+)|سيليا|توم|سارة|محمد|أحمد|\w+)\s*(?:\([^)]*\))?\s*:\s*/i, '').trim();
  // Strip leading bullet marks or hyphens so we add clean standard dialogue dashes
  cleaned = cleaned.replace(/^[-–—•*]\s*/, '').trim();
  return cleaned;
}

/**
 * Resolves overlapping speech, simultaneous dialogue, and multi-speaker segments:
 * - Excludes hidden segments (isHidden)
 * - Identifies when 2 or 3 people speak at the same time (overlapping in timeline or within a segment)
 * - Guarantees that Speaker 1 appears on Line 1, the interrupting Speaker 2 appears on Line 2, and Speaker 3 on Line 3
 * - Prefixes each simultaneous speaker line with a standard dialogue dash (- )
 * - Prevents text collision and line overlap in media players
 */
export function buildResolvedSubtitleCues(
  segments: SubtitleSegment[],
  options?: SubtitleExportOptions
): ResolvedSubtitleCue[] {
  // 1. Filter out hidden or empty segments and deduplicate overlapping/paraphrased translations
  const valid = deduplicateSubtitleSegments(
    segments.filter((s) => !s.isHidden && s.arabicText && s.arabicText.trim().length > 0)
  );
  if (valid.length === 0) return [];

  // 2. Chronological sort by start timestamp, then end timestamp
  const sorted = [...valid].sort((a, b) => a.start - b.start || a.end - b.end);

  const cues: ResolvedSubtitleCue[] = [];
  let i = 0;

  while (i < sorted.length) {
    const current = sorted[i];

    // Case A: The segment itself contains multi-speaker dialogue lines (speakerLines or newlines)
    let internalSpeakerLines: string[] = [];
    if (current.speakerLines && current.speakerLines.length >= 2) {
      internalSpeakerLines = current.speakerLines
        .map((sl) => cleanDialogueLine(sl.arabicText))
        .filter(Boolean);
    } else if (current.arabicText.includes('\n')) {
      const splitLines = current.arabicText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const isDialogueFormat = splitLines.length >= 2 && splitLines.every((l) => /^[-–—]\s*/.test(l));
      if (isDialogueFormat || current.isSimultaneous) {
        internalSpeakerLines = splitLines.map(cleanDialogueLine).filter(Boolean);
      }
    }

    if (internalSpeakerLines.length >= 2) {
      // Format each speaker on a distinct line with dialogue dash
      cues.push({
        start: current.start,
        end: current.end,
        lines: internalSpeakerLines.slice(0, 3).map((line) => `- ${line}`),
      });
      i++;
      continue;
    }

    // Case B: Check if upcoming segments overlap in time with `current` (Simultaneous speech across segments)
    // When two or three people speak at the same time:
    const overlappingGroup: SubtitleSegment[] = [current];
    let groupEnd = current.end;
    let j = i + 1;

    while (j < sorted.length) {
      const nextSeg = sorted[j];
      const isSimultaneous = !!(current.isSimultaneous || nextSeg.isSimultaneous);
      // Overlap margin: 0.45s threshold detects intentional simultaneous speech / interruptions
      const overlapThreshold = isSimultaneous ? 0.1 : 0.45;

      if (nextSeg.start < groupEnd - overlapThreshold) {
        overlappingGroup.push(nextSeg);
        groupEnd = Math.max(groupEnd, nextSeg.end);
        j++;
        // Limit to max 3 simultaneous speakers as requested
        if (overlappingGroup.length >= 3) break;
      } else {
        break;
      }
    }

    if (overlappingGroup.length >= 2) {
      // 2 or 3 speakers speaking at the same time
      const dialogueLines: string[] = [];

      const pushUniqueDialogueLine = (rawLine: string) => {
        const clean = cleanDialogueLine(rawLine);
        if (!clean || dialogueLines.length >= 3) return;
        const normClean = normalizeArabicForCompare(clean);
        const alreadyExists = dialogueLines.some((existing) => {
          const normExisting = normalizeArabicForCompare(existing);
          return computeNormalizedSimilarity(normExisting, normClean) >= 0.45;
        });
        if (!alreadyExists) {
          dialogueLines.push(`- ${clean}`);
        }
      };

      overlappingGroup.forEach((seg) => {
        if (seg.speakerLines && seg.speakerLines.length >= 2) {
          seg.speakerLines.forEach((sl) => pushUniqueDialogueLine(sl.arabicText));
        } else if (seg.arabicText.includes('\n')) {
          seg.arabicText.split(/\r?\n/).forEach((line) => pushUniqueDialogueLine(line));
        } else {
          pushUniqueDialogueLine(seg.arabicText);
        }
      });

      cues.push({
        start: overlappingGroup[0].start,
        end: groupEnd,
        lines: dialogueLines.length === 1 ? [dialogueLines[0].replace(/^[-–—]\s*/, '')] : dialogueLines,
      });

      i = j;
    } else {
      // Single speaker, non-overlapping segment
      const clean = cleanDialogueLine(current.arabicText);
      const formattedLines = options?.wrapToGlobalStandards
        ? wrapArabicSubtitleSmart(clean, SUBTITLE_STANDARDS.MAX_CHARS_PER_LINE).split('\n')
        : clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

      cues.push({
        start: current.start,
        end: current.end,
        lines: formattedLines.length > 0 ? formattedLines : [clean],
      });
      i++;
    }
  }

  // 3. Monotonic boundary safeguard: avoid 0ms subtitle clashing between sequential cues (minimum 80ms gap)
  const minGap = options?.wrapToGlobalStandards ? SUBTITLE_STANDARDS.MIN_GAP_SEC : 0.05;
  for (let k = 0; k < cues.length - 1; k++) {
    const curCue = cues[k];
    const nextCue = cues[k + 1];
    if (curCue.end > nextCue.start - minGap) {
      curCue.end = Math.max(curCue.start + 0.3, Number((nextCue.start - minGap).toFixed(3)));
    }
  }

  // 4. Optional Unicode RTL directional embedding for external media players
  if (options?.useRtlControls) {
    cues.forEach((cue) => {
      cue.lines = cue.lines.map(applyRtlBidiEmbedding);
    });
  }

  return cues;
}

/**
 * Format seconds into standard SRT timestamp format: HH:MM:SS,mmm
 */
export function formatSRTTime(seconds: number): string {
  const safeSec = Math.max(0, seconds || 0);
  const h = Math.floor(safeSec / 3600);
  const m = Math.floor((safeSec % 3600) / 60);
  const s = Math.floor(safeSec % 60);
  const ms = Math.floor((safeSec % 1) * 1000);

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * Format seconds into standard WebVTT timestamp format: HH:MM:SS.mmm
 */
export function formatVTTTime(seconds: number): string {
  const safeSec = Math.max(0, seconds || 0);
  const h = Math.floor(safeSec / 3600);
  const m = Math.floor((safeSec % 3600) / 60);
  const s = Math.floor(safeSec % 60);
  const ms = Math.floor((safeSec % 1) * 1000);

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Format seconds into readable MM:SS format for TXT
 */
export function formatTXTTime(seconds: number): string {
  const safeSec = Math.max(0, seconds || 0);
  const h = Math.floor(safeSec / 3600);
  const m = Math.floor((safeSec % 3600) / 60);
  const s = Math.floor(safeSec % 60);
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Convert subtitle segments into standard SubRip (SRT) format.
 * Accurately renders 2 or 3 simultaneous speakers on separate lines without overlap.
 */
export function convertToSRT(segments: SubtitleSegment[], options?: SubtitleExportOptions): string {
  const cues = buildResolvedSubtitleCues(segments, options);
  if (cues.length === 0) return '';

  return cues
    .map((cue, idx) => {
      const timecode = `${formatSRTTime(cue.start)} --> ${formatSRTTime(cue.end)}`;
      const textBlock = cue.lines.join('\n');
      return `${idx + 1}\n${timecode}\n${textBlock}\n`;
    })
    .join('\n');
}

/**
 * Convert subtitle segments into WebVTT (VTT) format.
 */
export function convertToVTT(segments: SubtitleSegment[], options?: SubtitleExportOptions): string {
  const cues = buildResolvedSubtitleCues(segments, options);
  if (cues.length === 0) return 'WEBVTT\n\n';

  let vtt = 'WEBVTT\n\n';
  cues.forEach((cue) => {
    const timecode = `${formatVTTTime(cue.start)} --> ${formatVTTTime(cue.end)}`;
    const textBlock = cue.lines.join('\n');
    vtt += `${timecode}\n${textBlock}\n\n`;
  });

  return vtt;
}

/**
 * Convert subtitle segments into readable TXT transcript format.
 */
export function convertToTXT(segments: SubtitleSegment[], videoTitle: string = 'الفيديو'): string {
  const cues = buildResolvedSubtitleCues(segments);
  if (cues.length === 0) return `تفريغ وترجمة: ${videoTitle}\n\n(لا توجد نصوص ترجمة)`;

  let txt = `تفريغ وترجمة: ${videoTitle}\n\n`;
  cues.forEach((cue) => {
    const timecode = `[${formatTXTTime(cue.start)} - ${formatTXTTime(cue.end)}]`;
    const textBlock = cue.lines.join('\n');
    txt += `${timecode}\n${textBlock}\n\n`;
  });

  return txt;
}

/**
 * Trigger a browser download of a text file (UTF-8 encoded)
 */
export function downloadFile(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
