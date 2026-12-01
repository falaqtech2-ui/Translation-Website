import React, { useState, useRef, useMemo } from 'react';
import {
  SubtitleSegment,
  isRtlLanguage,
  getLanguageInfo,
  ARABIC_DIALECTS,
  ArabicDialect,
} from '../types';
import { 
  Search, Download, Copy, Check, FileText, Globe, ArrowRight, 
  Music, Volume2, Mic, Trash2, Save, FolderDown, FolderUp, Film, Video, Play, RefreshCw, Eye, EyeOff,
  ShieldCheck, AlertTriangle, Sparkles, Loader2
} from 'lucide-react';
import { arabicTTS } from '../utils/ttsSpeaker';
import { convertToSRT, convertToVTT, convertToTXT, downloadFile } from '../utils/srtExporter';
import { exportTranscriptToPDF } from '../utils/pdfExporter';
import { uiSounds } from '../utils/soundEffects';
import { analyzeAllSegmentsQC, autoFixSegmentsToStandards } from '../utils/subtitleStandards';

interface TranscriptListProps {
  segments: SubtitleSegment[];
  currentTime: number;
  onSeekTo: (seconds: number, play?: boolean) => void;
  videoTitle?: string;
  onUpdateSegment?: (segmentId: string, updates: Partial<SubtitleSegment>) => void;
  onClearSegments?: () => void;
  onExportProject?: () => void;
  onImportProject?: (file: File) => void;
  onExportBurnInVideo?: () => void;
  lastAutoSavedTime?: number | null;
  onRetranslateRange?: (start: number, end: number) => void;
  isProcessing?: boolean;
  onUpdateAllSegments?: (updatedSegments: SubtitleSegment[]) => void;
  onOpenAudioDubbing?: () => void;
  onDownloadDubbingAudio?: () => void;
  isGeneratingDubbingAudio?: boolean;
  dubbingProgress?: number;
  hasDubbedAudioUrl?: boolean;
  targetLanguage?: string;
  sourceLanguage?: string;
  customSourceLanguage?: string;
  customTargetLanguage?: string;
  targetDialect?: ArabicDialect;
}

export const TranscriptList: React.FC<TranscriptListProps> = ({
  segments,
  currentTime,
  onSeekTo,
  videoTitle = 'video',
  onUpdateSegment,
  onClearSegments,
  onExportProject,
  onImportProject,
  onExportBurnInVideo,
  lastAutoSavedTime,
  onRetranslateRange,
  isProcessing = false,
  onUpdateAllSegments,
  onOpenAudioDubbing,
  onDownloadDubbingAudio,
  isGeneratingDubbingAudio = false,
  dubbingProgress = 0,
  hasDubbedAudioUrl = false,
  targetLanguage = 'ar',
  sourceLanguage = 'auto',
  customSourceLanguage,
  customTargetLanguage,
  targetDialect = 'msa',
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [replaceValue, setReplaceValue] = useState('');
  const [isReplaceActive, setIsReplaceActive] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [useRtlExport, setUseRtlExport] = useState<boolean>(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Automated Global Standards QC Summary (Netflix / BBC / EBU)
  const qcSummary = useMemo(() => analyzeAllSegmentsQC(segments), [segments]);

  const handleAutoFixGlobalStandards = () => {
    if (!onUpdateAllSegments || segments.length === 0) return;
    const fixed = autoFixSegmentsToStandards(segments);
    onUpdateAllSegments(fixed);
    setSuccessMessage('تمت مواءمة وتنسيق كافة المقاطع وفق المواصفات العالمية بنجاح!');
    uiSounds.playSuccess();
    setTimeout(() => setSuccessMessage(null), 3500);
  };

  // Filter segments
  const filteredSegments = segments.filter(
    (seg) =>
      seg.arabicText.toLowerCase().includes(searchQuery.toLowerCase()) ||
      seg.sourceText.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleReplaceAll = () => {
    if (!searchQuery || !onUpdateAllSegments) return;
    
    const count = segments.filter(s => s.arabicText.includes(searchQuery)).length;
    
    if (count === 0) {
      alert('لم يتم العثور على الكلمة المراد استبدالها في أي بطاقة.');
      return;
    }

    // Single-click global replacement for ALL cards in the project
    const updated = segments.map(seg => {
      if (seg.arabicText.includes(searchQuery)) {
        // Replace all occurrences of the word within this card
        const newText = seg.arabicText.split(searchQuery).join(replaceValue);
        return { ...seg, arabicText: newText };
      }
      return seg;
    });
    
    onUpdateAllSegments(updated);
    
    // UI Feedback: Show success and clear fields
    setSuccessMessage(`تم استبدال الكلمة بنجاح في ${count} بطاقة!`);
    setSearchQuery('');
    setReplaceValue('');
    setIsReplaceActive(false);
    uiSounds.playSuccess();
    
    setTimeout(() => setSuccessMessage(null), 3000);
  };

  const formatTime = (secs: number) => {
    const safe = Math.max(0, secs || 0);
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = Math.floor(safe % 60);
    const ms = Math.floor((safe - Math.floor(safe)) * 10);
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`;
  };

  const getSafeFileName = () => {
    const baseName = videoTitle.includes('.') 
      ? videoTitle.split('.').slice(0, -1).join('.') 
      : videoTitle;
    return baseName.replace(/[/\\?%*:|"<>]/g, '_');
  };

  const handleExportSRT = () => {
    if (segments.length === 0) return;
    const srtContent = convertToSRT(segments, { useRtlControls: useRtlExport, wrapToGlobalStandards: true });
    downloadFile(srtContent, `${getSafeFileName()}.srt`, 'text/plain');
  };

  const handleExportVTT = () => {
    if (segments.length === 0) return;
    const vttContent = convertToVTT(segments, { useRtlControls: useRtlExport, wrapToGlobalStandards: true });
    downloadFile(vttContent, `${getSafeFileName()}.vtt`, 'text/vtt');
  };

  const handleExportTXT = () => {
    if (segments.length === 0) return;
    const txtContent = convertToTXT(segments, videoTitle);
    downloadFile(txtContent, `${getSafeFileName()}.txt`, 'text/plain');
  };

  const handleExportPDF = async () => {
    const activeList = searchQuery.trim() ? filteredSegments : segments;
    if (activeList.length === 0 || isExportingPdf) return;

    setIsExportingPdf(true);
    try {
      const sourceInfo = getLanguageInfo(sourceLanguage || 'auto', customSourceLanguage);
      const targetInfo = getLanguageInfo(targetLanguage || 'ar', customTargetLanguage);
      const dialectName =
        (targetLanguage || 'ar') === 'ar'
          ? ARABIC_DIALECTS.find((d) => d.id === (targetDialect || 'msa'))?.name || 'العربية الفصحى'
          : '';
      const targetLabel = dialectName ? `${targetInfo.nameAr} (${dialectName})` : targetInfo.nameAr;

      const totalPages = await exportTranscriptToPDF(activeList, {
        videoTitle,
        sourceLanguageLabel: sourceInfo.nameAr,
        targetLanguageLabel: targetLabel,
        sourceLanguageCode: sourceLanguage,
        targetLanguageCode: targetLanguage,
        fileNameBase: getSafeFileName(),
      });

      uiSounds.playSuccess();
      setSuccessMessage(
        `تم تصدير ملف PDF المنسّق بنجاح (${totalPages} ${totalPages === 1 ? 'صفحة' : 'صفحات'})!`
      );
      setTimeout(() => setSuccessMessage(null), 3500);
    } catch (err: any) {
      setSuccessMessage(err?.message || 'تعذر إنشاء ملف PDF — تأكد من وجود مقتطفات مترجمة.');
      setTimeout(() => setSuccessMessage(null), 3500);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleCopyAll = () => {
    const text = segments
      .map((s) => `[${formatTime(s.start)} - ${formatTime(s.end)}]\n${s.arabicText}\n(${s.sourceText})`)
      .join('\n\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    uiSounds.playAction();
    setTimeout(() => setCopied(false), 2000);
  };

  const startEditing = (seg: SubtitleSegment) => {
    setEditingId(seg.id);
    setEditValue(seg.arabicText);
  };

  const saveEdit = (id: string) => {
    if (onUpdateSegment) {
      onUpdateSegment(id, { arabicText: editValue });
      uiSounds.playAction();
    }
    setEditingId(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  return (
    <div className="flex flex-col h-full bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] rounded-2xl overflow-hidden shadow-sm transition-colors">
      {/* Header */}
      <div
        dir="rtl"
        className="p-3.5 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#0D4A52] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Globe className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-[#062B31] dark:text-[#F0FAFB] text-sm">التدقيق والتحرير النصي</h3>
            <span className="text-[#568992] dark:text-[#4F8994]" aria-hidden="true">·</span>
            <span className="px-2 py-0.5 rounded-md text-xs font-mono tabular-nums bg-[#0077B6] text-white font-bold">
              {segments.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Project Draft Export / Import */}
            <div className="flex items-center bg-[#E5F4F6] dark:bg-[#061D22] rounded-xl p-1 border border-[#8EC1C9] dark:border-[#1E5B66] gap-1">
              {segments.length > 0 && onExportProject && (
                <button
                  type="button"
                  onClick={onExportProject}
                  title="حفظ مسودة المشروع (.translatar)"
                  className="btn-fx btn-orange px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <FolderDown className="w-3 h-3" />
                  <span>حفظ</span>
                </button>
              )}

              {onImportProject && (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="استيراد مسودة مشروع (.translatar)"
                    className="btn-fx btn-sky px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <FolderUp className="w-3 h-3" />
                    <span>فتح</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".translatar,.json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        onImportProject(file);
                        e.target.value = '';
                      }
                    }}
                  />
                </>
              )}
            </div>

            {segments.length > 0 && (
              <button
                type="button"
                onClick={onClearSegments}
                title="مسح كافة النصوص"
                className="btn-fx btn-magenta p-1.5 rounded-xl text-xs flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyAll}
              title="نسخ كافة النصوص"
              className={`btn-fx p-1.5 rounded-xl text-xs flex items-center gap-1 cursor-pointer ${
                copied ? 'btn-emerald' : 'btn-surface'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            {/* Export Controls */}
            <div className="flex items-center bg-[#E5F4F6] dark:bg-[#061D22] rounded-xl p-1 border border-[#8EC1C9] dark:border-[#1E5B66] flex-wrap gap-1">
              {segments.length > 0 && onExportBurnInVideo && (
                <button
                  type="button"
                  onClick={onExportBurnInVideo}
                  title="تصدير الفيديو مع الترجمة المدمجة (MP4)"
                  className="btn-fx btn-emerald px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Video className="w-3 h-3" />
                  <span>MP4</span>
                </button>
              )}

              {segments.length > 0 && onDownloadDubbingAudio && (
                <button
                  type="button"
                  onClick={onDownloadDubbingAudio}
                  disabled={isGeneratingDubbingAudio}
                  title="توليد وتحميل المسار الصوتي المدبلج (WAV)"
                  className="btn-fx btn-indigo px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Music className="w-3 h-3" />
                  <span>
                    {isGeneratingDubbingAudio
                      ? `${dubbingProgress}%`
                      : hasDubbedAudioUrl
                      ? 'WAV'
                      : 'دبلجة WAV'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportSRT}
                title="تصدير SRT"
                className="btn-fx btn-teal px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer"
              >
                SRT
              </button>
              <button
                type="button"
                onClick={handleExportVTT}
                title="تصدير VTT"
                className="btn-fx btn-cobalt px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer"
              >
                VTT
              </button>
              <button
                type="button"
                onClick={handleExportTXT}
                title="تصدير TXT"
                className="btn-fx btn-surface px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer"
              >
                TXT
              </button>
              <button
                type="button"
                onClick={handleExportPDF}
                disabled={segments.length === 0 || isExportingPdf}
                title="تصدير ملف PDF منسّق يتضمن التوقيت الزمني والنص الأصلي والترجمة"
                className="btn-fx btn-orange px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isExportingPdf ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <FileText className="w-3 h-3" />
                )}
                <span>PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* Auto-save & QC Summary Row */}
        {segments.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#225159] dark:text-[#96CBD2] pt-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`flex items-center gap-1 font-bold ${qcSummary.issueCount === 0 ? 'text-[#0C822E] dark:text-[#4AD974]' : 'text-[#C96E00] dark:text-[#FFB340]'}`}>
                {qcSummary.issueCount === 0 ? (
                  <ShieldCheck className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span className="tabular-nums">
                  مطابقة عالمية: {qcSummary.compliantCount}/{qcSummary.totalChecked}
                </span>
              </span>
              {lastAutoSavedTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[10px] font-semibold">
                    حفظ {new Date(lastAutoSavedTime).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-[#062B31] dark:text-[#CBE7EB] font-semibold cursor-pointer" title="إضافة محارف اتجاه النص العربية عند التصدير">
                <input
                  type="checkbox"
                  checked={useRtlExport}
                  onChange={(e) => setUseRtlExport(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#0D4A52] cursor-pointer"
                />
                <span>RTL</span>
              </label>

              {onUpdateAllSegments && (
                <button
                  type="button"
                  onClick={handleAutoFixGlobalStandards}
                  title="مواءمة كافة المقاطع وفق معايير Netflix/BBC"
                  className="btn-fx btn-sky px-2.5 py-1 rounded-lg font-bold text-[10px] cursor-pointer"
                >
                  مواءمة تلقائية
                </button>
              )}
            </div>
          </div>
        )}

        {/* Search & Replace Bar */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#225159] dark:text-[#86BEC6]" />
              <input
                type="text"
                placeholder="البحث في المقاطع..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#F8FDFD] dark:bg-[#061D22] border border-[#8EC1C9] dark:border-[#1E5B66] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[#062B31] dark:text-[#F0FAFB] placeholder:text-[#4D7E87] dark:placeholder:text-[#6CA6B0] focus:outline-none focus:border-[#0077B6] transition-colors text-right font-medium"
                dir="rtl"
              />
            </div>

            <button
              type="button"
              onClick={() => setIsReplaceActive(!isReplaceActive)}
              className={`btn-fx px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                isReplaceActive ? 'btn-cobalt' : 'btn-surface'
              }`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>استبدال</span>
            </button>
          </div>

          {isReplaceActive && (
            <div className="p-3 rounded-xl bg-[#E5F4F6] dark:bg-[#082228] border border-[#8EC1C9] dark:border-[#1E5B66] space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="النص البديل..."
                  value={replaceValue}
                  onChange={(e) => setReplaceValue(e.target.value)}
                  className="flex-1 bg-[#F8FDFD] dark:bg-[#05181C] border border-[#8EC1C9] dark:border-[#1E5B66] rounded-xl px-3 py-1.5 text-xs text-[#062B31] dark:text-[#F0FAFB] placeholder:text-[#4D7E87] focus:outline-none focus:border-[#0077B6] text-right font-medium"
                  dir="rtl"
                />
                <button
                  type="button"
                  onClick={handleReplaceAll}
                  disabled={!searchQuery || !replaceValue}
                  className="btn-fx btn-cobalt px-3.5 py-1.5 rounded-xl disabled:opacity-40 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  استبدال الكل
                </button>
              </div>
            </div>
          )}

          {successMessage && (
            <div className="p-2 rounded-xl bg-[#D7F5E0] dark:bg-[#0A3519] border border-[#0C822E] dark:border-[#15A840] text-[#074D1B] dark:text-[#A9F2BF] text-[11px] text-center font-bold">
              <Check className="inline-block w-3.5 h-3.5 ml-1" />
              {successMessage}
            </div>
          )}
        </div>
      </div>

      {/* Transcript Scrolling List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 custom-scrollbar bg-[#E5F4F6]/60 dark:bg-[#061B20]">
        {filteredSegments.length === 0 ? (
          <div className="h-52 flex flex-col items-center justify-center text-center p-4 text-[#225159] dark:text-[#96CBD2]">
            <FileText className="w-8 h-8 mb-2 text-[#0D4A52]/60 dark:text-[#009CE6]/60" />
            <p className="text-xs font-bold text-[#062B31] dark:text-[#F0FAFB]">لا توجد مقاطع نصية بعد</p>
            <p className="text-[11px] opacity-85 mt-1">ابدأ ترجمة الفيديو لاستعراض وتحرير النصوص هنا</p>
          </div>
        ) : (
          filteredSegments.map((seg, idx) => {
            const isActive = currentTime >= seg.start && currentTime <= seg.end + 0.3;
            const isEditing = editingId === seg.id;
            const hasAudio = !!seg.audioBase64;
            const qcReport = qcSummary.reportsById[seg.id];

            return (
              <div
                key={`${seg.id}-${idx}`}
                onClick={() => !isEditing && onSeekTo(seg.start)}
                className={`group p-3.5 rounded-xl border transition-all duration-150 ${
                  isActive
                    ? 'bg-[#D2EBEF] dark:bg-[#0E3D47] border-[#0077B6] dark:border-[#009CE6] ring-2 ring-[#009CE6]/30 shadow-sm'
                    : 'bg-[#F2FAFB] dark:bg-[#0A252B] border-[#9CC8CF] dark:border-[#1C5560] hover:bg-[#E1F3F6] dark:hover:bg-[#0E333B] hover:border-[#0077B6]/70 dark:hover:border-[#009CE6]/70'
                } ${!isEditing ? 'cursor-pointer' : ''} ${seg.isHidden ? 'opacity-55' : ''}`}
              >
                {/* Meta & Quick Controls */}
                <div className="flex items-center justify-between gap-2 mb-2 text-[11px]">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`font-mono tabular-nums font-bold px-2 py-0.5 rounded-md text-[10px] ${
                        isActive
                          ? 'bg-[#0D4A52] text-white'
                          : 'bg-[#D2EBEF] dark:bg-[#123942] text-[#062B31] dark:text-[#CBE7EB]'
                      }`}
                    >
                      {formatTime(seg.start)} → {formatTime(seg.end)}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSeekTo(seg.start, true);
                      }}
                      title="عرض المشهد في الفيديو"
                      className="btn-fx btn-sky p-1 rounded-lg cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        arabicTTS.speakArabicText(
                          seg.id,
                          seg.arabicText,
                          true,
                          seg.voiceName,
                          seg.speakerType,
                          seg.speakerTone
                        );
                      }}
                      title="استماع للمقطع الصوتي"
                      className={`btn-fx p-1 rounded-lg cursor-pointer ${
                        hasAudio ? 'btn-emerald' : 'btn-surface'
                      }`}
                    >
                      {hasAudio ? <Volume2 className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                    </button>

                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onRetranslateRange) onRetranslateRange(seg.start, seg.end);
                      }}
                      title="إعادة ترجمة هذا المقطع"
                      className="btn-fx btn-orange p-1 rounded-lg disabled:opacity-40 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${isProcessing && isActive ? 'animate-spin' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onUpdateSegment) onUpdateSegment(seg.id, { isHidden: !seg.isHidden });
                      }}
                      title={seg.isHidden ? 'إظهار الترجمة' : 'إخفاء الترجمة'}
                      className={`btn-fx p-1 rounded-lg cursor-pointer ${
                        seg.isHidden ? 'btn-magenta' : 'btn-surface'
                      }`}
                    >
                      {seg.isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                  </div>

                  {/* Clean Metadata + Edit Button */}
                  <div className="flex items-center gap-1.5 flex-wrap justify-end text-[10px] text-[#225159] dark:text-[#96CBD2]">
                    {seg.speakerType && (
                      <span className="font-bold text-[#062B31] dark:text-[#CBE7EB]">
                        {seg.speakerType === 'female' ? 'أنثى' :
                         seg.speakerType === 'child' ? 'طفل' :
                         seg.speakerType === 'elder' ? 'شيخ' : 'ذكر'}
                      </span>
                    )}
                    {qcReport && !seg.isHidden && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          title={
                            qcReport.issues.length > 0
                              ? qcReport.issues.map((iss) => `• ${iss.label}`).join('\n')
                              : `مطابق للمواصفات (${qcReport.cps} ح/ث)`
                          }
                          className={`font-mono tabular-nums font-bold ${
                            qcReport.isCompliant
                              ? 'text-[#0C822E] dark:text-[#4AD974]'
                              : 'text-[#C96E00] dark:text-[#FFB340]'
                          }`}
                        >
                          {qcReport.cps} ح/ث
                        </span>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        isEditing ? saveEdit(seg.id) : startEditing(seg);
                      }}
                      className={`btn-fx px-2.5 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                        isEditing ? 'btn-emerald' : 'btn-surface'
                      }`}
                    >
                      {isEditing ? 'حفظ' : 'تعديل'}
                    </button>

                    {isEditing && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          cancelEdit();
                        }}
                        className="btn-fx btn-magenta px-2.5 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                    )}
                  </div>
                </div>

                {/* Translated Text (Auto RTL/LTR) */}
                {(() => {
                  const segIsRtl = isRtlLanguage(targetLanguage, seg.arabicText);
                  return isEditing ? (
                    <textarea
                      dir={segIsRtl ? 'rtl' : 'ltr'}
                      autoFocus
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          saveEdit(seg.id);
                        }
                      }}
                      className={`w-full bg-[#FFFFFF] dark:bg-[#05181C] border-2 border-[#0077B6] dark:border-[#009CE6] rounded-xl p-2.5 text-sm font-bold text-[#062B31] dark:text-white focus:outline-none ${segIsRtl ? 'text-right' : 'text-left'} min-h-[76px]`}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <div
                      dir={segIsRtl ? 'rtl' : 'ltr'}
                      className={`${segIsRtl ? 'text-right' : 'text-left'} text-[15px] leading-relaxed font-bold transition-colors whitespace-pre-line ${
                        isActive ? 'text-[#052328] dark:text-white' : 'text-[#062B31] dark:text-[#F0FAFB]'
                      }`}
                      style={{ fontFamily: "'Cairo', 'IBM Plex Sans Arabic', sans-serif" }}
                    >
                      {seg.arabicText.split(/\r?\n/).map((line, lIdx) => (
                        <div key={lIdx} className={lIdx > 0 ? 'mt-1.5 pt-1 border-t border-[#9CC8CF]/70 dark:border-[#1C5560]/70' : ''}>
                          {line}
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* Original Source Text */}
                {!isEditing && (
                  <div
                    dir={isRtlLanguage(undefined, seg.sourceText) ? 'rtl' : 'ltr'}
                    className="mt-2 pt-1.5 border-t border-[#9CC8CF]/70 dark:border-[#1C5560]/70 text-xs text-[#225159] dark:text-[#96CBD2] italic flex items-center justify-between gap-2"
                  >
                    <span className="line-clamp-2">{seg.sourceText}</span>
                    <span className="text-[10px] not-italic font-bold text-[#005CB9] dark:text-[#52C4FF] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 flex items-center gap-0.5">
                      انتقال <ArrowRight className="w-2.5 h-2.5" />
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
