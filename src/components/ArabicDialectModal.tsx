import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArabicDialect, POPUP_ARABIC_DIALECTS } from '../types';
import { X, Check, Languages, Play } from 'lucide-react';
import { uiSounds } from '../utils/soundEffects';

interface ArabicDialectModalProps {
  isOpen: boolean;
  currentDialect: ArabicDialect;
  pendingActionLabel?: string | null;
  onConfirm: (dialect: ArabicDialect) => void;
  onClose: () => void;
}

export const ArabicDialectModal: React.FC<ArabicDialectModalProps> = ({
  isOpen,
  currentDialect = 'msa',
  pendingActionLabel,
  onConfirm,
  onClose,
}) => {
  const normalizePopupDialect = (d: ArabicDialect): ArabicDialect => {
    if (d === 'gulf') return 'saudi';
    if (d === 'levantine') return 'syrian';
    const isInPopup = POPUP_ARABIC_DIALECTS.some((item) => item.id === d);
    return isInPopup ? d : 'msa';
  };

  const [selectedDialect, setSelectedDialect] = useState<ArabicDialect>(() =>
    normalizePopupDialect(currentDialect)
  );

  useEffect(() => {
    if (isOpen) {
      setSelectedDialect(normalizePopupDialect(currentDialect));
    }
  }, [isOpen, currentDialect]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const activeInfo =
    POPUP_ARABIC_DIALECTS.find((d) => d.id === selectedDialect) || POPUP_ARABIC_DIALECTS[0];

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[25000] flex items-center justify-center p-3 sm:p-4 bg-[#031417]/80 backdrop-blur-md"
          dir="rtl"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#1E5C68] rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0D4A52] text-white flex items-center justify-center shadow-sm shrink-0">
                  <Languages className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-extrabold text-base sm:text-lg text-[#062B31] dark:text-white leading-tight">
                    اختر اللهجة العربية للترجمة
                  </h2>
                  <p className="text-xs text-[#225159] dark:text-[#96CBD2] mt-0.5">
                    {pendingActionLabel
                      ? `حدد اللهجة المفضلة قبل ${pendingActionLabel} إلى اللغة العربية`
                      : 'الهدف من الترجمة هو اللغة العربية — اختر اللهجة المناسبة للترجمة والدبلجة'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl cursor-pointer shrink-0 btn-fx btn-magenta"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 6 Arabic Dialects Grid */}
            <div className="p-5 overflow-y-auto space-y-4 custom-scrollbar">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {POPUP_ARABIC_DIALECTS.map((dialect) => {
                  const isSelected = selectedDialect === dialect.id;
                  return (
                    <button
                      key={dialect.id}
                      type="button"
                      onClick={() => {
                        setSelectedDialect(dialect.id);
                        uiSounds.playAction();
                      }}
                      onDoubleClick={() => {
                        setSelectedDialect(dialect.id);
                        uiSounds.playSuccess();
                        onConfirm(dialect.id);
                      }}
                      className={`group relative p-4 rounded-xl border text-right transition-all duration-150 flex flex-col gap-2 cursor-pointer hover:-translate-y-0.5 ${
                        isSelected
                          ? 'bg-[#0D4A52] dark:bg-[#105C66] border-[#009CE6] text-white shadow-md shadow-[#0D4A52]/25 ring-2 ring-[#009CE6]/50'
                          : 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0086C9] dark:hover:border-[#38C6F4] hover:bg-[#D2EBEF] dark:hover:bg-[#133E47]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-2xl leading-none shrink-0">{dialect.flag}</span>
                          <div className="min-w-0">
                            <div className={`font-extrabold text-sm truncate flex items-center gap-1.5 ${isSelected ? 'text-white' : 'text-[#062B31] dark:text-white'}`}>
                              <span className="truncate">{dialect.name}</span>
                              {dialect.id === 'msa' && (
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                    isSelected
                                      ? 'bg-white/20 text-white'
                                      : 'bg-[#0D4A52]/15 text-[#0D4A52] dark:bg-[#195E6A] dark:text-[#CBEFF5]'
                                  }`}
                                >
                                  الافتراضية
                                </span>
                              )}
                            </div>
                            <div className={`text-[11px] truncate ${isSelected ? 'text-[#BCEFF5]' : 'text-[#26565E] dark:text-[#96CBD2]'}`}>
                              {dialect.englishName}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all ${
                            isSelected
                              ? 'bg-[#EB8900] text-white shadow-xs'
                              : 'border border-[#7DB6C0] dark:border-[#246673] bg-white dark:bg-[#092328] text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      </div>

                      <p className={`text-xs leading-relaxed ${isSelected ? 'text-[#E3F8FB]' : 'text-[#225159] dark:text-[#AEDAE0]'}`}>
                        {dialect.description}
                      </p>

                      {dialect.samplePhrase && (
                        <div
                          className={`text-xs px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                            isSelected
                              ? 'bg-white/15 border-white/25 text-white'
                              : 'bg-white/80 dark:bg-[#061D22] border-[#9CC8CF] dark:border-[#1C5560] text-[#0D4A52] dark:text-[#86E0EE]'
                          }`}
                        >
                          «{dialect.samplePhrase}»
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Active Selection Summary */}
              <div className="px-4 py-3 rounded-xl bg-[#D2EBEF] dark:bg-[#0E3138] border border-[#8EC1C9] dark:border-[#1E5B66] flex items-center justify-between gap-3 text-xs">
                <span className="text-[#1B4A52] dark:text-[#AEDAE0] font-semibold">
                  الاختيار الحالي:{' '}
                  <strong className="text-[#0D4A52] dark:text-[#38C6F4]">
                    {activeInfo.flag} {activeInfo.name}
                  </strong>
                </span>
                <span className="text-[11px] text-[#26565E] dark:text-[#96CBD2] hidden sm:inline">
                  تُطبق على الترجمة النصية والدبلجة الصوتية
                </span>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-4 border-t border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer btn-fx btn-surface"
              >
                إلغاء
              </button>

              <button
                type="button"
                onClick={() => {
                  uiSounds.playSuccess();
                  onConfirm(selectedDialect);
                }}
                className="flex-1 sm:flex-initial px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer btn-fx btn-emerald"
              >
                {pendingActionLabel ? (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>تأكيد ({activeInfo.name}) والبدء بالترجمة</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>تأكيد اختيار {activeInfo.name}</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
