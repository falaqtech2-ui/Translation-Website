import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileText,
  Film,
  Globe,
  Key,
  Mic,
  Moon,
  Play,
  PlusCircle,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Volume2,
  Zap,
} from 'lucide-react';
import { BlogMockupId } from '../types/blog';
import { uiSounds } from '../utils/soundEffects';

interface BlogInteractiveMockupsProps {
  mockupId: BlogMockupId;
}

export const BlogInteractiveMockups: React.FC<BlogInteractiveMockupsProps> = ({ mockupId }) => {
  // Interactive states for realistic step-by-step exploration inside each lesson
  const [selectedTopBtn, setSelectedTopBtn] = useState<string>('new');
  const [simMode, setSimMode] = useState<'full' | 'segment' | 'live'>('full');
  const [simDubbedMix, setSimDubbedMix] = useState<'mix28' | 'solo'>('mix28');
  const [simVadIndex, setSimVadIndex] = useState<number>(4);
  const [simApiStage, setSimApiStage] = useState<'trial' | 'paste' | 'ready'>('trial');
  const [simFont, setSimFont] = useState<'Cairo' | 'Amiri' | 'IBM Plex Sans Arabic'>('Cairo');
  const [simDualSpeaker, setSimDualSpeaker] = useState<boolean>(true);
  const [simGlobalStd, setSimGlobalStd] = useState<boolean>(true);
  const [simQcFixed, setSimQcFixed] = useState<boolean>(false);
  const [simExportFormat, setSimExportFormat] = useState<'srt' | 'vtt' | 'mp4'>('srt');
  const [simStorageView, setSimStorageView] = useState<'local' | 'cloud'>('local');

  const topButtonDescriptions: Record<string, { label: string; detail: string }> = {
    new: {
      label: 'فيديو جديد',
      detail: 'يحفظ الفيديو الحالي في قاعدة بيانات المتصفح أولاً ثم يفرّغ الشاشة لاستقبال ملف جديد دون فقدان عملك.',
    },
    key: {
      label: 'أضف مفتاح API',
      detail: 'يفتح نافذة لصق مفتاح Google Gemini المجاني لرفع الحصة اليومية وتفعيل الترجمة الكاملة.',
    },
    db: {
      label: 'المحفوظات',
      detail: 'يفتح قائمة مشاريعك المحفوظة محلياً داخل المتصفح مع عداد يوضح عدد الفيديوهات المخزنة.',
    },
    auth: {
      label: 'دخول اختياري',
      detail: 'تعمل كل الأدوات بدون تسجيل؛ وهذا الزر اختياري تماماً لمن يريد مزامنة النصوص بحساب Google.',
    },
    dub: {
      label: 'الدبلجة',
      detail: 'يفتح نافذة توليد المسار الصوتي المدبلج المتزامن واختيار المعلق الصوتي.',
    },
    settings: {
      label: 'الإعدادات',
      detail: 'يتيح التحكم في الخط والألوان والموضع واللهجة العربية وتطبيق المعايير العالمية.',
    },
    theme: {
      label: 'نهاري / ليلي',
      detail: 'يبدّل فوراً بين الإضاءة النهارية الهادئة والوضع الليلي الداكن.',
    },
  };

  return (
    <div
      dir="rtl"
      className="my-5 rounded-2xl border border-[#8EC1C9] dark:border-[#1E5C68] bg-[#E8F5F7] dark:bg-[#081F24] overflow-hidden"
    >
      <div className="px-4 py-2.5 bg-[#D2EBEF] dark:bg-[#0E3138] border-b border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between gap-2 text-xs">
        <span className="font-extrabold text-[#062B31] dark:text-white flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#005CB9] dark:text-[#38C6F4]" />
          <span>محاكاة تفاعلية للواجهة — اضغط على العناصر لتجربة شرحها</span>
        </span>
        <span className="text-[11px] text-[#225159] dark:text-[#96CBD2]">نموذج توضيحي</span>
      </div>

      <div className="p-4 sm:p-5 space-y-3 text-xs">
        {mockupId === 'topbar-tour' && (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'new', label: 'فيديو جديد', icon: <PlusCircle className="w-3.5 h-3.5" />, cls: 'btn-sky' },
                { id: 'key', label: 'أضف مفتاح API', icon: <Key className="w-3.5 h-3.5" />, cls: 'btn-orange' },
                { id: 'db', label: 'المحفوظات (2)', icon: <Database className="w-3.5 h-3.5" />, cls: 'btn-cobalt' },
                { id: 'auth', label: 'دخول اختياري', icon: <UserCheck className="w-3.5 h-3.5" />, cls: 'btn-surface' },
                { id: 'dub', label: 'الدبلجة', icon: <Mic className="w-3.5 h-3.5" />, cls: 'btn-indigo' },
                { id: 'settings', label: 'الإعدادات', icon: <Settings className="w-3.5 h-3.5" />, cls: 'btn-teal' },
                { id: 'theme', label: 'نهاري / ليلي', icon: <Moon className="w-3.5 h-3.5" />, cls: 'btn-surface' },
              ].map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    setSelectedTopBtn(btn.id);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer btn-fx ${btn.cls} ${
                    selectedTopBtn === btn.id ? 'ring-2 ring-[#062B31] dark:ring-white' : 'opacity-85'
                  }`}
                >
                  {btn.icon}
                  <span>{btn.label}</span>
                </button>
              ))}
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <div className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] mb-1">
                وظيفة زر «{topButtonDescriptions[selectedTopBtn].label}»:
              </div>
              <p className="text-[#1E4C54] dark:text-[#D5F2F6] leading-relaxed">
                {topButtonDescriptions[selectedTopBtn].detail}
              </p>
            </div>
          </>
        )}

        {mockupId === 'translation-modes' && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'full', label: 'ترجمة كامل الفيديو' },
                  { id: 'segment', label: 'ترجمة مقطع محدد' },
                  { id: 'live', label: 'الترجمة الفورية المباشرة (Live)' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    setSimMode(m.id);
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer btn-fx ${
                    simMode === m.id ? 'btn-teal' : 'btn-surface'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-2">
              {simMode === 'full' && (
                <>
                  <div className="font-extrabold text-[#0C822E] dark:text-[#56D364]">
                    النتيجة في الوضع الكامل: معالجة كل الفيديو من 00:00 للنهاية
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#CBE7EB] dark:bg-[#041518] overflow-hidden">
                    <div className="w-3/4 h-full bg-[#0E9435]" />
                  </div>
                  <p className="text-[#1E4C54] dark:text-[#D5F2F6]">
                    يستخرج التطبيق المسار الصوتي بالكامل ويحفظ كل مقطع منتهٍ فوراً في المتصفح حتى تبلغ النسبة 100%.
                  </p>
                </>
              )}
              {simMode === 'segment' && (
                <>
                  <div className="font-extrabold text-[#C96E00] dark:text-[#FFB340] tabular-nums">
                    النتيجة في وضع المقطع المحدد: تحديد نطاق زمني (02:15 ← 05:30)
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#062B31] dark:text-white">
                    <span>البداية: 02:15</span>
                    <div className="flex-1 h-2 rounded-full bg-[#CBE7EB] dark:bg-[#041518] relative">
                      <div className="absolute right-[25%] left-[35%] top-0 bottom-0 rounded-full bg-[#EB8900]" />
                    </div>
                    <span>النهاية: 05:30</span>
                  </div>
                  <p className="text-[#1E4C54] dark:text-[#D5F2F6]">
                    يترجم الثواني المحددة فقط — مثالي للفيديوهات الطويلة وتوفير استهلاك مفتاح الـ API.
                  </p>
                </>
              )}
              {simMode === 'live' && (
                <>
                  <div className="font-extrabold text-[#005CB9] dark:text-[#38C6F4]">
                    النتيجة في الوضع الفوري (Live): ترجمة استباقية أثناء التشغيل
                  </div>
                  <p className="text-[#1E4C54] dark:text-[#D5F2F6]">
                    بمجرد تشغيل الفيديو يتصل المشغل عبر البث المباشر ليجهّز الدقائق القادمة أمام مؤشر المشاهدة لحظة بلحظة.
                  </p>
                </>
              )}
            </div>
          </>
        )}

        {mockupId === 'player-and-vad' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[#041518] text-white space-y-2.5 border border-[#1C5560]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold flex items-center gap-1.5">
                  <Play className="w-3.5 h-3.5 text-[#38C6F4]" />
                  <span>مازج الصوت المزدوج (الأصلي + الدبلجة)</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      setSimDubbedMix('mix28');
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      simDubbedMix === 'mix28' ? 'bg-[#0077B6] text-white' : 'bg-white/10 text-[#CBEFF4]'
                    }`}
                  >
                    خلفية 28% + دبلجة 100%
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      setSimDubbedMix('solo');
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      simDubbedMix === 'solo' ? 'bg-[#0E9435] text-white' : 'bg-white/10 text-[#CBEFF4]'
                    }`}
                  >
                    كتم الأصلي + دبلجة صافية
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                <div className="p-2 rounded-lg bg-white/5 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Volume2 className="w-3 h-3 text-[#38C6F4]" /> الأصلي
                  </span>
                  <span>{simDubbedMix === 'mix28' ? '28%' : '0%'}</span>
                </div>
                <div className="p-2 rounded-lg bg-white/5 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Mic className="w-3 h-3 text-[#56D364]" /> الدبلجة
                  </span>
                  <span>100%</span>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#062B31] dark:text-white">
                  مخطط الموجة الصوتية (VAD) — اضغط على أي شريط كلام:
                </span>
                <span className="font-mono text-[11px] text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                  الموضع المختار: 00:{(simVadIndex * 5).toString().padStart(2, '0')}
                </span>
              </div>
              <div className="flex items-end gap-1 h-10 px-2 py-1 rounded-lg bg-[#E5F4F7] dark:bg-[#061D22]">
                {[20, 65, 80, 18, 90, 75, 15, 15, 85, 95, 70, 22].map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      setSimVadIndex(i);
                    }}
                    style={{ height: `${h}%` }}
                    title={h < 25 ? 'فترة صمت' : 'منطقة كلام نشط'}
                    className={`flex-1 rounded-sm cursor-pointer transition-colors ${
                      i === simVadIndex
                        ? 'bg-[#EB8900]'
                        : h < 25
                        ? 'bg-[#9CC8CF] dark:bg-[#1A4B54]'
                        : 'bg-[#0077B6] dark:bg-[#38C6F4]'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {mockupId === 'api-key-flow' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'trial', label: '1. التجربة الترحيبية (30 ثانية)' },
                  { id: 'paste', label: '2. لصق مفتاح Gemini المجاني' },
                  { id: 'ready', label: '3. فحص الاتصال والاستكمال' },
                ] as const
              ).map((step) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    setSimApiStage(step.id);
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer btn-fx ${
                    simApiStage === step.id ? 'btn-orange' : 'btn-surface'
                  }`}
                >
                  {step.label}
                </button>
              ))}
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66]">
              {simApiStage === 'trial' && (
                <p className="text-[#1E4C54] dark:text-[#D5F2F6]">
                  تبدأ ترجمة أول 30 ثانية مباشرة لتتأكد من جودة التفريغ واللهجة العربية قبل طلب أي مفتاح.
                </p>
              )}
              {simApiStage === 'paste' && (
                <p className="text-[#1E4C54] dark:text-[#D5F2F6]">
                  تفتح نافذة الزائر رابطاً مباشراً إلى Google AI Studio؛ تنشئ مفتاحاً مجانياً (يبدأ بـ AQ. أو AIza) وتلصقه في الحقل، فيُحفظ محلياً داخل متصفحك فقط.
                </p>
              )}
              {simApiStage === 'ready' && (
                <p className="text-[#0C822E] dark:text-[#56D364] font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>تم التحقق من المفتاح بنجاح — يمكنك الآن ترجمة الفيديو كاملاً بلا انقطاع.</span>
                </p>
              )}
            </div>
          </div>
        )}

        {mockupId === 'subtitle-customizer' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['Cairo', 'IBM Plex Sans Arabic', 'Amiri'] as const).map((font) => (
                <button
                  key={font}
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    setSimFont(font);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer btn-fx ${
                    simFont === font ? 'btn-teal' : 'btn-surface'
                  }`}
                >
                  خط {font}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  setSimDualSpeaker((v) => !v);
                }}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer btn-fx ${
                  simDualSpeaker ? 'btn-cobalt' : 'btn-surface'
                }`}
              >
                فصل المتحدثين: {simDualSpeaker ? 'مفعّل' : 'سطر واحد'}
              </button>
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  setSimGlobalStd((v) => !v);
                }}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer btn-fx ${
                  simGlobalStd ? 'btn-emerald' : 'btn-surface'
                }`}
              >
                معايير Netflix/BBC: {simGlobalStd ? 'مفعّلة' : 'يدوي'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-[#041518] text-center space-y-1 border border-[#1C5560]">
              <div
                style={{ fontFamily: simFont }}
                className="inline-block px-3.5 py-1.5 rounded-lg bg-black/75 text-white text-sm leading-relaxed"
              >
                {simDualSpeaker ? (
                  <>
                    <div>- المتحدث 1: هل وصلت ملفات الترجمة في موعدها؟</div>
                    <div className="text-[#38C6F4]">- المتحدث 2: نعم، وجاهزة للتصدير الآن.</div>
                  </>
                ) : (
                  <div>هل وصلت ملفات الترجمة في موعدها؟ نعم وجاهزة للتصدير الآن.</div>
                )}
              </div>
              <div className="text-[10px] text-[#96CBD2]">
                {simGlobalStd ? 'مقاس متوازن <= 42 حرفاً في السطر لراحة القراءة' : 'عرض حر بدون تقسيم قياسي'}
              </div>
            </div>
          </div>
        )}

        {mockupId === 'transcript-editor-qc' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <div className="flex items-center gap-2 font-bold text-[#062B31] dark:text-white">
                <Search className="w-3.5 h-3.5 text-[#0077B6]" />
                <span>فحص الجودة التلقائي (QC):</span>
                <span className={simQcFixed ? 'text-[#0C822E] dark:text-[#56D364]' : 'text-[#C96E00] dark:text-[#FFB340]'}>
                  {simQcFixed ? 'جميع البطاقات متوافقة 100%' : 'تم رصد سطر طويل (58 حرفاً)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  setSimQcFixed((v) => !v);
                }}
                className={`px-3 py-1 rounded-lg font-bold cursor-pointer btn-fx ${
                  simQcFixed ? 'btn-surface' : 'btn-emerald'
                }`}
              >
                {simQcFixed ? 'إعادة التجربة' : 'مواءمة مع المواصفات العالمية'}
              </button>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-1">
              <div className="text-[11px] font-mono text-[#225159] dark:text-[#96CBD2] tabular-nums">
                00:14.2 ← 00:18.0
              </div>
              <div className="font-bold text-[#062B31] dark:text-white">
                {simQcFixed ? (
                  <>
                    <div>نعمل اليوم على تجهيز النسخة العربية الكاملة</div>
                    <div>من الدرس التعليمي للجمهور.</div>
                  </>
                ) : (
                  'نعمل اليوم على تجهيز النسخة العربية الكاملة من الدرس التعليمي للجمهور دون تقطيع'
                )}
              </div>
            </div>
          </div>
        )}

        {mockupId === 'dubbing-and-export' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'srt', label: 'تصدير SRT (RTL)', icon: <FileText className="w-3.5 h-3.5" /> },
                  { id: 'vtt', label: 'تصدير VTT للويب', icon: <Globe className="w-3.5 h-3.5" /> },
                  { id: 'mp4', label: 'حرق الترجمة داخل MP4', icon: <Film className="w-3.5 h-3.5" /> },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    setSimExportFormat(fmt.id);
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer btn-fx ${
                    simExportFormat === fmt.id ? 'btn-emerald' : 'btn-surface'
                  }`}
                >
                  {fmt.icon}
                  <span>{fmt.label}</span>
                </button>
              ))}
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="font-extrabold text-[#062B31] dark:text-white">
                  {simExportFormat === 'srt' && 'ملف ترجمة قياسي (.srt) متوافق مع YouTube وPremiere'}
                  {simExportFormat === 'vtt' && 'ملف ترجمة ويب (.vtt) متوافق مع مشغلات HTML5'}
                  {simExportFormat === 'mp4' && 'ملف فيديو نهائي (.mp4) بالترجمة مدمجة بالصوت والصورة'}
                </div>
                <div className="text-[11px] text-[#225159] dark:text-[#96CBD2]">
                  {simExportFormat === 'mp4'
                    ? 'يُخرج الفيديو بنفس الخط والألوان التي اخترتها في الإعدادات.'
                    : 'يتم تنزيل الملف خلال لحظة واحدة من متصفحك دون انتظار.'}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 font-bold text-[#0C822E] dark:text-[#56D364]">
                <Download className="w-3.5 h-3.5" /> جاهز للتنزيل
              </span>
            </div>
          </div>
        )}

        {mockupId === 'storage-and-sync' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  setSimStorageView('local');
                }}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer btn-fx ${
                  simStorageView === 'local' ? 'btn-cobalt' : 'btn-surface'
                }`}
              >
                الحفظ التلقائي في المتصفح (IndexedDB)
              </button>
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  setSimStorageView('cloud');
                }}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer btn-fx ${
                  simStorageView === 'cloud' ? 'btn-teal' : 'btn-surface'
                }`}
              >
                المزامنة الاختيارية بحساب Google
              </button>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-1">
              {simStorageView === 'local' ? (
                <>
                  <div className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" /> يعمل تلقائياً بدون تسجيل دخول
                  </div>
                  <p className="text-[#1E4C54] dark:text-[#D5F2F6]">
                    يُحفظ مشروعك وبطاقاته بعد كل مقطع في متصفحك مع خيار تصدير/استيراد ملف JSON احتياطي.
                  </p>
                </>
              ) : (
                <>
                  <div className="font-extrabold text-[#0C822E] dark:text-[#56D364] flex items-center gap-1.5">
                    <Zap className="w-4 h-4" /> مزامنة النصوص عبر أجهزتك فقط
                  </div>
                  <p className="text-[#1E4C54] dark:text-[#D5F2F6]">
                    تنتقل بطاقات الترجمة بين حاسوبك وهاتفك بأمان، بينما تبقى ملفات الفيديو الأصلية على جهازك وحده.
                  </p>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
