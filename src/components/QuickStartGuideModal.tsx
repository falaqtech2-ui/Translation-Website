import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload,
  Languages,
  Play,
  X,
  Compass,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
import { uiSounds } from '../utils/soundEffects';

export const QUICK_START_SEEN_STORAGE_KEY = 'translatar_quick_start_seen_v1';

interface QuickStartGuideModalProps {
  isOpen: boolean;
  onDismiss: (dontShowAgain: boolean) => void;
  onUploadVideoDirect?: (file: File) => void;
  onOpenDialectPicker?: () => void;
}

const GUIDE_STEPS = [
  {
    number: '01',
    title: 'رفع الفيديو',
    summary: 'اختر ملف الفيديو من جهازك أو اسحبه وأفلته داخل نافذة المشغّل.',
    detail: 'يدعم MP4 و MOV و MKV و WEBM و AVI دون الحاجة لتسجيل حساب.',
    icon: Upload,
    accentBg: 'bg-[#0077B6]',
    accentText: 'text-[#005CB9] dark:text-[#38C6F4]',
    borderHover: 'hover:border-[#0086C9] dark:hover:border-[#38C6F4]',
  },
  {
    number: '02',
    title: 'اختيار اللهجة واللغة',
    summary: 'حدّد اللغة الهدف واللهجة العربية التي تناسب محتوى الفيديو.',
    detail: 'الفصحى، المصرية، السعودية، السورية، اللبنانية، اليمنية أو المغاربية.',
    icon: Languages,
    accentBg: 'bg-[#0D4A52]',
    accentText: 'text-[#0D4A52] dark:text-[#5CD6E6]',
    borderHover: 'hover:border-[#0D4A52] dark:hover:border-[#5CD6E6]',
  },
  {
    number: '03',
    title: 'بدء الترجمة والمشاهدة',
    summary: 'تبدأ الترجمة المتزامنة تلقائياً مع عرض النصوص فوق الفيديو مباشرة.',
    detail: 'عدّل أي جملة، فعّل الدبلجة الصوتية، أو صدّر ملف SRT و MP4 بضغطة زر.',
    icon: Play,
    accentBg: 'bg-[#0C822E]',
    accentText: 'text-[#0C822E] dark:text-[#56D364]',
    borderHover: 'hover:border-[#0C822E] dark:hover:border-[#56D364]',
  },
] as const;

export const QuickStartGuideModal: React.FC<QuickStartGuideModalProps> = ({
  isOpen,
  onDismiss,
  onUploadVideoDirect,
  onOpenDialectPicker,
}) => {
  const [dontShowAgain, setDontShowAgain] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        uiSounds.playAction();
        onDismiss(dontShowAgain);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, dontShowAgain, onDismiss]);

  const handleClose = () => {
    uiSounds.playAction();
    onDismiss(dontShowAgain);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    uiSounds.playSuccess();
    onDismiss(dontShowAgain);
    if (onUploadVideoDirect) {
      onUploadVideoDirect(file);
    }
    e.target.value = '';
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[26000] flex items-center justify-center p-3 sm:p-5 bg-[#031417]/80 backdrop-blur-md"
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-start-guide-title"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#1E5C68] rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0D4A52] via-[#005CB9] to-[#009CE6] text-white flex items-center justify-center shadow-sm shrink-0">
                  <Compass className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="quick-start-guide-title"
                    className="font-extrabold text-base sm:text-lg text-[#062B31] dark:text-white leading-tight"
                  >
                    دليل البدء السريع — TranslatAR Studio
                  </h2>
                  <p className="text-xs text-[#225159] dark:text-[#96CBD2] mt-0.5">
                    ثلاث خطوات بسيطة لترجمة فيديوهاتك بدقة واحترافية خلال دقائق
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="p-2 rounded-xl cursor-pointer shrink-0 btn-fx btn-magenta"
                title="إغلاق الدليل"
                aria-label="إغلاق دليل البدء السريع"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body: 3 Clear Steps */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {GUIDE_STEPS.map((step, idx) => {
                  const Icon = step.icon;
                  return (
                    <div
                      key={step.number}
                      className={`relative rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#9CC8CF] dark:border-[#1E5B66] p-4 flex flex-col gap-3 transition-colors ${step.borderHover}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`w-10 h-10 rounded-xl ${step.accentBg} text-white flex items-center justify-center shadow-sm shrink-0`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span
                          className={`font-mono tabular-nums text-xs font-extrabold ${step.accentText}`}
                        >
                          الخطوة {step.number}
                        </span>
                      </div>

                      <div className="space-y-1.5 flex-1">
                        <h3 className="text-sm sm:text-[15px] font-extrabold text-[#062B31] dark:text-white leading-snug">
                          {step.number}. {step.title}
                        </h3>
                        <p className="text-xs text-[#1B4A52] dark:text-[#CFEFF4] leading-relaxed">
                          {step.summary}
                        </p>
                      </div>

                      <p className="text-[11px] text-[#2E626B] dark:text-[#8DC4CC] pt-2.5 border-t border-[#9CC8CF]/65 dark:border-[#1B535E] leading-relaxed">
                        {step.detail}
                      </p>

                      {/* Subtle step connector arrow on desktop */}
                      {idx < GUIDE_STEPS.length - 1 && (
                        <div
                          aria-hidden="true"
                          className="hidden md:flex items-center justify-center w-6 h-6 rounded-full bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#1E5B66] text-[#0077B6] dark:text-[#38C6F4] absolute top-1/2 -left-4 -translate-y-1/2 z-10 shadow-xs"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Practical Reassurance Strip */}
              <div className="rounded-xl bg-[#DFF1F4] dark:bg-[#0A2930] border border-[#9CC8CF] dark:border-[#1C5560] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div className="flex items-center gap-2 text-[#062B31] dark:text-[#DEF5F8]">
                  <CheckCircle2 className="w-4 h-4 text-[#0C822E] dark:text-[#56D364] shrink-0" />
                  <span className="font-semibold leading-relaxed">
                    تُحفظ ترجماتك تلقائياً في متصفحك، ويمكنك الرجوع إلى هذا الدليل في أي وقت من الشريط العلوي.
                  </span>
                </div>
                {onOpenDialectPicker && (
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      onDismiss(dontShowAgain);
                      onOpenDialectPicker();
                    }}
                    className="text-[11px] font-extrabold text-[#005CB9] dark:text-[#38C6F4] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    استعراض اللهجات واللغات
                  </button>
                )}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-5 sm:px-6 py-4 border-t border-[#9CC8CF] dark:border-[#1C5560] bg-[#E5F4F7] dark:bg-[#0D3037] flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#1B4A52] dark:text-[#AEDAE0] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={(e) => setDontShowAgain(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#0D4A52] cursor-pointer"
                />
                <span>عدم إظهار الدليل تلقائياً في المرة القادمة</span>
              </label>

              <div className="flex flex-wrap items-center gap-2 mr-auto">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-surface"
                >
                  ابدأ الاستكشاف
                </button>

                {onUploadVideoDirect && (
                  <label className="px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-emerald">
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>رفع فيديو والبدء فوراً</span>
                    <input
                      type="file"
                      accept="video/*,audio/*,.mp4,.mkv,.mov,.avi,.webm,.mp3,.m4a,.wav,.ogg,.aac,.flac,.opus"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
