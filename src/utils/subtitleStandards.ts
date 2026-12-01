import { SubtitleSegment, SubtitleStyleConfig } from '../types';

/**
 * International Broadcast & Streaming Subtitling Standards (Netflix / BBC / TED / EBU-TT)
 * tailored specifically for Arabic script legibility and synchronization.
 */
export const SUBTITLE_STANDARDS = {
  MAX_CHARS_PER_LINE: 42,       // Netflix & EBU standard CPL (Characters Per Line)
  MAX_LINES: 2,                 // Max 2 lines per cue
  OPTIMAL_CPS: 17,              // Optimal Arabic reading speed (Characters Per Second)
  MAX_CPS: 20,                  // Netflix Arabic max reading speed (CPS)
  MIN_DURATION_SEC: 0.85,       // ~5/6 second minimum (20 frames at 24fps) to prevent visual flash
  MAX_DURATION_SEC: 7.0,        // Maximum cue duration
  MIN_GAP_SEC: 0.08,            // Minimum gap between sequential cues (~2 frames at 24fps)
};

export const GLOBAL_STANDARD_STYLE_PRESET: Partial<SubtitleStyleConfig> = {
  fontFamily: 'Cairo',
  fontSize: 24,
  textColor: '#ffffff',
  backgroundOpacity: 0.82,
  textShadow: true,
  minimalistMode: true,
  position: 'bottom',
  verticalPosition: 88,
  safeMargins: true,
};

export type QCIssueType =
  | 'high_cps'
  | 'elevated_cps'
  | 'line_too_long'
  | 'too_many_lines'
  | 'too_short'
  | 'too_long'
  | 'gap_violation';

export interface SubtitleQCIssue {
  type: QCIssueType;
  severity: 'error' | 'warning';
  label: string;
}

export interface SegmentQCReport {
  segmentId: string;
  duration: number;
  cps: number;
  charCount: number;
  maxLineLength: number;
  lineCount: number;
  issues: SubtitleQCIssue[];
  isCompliant: boolean;
}

export interface ProjectQCSummary {
  totalChecked: number;
  compliantCount: number;
  issueCount: number;
  reportsById: Record<string, SegmentQCReport>;
}

/**
 * Arabic prepositions, conjunctions, particles, and vocatives that should NOT be left
 * dangling alone at the end of Line 1 (keep them bound to the word that follows).
 */
const ARABIC_BOUND_PREFIX_WORDS = new Set([
  'في', 'من', 'إلى', 'الى', 'على', 'عن', 'مع', 'بين', 'نحو', 'عند', 'لـ', 'بـ', 'كـ',
  'و', 'أو', 'ثم', 'بل', 'لكن', 'حتى', 'كي', 'لكي', 'أن', 'ان', 'إن', 'لأن', 'لان',
  'يا', 'أيها', 'أيتها', 'لا', 'لم', 'لن', 'ما', 'قد', 'سوف', 'هل', 'أين', 'كيف', 'متى',
  'هذا', 'هذه', 'ذلك', 'تلك', 'الذي', 'التي', 'الذين', 'كل', 'بعض', 'غير', 'سوى',
]);

/**
 * Normalizes whitespace and wraps a single-speaker Arabic subtitle into at most 2 balanced lines,
 * respecting the 42 CPL limit and Arabic syntactic boundaries.
 * Multi-speaker lines (with `- `) are preserved cleanly on separate lines.
 */
export function wrapArabicSubtitleSmart(
  rawText: string,
  maxCharsPerLine: number = SUBTITLE_STANDARDS.MAX_CHARS_PER_LINE
): string {
  if (!rawText) return '';

  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (rawLines.length === 0) return '';

  // Detect explicit multi-speaker dialogue lines (e.g. "- line 1\n- line 2")
  const hasDialogueDashes = rawLines.length >= 2 && rawLines.every((l) => /^[-–—]\s*/.test(l));
  if (hasDialogueDashes) {
    return rawLines
      .slice(0, SUBTITLE_STANDARDS.MAX_LINES)
      .map((line) => {
        const clean = line.replace(/^[-–—]\s*/, '').trim();
        return `- ${clean}`;
      })
      .join('\n');
  }

  // Merge into unified text for balanced pyramid/syntactic wrapping
  const unified = rawLines.join(' ').replace(/\s+/g, ' ').trim();
  if (unified.length <= maxCharsPerLine) {
    return unified;
  }

  const words = unified.split(' ').filter(Boolean);
  if (words.length <= 1) return unified;

  // Evaluate all possible 2-line split points and pick the most natural & balanced one
  let bestSplitIdx = -1;
  let bestPenalty = Infinity;
  const totalLen = unified.length;
  const idealMid = totalLen / 2;

  for (let i = 1; i < words.length; i++) {
    const line1 = words.slice(0, i).join(' ');
    const line2 = words.slice(i).join(' ');

    // Calculate penalty
    let penalty = 0;

    // 1. Heavily penalize exceeding 42 CPL on either line
    if (line1.length > maxCharsPerLine) penalty += (line1.length - maxCharsPerLine) * 50 + 500;
    if (line2.length > maxCharsPerLine) penalty += (line2.length - maxCharsPerLine) * 50 + 500;

    // 2. Balance / bottom-heavy pyramid preference (international subtitle aesthetics)
    penalty += Math.abs(line1.length - idealMid) * 1.2;
    if (line2.length >= line1.length) {
      penalty -= 4; // Slight preference for bottom-heavy pyramid
    }

    const lastWordLine1 = words[i - 1];
    const cleanLastWord = lastWordLine1.replace(/[.,،؛؟!:"'()[\]-]/g, '');

    // 3. Reward breaking right after punctuation
    if (/[،؛.؟!]$/.test(lastWordLine1)) {
      penalty -= 35;
    }

    // 4. Penalize leaving an Arabic particle/preposition/vocative stranded at the end of Line 1
    if (ARABIC_BOUND_PREFIX_WORDS.has(cleanLastWord)) {
      penalty += 45;
    }

    // 5. Avoid orphan 1-short-word line 2
    if (i === words.length - 1 && line2.length < 8) {
      penalty += 25;
    }

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestSplitIdx = i;
    }
  }

  if (bestSplitIdx <= 0) {
    const mid = Math.ceil(words.length / 2);
    return `${words.slice(0, mid).join(' ')}\n${words.slice(mid).join(' ')}`;
  }

  return `${words.slice(0, bestSplitIdx).join(' ')}\n${words.slice(bestSplitIdx).join(' ')}`;
}

/**
 * Counts spoken characters (excluding newline breaks and dialogue dashes) for CPS calculation.
 */
function countReadableChars(text: string): number {
  return text.replace(/[\r\n]/g, ' ').replace(/\s+/g, ' ').trim().length;
}

/**
 * Analyzes a single segment against global subtitling standards.
 */
export function analyzeSegmentQC(
  seg: SubtitleSegment,
  nextSeg?: SubtitleSegment | null
): SegmentQCReport {
  const duration = Math.max(0.01, (seg.end || 0) - (seg.start || 0));
  const text = (seg.arabicText || '').trim();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lineCount = lines.length;
  const maxLineLength = lines.reduce((max, l) => Math.max(max, l.length), 0);
  const charCount = countReadableChars(text);
  const cps = Number((charCount / duration).toFixed(1));

  const issues: SubtitleQCIssue[] = [];

  if (cps > SUBTITLE_STANDARDS.MAX_CPS) {
    issues.push({
      type: 'high_cps',
      severity: 'error',
      label: `سرعة القراءة مرتفعة (${cps} ح/ث > ${SUBTITLE_STANDARDS.MAX_CPS})`,
    });
  } else if (cps > SUBTITLE_STANDARDS.OPTIMAL_CPS) {
    issues.push({
      type: 'elevated_cps',
      severity: 'warning',
      label: `سرعة قراءة سريعة نسبياً (${cps} ح/ث)`,
    });
  }

  if (maxLineLength > SUBTITLE_STANDARDS.MAX_CHARS_PER_LINE) {
    issues.push({
      type: 'line_too_long',
      severity: 'error',
      label: `السطر يتجاوز ${SUBTITLE_STANDARDS.MAX_CHARS_PER_LINE} حرفاً (${maxLineLength})`,
    });
  }

  if (lineCount > SUBTITLE_STANDARDS.MAX_LINES) {
    issues.push({
      type: 'too_many_lines',
      severity: 'error',
      label: `أكثر من سطرين (${lineCount} أسطر)`,
    });
  }

  if (duration < SUBTITLE_STANDARDS.MIN_DURATION_SEC) {
    issues.push({
      type: 'too_short',
      severity: 'warning',
      label: `مدة قصيرة جداً (${duration.toFixed(2)}ث < ${SUBTITLE_STANDARDS.MIN_DURATION_SEC}ث)`,
    });
  } else if (duration > SUBTITLE_STANDARDS.MAX_DURATION_SEC) {
    issues.push({
      type: 'too_long',
      severity: 'warning',
      label: `مدة طويلة (${duration.toFixed(1)}ث > ${SUBTITLE_STANDARDS.MAX_DURATION_SEC}ث)`,
    });
  }

  if (nextSeg && !seg.isSimultaneous && !nextSeg.isSimultaneous) {
    const isSameSpeaker =
      (seg.speakerId && nextSeg.speakerId && seg.speakerId === nextSeg.speakerId) ||
      (!seg.speakerId && seg.speakerType === nextSeg.speakerType);
    const gap = nextSeg.start - seg.end;
    if (isSameSpeaker && gap < SUBTITLE_STANDARDS.MIN_GAP_SEC - 0.005) {
      issues.push({
        type: 'gap_violation',
        severity: 'warning',
        label: gap < 0 ? 'تداخل زمني مع التالي' : `فجوة أقل من 80ms`,
      });
    }
  }

  const hasError = issues.some((i) => i.severity === 'error');
  return {
    segmentId: seg.id,
    duration,
    cps,
    charCount,
    maxLineLength,
    lineCount,
    issues,
    isCompliant: !hasError && issues.length === 0,
  };
}

/**
 * Analyzes all visible segments in chronological order and builds a project QC report.
 */
export function analyzeAllSegmentsQC(segments: SubtitleSegment[]): ProjectQCSummary {
  const visible = segments
    .filter((s) => !s.isHidden && s.arabicText && s.arabicText.trim().length > 0)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const reportsById: Record<string, SegmentQCReport> = {};
  let compliantCount = 0;
  let issueCount = 0;

  for (let i = 0; i < visible.length; i++) {
    const seg = visible[i];
    const nextSeg = i < visible.length - 1 ? visible[i + 1] : null;
    const report = analyzeSegmentQC(seg, nextSeg);
    reportsById[seg.id] = report;
    if (report.isCompliant) {
      compliantCount++;
    } else {
      issueCount++;
    }
  }

  return {
    totalChecked: visible.length,
    compliantCount,
    issueCount,
    reportsById,
  };
}

/**
 * Splits an overly long cue (> MAX_DURATION_SEC or > 84 total chars) proportionally
 * into two synchronized cues while keeping exact start/end boundaries intact.
 */
function splitLongSegmentIfNeeded(seg: SubtitleSegment): SubtitleSegment[] {
  if (seg.isHidden || seg.isSimultaneous || (seg.speakerLines && seg.speakerLines.length >= 2)) {
    return [seg];
  }

  const clean = seg.arabicText.replace(/\s+/g, ' ').trim();
  const duration = seg.end - seg.start;
  const needsSplit =
    (clean.length > SUBTITLE_STANDARDS.MAX_CHARS_PER_LINE * 2 && duration >= 2.2) ||
    (duration > SUBTITLE_STANDARDS.MAX_DURATION_SEC && clean.split(' ').length >= 6);

  if (!needsSplit) {
    return [seg];
  }

  const words = clean.split(' ').filter(Boolean);
  if (words.length < 4) return [seg];

  // Choose natural split index near center, preferring punctuation
  const midChar = clean.length / 2;
  let running = 0;
  let bestIdx = Math.floor(words.length / 2);
  let bestScore = Infinity;

  for (let i = 1; i < words.length; i++) {
    running += words[i - 1].length + 1;
    let score = Math.abs(running - midChar);
    if (/[،؛.؟!]$/.test(words[i - 1])) score -= 40;
    const cleanW = words[i - 1].replace(/[.,،؛؟!:"'()[\]-]/g, '');
    if (ARABIC_BOUND_PREFIX_WORDS.has(cleanW)) score += 35;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  const part1 = words.slice(0, bestIdx).join(' ').trim();
  const part2 = words.slice(bestIdx).join(' ').trim();
  if (!part1 || !part2) return [seg];

  const ratio = part1.length / (part1.length + part2.length);
  const splitPoint = seg.start + duration * ratio;
  const halfGap = SUBTITLE_STANDARDS.MIN_GAP_SEC / 2;

  const end1 = Math.max(seg.start + SUBTITLE_STANDARDS.MIN_DURATION_SEC, Number((splitPoint - halfGap).toFixed(2)));
  const start2 = Math.min(seg.end - SUBTITLE_STANDARDS.MIN_DURATION_SEC, Number((splitPoint + halfGap).toFixed(2)));

  if (end1 >= start2 || end1 - seg.start < 0.6 || seg.end - start2 < 0.6) {
    return [seg];
  }

  return [
    {
      ...seg,
      id: `${seg.id}-a`,
      end: end1,
      arabicText: wrapArabicSubtitleSmart(part1),
    },
    {
      ...seg,
      id: `${seg.id}-b`,
      start: start2,
      arabicText: wrapArabicSubtitleSmart(part2),
      audioBase64: undefined, // Reset audio cache for split second half
    },
  ];
}

/**
 * Automatically brings subtitle segments into compliance with global subtitling standards:
 * 1. Wraps Arabic text to max 42 chars/line, max 2 lines using syntactic wrapping.
 * 2. Splits cues exceeding 7s or 84 chars proportionally without shifting total onset/offset.
 * 3. Ensures minimum 80ms gap between consecutive cues of the same speaker without delaying speech onset.
 * 4. Extends sub-0.85s flash cues ONLY into empty silence (never overlapping next speaker).
 */
export function autoFixSegmentsToStandards(segments: SubtitleSegment[]): SubtitleSegment[] {
  if (!segments || segments.length === 0) return [];

  const sorted = [...segments].sort((a, b) => a.start - b.start || a.end - b.end);
  const expanded: SubtitleSegment[] = [];

  for (const seg of sorted) {
    if (seg.isHidden) {
      expanded.push(seg);
      continue;
    }
    const wrappedSeg: SubtitleSegment = {
      ...seg,
      arabicText: wrapArabicSubtitleSmart(seg.arabicText),
    };
    const parts = splitLongSegmentIfNeeded(wrappedSeg);
    expanded.push(...parts);
  }

  // Enforce sequential timing safety (minimum gap >= 0.08s and minimum duration >= 0.85s where room exists)
  for (let i = 0; i < expanded.length - 1; i++) {
    const cur = expanded[i];
    if (cur.isHidden) continue;

    // Find next visible segment
    let nextVisible: SubtitleSegment | null = null;
    for (let j = i + 1; j < expanded.length; j++) {
      if (!expanded[j].isHidden) {
        nextVisible = expanded[j];
        break;
      }
    }
    if (!nextVisible) continue;

    // Skip simultaneous dialogues
    if (cur.isSimultaneous || nextVisible.isSimultaneous) continue;

    const isSameSpeaker =
      (cur.speakerId && nextVisible.speakerId && cur.speakerId === nextVisible.speakerId) ||
      (!cur.speakerId && cur.speakerType === nextVisible.speakerType);

    if (isSameSpeaker) {
      const minAllowedEnd = nextVisible.start - SUBTITLE_STANDARDS.MIN_GAP_SEC;
      // If cue is too short (< 0.85s) and there is silence ahead, extend gently into silence
      if (cur.end - cur.start < SUBTITLE_STANDARDS.MIN_DURATION_SEC && minAllowedEnd > cur.end) {
        cur.end = Number(
          Math.min(minAllowedEnd, cur.start + SUBTITLE_STANDARDS.MIN_DURATION_SEC).toFixed(2)
        );
      }
      // Enforce minimum gap by trimming trailing edge slightly (never shifting next onset!)
      if (cur.end > minAllowedEnd) {
        cur.end = Number(Math.max(cur.start + 0.35, minAllowedEnd).toFixed(2));
      }
    }
  }

  return expanded;
}

/**
 * Normalizes Arabic text for comparison by stripping diacritics, punctuation,
 * speaker dashes, and unifying alef/yaa/taa marbuta forms.
 */
export function normalizeArabicForCompare(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Remove tashkeel & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\[[^\]]*\]/g, ' ') // Strip bracketed tags
    .replace(/^[-–—•*]\s*/gm, '')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeSourceForCompare(text?: string): string {
  if (!text) return '';
  return text
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/^[-–—•*]\s*/gm, '')
    .replace(/[^a-zA-Z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function stripArabicClitics(word: string): string {
  if (word.length <= 3) return word;
  let stem = word;
  if (/^[وفبكلس]/.test(stem) && stem.length > 3) {
    stem = stem.slice(1);
  }
  if (stem.startsWith('ال') && stem.length > 4) {
    stem = stem.slice(2);
  }
  return stem;
}

/**
 * Computes lexical + character 3-gram similarity (0..1) between two normalized texts.
 * Catches both exact duplicates and paraphrased Arabic rewordings.
 */
export function computeNormalizedSimilarity(normA: string, normB: string): number {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1.0;

  if (normA.length >= 6 && normB.length >= 6 && (normA.includes(normB) || normB.includes(normA))) {
    return 0.9;
  }

  const tokensA = new Set(normA.split(' ').filter(Boolean).map(stripArabicClitics));
  const tokensB = new Set(normB.split(' ').filter(Boolean).map(stripArabicClitics));

  let tokenScore = 0;
  if (tokensA.size > 0 && tokensB.size > 0) {
    let intersection = 0;
    tokensA.forEach((t) => {
      if (tokensB.has(t)) intersection++;
    });
    const union = tokensA.size + tokensB.size - intersection;
    const jaccard = union > 0 ? intersection / union : 0;
    const overlapCoeff = intersection / Math.min(tokensA.size, tokensB.size);
    tokenScore = Math.max(jaccard, overlapCoeff * 0.78);
  }

  // Character trigram Dice coefficient catches morphological Arabic paraphrases (e.g. ذاهب / سأذهب)
  const buildTrigrams = (s: string) => {
    const padded = ` ${s} `;
    const map = new Map<string, number>();
    for (let i = 0; i <= padded.length - 3; i++) {
      const tri = padded.slice(i, i + 3);
      map.set(tri, (map.get(tri) || 0) + 1);
    }
    return map;
  };

  let trigramDice = 0;
  if (normA.length >= 4 && normB.length >= 4) {
    const triA = buildTrigrams(normA);
    const triB = buildTrigrams(normB);
    let shared = 0;
    let totalA = 0;
    let totalB = 0;
    triA.forEach((c) => { totalA += c; });
    triB.forEach((c) => { totalB += c; });
    triA.forEach((c, k) => {
      const bCount = triB.get(k) || 0;
      if (bCount > 0) shared += Math.min(c, bCount);
    });
    if (totalA + totalB > 0) {
      trigramDice = (2 * shared) / (totalA + totalB);
    }
  }

  return Math.max(tokenScore, trigramDice);
}

/**
 * Counts approximate distinct sentences in source text.
 */
function countSourceSentences(sourceText?: string): number {
  if (!sourceText || !sourceText.trim()) return 0;
  const parts = sourceText
    .trim()
    .split(/(?<=[.!?؟])\s+|\r?\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 1);
  return parts.length || 1;
}

/**
 * Removes duplicate/paraphrased lines inside a single segment's arabicText
 * (e.g. when the AI outputs two alternative translations of the same sentence on two lines).
 */
export function cleanDuplicateLinesInText(
  arabicText: string,
  sourceText?: string,
  isSimultaneous?: boolean
): string {
  if (!arabicText) return '';
  const lines = arabicText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length <= 1) {
    // Also catch inline slash/bullet alternative translation like "مرحباً / أهلاً بك" if source has no slash
    return arabicText.trim();
  }

  const kept: string[] = [];
  const sourceSentenceCount = countSourceSentences(sourceText);

  for (const line of lines) {
    const cleanCurrent = line.replace(/^[-–—•*]\s*/, '').trim();
    const normCurrent = normalizeArabicForCompare(cleanCurrent);
    if (!normCurrent) continue;

    let isDupOfExisting = false;
    for (let i = 0; i < kept.length; i++) {
      const cleanExisting = kept[i].replace(/^[-–—•*]\s*/, '').trim();
      const normExisting = normalizeArabicForCompare(cleanExisting);

      const sim = computeNormalizedSimilarity(normExisting, normCurrent);
      const bothStandalone =
        (/[.؟!?]$/.test(cleanExisting) || /^[-–—]\s*/.test(kept[i])) &&
        (/[.؟!?]$/.test(cleanCurrent) || /^[-–—]\s*/.test(line));

      // Duplicate ONLY when lines are genuinely near-identical paraphrases (never drop distinct dialogue lines)
      if (
        sim >= 0.62 ||
        (!isSimultaneous && bothStandalone && sourceSentenceCount === 1 && sim >= 0.48)
      ) {
        // Keep whichever line is cleaner / fuller
        if (cleanCurrent.length > cleanExisting.length + 4 && !cleanExisting.includes(cleanCurrent)) {
          kept[i] = isSimultaneous ? line : cleanCurrent;
        }
        isDupOfExisting = true;
        break;
      }
    }

    if (!isDupOfExisting) {
      kept.push(line);
    }
  }

  return kept.join('\n');
}

/**
 * Checks whether two subtitle segments represent duplicate/paraphrased translations
 * of the same spoken utterance.
 */
export function areDuplicateSegments(a: SubtitleSegment, b: SubtitleSegment): boolean {
  const normArA = normalizeArabicForCompare(a.arabicText);
  const normArB = normalizeArabicForCompare(b.arabicText);
  const normSrcA = normalizeSourceForCompare(a.sourceText);
  const normSrcB = normalizeSourceForCompare(b.sourceText);

  const arSim = computeNormalizedSimilarity(normArA, normArB);
  const srcSim = computeNormalizedSimilarity(normSrcA, normSrcB);

  const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  const minDur = Math.max(0.1, Math.min(a.end - a.start, b.end - b.start));
  const overlapRatio = overlap > 0 ? overlap / minDur : 0;
  const gap = Math.max(0, Math.max(a.start, b.start) - Math.min(a.end, b.end));
  const startDiff = Math.abs(a.start - b.start);

  const sameSpeaker =
    (a.speakerId && b.speakerId && a.speakerId === b.speakerId) ||
    (!a.speakerId && !b.speakerId && a.speakerType === b.speakerType);

  const isSubstringMatch =
    (normArA.length >= 6 && normArB.length >= 6 && (normArA.includes(normArB) || normArB.includes(normArA))) ||
    (normSrcA.length >= 6 && normSrcB.length >= 6 && (normSrcA.includes(normSrcB) || normSrcB.includes(normSrcA)));

  // 1. Overlapping segments in time: ONLY collapse when text actually matches (never drop distinct overlapping utterances/whispers!)
  if (overlapRatio > 0.35) {
    if (sameSpeaker && (srcSim >= 0.55 || arSim >= 0.52 || isSubstringMatch)) {
      return true;
    }
    if (srcSim >= 0.62 || arSim >= 0.60 || isSubstringMatch) {
      return true;
    }
  }

  // 2. Boundary overlap or back-to-back chunk seam duplicates (e.g. from 2.5s chunk overlap)
  if (gap <= 1.2 && (startDiff <= 2.5 || overlapRatio > 0.15)) {
    if (srcSim >= 0.68 || arSim >= 0.65) {
      return true;
    }
    // Exact duplicate within 1.5s
    if (normArA && normArB && normArA === normArB && (normArA.length > 8 || overlapRatio > 0 || startDiff < 1.2)) {
      return true;
    }
  }

  return false;
}

const NON_SPEECH_ONLY_PATTERNS: RegExp[] = [
  /^[\s.,،؛؟!…\-–—•*♪♫🎵🎶()[\]{}]+$/,
  /^(?:موسيقى|موسيقا|موسيقى تصويرية|موسيقى هادئة|موسيقى خلفية|صمت|لا يوجد كلام|لا يوجد صوت|مؤثرات صوتية|تصفيق|غناء|همهمة|غير واضح|غير مفهوم)$/i,
  /^(?:music|instrumental|background music|soundtrack|silence|no speech|no audio|inaudible|unintelligible|applause|cheering|laughter|humming|singing|sound effects?|sfx)$/i,
  /^(?:thank you for watching|thanks for watching|please subscribe|subscribe to (?:my|our|the) channel|like and subscribe|subtitles by|captions? by|transcribed by|translated by|amara\.org|copyright|all rights reserved)[.!؟\s]*$/i,
  /^(?:شكراً للمشاهدة|شكرا للمشاهدة|شكراً على المشاهدة|شكرا على المشاهدة|لا تنس الاشتراك|اشترك في القناة|تمت الترجمة بواسطة)[.!؟\s]*$/i,
];

/**
 * Returns true if the text represents pure silence/music/SFX tags or classic Whisper/AI music hallucinations
 * rather than genuine spoken or whispered words.
 */
export function isNonSpeechOrHallucinationText(text?: string, sourceText?: string): boolean {
  const stripTags = (raw?: string) =>
    (raw || '')
      .replace(/[\[(（【][^\])）】]{0,60}[\])）】]/g, ' ')
      .replace(/[♪♫🎵🎶]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const arClean = stripTags(text);
  const srcClean = stripTags(sourceText);

  // If stripping [Music] / [موسيقى] / [صمت] / [غير واضح] / ♪ leaves nothing at all
  if (!arClean) return true;

  for (const rx of NON_SPEECH_ONLY_PATTERNS) {
    if (rx.test(arClean)) return true;
  }

  // If sourceText exists and is exclusively a music/non-speech/hallucination tag
  if (sourceText && sourceText.trim()) {
    if (!srcClean) return true;
    for (const rx of NON_SPEECH_ONLY_PATTERNS) {
      if (rx.test(srcClean)) return true;
    }
  }

  // Catch repetitive syllable hallucinations over instrumental beats (e.g. "لا لا لا لا", "la la la la", "you you you")
  const tokens = arClean.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length >= 4) {
    const unique = new Set(tokens);
    if (unique.size === 1) return true;
  }

  return false;
}

/**
 * Picks the higher-quality segment when two segments are duplicates.
 */
function pickBetterSegment(existing: SubtitleSegment, candidate: SubtitleSegment): SubtitleSegment {
  const cleanA = existing.arabicText.replace(/^[-–—]\s*/gm, '').trim();
  const cleanB = candidate.arabicText.replace(/^[-–—]\s*/gm, '').trim();

  // Prefer non-failure segments
  if (existing.confidence === 0 && candidate.confidence > 0) return candidate;
  if (candidate.confidence === 0 && existing.confidence > 0) return existing;

  // Prefer fuller translation (unless one is just duplicated 2-line text)
  const scoreA = cleanA.length + (existing.sourceText ? 10 : 0);
  const scoreB = cleanB.length + (candidate.sourceText ? 10 : 0);

  const winner = scoreB > scoreA ? candidate : existing;
  return {
    ...winner,
    start: Math.min(existing.start, candidate.start),
    end: Math.max(existing.end, candidate.end),
  };
}

/**
 * Thoroughly deduplicates a list of subtitle segments:
 * 1. Cleans internal duplicate/paraphrased lines inside each segment's arabicText & speakerLines.
 * 2. Collapses overlapping or chunk-boundary duplicate/paraphrased segments into one crisp cue.
 */
export function deduplicateSubtitleSegments(segments: SubtitleSegment[]): SubtitleSegment[] {
  if (!segments || segments.length === 0) return [];

  const sanitized: SubtitleSegment[] = segments
    .filter((s) => s && s.arabicText && s.arabicText.trim().length > 0 && !isNonSpeechOrHallucinationText(s.arabicText, s.sourceText))
    .map((seg) => {
      // Check if speakerLines actually contain paraphrased duplicates of the same sentence
      let nextSeg = { ...seg };
      if (nextSeg.speakerLines && nextSeg.speakerLines.length >= 2) {
        const l0 = nextSeg.speakerLines[0];
        const l1 = nextSeg.speakerLines[1];
        const arSim = computeNormalizedSimilarity(
          normalizeArabicForCompare(l0.arabicText),
          normalizeArabicForCompare(l1.arabicText)
        );
        const srcSim = computeNormalizedSimilarity(
          normalizeSourceForCompare(l0.sourceText),
          normalizeSourceForCompare(l1.sourceText)
        );
        if (arSim >= 0.45 || srcSim >= 0.55) {
          const bestLine = l1.arabicText.length > l0.arabicText.length ? l1 : l0;
          nextSeg = {
            ...nextSeg,
            arabicText: bestLine.arabicText.replace(/^[-–—]\s*/, '').trim(),
            sourceText: bestLine.sourceText || nextSeg.sourceText,
            isSimultaneous: false,
            speakerLines: [],
          };
        }
      }

      const cleanedArabic = cleanDuplicateLinesInText(
        nextSeg.arabicText,
        nextSeg.sourceText,
        nextSeg.isSimultaneous
      );

      return {
        ...nextSeg,
        arabicText: cleanedArabic || nextSeg.arabicText,
      };
    });

  sanitized.sort((a, b) => a.start - b.start || a.end - b.end);

  const result: SubtitleSegment[] = [];
  for (const seg of sanitized) {
    let mergedIntoExisting = false;
    // Check recent segments that could overlap or lie near a chunk boundary
    for (let i = result.length - 1; i >= 0; i--) {
      const prev = result[i];
      if (seg.start - prev.end > 2.5) break;

      if (areDuplicateSegments(prev, seg)) {
        result[i] = pickBetterSegment(prev, seg);
        mergedIntoExisting = true;
        break;
      }
    }

    if (!mergedIntoExisting) {
      result.push(seg);
    }
  }

  // Guarantee 100% unique segment IDs so React never encounters duplicate keys across merged chunks or legacy saves
  const seenIds = new Set<string>();
  return result.map((seg, idx) => {
    const baseId = seg.id && seg.id.trim().length > 0 ? seg.id.trim() : `seg-${idx}`;
    if (!seenIds.has(baseId)) {
      seenIds.add(baseId);
      return seg.id === baseId ? seg : { ...seg, id: baseId };
    }
    let suffix = 1;
    let uniqueId = `${baseId}-u${idx}-${Math.round(seg.start * 100)}`;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${baseId}-u${idx}-${suffix++}`;
    }
    seenIds.add(uniqueId);
    return { ...seg, id: uniqueId };
  });
}

