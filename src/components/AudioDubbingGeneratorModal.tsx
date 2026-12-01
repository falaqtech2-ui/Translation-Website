import React, { useState, useRef, useEffect } from 'react';
import { SubtitleSegment, GeminiSettingsConfig, ApiKeyRotationResult, getLanguageInfo } from '../types';
import { 
  exportSynchronizedArabicAudio, 
  ExportAudioResult, 
  triggerBlobDownload 
} from '../utils/audioExporter';
import { uiSounds } from '../utils/soundEffects';
import { 
  Mic, Play, Pause, Download, RefreshCw, X, Sparkles, Volume2, 
  Layers, CheckCircle2, Music, Users, AlertCircle, Radio, Sliders, ShieldCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface AudioDubbingGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  segments: SubtitleSegment[];
  videoDuration: number;
  videoTitle: string;
  videoUrlOrBlob?: string | Blob;
  geminiConfig: GeminiSettingsConfig;
  activeCustomApiKey?: string;
  getActiveApiKey?: () => string | undefined;
  onApiKeyQuotaExhausted?: (failedKey: string) => ApiKeyRotationResult | null;
  targetDialect?: string;
  targetLanguage?: string;
  customTargetLanguage?: string;
  onAudioGenerated?: (url: string) => void;
}

export const AudioDubbingGeneratorModal: React.FC<AudioDubbingGeneratorModalProps> = ({
  isOpen,
  onClose,
  segments,
  videoDuration,
  videoTitle,
  videoUrlOrBlob,
  geminiConfig,
  activeCustomApiKey,
  getActiveApiKey,
  onApiKeyQuotaExhausted,
  targetDialect = 'msa',
  targetLanguage = 'ar',
  customTargetLanguage,
  onAudioGenerated,
}) => {
  const [includeOriginalAudio, setIncludeOriginalAudio] = useState<boolean>(true);
  const [selectedVoice, setSelectedVoice] = useState<'Fenrir' | 'Kore' | 'Puck' | 'Charon' | 'Zephyr'>('Fenrir');
  const [selectedTtsEngine, setSelectedTtsEngine] = useState<'auto' | 'edge-tts' | 'gemini'>(
    geminiConfig.preferredTtsEngine || 'auto'
  );
  
  // Generation Progress states
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [stageName, setStageName] = useState<string>('');
  const [progressDetail, setProgressDetail] = useState<string>('');
  const [currentSegIndex, setCurrentSegIndex] = useState<number>(0);
  const [totalSegs, setTotalSegs] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Result & Audio Preview states
  const [generatedResult, setGeneratedResult] = useState<ExportAudioResult | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState<boolean>(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setIsPlayingPreview(false);
      setErrorMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const validSegments = segments.filter((s) => !s.isHidden && s.arabicText && s.arabicText.trim().length > 0);

  // Handle Full Track Synthesis Execution
  const handleStartAudioGeneration = async () => {
    if (validSegments.length === 0) {
      alert('لا توجد مقاطع حوارية مترجمة لتوليد الدبلجة لها.');
      return;
    }

    setIsGenerating(true);
    setProgressPercent(5);
    setStageName('بدء تجهيز ألياف الصوت بالذكاء الاصطناعي...');
    setProgressDetail('مطابقة بصمات الشخصيات وتعيين توقيت كل كلمة...');
    setErrorMessage(null);
    setGeneratedResult(null);
    uiSounds.playAction();

    try {
      const activeModel = geminiConfig.ttsModel === 'custom'
        ? (geminiConfig.customTtsModel || 'models/gemini-3.8-flash-tts')
        : (geminiConfig.ttsModel || 'models/gemini-3.8-flash-tts');

      const result = await exportSynchronizedArabicAudio(
        {
          segments: validSegments,
          videoDuration: videoDuration || 30,
          currentVoice: selectedVoice,
          includeOriginalAudio,
          videoUrlOrBlob,
          targetDialect,
          targetLanguage,
          customTargetLanguage,
          geminiOptions: {
            apiKey: getActiveApiKey?.() ?? activeCustomApiKey,
            getActiveApiKey,
            onApiKeyQuotaExhausted,
            model: activeModel,
            preferredTtsEngine: selectedTtsEngine,
          },
          onProgress: (prog) => {
            setProgressPercent(prog.percent);
            setStageName(prog.stageName);
            setProgressDetail(prog.detail);
            if (prog.currentSegmentIndex) setCurrentSegIndex(prog.currentSegmentIndex);
            if (prog.totalSegments) setTotalSegs(prog.totalSegments);
          },
        },
        videoTitle
      );

      setGeneratedResult(result);
      if (onAudioGenerated) {
        onAudioGenerated(result.url);
      }
      setIsGenerating(false);
      uiSounds.playSuccess();
    } catch (err: any) {
      console.error('Audio generation failed:', err);
      setIsGenerating(false);
      setErrorMessage(err?.message || 'حدث خطأ أثناء توليد المسار الصوتي.');
      uiSounds.playAlert();
    }
  };

  const togglePreviewPlayback = () => {
    if (!previewAudioRef.current || !generatedResult?.url) return;

    if (isPlayingPreview) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
    } else {
      previewAudioRef.current.play().then(() => setIsPlayingPreview(true)).catch(() => {});
    }
  };

  const handleDownloadWav = () => {
    if (!generatedResult) return;
    triggerBlobDownload(generatedResult.blob, generatedResult.fileName);
    uiSounds.playSuccess();
  };

  const formatFileSizeMB = (bytes?: number) => {
    if (!bytes) return '0 MB';
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const formatSecs = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <AnimatePresence>
      <div
        dir="rtl"
        className="fixed inset-0 z-[25000] flex items-center justify-center p-3 sm:p-4 bg-[#041518]/75 backdrop-blur-md"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2 }}
          className="bg-[#F2FAFB] dark:bg-[#092328] border-2 border-[#8EC1C9] dark:border-[#1E5B66] rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden relative"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between gap-3 bg-[#D2EBEF] dark:bg-[#0E3138] sticky top-0 z-20">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#2D2A7D] flex items-center justify-center text-white shadow-sm shrink-0">
                <Mic className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-base sm:text-lg text-[#062B31] dark:text-[#F0FAFB]">
                    مولد الدبلجة الصوتية بالذكاء الاصطناعي
                  </h2>
                  <span className="text-[#568992] dark:text-[#4F8994] hidden sm:inline">·</span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#2D2A7D] text-white hidden sm:inline">
                    Neural Audio
                  </span>
                </div>
                <p className="text-xs text-[#225159] dark:text-[#96CBD2]">
                  توليد مسار صوتي مدبلج ومتزامن مع الفيديو بدقة 44.1kHz وبصمات صوتية متعددة
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              disabled={isGenerating}
              className="btn-fx btn-magenta p-2 rounded-xl cursor-pointer disabled:opacity-40"
              title="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Modal Content Scrollable Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 custom-scrollbar bg-[#E5F4F6] dark:bg-[#051B20]">
            {/* Quick Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex flex-col gap-1">
                <span className="text-[11px] text-[#225159] dark:text-[#96CBD2] font-bold">المقاطع الجاهزة</span>
                <span className="font-extrabold text-sm font-mono tabular-nums text-[#0C822E] dark:text-[#4AD974]">
                  {validSegments.length} / {segments.length} مقطع
                </span>
              </div>

              <div className="p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex flex-col gap-1">
                <span className="text-[11px] text-[#225159] dark:text-[#96CBD2] font-bold">اللغة / اللهجة</span>
                <span className="font-bold text-sm truncate text-[#005CB9] dark:text-[#52C4FF]">
                  {targetLanguage && targetLanguage !== 'ar' ? (
                    (() => {
                      const info = getLanguageInfo(targetLanguage, customTargetLanguage);
                      return `${info.flag} ${info.nameAr}`;
                    })()
                  ) : (
                    targetDialect === 'egyptian' ? '🇪🇬 اللهجة المصرية' :
                    targetDialect === 'saudi' ? '🇸🇦 اللهجة السعودية' :
                    targetDialect === 'lebanese' ? '🇱🇧 اللهجة اللبنانية' :
                    targetDialect === 'syrian' ? '🇸🇾 اللهجة السورية' :
                    targetDialect === 'levantine' ? '🇸🇾 شامي سينمائي' :
                    targetDialect === 'gulf' ? '🇸🇦 خليجي أصيل' :
                    targetDialect === 'yemeni' ? '🇾🇪 اللهجة اليمنية' :
                    targetDialect === 'maghrebi' ? '🇲🇦 مغاربي مبسط' : '📚 العربية الفصحى'
                  )}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex flex-col gap-1">
                <span className="text-[11px] text-[#225159] dark:text-[#96CBD2] font-bold">تعدد الشخصيات</span>
                <span className="font-bold text-xs text-[#2D2A7D] dark:text-[#B9B6FF]">
                  👨 ذكر · 👩 أنثى · 🧒 طفل
                </span>
              </div>

              <div className="p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] flex flex-col gap-1">
                <span className="text-[11px] text-[#225159] dark:text-[#96CBD2] font-bold">جودة الصوت</span>
                <span className="font-extrabold text-sm font-mono tabular-nums text-[#C96E00] dark:text-[#FFB340]">
                  44.1kHz WAV
                </span>
              </div>
            </div>

            {/* Error Notice */}
            {errorMessage && (
              <div className="p-4 rounded-xl bg-[#FCE2EE] dark:bg-[#3A0C22] border border-[#C4005B] text-[#80003B] dark:text-[#FF9AC8] text-xs leading-relaxed flex items-start gap-2.5 animate-in fade-in">
                <AlertCircle className="w-5 h-5 text-[#C4005B] dark:text-[#FF5CA8] shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold block mb-0.5">فشل توليد المسار الصوتي:</strong>
                  <span>{errorMessage}</span>
                </div>
              </div>
            )}

            {/* Configuration Options Section */}
            {!isGenerating && !generatedResult && (
              <div className="space-y-4 bg-[#F2FAFB] dark:bg-[#092328] p-4 sm:p-5 rounded-2xl border border-[#9CC8CF] dark:border-[#1C5560]">
                <div className="flex items-center gap-2 text-xs font-bold text-[#062B31] dark:text-[#F0FAFB]">
                  <Sliders className="w-4 h-4 text-[#2D2A7D] dark:text-[#9E9BFF]" />
                  <span>خيارات الميكساج وتوليد الصوت</span>
                </div>

                {/* Option 1: Track Type Choice */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() => setIncludeOriginalAudio(true)}
                    className={`btn-fx p-3.5 rounded-xl border-2 text-right flex flex-col gap-1.5 cursor-pointer ${
                      includeOriginalAudio
                        ? 'bg-[#2D2A7D] border-[#2D2A7D] text-white shadow-md'
                        : 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#2D2A7D] dark:hover:border-[#6C68DB] text-[#062B31] dark:text-[#ECFAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-xs">
                        <Music className={`w-4 h-4 shrink-0 ${includeOriginalAudio ? 'text-[#FFB340]' : 'text-[#2D2A7D] dark:text-[#9E9BFF]'}`} />
                        <span>ميكساج ذكي مع خلفية الفيديو (موصى به)</span>
                      </div>
                      {includeOriginalAudio && <CheckCircle2 className="w-4 h-4 text-[#FFB340] shrink-0" />}
                    </div>
                    <p className={`text-[11px] leading-relaxed ${includeOriginalAudio ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>
                      يدمج الدبلجة فوق موسيقى ومؤثرات الفيديو الأصلي مع تخفيض تلقائي لخلفية الفيديو أثناء الحوار.
                    </p>
                  </button>

                  <button
                    onClick={() => setIncludeOriginalAudio(false)}
                    className={`btn-fx p-3.5 rounded-xl border-2 text-right flex flex-col gap-1.5 cursor-pointer ${
                      !includeOriginalAudio
                        ? 'bg-[#2D2A7D] border-[#2D2A7D] text-white shadow-md'
                        : 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#2D2A7D] dark:hover:border-[#6C68DB] text-[#062B31] dark:text-[#ECFAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-xs">
                        <Layers className={`w-4 h-4 shrink-0 ${!includeOriginalAudio ? 'text-[#FFB340]' : 'text-[#2D2A7D] dark:text-[#9E9BFF]'}`} />
                        <span>مسار حواري صافي للمونتاج (Vocal Only)</span>
                      </div>
                      {!includeOriginalAudio && <CheckCircle2 className="w-4 h-4 text-[#FFB340] shrink-0" />}
                    </div>
                    <p className={`text-[11px] leading-relaxed ${!includeOriginalAudio ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>
                      يولد مساراً صوتياً صافياً دون خلفية موسيقية، مثالي لبرامج المونتاج الاحترافية.
                    </p>
                  </button>
                </div>

                {/* Option: TTS Engine Provider Selector */}
                <div className="space-y-2 pt-2 border-t border-[#9CC8CF] dark:border-[#1C5560]">
                  <div className="flex items-center justify-between text-xs font-bold text-[#062B31] dark:text-[#F0FAFB]">
                    <span className="flex items-center gap-1.5">
                      <Radio className="w-3.5 h-3.5 text-[#C96E00] dark:text-[#FFB340]" />
                      محرك توليد الصوت (TTS Engine)
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] bg-[#0C822E] text-white font-bold">مجاني 100%</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedTtsEngine('auto')}
                      className={`btn-fx p-3 rounded-xl border-2 text-right cursor-pointer flex flex-col gap-1 ${
                        selectedTtsEngine === 'auto'
                          ? 'bg-[#0D4A52] border-[#0D4A52] text-white shadow-sm'
                          : 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0D4A52] dark:hover:border-[#009CE6] text-[#062B31] dark:text-[#ECFAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs">✨ تلقائي ذكي</span>
                        {selectedTtsEngine === 'auto' && <CheckCircle2 className="w-3.5 h-3.5 text-[#FFB340]" />}
                      </div>
                      <p className={`text-[10px] leading-relaxed ${selectedTtsEngine === 'auto' ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>
                        يجرب Gemini ويحول أوتوماتيكياً لـ Edge-TTS عند الحاجة.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedTtsEngine('edge-tts')}
                      className={`btn-fx p-3 rounded-xl border-2 text-right cursor-pointer flex flex-col gap-1 ${
                        selectedTtsEngine === 'edge-tts'
                          ? 'bg-[#0077B6] border-[#0077B6] text-white shadow-sm'
                          : 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0077B6] dark:hover:border-[#009CE6] text-[#062B31] dark:text-[#ECFAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs">🎙️ Edge Neural</span>
                        {selectedTtsEngine === 'edge-tts' && <CheckCircle2 className="w-3.5 h-3.5 text-[#FFB340]" />}
                      </div>
                      <p className={`text-[10px] leading-relaxed ${selectedTtsEngine === 'edge-tts' ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>
                        أصوات بشرية صافية متعددة اللغات وبلا حدود يومية.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedTtsEngine('gemini')}
                      className={`btn-fx p-3 rounded-xl border-2 text-right cursor-pointer flex flex-col gap-1 ${
                        selectedTtsEngine === 'gemini'
                          ? 'bg-[#0C822E] border-[#0C822E] text-white shadow-sm'
                          : 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0C822E] dark:hover:border-[#4AD974] text-[#062B31] dark:text-[#ECFAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs">⚡ Gemini Flash</span>
                        {selectedTtsEngine === 'gemini' && <CheckCircle2 className="w-3.5 h-3.5 text-[#FFB340]" />}
                      </div>
                      <p className={`text-[10px] leading-relaxed ${selectedTtsEngine === 'gemini' ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>
                        نطق ذكي متفاعل مع نبرات المشهد الدرامي.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Option 2: Default Voice Persona selector */}
                <div className="space-y-2 pt-2 border-t border-[#9CC8CF] dark:border-[#1C5560]">
                  <span className="text-[11px] font-bold text-[#062B31] dark:text-[#F0FAFB] block">
                    نبرة الصوت الافتراضية للذكر
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { id: 'Fenrir', label: 'Fenrir — عميق وقوي' },
                      { id: 'Puck', label: 'Puck — حواري مرن' },
                      { id: 'Charon', label: 'Charon — وقور وهادئ' },
                    ].map((v) => (
                      <button
                        key={v.id}
                        onClick={() => setSelectedVoice(v.id as any)}
                        className={`btn-fx p-2.5 rounded-xl text-xs font-bold text-center cursor-pointer ${
                          selectedVoice === v.id ? 'btn-indigo' : 'btn-surface'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Live Progress Bar Container */}
            {isGenerating && (
              <div className="p-6 rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border-2 border-[#2D2A7D] dark:border-[#6C68DB] space-y-4 animate-in fade-in shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#2D2A7D] dark:text-[#B9B6FF]">
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{stageName || 'جاري معالجة وتوليد الدبلجة الصوتية...'}</span>
                  </div>
                  <span className="font-mono tabular-nums text-base font-extrabold text-[#005CB9] dark:text-[#52C4FF]">
                    {progressPercent}%
                  </span>
                </div>

                <div className="w-full h-3 bg-[#CBE7EB] dark:bg-[#0E3138] rounded-full overflow-hidden border border-[#8EC1C9] dark:border-[#1E5B66]">
                  <div
                    className="h-full bg-gradient-to-r from-[#2D2A7D] via-[#0077B6] to-[#0C822E] rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(4, progressPercent)}%` }}
                  />
                </div>

                {totalSegs > 0 && (
                  <div className="flex items-center justify-between text-xs text-[#225159] dark:text-[#96CBD2] font-mono tabular-nums pt-1">
                    <span>
                      المقطع الحالي: {currentSegIndex} من أصل {totalSegs}
                    </span>
                    <span>مطابقة البصمة الصوتية</span>
                  </div>
                )}

                {progressDetail && (
                  <p className="text-xs text-[#062B31] dark:text-[#CBE7EB] text-center pt-2 border-t border-[#9CC8CF] dark:border-[#1C5560] font-medium">
                    {progressDetail}
                  </p>
                )}
              </div>
            )}

            {/* Generated Result Success Box & Audio Player */}
            {generatedResult && (
              <div className="p-6 rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border-2 border-[#0C822E] dark:border-[#15A840] space-y-5 shadow-md animate-in zoom-in-95">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#0C822E] flex items-center justify-center text-white shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-bold text-[#062B31] dark:text-white text-base">
                      اكتمل توليد المسار الصوتي للدبلجة بنجاح
                    </h3>
                    <p className="text-xs text-[#225159] dark:text-[#96CBD2] mt-0.5">
                      تم تجهيز ملف الصوت مع مطابقة التوقيت ونطق الشخصيات
                    </p>
                  </div>
                </div>

                {/* Audio Details */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-[#DFF1F4] dark:bg-[#0E3138] p-3.5 rounded-xl border border-[#8EC1C9] dark:border-[#1E5B66] font-mono tabular-nums">
                  <div>
                    <span className="text-[#225159] dark:text-[#96CBD2] block text-[10px]">اسم الملف</span>
                    <span className="text-[#0C822E] dark:text-[#4AD974] font-bold truncate block">{generatedResult.fileName}</span>
                  </div>
                  <div>
                    <span className="text-[#225159] dark:text-[#96CBD2] block text-[10px]">حجم الصوت</span>
                    <span className="text-[#062B31] dark:text-white font-bold">{formatFileSizeMB(generatedResult.fileSizeBytes)}</span>
                  </div>
                  <div>
                    <span className="text-[#225159] dark:text-[#96CBD2] block text-[10px]">المدة الإجمالية</span>
                    <span className="text-[#C96E00] dark:text-[#FFB340] font-bold">{formatSecs(generatedResult.duration)}</span>
                  </div>
                </div>

                {/* Built-in Audio Player */}
                <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#071D22] border border-[#8EC1C9] dark:border-[#1E5B66] space-y-3">
                  <span className="text-xs font-bold text-[#062B31] dark:text-[#F0FAFB] flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-[#0C822E] dark:text-[#4AD974]" />
                    <span>معاينة الصوت المولد</span>
                  </span>

                  <audio
                    ref={previewAudioRef}
                    src={generatedResult.url}
                    onEnded={() => setIsPlayingPreview(false)}
                    controls
                    className="w-full h-10 accent-[#0C822E]"
                  />
                </div>

                {/* Download and Sync Buttons */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    onClick={handleDownloadWav}
                    className="btn-fx btn-emerald flex-1 py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>تحميل ملف الصوت (WAV)</span>
                  </button>

                  <button
                    onClick={() => {
                      setGeneratedResult(null);
                      handleStartAudioGeneration();
                    }}
                    className="btn-fx btn-orange py-3 px-4 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>إعادة التوليد</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Footer Action Bar */}
          <div className="p-4 border-t border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[#225159] dark:text-[#96CBD2] font-semibold">
              <Sparkles className="w-4 h-4 text-[#2D2A7D] dark:text-[#9E9BFF] shrink-0" />
              <span>توليد صوتي متزامن متعدد اللغات والشخصيات.</span>
            </div>

            <div className="flex items-center gap-2">
              {!generatedResult && (
                <button
                  onClick={handleStartAudioGeneration}
                  disabled={isGenerating || validSegments.length === 0}
                  className="btn-fx btn-indigo py-2.5 px-5 rounded-xl font-bold text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>بدء توليد الدبلجة الصوتية</span>
                </button>
              )}

              <button
                onClick={onClose}
                disabled={isGenerating}
                className="btn-fx btn-surface py-2.5 px-4 rounded-xl font-bold cursor-pointer disabled:opacity-40"
              >
                إغلاق
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
