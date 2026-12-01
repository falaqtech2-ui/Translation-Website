import { jsPDF } from 'jspdf';
import { SubtitleSegment, isRtlLanguage } from '../types';

export interface TranscriptPdfExportOptions {
  videoTitle: string;
  sourceLanguageLabel: string;
  targetLanguageLabel: string;
  targetLanguageCode?: string;
  sourceLanguageCode?: string;
  fileNameBase: string;
}

const PAGE_W = 1240; // A4 @ 150 DPI
const PAGE_H = 1754;
const MARGIN_X = 68;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_H = 74;
const SAFE_BOTTOM_Y = PAGE_H - FOOTER_H - 18;

const FONT_ARABIC = '"Cairo", "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif';
const FONT_LATIN = '"Plus Jakarta Sans", "Cairo", "Segoe UI", Arial, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function containsRtlScript(text: string): boolean {
  return /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(
    text || ''
  );
}

function formatPdfTimestamp(seconds: number): string {
  const safe = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

function formatTotalDurationAr(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const cleaned = (text || '').replace(/\r/g, '').trim();
  if (!cleaned) return [];

  const paragraphs = cleaned.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
        }
        // Handle ultra-long single tokens (e.g., CJK without spaces or URLs)
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of Array.from(word)) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }
    if (currentLine) lines.push(currentLine);
  }

  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك رسم صفحات PDF.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function getSpeakerDisplayLabel(seg: SubtitleSegment): string {
  const parts: string[] = [];
  if (seg.speakerType === 'female') parts.push('متحدثة');
  else if (seg.speakerType === 'male') parts.push('متحدث');
  else if (seg.speakerType === 'child') parts.push('طفل');
  else if (seg.speakerType === 'elder') parts.push('كبير سن');
  else if (seg.speakerId) parts.push(seg.speakerId);

  if (seg.speakerTone && seg.speakerTone !== 'طبيعي') {
    parts.push(seg.speakerTone);
  }
  return parts.join(' · ');
}

/**
 * Generates and downloads a richly formatted, RTL-accurate A4 PDF transcript containing:
 * - Document cover header (video title, source -> target language pair, count, duration, date)
 * - Every visible segment with chronological index, exact [start -> end] timestamps,
 *   original source text ("من"), and translated target text ("إلى")
 * - Clean multi-page pagination with running headers and page numbers ("صفحة X من Y")
 */
export async function exportTranscriptToPDF(
  segments: SubtitleSegment[],
  options: TranscriptPdfExportOptions
): Promise<number> {
  const visibleSegments = segments
    .filter((s) => !s.isHidden && ((s.arabicText || '').trim() || (s.sourceText || '').trim()))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (visibleSegments.length === 0) {
    throw new Error('لا توجد مقتطفات مترجمة متاحة للتصدير.');
  }

  // Wait for loaded web fonts (Cairo, IBM Plex Sans Arabic, JetBrains Mono) before measuring/drawing
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch {
      // proceed with fallback fonts
    }
  }

  const targetIsRtl =
    options.targetLanguageCode
      ? isRtlLanguage(options.targetLanguageCode)
      : true;
  const totalDurationSec = visibleSegments.reduce(
    (maxEnd, s) => Math.max(maxEnd, Number(s.end) || 0),
    0
  );
  const exportDateStr = new Date().toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // Measure pass & page rendering
  const pages: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }[] = [];

  const drawFirstPageHeader = (ctx: CanvasRenderingContext2D): number => {
    const headerX = MARGIN_X;
    const headerY = 52;
    const headerH = 196;

    // Deep studio teal header block
    drawRoundedRect(ctx, headerX, headerY, CONTENT_W, headerH, 20);
    const grad = ctx.createLinearGradient(headerX, headerY, headerX + CONTENT_W, headerY + headerH);
    grad.addColorStop(0, '#072A30');
    grad.addColorStop(0.55, '#0D4A52');
    grad.addColorStop(1, '#0A5E7A');
    ctx.fillStyle = grad;
    ctx.fill();

    // Top studio brand line
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#7CE0F4';
    ctx.font = `700 20px ${FONT_ARABIC}`;
    ctx.fillText('TranslatAR Studio · نص الحوار والترجمة المنسّق', headerX + CONTENT_W - 32, headerY + 24);

    // Date on top-left
    ctx.textAlign = 'left';
    ctx.fillStyle = '#B7E7EF';
    ctx.font = `600 18px ${FONT_ARABIC}`;
    ctx.fillText(exportDateStr, headerX + 32, headerY + 26);

    // Video title (clamped to 1 crisp line)
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 30px ${FONT_ARABIC}`;
    const maxTitleW = CONTENT_W - 64;
    let displayTitle = (options.videoTitle || 'فيديو مترجم').trim();
    while (displayTitle.length > 8 && ctx.measureText(displayTitle).width > maxTitleW) {
      displayTitle = displayTitle.slice(0, -2) + '…';
    }
    ctx.fillText(displayTitle, headerX + CONTENT_W - 32, headerY + 64);

    // Subtle divider inside header
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(headerX + 32, headerY + 122);
    ctx.lineTo(headerX + CONTENT_W - 32, headerY + 122);
    ctx.stroke();

    // Metadata line: Source -> Target language, Segments count, Duration
    ctx.fillStyle = '#E6F9FC';
    ctx.font = `700 21px ${FONT_ARABIC}`;
    const langPairText = `الترجمة: من ${options.sourceLanguageLabel}  ←  إلى ${options.targetLanguageLabel}`;
    ctx.fillText(langPairText, headerX + CONTENT_W - 32, headerY + 140);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#B7E7EF';
    ctx.font = `600 19px ${FONT_ARABIC}`;
    const statsText = `${visibleSegments.length} مقطع  ·  المدة ${formatTotalDurationAr(totalDurationSec)}`;
    ctx.fillText(statsText, headerX + 32, headerY + 142);
    ctx.restore();

    return headerY + headerH + 28;
  };

  const drawContinuationHeader = (ctx: CanvasRenderingContext2D): number => {
    const y = 46;
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0D4A52';
    ctx.font = `700 20px ${FONT_ARABIC}`;
    let shortTitle = (options.videoTitle || 'فيديو مترجم').trim();
    const maxW = CONTENT_W * 0.58;
    while (shortTitle.length > 8 && ctx.measureText(shortTitle).width > maxW) {
      shortTitle = shortTitle.slice(0, -2) + '…';
    }
    ctx.fillText(shortTitle, MARGIN_X + CONTENT_W, y + 18);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#4B7B84';
    ctx.font = `600 17px ${FONT_ARABIC}`;
    ctx.fillText(
      `من ${options.sourceLanguageLabel} ← إلى ${options.targetLanguageLabel}`,
      MARGIN_X,
      y + 18
    );

    ctx.strokeStyle = '#BFE0E6';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, y + 42);
    ctx.lineTo(MARGIN_X + CONTENT_W, y + 42);
    ctx.stroke();
    ctx.restore();

    return y + 62;
  };

  // Start Page 1
  let current = createPageCanvas();
  pages.push(current);
  let cursorY = drawFirstPageHeader(current.ctx);

  const CARD_PAD_X = 26;
  const TEXT_MAX_W = CONTENT_W - CARD_PAD_X * 2;
  const HEADER_BAR_H = 44;
  const SOURCE_FONT_SIZE = 21;
  const SOURCE_LINE_H = 31;
  const TARGET_FONT_SIZE = 25;
  const TARGET_LINE_H = 39;

  for (let idx = 0; idx < visibleSegments.length; idx++) {
    const seg = visibleSegments[idx];
    const sourceText = (seg.sourceText || '').trim();
    const targetText = (seg.arabicText || '').trim();

    const sourceIsRtl = sourceText
      ? containsRtlScript(sourceText)
      : Boolean(options.sourceLanguageCode && isRtlLanguage(options.sourceLanguageCode));
    const effectiveTargetRtl = targetText ? containsRtlScript(targetText) : targetIsRtl;

    // Measure wrapped lines using current context
    current.ctx.font = `500 ${SOURCE_FONT_SIZE}px ${sourceIsRtl ? FONT_ARABIC : FONT_LATIN}`;
    const sourceLines = sourceText ? wrapCanvasText(current.ctx, sourceText, TEXT_MAX_W) : [];

    current.ctx.font = `700 ${TARGET_FONT_SIZE}px ${effectiveTargetRtl ? FONT_ARABIC : FONT_LATIN}`;
    const targetLines = targetText ? wrapCanvasText(current.ctx, targetText, TEXT_MAX_W) : [];

    // Compute exact card height
    let cardH = HEADER_BAR_H + 16; // top bar + initial gap
    const labelH = 26;

    if (sourceLines.length > 0) {
      cardH += labelH + sourceLines.length * SOURCE_LINE_H + 14;
    }
    if (sourceLines.length > 0 && targetLines.length > 0) {
      cardH += 14; // divider breathing space
    }
    if (targetLines.length > 0) {
      cardH += labelH + targetLines.length * TARGET_LINE_H + 14;
    }
    cardH += 8; // bottom padding

    // Advance to next A4 page if card doesn't fit cleanly
    if (cursorY + cardH > SAFE_BOTTOM_Y) {
      current = createPageCanvas();
      pages.push(current);
      cursorY = drawContinuationHeader(current.ctx);
    }

    const ctx = current.ctx;
    const cardX = MARGIN_X;
    const cardY = cursorY;

    // Card background & crisp hairline border
    drawRoundedRect(ctx, cardX, cardY, CONTENT_W, cardH, 14);
    ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F7FCFD';
    ctx.fill();
    ctx.strokeStyle = '#CBE4E8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Card top metadata strip
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, CONTENT_W, HEADER_BAR_H, 14);
    ctx.clip();
    ctx.fillStyle = '#EBF6F8';
    ctx.fillRect(cardX, cardY, CONTENT_W, HEADER_BAR_H);
    ctx.restore();

    // Hairline below card header bar
    ctx.strokeStyle = '#D5EAEF';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cardX, cardY + HEADER_BAR_H);
    ctx.lineTo(cardX + CONTENT_W, cardY + HEADER_BAR_H);
    ctx.stroke();

    // Right side of bar: Index #N + Speaker
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0D4A52';
    ctx.font = `800 19px ${FONT_ARABIC}`;
    const speakerLabel = getSpeakerDisplayLabel(seg);
    const rightMeta = speakerLabel ? `#${idx + 1}  ·  ${speakerLabel}` : `#${idx + 1}`;
    ctx.fillText(rightMeta, cardX + CONTENT_W - CARD_PAD_X, cardY + HEADER_BAR_H / 2);

    // Left side of bar: Monospace Timestamp [start -> end] + duration
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#005CB9';
    ctx.font = `700 18px ${FONT_MONO}`;
    const durSec = Math.max(0, (seg.end || 0) - (seg.start || 0));
    const timeStr = `${formatPdfTimestamp(seg.start)}  -->  ${formatPdfTimestamp(seg.end)}   (${durSec.toFixed(1)}s)`;
    ctx.fillText(timeStr, cardX + CARD_PAD_X, cardY + HEADER_BAR_H / 2);
    ctx.restore();

    let innerY = cardY + HEADER_BAR_H + 14;

    // Section 1: Original Source Text ("من: ...")
    if (sourceLines.length > 0) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#4E7D86';
      ctx.font = `700 16px ${FONT_ARABIC}`;
      ctx.fillText(`النص الأصلي (${options.sourceLanguageLabel})`, cardX + CONTENT_W - CARD_PAD_X, innerY);
      innerY += labelH;

      ctx.direction = sourceIsRtl ? 'rtl' : 'ltr';
      ctx.textAlign = sourceIsRtl ? 'right' : 'left';
      ctx.fillStyle = '#335961';
      ctx.font = `500 ${SOURCE_FONT_SIZE}px ${sourceIsRtl ? FONT_ARABIC : FONT_LATIN}`;
      const textX = sourceIsRtl ? cardX + CONTENT_W - CARD_PAD_X : cardX + CARD_PAD_X;
      for (const line of sourceLines) {
        ctx.fillText(line, textX, innerY);
        innerY += SOURCE_LINE_H;
      }
      ctx.restore();
      innerY += 10;
    }

    // Divider between Source ("من") and Target ("إلى")
    if (sourceLines.length > 0 && targetLines.length > 0) {
      ctx.strokeStyle = '#DDEFF2';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cardX + CARD_PAD_X, innerY);
      ctx.lineTo(cardX + CONTENT_W - CARD_PAD_X, innerY);
      ctx.stroke();
      innerY += 14;
    }

    // Section 2: Translated Target Text ("إلى: ...")
    if (targetLines.length > 0) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#0D6A77';
      ctx.font = `700 16px ${FONT_ARABIC}`;
      ctx.fillText(`الترجمة (${options.targetLanguageLabel})`, cardX + CONTENT_W - CARD_PAD_X, innerY);
      innerY += labelH;

      ctx.direction = effectiveTargetRtl ? 'rtl' : 'ltr';
      ctx.textAlign = effectiveTargetRtl ? 'right' : 'left';
      ctx.fillStyle = '#06242A';
      ctx.font = `700 ${TARGET_FONT_SIZE}px ${effectiveTargetRtl ? FONT_ARABIC : FONT_LATIN}`;
      const textX = effectiveTargetRtl ? cardX + CONTENT_W - CARD_PAD_X : cardX + CARD_PAD_X;
      for (const line of targetLines) {
        ctx.fillText(line, textX, innerY);
        innerY += TARGET_LINE_H;
      }
      ctx.restore();
    }

    cursorY += cardH + 16;
  }

  // Draw clean footers on every page with final total page count
  const totalPages = pages.length;
  pages.forEach(({ ctx }, pageIdx) => {
    const footerY = PAGE_H - FOOTER_H + 14;
    ctx.save();
    ctx.strokeStyle = '#D1E7EB';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, footerY);
    ctx.lineTo(MARGIN_X + CONTENT_W, footerY);
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#4B7B84';
    ctx.font = `600 17px ${FONT_ARABIC}`;

    ctx.textAlign = 'right';
    ctx.fillText(`صفحة ${pageIdx + 1} من ${totalPages}`, MARGIN_X + CONTENT_W, footerY + 28);

    ctx.textAlign = 'left';
    ctx.fillText('TranslatAR Studio', MARGIN_X, footerY + 28);
    ctx.restore();
  });

  // Assemble A4 PDF document
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();

  pages.forEach(({ canvas }, pageIdx) => {
    if (pageIdx > 0) {
      pdf.addPage('a4', 'portrait');
    }
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
  });

  const safeBase = (options.fileNameBase || 'translated_transcript')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .trim() || 'translated_transcript';
  pdf.save(`${safeBase}_transcript.pdf`);

  return totalPages;
}
