import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { ApiKeyItem } from '../types';
import { cleanApiKey, isStandaloneBloggerMode, validateGeminiKeyClient } from '../utils/clientGeminiEngine';

export type VisitorKeyModalReason = 'upload' | 'trial_completed' | 'quota_exceeded' | 'manual';

interface VisitorApiKeyModalProps {
  isOpen: boolean;
  reason: VisitorKeyModalReason;
  videoTitle?: string;
  resumeFromLabel?: string;
  hasExistingCustomKey: boolean;
  existingKeysCount: number;
  activeKeyMasked?: string;
  savedKeys: ApiKeyItem[];
  activeKeyId: string;
  pendingActionLabel?: string | null;
  onActivateKey: (cleanedKey: string, label?: string) => void;
  onSelectSavedKey: (keyId: string) => void;
  onDeleteSavedKey: (keyId: string) => void;
  onClearAllVisitorKeys: () => void;
  onClose: () => void;
}

const maskApiKeyValue = (rawKey: string): string => {
  const clean = (rawKey || '').trim();
  if (clean.length <= 10) return '••••••••';
  return `${clean.slice(0, 6)}••••••••${clean.slice(-4)}`;
};

export const VisitorApiKeyModal: React.FC<VisitorApiKeyModalProps> = ({
  isOpen,
  reason,
  videoTitle,
  resumeFromLabel,
  hasExistingCustomKey,
  existingKeysCount,
  activeKeyMasked,
  savedKeys,
  activeKeyId,
  pendingActionLabel,
  onActivateKey,
  onSelectSavedKey,
  onDeleteSavedKey,
  onClearAllVisitorKeys,
  onClose,
}) => {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [keyLabelInput, setKeyLabelInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [clipboardFeedback, setClipboardFeedback] = useState<string | null>(null);
  const [confirmClearLocal, setConfirmClearLocal] = useState(false);
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>({});
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [validation, setValidation] = useState<{
    testing: boolean;
    success?: boolean;
    isQuotaLimited?: boolean;
    cleanedKey?: string;
    message?: string;
  }>({ testing: false });

  useEffect(() => {
    if (!isOpen) return;
    setApiKeyInput('');
    setShowSecret(false);
    setClipboardFeedback(null);
    setConfirmClearLocal(false);
    setRevealedKeyIds({});
    setCopiedKeyId(null);
    setValidation({ testing: false });
    if (reason === 'quota_exceeded') {
      setKeyLabelInput(`مفتاح احتياطي ${existingKeysCount + 1}`);
    } else if (existingKeysCount === 0) {
      setKeyLabelInput('مفتاحي الشخصي المجاني');
    } else {
      setKeyLabelInput(`مفتاح شخصي ${existingKeysCount + 1}`);
    }
  }, [isOpen, reason, existingKeysCount]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const cleanLocalKeyInput = (raw: string): string => {
    return cleanApiKey(raw).replace(/['"`\s]/g, '');
  };

  const findDuplicateSavedKey = (rawKey: string): ApiKeyItem | undefined => {
    const target = cleanLocalKeyInput(rawKey);
    if (!target) return undefined;
    return savedKeys.find((item) => cleanLocalKeyInput(item.key) === target);
  };

  const duplicateSavedKey = findDuplicateSavedKey(apiKeyInput);
  const duplicateKeyMessage = duplicateSavedKey
    ? `هذا المفتاح تم تخزينه مسبقاً${duplicateSavedKey.name ? ` (${duplicateSavedKey.name})` : ''}، ولا يمكن تكرار تخزينه. يرجى إدخال مفتاح جديد أو اختياره من قائمة المفاتيح المحفوظة أعلاه.`
    : null;

  const handlePasteClipboard = async () => {
    setClipboardFeedback(null);
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        setClipboardFeedback('المتصفح لا يدعم القراءة التلقائية للحافظة — اضغط داخل الحقل ثم اختر «لصق» (Ctrl+V).');
        return;
      }
      const text = await navigator.clipboard.readText();
      const cleaned = cleanLocalKeyInput(text || '');
      if (!cleaned) {
        setClipboardFeedback('الحافظة فارغة حالياً — انسخ المفتاح أولاً من Google AI Studio.');
        return;
      }
      setApiKeyInput(cleaned);
      setValidation({ testing: false });
    } catch {
      setClipboardFeedback('يرجى السماح بقراءة الحافظة أو اللصق مباشرة داخل الحقل (Ctrl+V / اضغط مطولاً ← لصق).');
    }
  };

  const handleVerifyAndActivate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = cleanLocalKeyInput(apiKeyInput);
    if (!cleaned) {
      setValidation({
        testing: false,
        success: false,
        message: 'يرجى لصق مفتاح Google Gemini API أولاً في الخانة المخصصة.',
      });
      return;
    }

    const existingDuplicate = findDuplicateSavedKey(cleaned);
    if (existingDuplicate) {
      setValidation({
        testing: false,
        success: false,
        message: `هذا المفتاح تم تخزينه مسبقاً${existingDuplicate.name ? ` (${existingDuplicate.name})` : ''}، ولا يمكن تكرار تخزينه. يرجى إدخال مفتاح جديد أو اختياره من القائمة أعلاه.`,
      });
      return;
    }

    setValidation({ testing: true });
    try {
      let data: any;
      if (isStandaloneBloggerMode()) {
        data = await validateGeminiKeyClient(cleaned);
      } else {
        const res = await fetch('/api/validate-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: cleaned }),
        });
        data = await res.json().catch(() => null);
        if (!data || typeof data.success !== 'boolean') {
          data = await validateGeminiKeyClient(cleaned);
        }
      }
      const normalized = cleanLocalKeyInput(data.cleanedKey || cleaned);
      if (normalized !== apiKeyInput) {
        setApiKeyInput(normalized);
      }

      const normalizedDuplicate = findDuplicateSavedKey(normalized);
      if (normalizedDuplicate) {
        setValidation({
          testing: false,
          success: false,
          message: `هذا المفتاح تم تخزينه مسبقاً${normalizedDuplicate.name ? ` (${normalizedDuplicate.name})` : ''}، ولا يمكن تكرار تخزينه. يرجى إدخال مفتاح جديد أو اختياره من القائمة أعلاه.`,
        });
        return;
      }

      if (data.success && !data.isQuotaLimited) {
        const labelToSave = keyLabelInput.trim() || undefined;
        setApiKeyInput('');
        setShowSecret(false);
        setValidation({
          testing: false,
          success: true,
          cleanedKey: normalized,
          message: data.message || 'تم التحقق من المفتاح بنجاح! جاري التشغيل...',
        });
        window.setTimeout(() => {
          onActivateKey(normalized, labelToSave);
        }, 420);
        return;
      }

      setValidation({
        testing: false,
        success: Boolean(data.success),
        isQuotaLimited: Boolean(data.isQuotaLimited),
        cleanedKey: normalized,
        message: data.message || 'تعذر التحقق من صلاحية هذا المفتاح.',
      });
    } catch {
      setValidation({
        testing: false,
        success: false,
        message: 'تعذر الاتصال بالخادم للتحقق من المفتاح. تأكد من اتصالك بالإنترنت وأعد المحاولة.',
      });
    }
  };

  const headerConfig = (() => {
    if (reason === 'trial_completed') {
      return {
        badge: 'انتهت المعاينة المجانية (30 ثانية)',
        badgeClass: 'bg-[#005CB9] text-white',
        title: 'أعجبتك النتيجة؟ أكمل ترجمة الفيديو بالكامل مجاناً',
        subtitle: resumeFromLabel
          ? `تمت ترجمة أول 30 ثانية بنجاح! أضف مفتاح Google Gemini المجاني خلال ثوانٍ لاستكمال الترجمة تلقائياً من الدقيقة ${resumeFromLabel} وحتى النهاية.`
          : 'أضف مفتاح Google Gemini المجاني خلال ثوانٍ لمتابعة ترجمة بقية الفيديو تلقائياً.',
      };
    }
    if (reason === 'quota_exceeded') {
      return {
        badge: 'استكمال سريع دون فقدان التقدم',
        badgeClass: 'bg-[#C96E00] text-white',
        title: 'وصل المفتاح الحالي إلى الحد المؤقت (429)',
        subtitle: resumeFromLabel
          ? `تم حفظ المقاطع المترجمة بأمان. أضف مفتاحاً احتياطياً مجانياً (أو مفتاحاً جديداً) وسنستأنف مباشرة من ${resumeFromLabel}.`
          : 'أضف مفتاحاً احتياطياً مجانياً للاستكمال الفوري من آخر نقطة توقفت عندها.',
      };
    }
    if (reason === 'manual') {
      return {
        badge: 'مفاتيحك الشخصية في متصفحك',
        badgeClass: 'bg-[#0D4A52] text-white',
        title: 'إعداد وتحديث مفاتيح Google Gemini API',
        subtitle:
          'أدر مفاتيحك المحفوظة أو اربط مفتاحاً مجانياً جديداً من Google AI Studio للحصول على سرعة قصوى وحصة استخدام خاصة بك وحدك.',
      };
    }
    return {
      badge: 'خطوة واحدة مجانية لمرة واحدة (30 ثانية)',
      badgeClass: 'bg-[#0C822E] text-white',
      title: 'أضف مفتاح Gemini المجاني لبدء ترجمة الفيديو',
      subtitle:
        'الحصول على المفتاح مجاني تماماً ولا يتطلب بطاقة بنكية. بمجرد لصق المفتاح هنا سيحفظه متصفحك تلقائياً وستبدأ الترجمة فوراً.',
    };
  })();

  return createPortal(
    <div
      dir="rtl"
      className="fixed inset-0 z-[21000] bg-[#031417]/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="visitor-api-key-title"
    >
      <div className="w-full max-w-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#1E5C68] rounded-3xl shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Top Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-l from-[#0D4A52] via-[#005CB9] to-[#0077B6] text-white flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-sm mt-0.5">
              <Key className="w-5 h-5 text-white" />
            </div>
            <div className="space-y-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold ${headerConfig.badgeClass} shadow-xs`}
              >
                <Sparkles className="w-3 h-3" />
                <span>{headerConfig.badge}</span>
              </span>
              <h2 id="visitor-api-key-title" className="text-base sm:text-lg font-extrabold leading-snug text-white">
                {headerConfig.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Welcoming Explanation + Queued Video Context */}
          <div className="space-y-2.5">
            <p className="text-xs sm:text-sm text-[#0B3B42] dark:text-[#D5F2F6] leading-relaxed font-medium">
              {headerConfig.subtitle}
            </p>

            {(videoTitle || pendingActionLabel) && (
              <div className="p-3 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Zap className="w-4 h-4 text-[#005CB9] dark:text-[#38C6F4] shrink-0" />
                  <span className="font-bold text-[#062B31] dark:text-white truncate">
                    {videoTitle ? `الفيديو جاهز في الاستوديو: ${videoTitle}` : pendingActionLabel}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-[#0C822E] dark:text-[#56D364] shrink-0">
                  سيبدأ التشغيل تلقائياً بعد التفعيل
                </span>
              </div>
            )}
          </div>

          {/* 3-Point Trust & Privacy Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-bold">
            <div className="p-2.5 rounded-xl bg-[#E7F7EC] dark:bg-[#0A2E1A]/80 border border-[#0E9435]/30 text-[#074A1C] dark:text-[#8EEAA5] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>مجاني 100% من جوجل بلا بطاقة</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#E5F2FB] dark:bg-[#0B283C]/80 border border-[#0077B6]/30 text-[#053D5C] dark:text-[#8AD5FF] flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>يُحفظ في متصفحك فقط ولا يُشارك</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#FFF4E0] dark:bg-[#2F1E06]/80 border border-[#EB8900]/30 text-[#734000] dark:text-[#FFD080] flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>خطوة لمرة واحدة لكل الزيارات</span>
            </div>
          </div>

          {/* Saved API Keys List (Displayed immediately when saved keys exist) */}
          {savedKeys.length > 0 && (
            <div className="p-4 rounded-2xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#8EC1C9] dark:border-[#1E5C68] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#0D4A52] text-white flex items-center justify-center shrink-0">
                    <Key className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white">
                      مفاتيح API المحفوظة على هذا الجهاز ({savedKeys.length})
                    </h3>
                    <p className="text-[11px] text-[#24555D] dark:text-[#96CBD2]">
                      {savedKeys.length > 1
                        ? 'التنقل التلقائي مُفعّل: عند انتهاء حصة مفتاح ينتقل التطبيق تلقائياً للمفتاح التالي بالترتيب حتى آخر مفتاح.'
                        : 'يمكنك إضافة أكثر من مفتاح لينتقل التطبيق تلقائياً إلى المفتاح التالي عند انتهاء الحصة.'}
                    </p>
                  </div>
                </div>

                {confirmClearLocal ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClearAllVisitorKeys();
                        setConfirmClearLocal(false);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer btn-fx btn-magenta"
                    >
                      تأكيد مسح الكل
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearLocal(false)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer btn-fx btn-surface"
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearLocal(true)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-magenta shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>مسح الكل</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {savedKeys.map((keyItem, keyIdx) => {
                  const isActive = activeKeyId === keyItem.id;
                  const isRevealed = Boolean(revealedKeyIds[keyItem.id]);
                  const isCopied = copiedKeyId === keyItem.id;
                  return (
                    <div
                      key={keyItem.id}
                      className={`p-3 rounded-xl border transition-colors flex flex-wrap items-center justify-between gap-2.5 ${
                        isActive
                          ? 'bg-white dark:bg-[#062026] border-[#0C822E] dark:border-[#37B85B] shadow-xs'
                          : 'bg-[#F2FAFB] dark:bg-[#071D22] border-[#9CC8CF] dark:border-[#1B535E]'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-mono text-[11px] font-extrabold text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                            #{keyIdx + 1}
                          </span>
                          <span className="font-extrabold text-[#062B31] dark:text-white truncate">
                            {keyItem.name || 'مفتاح Google Gemini'}
                          </span>
                          {isActive && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0C822E] dark:text-[#56D364]">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>مُفعّل حالياً</span>
                            </span>
                          )}
                        </div>
                        <div
                          dir="ltr"
                          className="text-left font-mono text-[11px] sm:text-xs text-[#1B4A52] dark:text-[#A9DCE3] break-all select-all"
                        >
                          {isRevealed ? keyItem.key : maskApiKeyValue(keyItem.key)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedKeyIds((prev) => ({
                              ...prev,
                              [keyItem.id]: !prev[keyItem.id],
                            }))
                          }
                          title={isRevealed ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                          className="p-1.5 rounded-lg cursor-pointer btn-fx btn-surface"
                        >
                          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(keyItem.key);
                              setCopiedKeyId(keyItem.id);
                              window.setTimeout(() => {
                                setCopiedKeyId((prev) => (prev === keyItem.id ? null : prev));
                              }, 1800);
                            } catch {
                              // ignore clipboard error
                            }
                          }}
                          title="نسخ المفتاح"
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-surface"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#0C822E] dark:text-[#56D364]" />
                              <span>تم النسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>نسخ</span>
                            </>
                          )}
                        </button>

                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => onSelectSavedKey(keyItem.id)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 cursor-pointer btn-fx btn-emerald"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>تفعيل</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onDeleteSavedKey(keyItem.id)}
                          title="حذف هذا المفتاح"
                          className="p-1.5 rounded-lg cursor-pointer btn-fx btn-magenta"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 1: Get Free Key + Step-by-Step Instructions */}
          <div className="p-4 rounded-2xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#005CB9] text-white text-xs font-extrabold flex items-center justify-center">
                  1
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white">
                  أنشئ مفتاحك المجاني من حسابك في Google Gemini
                </span>
              </div>
              <span className="text-[11px] font-bold text-[#225159] dark:text-[#96CBD2] hidden sm:inline">
                يستغرق أقل من 30 ثانية
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-w-[210px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 btn-fx btn-cobalt"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                <span>افتح حسابي في Google AI Studio لإنشاء مفتاح</span>
              </a>

              <button
                type="button"
                onClick={() => setShowGuide((prev) => !prev)}
                className="py-2.5 px-3.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer btn-fx btn-sky"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>تعليمات الحصول على المفتاح</span>
                {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Collapsible Inline Step-by-Step Guide */}
            {showGuide && (
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] space-y-2.5 text-xs animate-in fade-in slide-in-from-top-1 duration-200">
                <div className="font-extrabold text-[#062B31] dark:text-white">
                  دليل سريع بالخطوات (4 نقرات فقط):
                </div>
                <ol className="space-y-2 text-[#1F4F57] dark:text-[#CBEFF4] list-decimal list-inside leading-relaxed">
                  <li>
                    اضغط على زر <strong className="text-[#005CB9] dark:text-[#52C4FF]">«افتح حسابي في Google AI Studio»</strong> أعلاه (سيفتح في تبويب جديد دون أن تفقد الفيديو المرفوع هنا).
                  </li>
                  <li>
                    سجّل الدخول بحسابك العادي في جوجل (Gmail)، ثم وافق على شروط الاستخدام إذا كانت هذه أول مرة.
                  </li>
                  <li>
                    اضغط زر <strong dir="ltr" className="font-mono text-[#0C822E] dark:text-[#56D364]">Create API key</strong> ثم اختر أي مشروع واضغط <strong dir="ltr" className="font-mono">Create API key in new project</strong>.
                  </li>
                  <li>
                    انسخ مفتاح API الناتج بالكامل، ثم عُد إلى هذه النافذة واضغط <strong className="text-[#0C822E] dark:text-[#56D364]">«لصق من الحافظة»</strong> بالأسفل (يدعم جميع صيغ مفاتيح Gemini القديمة والجديدة).
                  </li>
                </ol>
              </div>
            )}
          </div>

          {/* STEP 2 & 3: Paste Key + Instant Verification + Auto-Resume */}
          <form
            onSubmit={handleVerifyAndActivate}
            className="p-4 rounded-2xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#0C822E] text-white text-xs font-extrabold flex items-center justify-center">
                  2
                </span>
                <label
                  htmlFor="visitor-gemini-key-input"
                  className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white"
                >
                  الصق مفتاح Gemini API هنا ثم اضغط تفعيل
                </label>
              </div>

              <button
                type="button"
                onClick={handlePasteClipboard}
                className="px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer btn-fx btn-orange"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>لصق من الحافظة</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  id="visitor-gemini-key-input"
                  name="visitor-gemini-api-key"
                  type={showSecret ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  spellCheck={false}
                  value={apiKeyInput}
                  onChange={(e) => {
                    setApiKeyInput(e.target.value);
                    if (validation.message) setValidation({ testing: false });
                  }}
                  placeholder="الصق مفتاح Gemini API هنا..."
                  className="w-full pl-16 pr-3.5 py-2.5 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs sm:text-sm font-mono text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/50"
                />
                <div className="absolute left-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {apiKeyInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setApiKeyInput('');
                        setValidation({ testing: false });
                      }}
                      title="مسح الحقل"
                      className="p-1 rounded-lg text-[#5A8B94] hover:text-[#C4005B] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowSecret((prev) => !prev)}
                    title={showSecret ? 'إخفاء الرمز' : 'إظهار الرمز'}
                    className="p-1 rounded-lg text-[#5A8B94] hover:text-[#005CB9] dark:hover:text-[#52C4FF] cursor-pointer"
                  >
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={keyLabelInput}
                onChange={(e) => setKeyLabelInput(e.target.value)}
                placeholder="تسمية اختيارية"
                className="sm:w-44 px-3 py-2.5 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/50"
              />
            </div>

            {clipboardFeedback && (
              <div className="p-2.5 rounded-xl bg-[#FFF3DC] dark:bg-[#2F1E06] border border-[#EB8900]/50 text-[#7D4500] dark:text-[#FFD080] text-[11px] font-semibold">
                {clipboardFeedback}
              </div>
            )}

            {duplicateKeyMessage && (
              <div
                role="alert"
                className="p-3 rounded-xl border text-xs flex items-start gap-2 bg-[#FCE2EE] dark:bg-[#3A0C22] border-[#C4005B] text-[#80003B] dark:text-[#FF9AC8]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-bold leading-relaxed">{duplicateKeyMessage}</span>
              </div>
            )}

            {!duplicateKeyMessage && validation.message && (
              <div
                className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  validation.success && !validation.isQuotaLimited
                    ? 'bg-[#D7F5E0] dark:bg-[#0A3519] border-[#0C822E] text-[#074D1B] dark:text-[#A9F2BF]'
                    : validation.isQuotaLimited
                    ? 'bg-[#FFF3DC] dark:bg-[#2F1E06] border-[#EB8900] text-[#7D4500] dark:text-[#FFD080]'
                    : 'bg-[#FCE2EE] dark:bg-[#3A0C22] border-[#C4005B] text-[#80003B] dark:text-[#FF9AC8]'
                }`}
              >
                <div className="flex items-start gap-2 flex-1">
                  {validation.success && !validation.isQuotaLimited ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span className="font-bold leading-relaxed">{validation.message}</span>
                </div>

                {validation.isQuotaLimited && validation.cleanedKey && !findDuplicateSavedKey(validation.cleanedKey) && (
                  <button
                    type="button"
                    onClick={() => {
                      const keyToSave = validation.cleanedKey!;
                      const labelToSave = keyLabelInput.trim() || undefined;
                      setApiKeyInput('');
                      setShowSecret(false);
                      setValidation({ testing: false });
                      onActivateKey(keyToSave, labelToSave);
                    }}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer btn-fx btn-orange shrink-0"
                  >
                    حفظ المفتاح على أي حال
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={validation.testing || Boolean(duplicateSavedKey)}
                className="flex-1 min-w-[200px] py-3 px-5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed btn-fx btn-emerald"
              >
                {validation.testing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري فحص المفتاح وتفعيله...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {reason === 'upload' || reason === 'trial_completed' || reason === 'quota_exceeded'
                        ? 'تفعيل المفتاح وبدء الترجمة فوراً'
                        : 'تحقق وحفظ المفتاح في متصفحي'}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="py-3 px-4 rounded-xl text-xs font-bold cursor-pointer btn-fx btn-surface"
              >
                إغلاق الآن
              </button>
            </div>
          </form>

          {/* Local Device Privacy Control fallback when non-Gemini keys exist without saved Gemini keys */}
          {hasExistingCustomKey && savedKeys.length === 0 && (
            <div className="p-3.5 rounded-2xl bg-[#FCE2EE]/70 dark:bg-[#2F0A1B] border border-[#C4005B]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="font-extrabold text-[#780037] dark:text-[#FF9AC8] flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5" />
                  <span>لديك مفتاح محفوظ حالياً على هذا الجهاز</span>
                  {activeKeyMasked && (
                    <span dir="ltr" className="font-mono text-[11px] opacity-85">
                      ({activeKeyMasked})
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#5E0A30] dark:text-[#F7CBE0]">
                  يمكنك مسح مفاتيحك الشخصية من هذا المتصفح في أي وقت بضغطة زر.
                </p>
              </div>

              {confirmClearLocal ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllVisitorKeys();
                      setConfirmClearLocal(false);
                    }}
                    className="px-3 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer btn-fx btn-magenta"
                  >
                    نعم، امسح الآن
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearLocal(false)}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer btn-fx btn-surface"
                  >
                    إلغاء
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearLocal(true)}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer btn-fx btn-magenta"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>مسح مفتاحي من هذا الجهاز</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
