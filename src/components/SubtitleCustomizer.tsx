import { useState, useEffect } from 'react';
import { 
  SubtitleStyleConfig, 
  WhisperConfig, 
  DubbingConfig, 
  ARABIC_DIALECTS, 
  ArabicDialect,
  WORLD_LANGUAGES,
  getLanguageInfo,
  GeminiSettingsConfig,
  ApiKeyItem
} from '../types';
import { 
  Sliders, Type, Palette, X, Mic, VolumeX, Sparkles, CheckCircle2, 
  AlertCircle, Loader2, Globe, Key, Cpu, Plus, Trash2, Eye, EyeOff, 
  Check, RefreshCw, Volume2, ShieldCheck, Zap, Award, Search
} from 'lucide-react';
import { GLOBAL_STANDARD_STYLE_PRESET } from '../utils/subtitleStandards';
import {
  checkApiStatusClient,
  cleanApiKey,
  isStandaloneBloggerMode,
  validateGeminiKeyClient,
} from '../utils/clientGeminiEngine';

interface SubtitleCustomizerProps {
  styleConfig: SubtitleStyleConfig;
  onUpdateStyle: (newConfig: SubtitleStyleConfig) => void;
  whisperConfig: WhisperConfig;
  onUpdateWhisper: (newConfig: WhisperConfig) => void;
  geminiConfig: GeminiSettingsConfig;
  onUpdateGeminiConfig: (newConfig: GeminiSettingsConfig) => void;
  initialTab?: 'style' | 'dialect' | 'gemini';
  showApiKeyTab?: boolean;
  onClose: () => void;
}

const TRANSCRIPTION_MODELS = [
  {
    id: 'models/gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen (Flash)',
    badge: 'موصى به / توازن وسرعة فائقة',
    badgeColor: 'emerald',
    description: 'الخيار الأكثر استقراراً وموثوقية للفيديوهات الطويلة مع دعم مباشر لترجمة الحوار والـ JSON المنظم.',
  },
  {
    id: 'models/gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    badge: 'سرعة فائقة / خفيف جداً',
    badgeColor: 'cyan',
    description: 'خفيف وسريع جداً ومثالي للترجمة الفورية وتوفير الحصة اليومية.',
  },
  {
    id: 'models/gemini-3.5-transcribe',
    name: 'Gemini 3.5 Transcribe',
    badge: 'تفريغ صوتي متخصص (مرحلتين)',
    badgeColor: 'amber',
    description: 'نموذج متخصص في التفريغ الصوتي الدقيق ثم تُترجم النتيجة تلقائياً للعربية بنظام المرحلتين.',
  },
  {
    id: 'custom',
    name: 'نموذج مخصص (Custom Model)',
    badge: 'معرف مخصص',
    badgeColor: 'cyan',
    description: 'كتابة اسم أي نموذج متاح من Google Gemini يدوياً.',
  },
];



const APIStatusChecker = ({ apiKey }: { apiKey?: string }) => {
  const [status, setStatus] = useState<{ loading: boolean; configured: boolean; success: boolean; message: string; error?: string }>({
    loading: true,
    configured: false,
    success: false,
    message: 'جاري فحص حالة المفتاح...',
  });

  const checkApi = async () => {
    try {
      setStatus(prev => ({ ...prev, loading: true }));
      if (isStandaloneBloggerMode()) {
        const data = await checkApiStatusClient(apiKey);
        setStatus({
          loading: false,
          configured: data.configured,
          success: data.success,
          message: data.message,
          error: data.error,
        });
        return;
      }
      const url = apiKey ? `/api/check-api?key=${encodeURIComponent(apiKey)}` : '/api/check-api';
      const res = await fetch(url);
      const data = await res.json();
      setStatus({
        loading: false,
        configured: data.configured,
        success: data.success,
        message: data.message,
        error: data.error,
      });
    } catch {
      setStatus({
        loading: false,
        configured: false,
        success: false,
        message: 'فشل الاتصال بالخادم.',
      });
    }
  };

  useEffect(() => {
    checkApi();
  }, [apiKey]);

  return (
    <div className={`p-3 rounded-xl border flex flex-col gap-2 transition-all ${
      status.loading ? 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#8EC1C9] dark:border-[#1E5B66]' :
      status.success ? 'bg-[#D7F5E0] dark:bg-[#0A3519] border-[#0C822E] dark:border-[#15A840]' :
      'bg-[#FCE2EE] dark:bg-[#3A0C22] border-[#C4005B]'
    }`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {status.loading ? <Loader2 className="w-4 h-4 text-[#0077B6] dark:text-[#52C4FF] animate-spin" /> :
           status.success ? <CheckCircle2 className="w-4 h-4 text-[#0C822E] dark:text-[#4AD974]" /> :
           <AlertCircle className="w-4 h-4 text-[#C4005B] dark:text-[#FF5CA8]" />}
          <span className={`text-[11px] font-bold ${
            status.success ? 'text-[#074D1B] dark:text-[#A9F2BF]' : 
            status.loading ? 'text-[#062B31] dark:text-[#F0FAFB]' : 'text-[#80003B] dark:text-[#FF9AC8]'
          }`}>
            {status.message}
          </span>
        </div>
        {!status.loading && (
          <button 
            onClick={checkApi}
            className="btn-fx btn-surface px-2 py-0.5 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>إعادة الفحص</span>
          </button>
        )}
      </div>
      
      {!status.loading && !status.success && (
        <div className="text-[10px] text-[#5E0A30] dark:text-[#F7CBE0] leading-relaxed space-y-1">
          <p>
            {status.configured ? 
              (status.error?.includes('429') || status.error?.toLowerCase().includes('quota') ? 
                'تم تجاوز حد الاستخدام اليومي للمفتاح المشترك (Daily Quota Exceeded). ننصحك بإضافة مفتاح API خاص بك مجاناً لضمان عمل الخدمة فوراً.' : 
                `خطأ تقني: ${status.error || 'يرجى التأكد من صلاحية المفتاح.'}`) : 
              'يرجى إضافة مفتاح Gemini API في تبويب المحركات لرفع قيود الحصة اليومية وتفعيل كامل وظائف الترجمة.'}
          </p>
        </div>
      )}
    </div>
  );
};

export const SubtitleCustomizer: React.FC<SubtitleCustomizerProps> = ({
  styleConfig,
  onUpdateStyle,
  whisperConfig,
  onUpdateWhisper,
  geminiConfig,
  onUpdateGeminiConfig,
  initialTab = 'style',
  showApiKeyTab = true,
  onClose,
}) => {
  const resolveAllowedTab = (tab?: 'style' | 'dialect' | 'gemini'): 'style' | 'dialect' | 'gemini' => {
    if (tab === 'gemini' && !showApiKeyTab) return 'style';
    if (tab === 'gemini' || tab === 'dialect' || tab === 'style') return tab;
    return 'style';
  };

  const [activeTab, setActiveTab] = useState<'style' | 'dialect' | 'gemini'>(() => resolveAllowedTab(initialTab));

  // Synchronize tab if initialTab or visibility changes from parent
  useEffect(() => {
    setActiveTab(resolveAllowedTab(initialTab));
  }, [initialTab, showApiKeyTab]);

  // Add new API key form state
  const [isAddingKey, setIsAddingKey] = useState(() => {
    return !geminiConfig?.customKeys || geminiConfig.customKeys.length === 0;
  });
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [showKeySecret, setShowKeySecret] = useState(false);
  const [keyValidationStatus, setKeyValidationStatus] = useState<{
    testing: boolean;
    success?: boolean;
    isQuotaLimited?: boolean;
    message?: string;
  }>({ testing: false });
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  // State for testing existing saved keys by id
  const [testingExistingKeyId, setTestingExistingKeyId] = useState<string | null>(null);
  const [existingKeyValidationResults, setExistingKeyValidationResults] = useState<Record<string, {
    success: boolean;
    message: string;
    isQuotaLimited?: boolean;
  }>>({});

  // Auto open add key form if user enters gemini tab and has no custom keys
  useEffect(() => {
    if (activeTab === 'gemini' && (!geminiConfig?.customKeys || geminiConfig.customKeys.length === 0)) {
      setIsAddingKey(true);
    }
  }, [activeTab, geminiConfig]);

  // Custom model input states
  const [customTranscriptionInput, setCustomTranscriptionInput] = useState(
    geminiConfig?.customTranscriptionModel || ''
  );
  const [targetLangSearch, setTargetLangSearch] = useState('');

  if (!geminiConfig) {
    return (
      <div className="fixed inset-0 z-[20000] flex items-center justify-center p-4 bg-slate-900/55 dark:bg-black/75 backdrop-blur-sm">
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 p-6 rounded-2xl text-slate-900 dark:text-white shadow-xl">
          <p>جاري تحميل الإعدادات...</p>
        </div>
      </div>
    );
  }

  // Active key item
  const activeCustomKey = geminiConfig.customKeys.find(k => k.id === geminiConfig.activeKeyId);

  const normalizeKeyValue = (raw: string): string => cleanApiKey(raw).replace(/['"`\s]/g, '');

  const findDuplicateCustomKey = (raw: string): ApiKeyItem | undefined => {
    const cleaned = normalizeKeyValue(raw);
    if (!cleaned) return undefined;
    return (geminiConfig.customKeys || []).find((k) => normalizeKeyValue(k.key) === cleaned);
  };

  const cleanedNewKeyValue = normalizeKeyValue(newKeyValue);
  const duplicateNewKey = findDuplicateCustomKey(newKeyValue);
  const duplicateNewKeyMessage = duplicateNewKey
    ? `هذا المفتاح تم تخزينه مسبقاً${duplicateNewKey.name ? ` (${duplicateNewKey.name})` : ''}، ولا يمكن تكرار تخزينه.`
    : null;

  // Test and validate a specific API key
  const handleValidateNewKey = async () => {
    const cleaned = normalizeKeyValue(newKeyValue);
    if (!cleaned) {
      setKeyValidationStatus({ testing: false, success: false, message: 'يرجى كتابة أو لصق المفتاح أولاً' });
      return;
    }

    const existingDuplicate = findDuplicateCustomKey(cleaned);
    if (existingDuplicate) {
      setKeyValidationStatus({
        testing: false,
        success: false,
        message: `هذا المفتاح تم تخزينه مسبقاً${existingDuplicate.name ? ` (${existingDuplicate.name})` : ''}، ولا يمكن تكرار تخزينه.`,
      });
      return;
    }

    setKeyValidationStatus({ testing: true });
    try {
      let data: any;
      if (isStandaloneBloggerMode()) {
        data = await validateGeminiKeyClient(newKeyValue.trim());
      } else {
        const res = await fetch('/api/validate-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: newKeyValue.trim() }),
        });
        data = await res.json();
      }
      if (data.cleanedKey && data.cleanedKey !== newKeyValue.trim()) {
        setNewKeyValue(data.cleanedKey);
      }
      setKeyValidationStatus({
        testing: false,
        success: data.success,
        isQuotaLimited: data.isQuotaLimited,
        message: data.message || (data.success ? 'المفتاح صالح ومفعل!' : 'المفتاح غير صالح.'),
      });
    } catch {
      setKeyValidationStatus({
        testing: false,
        success: false,
        message: 'فشل الاتصال بالخادم لفحص المفتاح.',
      });
    }
  };

  // Test and validate any existing key in the list or active key
  const handleValidateExistingKey = async (keyId: string, keyValue?: string) => {
    setTestingExistingKeyId(keyId);
    try {
      let data: any;
      if (isStandaloneBloggerMode()) {
        data = await validateGeminiKeyClient(keyValue || keyId);
      } else {
        const res = await fetch('/api/validate-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: keyValue || keyId }),
        });
        data = await res.json();
      }
      setExistingKeyValidationResults((prev) => ({
        ...prev,
        [keyId]: {
          success: data.success,
          isQuotaLimited: data.isQuotaLimited,
          message: data.message || (data.success ? 'المفتاح صالح ومفعل!' : 'المفتاح غير صالح.'),
        },
      }));
    } catch {
      setExistingKeyValidationResults((prev) => ({
        ...prev,
        [keyId]: {
          success: false,
          message: 'تعذر الاتصال بالخادم لفحص المفتاح.',
        },
      }));
    } finally {
      setTestingExistingKeyId(null);
    }
  };

  // Clipboard paste helper
  const handlePasteKeyFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setNewKeyValue(text.trim());
      }
    } catch {
      // Browser permissions fallback
    }
  };

  // Save new key and activate it
  const handleSaveNewKey = () => {
    const cleaned = normalizeKeyValue(newKeyValue);
    if (!cleaned) return;

    const existingDuplicate = findDuplicateCustomKey(cleaned);
    if (existingDuplicate) {
      setKeyValidationStatus({
        testing: false,
        success: false,
        message: `هذا المفتاح تم تخزينه مسبقاً${existingDuplicate.name ? ` (${existingDuplicate.name})` : ''}، ولا يمكن تكرار تخزينه.`,
      });
      return;
    }

    const newId = `key_${Date.now()}`;
    const newName = newKeyName.trim() || `مفتاحي الشخصي #${geminiConfig.customKeys.length + 1}`;
    const newKeyItem: ApiKeyItem = {
      id: newId,
      name: newName,
      key: cleaned,
      createdAt: Date.now(),
    };

    const updatedKeys = [...geminiConfig.customKeys, newKeyItem];
    const newConfig: GeminiSettingsConfig = {
      ...geminiConfig,
      customKeys: updatedKeys,
      activeKeyId: newId, // Automatically switch to newly added key
    };

    onUpdateGeminiConfig(newConfig);
    setSaveSuccessMessage(`تم تفعيل مفتاحك الخاص "${newName}" بنجاح! يتم الآن استخدامه لجميع عمليات الترجمة.`);
    setTimeout(() => setSaveSuccessMessage(null), 6000);
    setNewKeyName('');
    setNewKeyValue('');
    setIsAddingKey(false);
    setKeyValidationStatus({ testing: false });
  };

  // Delete a custom key
  const handleDeleteKey = (keyId: string) => {
    const updatedKeys = geminiConfig.customKeys.filter(k => k.id !== keyId);
    const newActiveId = geminiConfig.activeKeyId === keyId ? 'default' : geminiConfig.activeKeyId;
    onUpdateGeminiConfig({
      ...geminiConfig,
      customKeys: updatedKeys,
      activeKeyId: newActiveId,
    });
  };

  // Switch active key
  const handleSelectKey = (keyId: string) => {
    onUpdateGeminiConfig({
      ...geminiConfig,
      activeKeyId: keyId,
    });
  };

  // Mask key representation (AIzaSy••••••••Ab12)
  const maskKey = (rawKey: string) => {
    if (!rawKey || rawKey.length < 8) return '••••••••';
    const start = rawKey.slice(0, 6);
    const end = rawKey.slice(-4);
    return `${start}••••••••${end}`;
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[20000] flex items-center justify-center p-4 bg-[#041518]/75 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="bg-[#F2FAFB] dark:bg-[#092328] border-2 border-[#8EC1C9] dark:border-[#1E5B66] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="p-4 border-b border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between bg-[#D2EBEF] dark:bg-[#0E3138]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#0D4A52] text-white shadow-xs">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-[#062B31] dark:text-[#F0FAFB] text-sm">إعدادات الاستوديو ومحرك الترجمة</h3>
              <p className="text-[11px] text-[#225159] dark:text-[#96CBD2]">تخصيص المظهر، اللغات واللهجات، ومفاتيح الذكاء الاصطناعي</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="btn-fx btn-magenta p-1.5 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#CBE7EB] dark:bg-[#0B2A30] p-1.5 gap-1.5 text-xs">
          {showApiKeyTab && (
            <button
              onClick={() => setActiveTab('gemini')}
              className={`btn-fx flex-1 py-2 px-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'gemini' ? 'btn-orange' : 'btn-surface'
              }`}
            >
              <Key className="w-3.5 h-3.5" />
              <span>محركات الذكاء الاصطناعي</span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('dialect')}
            className={`btn-fx flex-1 py-2 px-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'dialect' ? 'btn-sky' : 'btn-surface'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>اللغات واللهجات</span>
          </button>

          <button
            onClick={() => setActiveTab('style')}
            className={`btn-fx flex-1 py-2 px-2.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'style' ? 'btn-emerald' : 'btn-surface'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>مظهر الترجمة</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-6 text-sm text-[#062B31] dark:text-[#ECFAFC] custom-scrollbar bg-[#E5F4F6] dark:bg-[#051B20]">
          {/* TAB 1: GEMINI AI KEYS & MODELS */}
          {showApiKeyTab && activeTab === 'gemini' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Save Success Banner */}
              {saveSuccessMessage && (
                <div className="p-3 rounded-xl bg-[#D7F5E0] dark:bg-[#0A3519] border border-[#0C822E] dark:border-[#15A840] flex items-center gap-2.5 text-xs text-[#074D1B] dark:text-[#A9F2BF] animate-in fade-in slide-in-from-top-2 duration-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="font-bold">{saveSuccessMessage}</span>
                </div>
              )}

              {/* Provider Selection Selector */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0D4A52] dark:text-[#52C4FF]">
                  <Sparkles className="w-4 h-4" />
                  <span>اختر محرك الذكاء الاصطناعي النشط</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      id: 'gemini',
                      name: 'Google Gemini',
                      icon: '✨',
                      desc: 'الأفضل في التحليل',
                      activeClass: 'bg-[#005CB9] border-[#005CB9] text-white shadow-md',
                    },
                    {
                      id: 'groq',
                      name: 'Groq Cloud',
                      icon: '⚡',
                      desc: 'الأسرع عالمياً',
                      activeClass: 'bg-[#C96E00] border-[#C96E00] text-white shadow-md',
                    },
                    {
                      id: 'deepseek',
                      name: 'DeepSeek',
                      icon: '🧠',
                      desc: 'الأدق درامياً',
                      activeClass: 'bg-[#0C822E] border-[#0C822E] text-white shadow-md',
                    },
                  ].map((p) => {
                    const isSelected = geminiConfig.preferredProvider === p.id;
                    const needsKey = (p.id === 'groq' && !geminiConfig.groqKey) || (p.id === 'deepseek' && !geminiConfig.deepseekKey);

                    return (
                      <button
                        key={p.id}
                        onClick={() => onUpdateGeminiConfig({ ...geminiConfig, preferredProvider: p.id as any })}
                        className={`btn-fx p-3 rounded-xl border-2 text-center relative flex flex-col items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? p.activeClass
                            : 'bg-[#F2FAFB] dark:bg-[#092328] border-[#9CC8CF] dark:border-[#1C5560] hover:border-[#0077B6] dark:hover:border-[#009CE6] text-[#062B31] dark:text-[#ECFAFC]'
                        }`}
                      >
                        <span className="text-xl">{p.icon}</span>
                        <span className="text-[11px] font-bold">{p.name}</span>
                        <span className={`text-[10px] leading-none ${isSelected ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>{p.desc}</span>
                        {needsKey && !isSelected && (
                          <span className="absolute top-1.5 right-1.5 text-[9px] px-1.5 py-0.5 rounded bg-[#C96E00] text-white font-bold">
                            مفتاح
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {(!geminiConfig.groqKey || !geminiConfig.deepseekKey) && (
                  <p className="text-[11px] text-[#225159] dark:text-[#96CBD2] text-center font-medium">
                    انقر على أي محرك لإدخال مفتاح الـ API الخاص به وتفعيله فوراً.
                  </p>
                )}
              </div>

              {/* TTS Engine Selection Card */}
              <div className="space-y-3 pt-4 border-t border-[#9CC8CF] dark:border-[#1C5560]">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0C822E] dark:text-[#4AD974]">
                  <Mic className="w-4 h-4" />
                  <span>محرك الدبلجة وتوليد الصوت (TTS Engine)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'auto', name: 'تلقائي هجين', icon: '✨', desc: 'توليد ذكي مع تبديل تلقائي', badge: 'موصى به' },
                    { id: 'edge-tts', name: 'Edge Neural', icon: '🎙️', desc: 'مجاني 100% وبلا حدود', badge: 'مجاني' },
                    { id: 'gemini', name: 'Gemini AI', icon: '⚡', desc: 'أصوات سينمائية معبّرة', badge: 'عالي الجودة' },
                  ].map((engine) => {
                    const isSelected = (geminiConfig.preferredTtsEngine || 'auto') === engine.id;
                    return (
                      <button
                        key={engine.id}
                        type="button"
                        onClick={() => onUpdateGeminiConfig({ ...geminiConfig, preferredTtsEngine: engine.id as any })}
                        className={`btn-fx p-3 rounded-xl border-2 text-right flex flex-col justify-between gap-1.5 cursor-pointer ${
                          isSelected
                            ? 'bg-[#0D4A52] border-[#0D4A52] text-white shadow-sm'
                            : 'bg-[#F2FAFB] dark:bg-[#092328] border-[#9CC8CF] dark:border-[#1C5560] hover:border-[#0077B6] dark:hover:border-[#009CE6] text-[#062B31] dark:text-[#ECFAFC]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-base">{engine.icon}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            isSelected ? 'bg-[#FFB340] text-[#062B31]' :
                            engine.id === 'edge-tts' ? 'bg-[#0077B6] text-white' :
                            engine.id === 'auto' ? 'bg-[#0C822E] text-white' :
                            'bg-[#2D2A7D] text-white'
                          }`}>
                            {engine.badge}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs font-bold block">{engine.name}</span>
                          <span className={`text-[10px] block mt-0.5 leading-snug ${isSelected ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>{engine.desc}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Global Subtitling Standards & Uncensored Cinema Controls */}
              <div className="space-y-2.5 pt-4 border-t border-[#9CC8CF] dark:border-[#1C5560]">
                <div className="flex items-center gap-2 text-xs font-bold text-[#005CB9] dark:text-[#52C4FF]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>قواعد التوليد الاحترافية</span>
                </div>

                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] hover:border-[#0077B6] cursor-pointer transition-colors">
                  <div className="pl-3">
                    <span className="font-bold text-[#062B31] dark:text-[#F0FAFB] block text-xs">
                      الالتزام بالمواصفات العالمية للترجمة (Netflix / BBC / EBU)
                    </span>
                    <span className="text-[11px] text-[#225159] dark:text-[#96CBD2] block mt-0.5 leading-snug">
                      تقسيم الجمل بحد أقصى 42 حرفاً للسطر وسطرين كحد أقصى، وسرعة قراءة ≤ 20 حرف/ث.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={geminiConfig.enforceGlobalStandardsInAI !== false}
                    onChange={(e) =>
                      onUpdateGeminiConfig({ ...geminiConfig, enforceGlobalStandardsInAI: e.target.checked })
                    }
                    className="w-4 h-4 rounded accent-[#0D4A52] cursor-pointer shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] hover:border-[#C96E00] cursor-pointer transition-colors">
                  <div className="pl-3">
                    <span className="font-bold text-[#9A5300] dark:text-[#FFB340] block text-xs">
                      الأمانة السياقية الكاملة للنصوص السينمائية والوثائقية
                    </span>
                    <span className="text-[11px] text-[#225159] dark:text-[#96CBD2] block mt-0.5 leading-snug">
                      الحفاظ على الصياغة الحوارية الدقيقة للمشاهد الدرامية والوثائقية كما وردت في السياق الأصلي دون اختصار للمعنى.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={geminiConfig.uncensoredMode === true}
                    onChange={(e) =>
                      onUpdateGeminiConfig({ ...geminiConfig, uncensoredMode: e.target.checked })
                    }
                    className="w-4 h-4 rounded accent-[#C96E00] cursor-pointer shrink-0"
                  />
                </label>
              </div>

              {/* 1. SECTION FOR GEMINI SETTINGS */}
              {geminiConfig.preferredProvider === 'gemini' && (
                <div className="space-y-5 animate-in slide-in-from-right-2 duration-300">
                  {/* Active Key and Model Status Banner */}
                  <div className="p-3.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-[#005CB9] text-white">
                        <Zap className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#062B31] dark:text-white">المفتاح النشط:</span>
                          <span className={`text-xs font-bold ${
                            geminiConfig.activeKeyId === 'default'
                              ? 'text-[#005CB9] dark:text-[#52C4FF]'
                              : 'text-[#0C822E] dark:text-[#4AD974]'
                          }`}>
                            {geminiConfig.activeKeyId === 'default'
                              ? 'المفتاح الافتراضي للنظام'
                              : activeCustomKey?.name || 'مفتاح مخصص'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#225159] dark:text-[#96CBD2] mt-0.5">
                          النموذج: <strong className="text-[#062B31] dark:text-[#F0FAFB]">{geminiConfig.transcriptionModel === 'custom' ? (geminiConfig.customTranscriptionModel || 'مخصص') : geminiConfig.transcriptionModel}</strong>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleValidateExistingKey(geminiConfig.activeKeyId, activeCustomKey?.key || 'default')}
                      disabled={testingExistingKeyId === geminiConfig.activeKeyId}
                      className="btn-fx btn-cobalt px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {testingExistingKeyId === geminiConfig.activeKeyId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      <span>فحص الصلاحية</span>
                    </button>
                  </div>

                  {/* Active Key Test Feedback */}
                  {existingKeyValidationResults[geminiConfig.activeKeyId] && (
                    <div className={`p-3 rounded-xl text-xs flex items-center gap-2 animate-in fade-in duration-200 font-semibold ${
                      existingKeyValidationResults[geminiConfig.activeKeyId].success
                        ? existingKeyValidationResults[geminiConfig.activeKeyId].isQuotaLimited
                          ? 'bg-[#FFF0D6] dark:bg-[#382205] text-[#7A4200] dark:text-[#FFD28A] border border-[#C96E00]'
                          : 'bg-[#D7F5E0] dark:bg-[#0A3519] text-[#074D1B] dark:text-[#A9F2BF] border border-[#0C822E]'
                        : 'bg-[#FCE2EE] dark:bg-[#3A0C22] text-[#80003B] dark:text-[#FF9AC8] border border-[#C4005B]'
                    }`}>
                      {existingKeyValidationResults[geminiConfig.activeKeyId].success ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span className="leading-relaxed">{existingKeyValidationResults[geminiConfig.activeKeyId].message}</span>
                    </div>
                  )}

                  {/* Quota Education Alert */}
                  <div className="p-3.5 rounded-xl bg-[#FFF0D6] dark:bg-[#331E06] border border-[#C96E00]">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-[#C96E00] dark:text-[#FFB340] shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h4 className="text-xs font-bold text-[#7A4200] dark:text-[#FFD28A]">حول حدود الاستخدام (API Quota)</h4>
                        <p className="text-[11px] text-[#5C3304] dark:text-[#F5D6A8] leading-relaxed">
                          توفر Google حصة مجانية محدودة للمفاتيح المشتركة. أضف مفتاحك الخاص لرفع القيود وضمان أعلى سرعة في الترجمة.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* API KEYS MANAGER & SWITCHER */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#C96E00] dark:text-[#FFB340]">
                        <Key className="w-4 h-4" />
                        <span>إدارة مفاتيح Gemini</span>
                      </div>
                      {!isAddingKey && (
                        <button
                          onClick={() => setIsAddingKey(true)}
                          className="btn-fx btn-orange px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>إضافة مفتاح</span>
                        </button>
                      )}
                    </div>

                    {/* Add New Key Form */}
                    {isAddingKey && (
                      <div className="p-4 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border-2 border-[#C96E00] space-y-3 shadow-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#9A5300] dark:text-[#FFB340] flex items-center gap-1.5">
                            <Key className="w-3.5 h-3.5" />
                            إدخال مفتاح Gemini API Key
                          </span>
                        </div>
                        <div className="relative">
                          <input
                            type={showKeySecret ? 'text' : 'password'}
                            placeholder="الصق مفتاح Gemini API هنا..."
                            value={newKeyValue}
                            onChange={(e) => {
                              setNewKeyValue(e.target.value);
                              if (keyValidationStatus.message) setKeyValidationStatus({ testing: false });
                            }}
                            className="w-full bg-[#FFFFFF] dark:bg-[#05181C] border border-[#8EC1C9] dark:border-[#1E5B66] rounded-xl px-3 py-2 text-xs text-[#062B31] dark:text-[#F0FAFB] font-mono focus:border-[#C96E00] focus:outline-none pl-9"
                          />
                          <button
                            type="button"
                            onClick={() => setShowKeySecret(!showKeySecret)}
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#225159] dark:text-[#96CBD2] hover:text-[#0D4A52] dark:hover:text-white cursor-pointer"
                          >
                            {showKeySecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        {(duplicateNewKeyMessage || keyValidationStatus.message) && (
                          <div
                            role="alert"
                            className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 font-bold ${
                              !duplicateNewKeyMessage && keyValidationStatus.success
                                ? 'bg-[#D7F5E0] dark:bg-[#0A3519] border-[#0C822E] text-[#074D1B] dark:text-[#A9F2BF]'
                                : 'bg-[#FCE2EE] dark:bg-[#3A0C22] border-[#C4005B] text-[#80003B] dark:text-[#FF9AC8]'
                            }`}
                          >
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span className="leading-relaxed">
                              {duplicateNewKeyMessage || keyValidationStatus.message}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleSaveNewKey}
                            disabled={!cleanedNewKeyValue || Boolean(duplicateNewKey)}
                            className="btn-fx btn-orange px-3.5 py-1.5 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>حفظ وتفعيل</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Keys Switcher List */}
                    <div className="space-y-2">
                      <div className={`p-3 rounded-xl border-2 transition-all ${geminiConfig.activeKeyId === 'default' ? 'bg-[#D2EBEF] dark:bg-[#0E3A43] border-[#005CB9] dark:border-[#009CE6]' : 'bg-[#F2FAFB] dark:bg-[#092328] border-[#9CC8CF] dark:border-[#1C5560]'}`}>
                        <div className="flex items-center justify-between">
                          <div onClick={() => handleSelectKey('default')} className="flex items-center gap-3 cursor-pointer flex-1">
                            <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${geminiConfig.activeKeyId === 'default' ? 'border-[#005CB9] bg-[#005CB9]' : 'border-[#8EC1C9] dark:border-[#1E5B66]'}`}>
                              {geminiConfig.activeKeyId === 'default' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </div>
                            <span className="font-bold text-xs text-[#062B31] dark:text-white">المفتاح الافتراضي (Built-in)</span>
                          </div>
                        </div>
                      </div>
                      {geminiConfig.customKeys.map((keyItem) => (
                        <div key={keyItem.id} className={`p-3 rounded-xl border-2 transition-all ${geminiConfig.activeKeyId === keyItem.id ? 'bg-[#FFF0D6] dark:bg-[#331E06] border-[#C96E00]' : 'bg-[#F2FAFB] dark:bg-[#092328] border-[#9CC8CF] dark:border-[#1C5560]'}`}>
                          <div className="flex items-center justify-between">
                            <div onClick={() => handleSelectKey(keyItem.id)} className="flex items-center gap-3 cursor-pointer flex-1">
                              <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${geminiConfig.activeKeyId === keyItem.id ? 'border-[#C96E00] bg-[#C96E00]' : 'border-[#8EC1C9] dark:border-[#1E5B66]'}`}>
                                {geminiConfig.activeKeyId === keyItem.id && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                              </div>
                              <span className="font-bold text-xs text-[#062B31] dark:text-white">{keyItem.name}</span>
                            </div>
                            <button onClick={() => handleDeleteKey(keyItem.id)} className="btn-fx btn-magenta p-1 rounded-lg cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* GEMINI MODELS */}
                  <div className="space-y-3 pt-4 border-t border-[#9CC8CF] dark:border-[#1C5560]">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0077B6] dark:text-[#52C4FF]">
                      <Cpu className="w-4 h-4" />
                      <span>اختيار نموذج Gemini</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {TRANSCRIPTION_MODELS.map((model) => {
                        const isSelected = geminiConfig.transcriptionModel === model.id;
                        return (
                          <div
                            key={model.id}
                            onClick={() => onUpdateGeminiConfig({ ...geminiConfig, transcriptionModel: model.id })}
                            className={`p-3 rounded-xl border-2 text-right transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[#0D4A52] border-[#0D4A52] text-white shadow-sm'
                                : 'bg-[#F2FAFB] dark:bg-[#092328] border-[#9CC8CF] dark:border-[#1C5560] hover:border-[#0077B6] dark:hover:border-[#009CE6]'
                            }`}
                          >
                            <span className={`font-bold text-xs ${isSelected ? 'text-white' : 'text-[#062B31] dark:text-[#F0FAFB]'}`}>{model.name}</span>
                            <p className={`text-[11px] mt-1 ${isSelected ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>{model.description}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Status Checker */}
                  <div className="pt-2">
                    <APIStatusChecker apiKey={activeCustomKey?.key} />
                  </div>
                </div>
              )}

              {/* 2. SECTION FOR GROQ SETTINGS */}
              {geminiConfig.preferredProvider === 'groq' && (
                <div className="space-y-5 animate-in slide-in-from-right-2 duration-300">
                  <div className="p-4 rounded-xl bg-orange-50 dark:bg-orange-950/25 border border-orange-200 dark:border-orange-500/30 flex items-center gap-4">
                    <div className="w-11 h-11 rounded-xl bg-orange-100 dark:bg-orange-500/20 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0">
                      <Zap className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">إعدادات محرك Groq Cloud</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-400">سرعة فائقة في التفريغ والترجمة باستخدام تقنية LPU™.</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs text-slate-700 dark:text-slate-300 font-bold">
                          مفتاح Groq API Key
                        </label>
                        <a href="https://console.groq.com" target="_blank" rel="noreferrer" className="text-[11px] text-orange-600 dark:text-orange-400 underline">احصل على مفتاح مجاني</a>
                      </div>
                      <input
                        type="password"
                        placeholder="gsk-..."
                        value={geminiConfig.groqKey || ''}
                        onChange={(e) => onUpdateGeminiConfig({ ...geminiConfig, groqKey: e.target.value.trim() })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 font-mono focus:border-orange-500 focus:outline-none"
                      />
                    </div>

                    <div className="p-3.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">النماذج المستخدمة تلقائياً:</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                          <span className="text-orange-600 dark:text-orange-400 block font-bold mb-0.5">التفريغ الصوتي</span>
                          <span className="text-slate-800 dark:text-slate-200">Whisper-Large-V3-Turbo</span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                          <span className="text-orange-600 dark:text-orange-400 block font-bold mb-0.5">محرك الترجمة</span>
                          <span className="text-slate-800 dark:text-slate-200">Llama-3.3-70B</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. SECTION FOR DEEPSEEK SETTINGS */}
              {geminiConfig.preferredProvider === 'deepseek' && (
                <div className="space-y-5 animate-in slide-in-from-right-2 duration-300">
                  <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-4">
                    <div className="w-11 h-11 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">إعدادات محرك DeepSeek</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-400">الخيار الأمثل للترجمة السينمائية الرصينة والطبيعية.</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs text-slate-700 dark:text-slate-300 font-bold">
                          مفتاح DeepSeek API Key
                        </label>
                        <a href="https://platform.deepseek.com" target="_blank" rel="noreferrer" className="text-[11px] text-emerald-600 dark:text-emerald-400 underline">سجل واحصل على رصيد</a>
                      </div>
                      <input
                        type="password"
                        placeholder="sk-..."
                        value={geminiConfig.deepseekKey || ''}
                        onChange={(e) => onUpdateGeminiConfig({ ...geminiConfig, deepseekKey: e.target.value.trim() })}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 font-mono focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div className="p-3.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">التكوين التقني:</span>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs flex justify-between items-center">
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">نموذج الترجمة الأساسي</span>
                        <span className="text-slate-800 dark:text-slate-200 font-mono">deepseek-chat (V3)</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: UNIVERSAL LANGUAGES & ARABIC DIALECTS */}
          {activeTab === 'dialect' && (
            <div className="space-y-4 animate-in fade-in duration-150" dir="rtl">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-700 dark:text-cyan-400">
                  <Globe className="w-4 h-4" />
                  <span>الترجمة من أي لغة إلى أي لغة (العربية افتراضية)</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  Any Language ↔ Any Language
                </span>
              </div>

              {/* Source Language Selector */}
              <div className="p-3.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#062B31] dark:text-[#F0FAFB]">
                    لغة الفيديو الأصلية (المصدر)
                  </label>
                  <span className="text-[11px] text-[#0C822E] dark:text-[#4AD974] font-bold">
                    الافتراضي: اكتشاف تلقائي
                  </span>
                </div>
                <select
                  value={whisperConfig.sourceLanguage || 'auto'}
                  onChange={(e) => onUpdateWhisper({ ...whisperConfig, sourceLanguage: e.target.value })}
                  className="w-full bg-[#FFFFFF] dark:bg-[#05181C] border border-[#8EC1C9] dark:border-[#1E5B66] rounded-xl px-3 py-2 text-xs text-[#062B31] dark:text-[#F0FAFB] focus:border-[#0077B6] focus:outline-none cursor-pointer font-semibold"
                >
                  <option value="auto">🌐 اكتشاف تلقائي لأي لغة في العالم (موصى به)</option>
                  {WORLD_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.flag} {lang.nameAr} — {lang.nativeName} ({lang.englishName})
                    </option>
                  ))}
                  <option value="custom">🌍 لغة أخرى مخصصة (كتابة يدوية)...</option>
                </select>
                {(whisperConfig.sourceLanguage || 'auto') === 'custom' && (
                  <input
                    type="text"
                    placeholder="اكتب اسم لغة المصدر (مثال: Latin, Catalan, Pashto...)"
                    value={whisperConfig.customSourceLanguage || ''}
                    onChange={(e) => onUpdateWhisper({ ...whisperConfig, customSourceLanguage: e.target.value })}
                    className="w-full bg-[#FFFFFF] dark:bg-[#05181C] border border-[#0077B6] rounded-xl px-3 py-2 text-xs text-[#062B31] dark:text-white focus:outline-none"
                  />
                )}
              </div>

              {/* Target Language Selector */}
              <div className="p-3.5 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-bold text-[#062B31] dark:text-[#F0FAFB]">
                    لغة الترجمة المستهدفة
                  </label>
                  <div className="flex items-center gap-2">
                    {(whisperConfig.targetLanguage || 'ar') !== 'ar' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateWhisper({
                            ...whisperConfig,
                            targetLanguage: 'ar',
                            targetDialect: whisperConfig.targetDialect || 'msa',
                          })
                        }
                        className="btn-fx btn-emerald text-[11px] px-2.5 py-0.5 rounded-lg font-bold cursor-pointer"
                      >
                        العودة للعربية
                      </button>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-[#0D4A52] text-white text-xs font-bold">
                      {getLanguageInfo(whisperConfig.targetLanguage || 'ar', whisperConfig.customTargetLanguage).flag}{' '}
                      {getLanguageInfo(whisperConfig.targetLanguage || 'ar', whisperConfig.customTargetLanguage).nameAr}
                    </span>
                  </div>
                </div>

                {/* Search box for languages */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#225159] dark:text-[#86BEC6] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={targetLangSearch}
                    onChange={(e) => setTargetLangSearch(e.target.value)}
                    placeholder="ابحث عن أي لغة (العربية، English، Français، Español، Türkçe...)"
                    className="w-full bg-[#FFFFFF] dark:bg-[#05181C] border border-[#8EC1C9] dark:border-[#1E5B66] rounded-xl pr-9 pl-3 py-2 text-xs text-[#062B31] dark:text-[#F0FAFB] focus:border-[#0077B6] focus:outline-none"
                  />
                </div>

                {/* Language Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
                  {WORLD_LANGUAGES.filter((l) => {
                    const q = targetLangSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      l.nameAr.toLowerCase().includes(q) ||
                      l.englishName.toLowerCase().includes(q) ||
                      l.nativeName.toLowerCase().includes(q) ||
                      l.code.toLowerCase().includes(q)
                    );
                  }).map((lang) => {
                    const isSelected = (whisperConfig.targetLanguage || 'ar') === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => onUpdateWhisper({ ...whisperConfig, targetLanguage: lang.code })}
                        className={`btn-fx p-2 rounded-xl border-2 text-right flex items-center justify-between gap-1.5 cursor-pointer ${
                          isSelected
                            ? 'bg-[#0077B6] border-[#0077B6] text-white shadow-sm'
                            : 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0077B6] text-[#062B31] dark:text-[#ECFAFC]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm shrink-0">{lang.flag}</span>
                          <div className="truncate">
                            <div className="text-[11px] font-bold truncate">{lang.nameAr}</div>
                            <div className={`text-[9px] truncate ${isSelected ? 'text-white/85' : 'text-[#225159] dark:text-[#96CBD2]'}`}>{lang.nativeName}</div>
                          </div>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#FFB340] shrink-0" />}
                      </button>
                    );
                  })}

                  {/* Custom Any-Language Option */}
                  <button
                    type="button"
                    onClick={() => onUpdateWhisper({ ...whisperConfig, targetLanguage: 'custom' })}
                    className={`btn-fx p-2 rounded-xl border-2 text-right flex items-center justify-between gap-1.5 cursor-pointer ${
                      (whisperConfig.targetLanguage || 'ar') === 'custom'
                        ? 'bg-[#2D2A7D] border-[#2D2A7D] text-white shadow-sm'
                        : 'bg-[#DFF1F4] dark:bg-[#0E3138] border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#2D2A7D] text-[#062B31] dark:text-[#ECFAFC]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm shrink-0">🌍</span>
                      <div className="truncate">
                        <div className="text-[11px] font-bold truncate">أي لغة أخرى</div>
                        <div className={`text-[9px] truncate ${(whisperConfig.targetLanguage || 'ar') === 'custom' ? 'text-white/85' : 'text-[#225159] dark:text-[#96CBD2]'}`}>إدخال يدوي</div>
                      </div>
                    </div>
                    {(whisperConfig.targetLanguage || 'ar') === 'custom' && (
                      <Check className="w-3.5 h-3.5 text-[#FFB340] shrink-0" />
                    )}
                  </button>
                </div>

                {(whisperConfig.targetLanguage || 'ar') === 'custom' && (
                  <input
                    type="text"
                    placeholder="اكتب اسم أي لغة في العالم (مثال: Georgian, Kazakh, Berber, Catalan...)"
                    value={whisperConfig.customTargetLanguage || ''}
                    onChange={(e) => onUpdateWhisper({ ...whisperConfig, customTargetLanguage: e.target.value })}
                    className="w-full bg-[#FFFFFF] dark:bg-[#05181C] border border-[#2D2A7D] rounded-xl px-3 py-2 text-xs text-[#062B31] dark:text-white focus:outline-none"
                  />
                )}
              </div>

              {/* Arabic Dialects Section */}
              {(whisperConfig.targetLanguage || 'ar') === 'ar' && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-[#062B31] dark:text-[#52C4FF]">
                      اللهجة العربية المستهدفة للترجمة والدبلجة
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-[#0C822E] dark:text-[#4AD974]">
                        الافتراضية: العربية الفصحى
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#0D4A52] text-white tabular-nums">{ARABIC_DIALECTS.length} خيارات</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ARABIC_DIALECTS.map((dialect) => {
                      const isSelected = (whisperConfig.targetDialect || 'msa') === dialect.id;
                      return (
                        <button
                          key={dialect.id}
                          type="button"
                          onClick={() => onUpdateWhisper({ ...whisperConfig, targetDialect: dialect.id })}
                          className={`btn-fx p-3 rounded-xl border-2 text-right flex flex-col gap-1 cursor-pointer ${
                            isSelected
                              ? 'bg-[#0D4A52] border-[#0D4A52] text-white shadow-sm'
                              : 'bg-[#F2FAFB] dark:bg-[#092328] border-[#9CC8CF] dark:border-[#1C5560] hover:border-[#0077B6] text-[#062B31] dark:text-[#ECFAFC]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-base shrink-0">{dialect.flag}</span>
                              <span className="font-bold text-xs truncate">{dialect.name}</span>
                              {dialect.id === 'msa' && (
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                    isSelected
                                      ? 'bg-white/20 text-white'
                                      : 'bg-[#0D4A52]/15 text-[#0D4A52] dark:bg-[#195E6A] dark:text-[#CBEFF5]'
                                  }`}
                                >
                                  الافتراضية
                                </span>
                              )}
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 text-[#FFB340] shrink-0" />}
                          </div>
                          <p className={`text-[11px] leading-normal mt-0.5 ${isSelected ? 'text-white/90' : 'text-[#225159] dark:text-[#96CBD2]'}`}>
                            {dialect.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="p-3 rounded-xl bg-[#D2EBEF] dark:bg-[#0E3138] border border-[#8EC1C9] dark:border-[#1E5B66] text-[11px] text-[#062B31] dark:text-[#CBE7EB] leading-relaxed flex items-center gap-2 font-medium">
                <span>💡</span>
                <span>بعد تغيير اللغة أو اللهجة، اضغط على <strong>ترجمة الفيديو</strong> لتطبيق اللغة الجديدة فوراً.</span>
              </div>
            </div>
          )}

          {/* TAB 3: STYLE & TYPOGRAPHY */}
          {activeTab === 'style' && (
            <div className="space-y-5 animate-in fade-in duration-150">
              {/* Broadcast One-Click Preset Banner */}
              <div className="p-3.5 rounded-xl bg-[#D2EBEF] dark:bg-[#0E3138] border border-[#8EC1C9] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-[#0077B6] text-white shrink-0">
                    <Award className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[#062B31] dark:text-white block">قالب المواصفات العالمية (Netflix / BBC)</span>
                    <span className="text-[11px] text-[#225159] dark:text-[#96CBD2] block">خط كايرو القياسي، تباين عالٍ، وهوامش آمنة للبث</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateStyle({ ...styleConfig, ...GLOBAL_STANDARD_STYLE_PRESET })}
                  className="btn-fx btn-cobalt px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  تطبيق القالب
                </button>
              </div>

              {/* Arabic Typography */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#062B31] dark:text-[#F0FAFB]">
                  <Type className="w-4 h-4 text-[#0077B6] dark:text-[#52C4FF]" />
                  <span>الخط العربي</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(['Cairo', 'Amiri', 'IBM Plex Sans Arabic'] as const).map((font) => (
                    <button
                      key={font}
                      onClick={() => onUpdateStyle({ ...styleConfig, fontFamily: font })}
                      className={`btn-fx p-2.5 rounded-xl text-center cursor-pointer ${
                        styleConfig.fontFamily === font ? 'btn-teal font-bold' : 'btn-surface font-semibold'
                      }`}
                      style={{ fontFamily: font }}
                    >
                      <span className="block text-sm">{font === 'Amiri' ? 'الخط الأميري' : font === 'Cairo' ? 'خط كايرو' : 'آي بي إم'}</span>
                      <span className="text-[11px] opacity-80 font-sans">{font}</span>
                    </button>
                  ))}
                </div>

                {/* Font Size Slider */}
                <div className="space-y-1.5 pt-2">
                  <div className="flex justify-between text-xs text-[#225159] dark:text-[#96CBD2] font-semibold">
                    <span>حجم الخط</span>
                    <span className="font-mono tabular-nums text-[#005CB9] dark:text-[#52C4FF] font-bold">{styleConfig.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min="16"
                    max="36"
                    value={styleConfig.fontSize}
                    onChange={(e) => onUpdateStyle({ ...styleConfig, fontSize: Number(e.target.value) })}
                    className="w-full accent-[#0077B6] cursor-pointer"
                  />
                </div>
              </div>

              {/* Subtitle Appearance */}
              <div className="space-y-3 pt-4 border-t border-[#9CC8CF] dark:border-[#1C5560]">
                <div className="flex items-center gap-2 text-xs font-bold text-[#062B31] dark:text-[#F0FAFB]">
                  <Palette className="w-4 h-4 text-[#0C822E] dark:text-[#4AD974]" />
                  <span>الخلفية ولون النص</span>
                </div>

                {/* Background Opacity */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[#225159] dark:text-[#96CBD2] font-semibold">
                    <span>عتامة صندوق الترجمة</span>
                    <span className="font-mono tabular-nums text-[#005CB9] dark:text-[#52C4FF] font-bold">{Math.round(styleConfig.backgroundOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="1.0"
                    step="0.05"
                    value={styleConfig.backgroundOpacity}
                    onChange={(e) => onUpdateStyle({ ...styleConfig, backgroundOpacity: Number(e.target.value) })}
                    className="w-full accent-[#0077B6] cursor-pointer"
                  />
                </div>

                {/* Text Color Selection */}
                <div className="space-y-1.5">
                  <span className="text-xs text-[#225159] dark:text-[#96CBD2] font-semibold block">لون النص الأساسي</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { name: 'أبيض', hex: '#ffffff' },
                      { name: 'أصفر سينمائي', hex: '#fef08a' },
                      { name: 'سماوي', hex: '#67e8f9' },
                      { name: 'زمردي', hex: '#6ee7b7' },
                    ].map((color) => (
                      <button
                        key={color.hex}
                        onClick={() => onUpdateStyle({ ...styleConfig, textColor: color.hex })}
                        className={`btn-fx flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                          styleConfig.textColor === color.hex ? 'btn-teal' : 'btn-surface'
                        }`}
                      >
                        <span className="w-3.5 h-3.5 rounded-full border border-black/30 shadow-xs" style={{ backgroundColor: color.hex }} />
                        <span>{color.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Display Toggles */}
                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] cursor-pointer hover:border-[#0077B6] transition-colors">
                  <div>
                    <span className="font-bold text-[#062B31] dark:text-[#F0FAFB] block text-xs">عرض ثنائي اللغة (Bilingual Display)</span>
                    <span className="text-[11px] text-[#225159] dark:text-[#96CBD2]">إظهار لغة الحوار الأصلية بخط أصغر أعلى النص المترجم</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={styleConfig.showDualLanguage}
                    onChange={(e) => onUpdateStyle({ ...styleConfig, showDualLanguage: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0D4A52] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] cursor-pointer hover:border-[#0C822E] transition-colors">
                  <div>
                    <span className="font-bold text-[#062B31] dark:text-[#F0FAFB] block text-xs">وضع النص فقط (Text-Only Mode)</span>
                    <span className="text-[11px] text-[#225159] dark:text-[#96CBD2]">إخفاء الصندوق الخلفي والعبارات التوضيحية</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={styleConfig.minimalistMode}
                    onChange={(e) => onUpdateStyle({ ...styleConfig, minimalistMode: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0C822E] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] cursor-pointer hover:border-[#0077B6] transition-colors">
                  <div>
                    <span className="font-bold text-[#062B31] dark:text-[#F0FAFB] block text-xs">الهوامش الآمنة للبث (Title-Safe 10%)</span>
                    <span className="text-[11px] text-[#225159] dark:text-[#96CBD2]">حماية النص من الاقتطاع عند حواف الشاشة وتصدير MP4</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={styleConfig.safeMargins !== false}
                    onChange={(e) => onUpdateStyle({ ...styleConfig, safeMargins: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0D4A52] cursor-pointer"
                  />
                </label>

                {/* Vertical Position Control */}
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#062B31] dark:text-[#F0FAFB]">موقع الترجمة الرأسي</span>
                    <div className="flex items-center gap-1 bg-[#D2EBEF] dark:bg-[#0E3138] p-1 rounded-xl border border-[#8EC1C9] dark:border-[#1E5B66]">
                      <button
                        onClick={() => onUpdateStyle({ ...styleConfig, position: 'top', verticalPosition: 12 })}
                        className={`btn-fx px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          styleConfig.verticalPosition <= 30 ? 'btn-teal' : 'btn-surface'
                        }`}
                      >
                        أعلى
                      </button>
                      <button
                        onClick={() => onUpdateStyle({ ...styleConfig, position: 'bottom', verticalPosition: 88 })}
                        className={`btn-fx px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          styleConfig.verticalPosition >= 70 ? 'btn-teal' : 'btn-surface'
                        }`}
                      >
                        أسفل
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-[#225159] dark:text-[#96CBD2] tabular-nums font-semibold">
                      <span>أعلى الشاشة (0%)</span>
                      <span className="font-mono text-[#005CB9] dark:text-[#52C4FF] font-bold">{styleConfig.verticalPosition}%</span>
                      <span>أسفل الشاشة (100%)</span>
                    </div>
                    <input
                      type="range"
                      min="5"
                      max="95"
                      step="1"
                      value={styleConfig.verticalPosition}
                      onChange={(e) => onUpdateStyle({ ...styleConfig, position: 'custom', verticalPosition: Number(e.target.value) })}
                      className="w-full accent-[#0077B6] cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] flex items-center justify-between">
          <div className="text-[11px] text-[#225159] dark:text-[#96CBD2] font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#0C822E] dark:text-[#4AD974]" />
            <span>يتم حفظ جميع الإعدادات محلياً وتطبيقها فوراً</span>
          </div>

          <button
            onClick={onClose}
            className="btn-fx btn-emerald px-5 py-2 rounded-xl font-bold text-xs cursor-pointer"
          >
            تطبيق وإغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
