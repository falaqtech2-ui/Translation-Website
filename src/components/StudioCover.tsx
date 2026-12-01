import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  Globe,
  Layers,
  Mic,
  Play,
  Sliders,
  Volume2,
  Waves,
} from 'lucide-react';
import {
  CapabilityDrawingASR,
  CapabilityDrawingDubbing,
  CapabilityDrawingExport,
  FaqEmblemDrawing,
  WorkflowStepDrawing,
} from './StudioCoverArtwork';
import { uiSounds } from '../utils/soundEffects';

export interface StudioCoverProps {
  onStartWorkspace: () => void;
  onOpenBlog: (slug?: string) => void;
  onOpenDialectModal: () => void;
  onOpenStyleSettings: () => void;
  onOpenDubbingModal: () => void;
}

type CoverDialectId = 'msa' | 'egyptian' | 'saudi' | 'levantine' | 'english';
type CoverExportPresetId = 'srt' | 'vtt' | 'mp4';

interface CoverPreviewScene {
  id: number;
  timeLabel: string;
  rangeLabel: string;
  stageTitle: string;
  speakerLabel: string;
  waveformSlice: [number, number];
  lines: Record<CoverDialectId, string>;
}

const COVER_DIALECT_OPTIONS: Array<{
  id: CoverDialectId;
  label: string;
  dir: 'rtl' | 'ltr';
  tag: string;
}> = [
  { id: 'msa', label: 'العربية الفصحى', dir: 'rtl', tag: 'فصحى معيارية' },
  { id: 'egyptian', label: 'المصرية', dir: 'rtl', tag: 'لهجة مصرية' },
  { id: 'saudi', label: 'السعودية', dir: 'rtl', tag: 'لهجة سعودية' },
  { id: 'levantine', label: 'الشامية', dir: 'rtl', tag: 'لهجة شامية' },
  { id: 'english', label: 'English', dir: 'ltr', tag: 'US / Global' },
];

const COVER_PREVIEW_SCENES: CoverPreviewScene[] = [
  {
    id: 0,
    timeLabel: '00:08.4',
    rangeLabel: '00:08.4 → 00:13.2',
    stageTitle: 'كشف الكلام واللغة تلقائياً',
    speakerLabel: 'المتحدث 1',
    waveformSlice: [1, 8],
    lines: {
      msa: 'مرحباً بكم؛ سنستعرض اليوم أحدث تقنيات الترجمة الفورية بدقة متناهية.',
      egyptian: 'أهلاً بكم، النهارده هنشوف أحدث تقنيات الترجمة الفورية بدقة عالية جداً.',
      saudi: 'حياكم الله، اليوم بنستعرض أحدث تقنيات الترجمة الفورية بدقة ممتازة.',
      levantine: 'أهلاً فيكم، اليوم رح نشوف أحدث تقنيات الترجمة الفورية بدقة كتير عالية.',
      english: 'Welcome; today we explore real-time AI subtitling with frame-accurate sync.',
    },
  },
  {
    id: 1,
    timeLabel: '00:14.8',
    rangeLabel: '00:14.8 → 00:19.6',
    stageTitle: 'تضخيم الهمس وفصل المتحدثين',
    speakerLabel: 'المتحدث 2',
    waveformSlice: [9, 17],
    lines: {
      msa: 'يلتقط المحرك حتى الهمسات الخافتة ويفصل أصوات المتحدثين تلقائياً.',
      egyptian: 'المحرك بيلقط حتى الكلام الهادي وبيفصل صوت كل متكلم لوحده تلقائياً.',
      saudi: 'النظام يلقط حتى الصوت الخافت ويفصل بين المتحدثين بشكل تلقائي.',
      levantine: 'المحرك بيلتقط حتى الهمس الخفيف وبيفصل أصوات المتحدثين لحالهم.',
      english: 'Acoustic VAD captures soft whispers and separates each speaker cleanly.',
    },
  },
  {
    id: 2,
    timeLabel: '00:21.5',
    rangeLabel: '00:21.5 → 00:26.0',
    stageTitle: 'مكساج الدبلجة وتصدير MP4',
    speakerLabel: 'الراوي + الخلفية',
    waveformSlice: [18, 26],
    lines: {
      msa: 'الآن يصبح الفيديو جاهزاً بالتزامن الصوتي وملفات SRT وMP4 المدمجة.',
      egyptian: 'وكده الفيديو جاهز بالدبلجة المتظبطة وملفات SRT وMP4 على طول.',
      saudi: 'الحين الفيديو جاهز مع الدبلجة المتزامنة وتصدير SRT وMP4 مباشرة.',
      levantine: 'هيك الفيديو صار جاهز مع الدبلجة المتزامنة وتصدير SRT وMP4.',
      english: 'Your video is ready with synced dubbing and instant SRT or MP4 export.',
    },
  },
];

const WAVEFORM_BARS = [
  16, 28, 42, 34, 22, 46, 38, 24, 14, 18, 36, 48, 30, 16, 40, 44, 28, 12, 26, 46, 52, 36, 22, 42, 32, 20, 34, 24,
];

const BENTO_DIALECT_SAMPLES: Array<{ id: string; name: string; sample: string }> = [
  { id: 'msa', name: 'الفصحى', sample: '«سأبدأ الآن في مراجعة المشهد بدقة عالية.»' },
  { id: 'egy', name: 'المصرية', sample: '«هبدأ دلوقتي أراجع المشهد ده بدقة عالية.»' },
  { id: 'sau', name: 'السعودية', sample: '«ببدأ الحين أراجع هالمشهد بدقة عالية.»' },
  { id: 'lev', name: 'الشامية', sample: '«رح بلّش هلق راجع هاد المشهد بدقة عالية.»' },
  { id: 'yem', name: 'اليمنية', sample: '«ببدأ ذلحين أراجع هذا المشهد بدقة عالية.»' },
];

const EXPORT_PRESET_DETAILS: Record<
  CoverExportPresetId,
  { label: string; title: string; spec: string; previewStyle: string }
> = {
  srt: {
    label: 'SRT قياسي',
    title: 'ملف ترجمة نصي عالمي (SubRip)',
    spec: 'متوافق مع يوتيوب، VLC، وبرامج المونتاج مع ترميز زمني بالمللي ثانية.',
    previewStyle: 'ترجمة عالية الوضوح مع حدود داكنة وتباين مضمون',
  },
  vtt: {
    label: 'WebVTT',
    title: 'ملف ويب تفاعلي (HTML5 Track)',
    spec: 'يدعم تنسيقات المتصفح المباشرة وعرض اللغات من اليمين لليسار RTL بسلاسة.',
    previewStyle: 'عرض مرن متجاوب مع شاشات الهاتف وسطح المكتب',
  },
  mp4: {
    label: 'MP4 مدمج',
    title: 'حرق الترجمة مباشرة داخل الفيديو',
    spec: 'يُنتج ملف MP4 جاهزاً للنشر على الشبكات الاجتماعية مع الحفاظ على الخط واللون.',
    previewStyle: 'إطار سينمائي آمن وفق معايير Netflix وBBC للمسافات',
  },
};

const WORKFLOW_CARDS: Array<{
  step: '01' | '02' | '03' | '04';
  title: string;
  description: string;
  blogSlug: string;
  accentText: string;
  activeBorder: string;
}> = [
  {
    step: '01',
    title: '01. رفع الفيديو من جهازك',
    description:
      'اضغط على زر الرفع أو اسحب أي ملف فيديو إلى منطقة المشغل؛ يستخرج المتصفح مسار الصوت تلقائياً دون رفع الفيديو لخوادم دائمة.',
    blogSlug: 'upload-and-translation-modes',
    accentText: 'text-[#005CB9] dark:text-[#38C6F4]',
    activeBorder: 'hover:border-[#0086C9] dark:hover:border-[#38C6F4]',
  },
  {
    step: '02',
    title: '02. اختيار اللغة واللهجة',
    description:
      'حدّد لغة الفيديو ولغة الترجمة واللهجة العربية المفضلة، واختر بين ترجمة الفيلم كاملاً أو مقطع محدد أو البث الفوري المباشر.',
    blogSlug: 'studio-interface-tour',
    accentText: 'text-[#0C822E] dark:text-[#56D364]',
    activeBorder: 'hover:border-[#0C822E] dark:hover:border-[#56D364]',
  },
  {
    step: '03',
    title: '03. المراجعة والتحرير الذكي',
    description:
      'راجع بطاقات الحوار المتزامنة بجانب الفيديو، وعدّل الكلمات أو الألوان والخطوط وشغّل فحص الجودة (QC) بضغطة واحدة.',
    blogSlug: 'transcript-editing-and-quality-control',
    accentText: 'text-[#C96E00] dark:text-[#FFB340]',
    activeBorder: 'hover:border-[#C96E00] dark:hover:border-[#FFB340]',
  },
  {
    step: '04',
    title: '04. الدبلجة والتصدير النهائي',
    description:
      'صدّر ملفات SRT وVTT أو أنشئ مسار دبلجة WAV متزامن، أو ادمج الترجمة مباشرة داخل ملف فيديو MP4 جاهز للنشر.',
    blogSlug: 'dubbing-and-final-export',
    accentText: 'text-[#2D2A7D] dark:text-[#A39FFF]',
    activeBorder: 'hover:border-[#4844AD] dark:hover:border-[#A39FFF]',
  },
];

interface FaqItem {
  id: string;
  category: 'technical' | 'privacy';
  categoryLabel: string;
  question: string;
  answer: string;
  quickTip: string;
  blogSlug: string;
}

const COVER_FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-formats',
    category: 'technical',
    categoryLabel: 'التقنية والتنسيقات',
    question: 'ما هي صيغ الفيديو والصوت التي يدعمها TranslatAR Studio؟',
    answer:
      'يدعم الاستوديو معظم صيغ الفيديو القياسية مباشرة من جهازك مثل MP4 وMOV وMKV وWEBM وAVI. بعد رفع الفيديو، يستخرج المحرك مسار الصوت تلقائياً بدقة 16kHz ويقسّمه بذكاء للتعامل مع المقاطع القصيرة والأفلام الطويلة بسلاسة.',
    quickTip: 'نصيحة سريعة: للملفات الكبيرة جداً يمكنك استخدام وضع ترجمة مقطع محدد لاختبار الدقة في ثوانٍ.',
    blogSlug: 'upload-and-translation-modes',
  },
  {
    id: 'faq-dialects',
    category: 'technical',
    categoryLabel: 'التقنية والتنسيقات',
    question: 'هل يدعم التطبيق ترجمة الفيديوهات إلى اللهجات العربية أم الفصحى فقط؟',
    answer:
      'يدعم التطبيق كلاً من اللغة العربية الفصحى واللهجات العربية المتنوعة (المصرية، السعودية، اللبنانية، السورية، واليمنية)، بالإضافة إلى الترجمة من وإلى عشرات اللغات العالمية مثل الإنجليزية والفرنسية والإسبانية والتركية واليابانية.',
    quickTip: 'نصيحة سريعة: يمكنك تبديل اللهجة لاحقاً من شريط اللغات أعلى المشغل قبل بدء المعالجة.',
    blogSlug: 'subtitle-appearance-dialects-standards',
  },
  {
    id: 'faq-dubbing',
    category: 'technical',
    categoryLabel: 'التقنية والتنسيقات',
    question: 'كيف تعمل ميزة الدبلجة الصوتية المتزامنة وتصدير الفيديو المدمج؟',
    answer:
      'بعد توليد بطاقات الترجمة ومراجعتها، يمكنك تشغيل أداة الدبلجة لتوليد مسار صوتي ناطق متطابق مع التوقيت الزمني لكل جملة مع موازنة الصوت الأصلي، كما يمكنك تصدير ملفات SRT وVTT وTXT أو حرق الترجمة مباشرة داخل ملف فيديو MP4.',
    quickTip: 'نصيحة سريعة: اضبط صوت الخلفية الأصلية على 28% للحفاظ على أجواء الفيلم مع وضوح الدبلجة.',
    blogSlug: 'dubbing-and-final-export',
  },
  {
    id: 'faq-privacy',
    category: 'privacy',
    categoryLabel: 'الخصوصية والحفظ',
    question: 'هل يتم حفظ فيديوهاتي على خوادم الموقع أم تبقى خاصة على جهازي؟',
    answer:
      'تُعالج ملفات الفيديو وتُحفظ مسودات الترجمة ومشاريعك ومفاتيح API الخاصة بك محلياً داخل متصفحك عبر IndexedDB وLocalStorage، ولا نحتفظ بنسخ دائمة من ملفات الفيديو الأصلية على خوادمنا. وتتوفر المزامنة السحابية الاختيارية لنصوص المشاريع فقط.',
    quickTip: 'نصيحة سريعة: افتح نافذة «المحفوظات» من الشريط الرئيسي لاستعادة أي مشروع سابق فوراً.',
    blogSlug: 'browser-database-and-cloud-sync',
  },
  {
    id: 'faq-usage',
    category: 'privacy',
    categoryLabel: 'الخصوصية والحقوق',
    question: 'هل أحتاج إلى إنشاء حساب لاستخدام الاستوديو أو كتابة التعليقات؟',
    answer:
      'لا، جميع أدوات الترجمة والتصدير والتعليقات تعمل مباشرة دون تسجيل دخول إجباري، مع تجربة ترحيبية مجانية لأول 30 ثانية أو إضافة مفتاح Google Gemini المجاني. تسجيل الدخول بحساب Google ميزة اختيارية تماماً للمزامنة السحابية.',
    quickTip: 'نصيحة سريعة: يمكنك تجربة أول 30 ثانية من أي فيديو فوراً قبل إدخال مفتاح API.',
    blogSlug: 'api-key-and-models-guide',
  },
  {
    id: 'faq-rights',
    category: 'privacy',
    categoryLabel: 'الخصوصية والحقوق',
    question: 'ما هي ضوابط حقوق النشر عند استخدام الاستوديو؟',
    answer:
      'التطبيق أداة إنتاجية وتعليمية لترجمة ودبلجة الملفات التي ترفعها بنفسك من جهازك، ولا يستضيف أو يوزّع أفلاماً أو محتوى مقرصناً. يلتزم المستخدم برفع المقاطع التي يملك حقوقها أو يملك تصريحاً قانونياً بترجمتها.',
    quickTip: 'نصيحة سريعة: راجع صفحة شروط الاستخدام من الشريط العلوي للاطلاع على كامل الضوابط.',
    blogSlug: 'studio-interface-tour',
  },
];

export const StudioCover: React.FC<StudioCoverProps> = ({
  onStartWorkspace,
  onOpenBlog,
  onOpenDialectModal,
  onOpenStyleSettings,
  onOpenDubbingModal,
}) => {
  const [selectedDialect, setSelectedDialect] = useState<CoverDialectId>('msa');
  const [selectedSceneIdx, setSelectedSceneIdx] = useState<number>(0);
  const [isDubbingMixActive, setIsDubbingMixActive] = useState<boolean>(true);

  const [activeBentoDialect, setActiveBentoDialect] = useState<string>('msa');
  const [mixerBalanceMode, setMixerBalanceMode] = useState<'cinema' | 'voice-only'>('cinema');
  const [exportPreset, setExportPreset] = useState<CoverExportPresetId>('mp4');

  const [faqFilter, setFaqFilter] = useState<'all' | 'technical' | 'privacy'>('all');
  const [expandedFaqTipId, setExpandedFaqTipId] = useState<string | null>(null);

  const activeScene = COVER_PREVIEW_SCENES[selectedSceneIdx] || COVER_PREVIEW_SCENES[0];
  const activeDialectMeta =
    COVER_DIALECT_OPTIONS.find((d) => d.id === selectedDialect) || COVER_DIALECT_OPTIONS[0];

  const activeBentoSample =
    BENTO_DIALECT_SAMPLES.find((item) => item.id === activeBentoDialect) || BENTO_DIALECT_SAMPLES[0];

  const activeExportMeta = EXPORT_PRESET_DETAILS[exportPreset];

  const filteredFaqs =
    faqFilter === 'all'
      ? COVER_FAQ_ITEMS
      : COVER_FAQ_ITEMS.filter((item) => item.category === faqFilter);

  return (
    <section
      dir="rtl"
      id="studio-cover"
      aria-labelledby="cover-hero-heading"
      className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-sm overflow-hidden transition-colors duration-200"
    >
      {/* 1. Modern Split Editorial Hero + Interactive Live Studio Simulator */}
      <div className="relative p-5 sm:p-8 lg:p-10 bg-gradient-to-b from-[#E0F2F5] via-[#EAF7F9] to-[#F2FAFB] dark:from-[#0B2D34] dark:via-[#09262C] dark:to-[#092328] border-b border-[#9CC8CF] dark:border-[#1C5560]">
        {/* Top Quiet Context Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-5 mb-7 border-b border-[#9CC8CF]/75 dark:border-[#1C5560]">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#1E4C54] dark:text-[#96CBD2]">
            <span>استوديو ترجمة ودبلجة الفيديو بالذكاء الاصطناعي</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">MP4 / MOV / MKV / WEBM</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline font-mono">SRT / VTT / WAV</span>
          </div>

          <div className="text-xs font-bold text-[#0D4A52] dark:text-[#7AD9F5]">
            معالجة محلية آمنة داخل المتصفح · بدون تثبيت برامج
          </div>
        </div>

        {/* Balanced 2-Column Hero Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-9 items-stretch">
          {/* Right Column (RTL Start): Editorial Proposition, Single Dominant CTA, Proof Figures */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="text-xs font-extrabold text-[#005CB9] dark:text-[#38C6F4] tracking-wide">
                منصة الترجمة العربية والدبلجة الذكية
              </div>

              <h1
                id="cover-hero-heading"
                style={{ textWrap: 'balance' }}
                className="font-display text-2xl sm:text-3xl lg:text-[2.4rem] font-extrabold leading-[1.25] text-[#062B31] dark:text-white tracking-tight"
              >
                ترجم ودبلج أي فيديو باللهجة التي تريدها بدقة استوديو متكاملة
              </h1>

              <p className="text-sm sm:text-base leading-relaxed text-[#1E4C54] dark:text-[#C5EAEF]">
                ارفع ملف الفيديو من جهازك ليقوم الاستوديو باستخراج الصوت بدقة 16kHz، تفريغ الحوار والهمسات بالمللي ثانية، وترجمتها إلى الفصحى أو اللهجات العربية وأكثر من 40 لغة مع دبلجة ناطقة وتصدير مباشر.
              </p>

              {/* Quantitative Metrics Row */}
              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#9CC8CF]/80 dark:border-[#1C5560]">
                <div>
                  <div className="text-lg sm:text-xl font-extrabold text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                    +40 لغة
                  </div>
                  <div className="text-[11px] font-semibold text-[#225159] dark:text-[#96CBD2]">
                    مع 6 لهجات عربية
                  </div>
                </div>
                <div>
                  <div className="text-lg sm:text-xl font-extrabold text-[#0C822E] dark:text-[#56D364] tabular-nums">
                    4 صيغ
                  </div>
                  <div className="text-[11px] font-semibold text-[#225159] dark:text-[#96CBD2]">
                    SRT · VTT · WAV · MP4
                  </div>
                </div>
                <div>
                  <div className="text-lg sm:text-xl font-extrabold text-[#C96E00] dark:text-[#FFB340]">
                    100% محلي
                  </div>
                  <div className="text-[11px] font-semibold text-[#225159] dark:text-[#96CBD2]">
                    حفظ IndexedDB خاص
                  </div>
                </div>
              </div>
            </div>

            {/* Primary CTA + Quiet Tutorial Link */}
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    onStartWorkspace();
                  }}
                  className="px-7 py-3.5 rounded-xl text-sm sm:text-base font-extrabold flex items-center gap-2.5 cursor-pointer btn-fx btn-teal"
                >
                  <Play className="w-4 h-4" />
                  <span>ابدأ الآن</span>
                </button>

                <a
                  href="/blog"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    uiSounds.playAction();
                    onOpenBlog();
                  }}
                  className="px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 text-[#0D4A52] dark:text-[#CBEFF4] hover:underline underline-offset-4"
                >
                  <BookOpen className="w-4 h-4 text-[#0077B6] dark:text-[#38C6F4]" />
                  <span>تصفح الدروس التعليمية (8 شروحات)</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </a>
              </div>

              <p className="text-[11.5px] font-medium text-[#2E626B] dark:text-[#8DC4CC]">
                تبدأ التجربة مباشرة دون تسجيل إلزامي · جرّب المعاينة التفاعلية بجانبك لاختيار اللهجة والمزج الصوتي.
              </p>
            </div>
          </div>

          {/* Left Column (RTL End): Interactive Live Cinema & Waveform Preview Stage */}
          <div className="lg:col-span-7 flex flex-col">
            <div className="h-full rounded-2xl bg-white/90 dark:bg-[#061D22] border border-[#8EC1C9] dark:border-[#1E5B66] shadow-md overflow-hidden flex flex-col justify-between">
              {/* Interactive Control Header Bar */}
              <div className="px-4 py-3 bg-[#D7EEF2] dark:bg-[#0D3037] border-b border-[#9CC8CF] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#062B31] dark:text-white">
                  <Film className="w-4 h-4 text-[#0077B6] dark:text-[#38C6F4]" />
                  <span>معاينة حية لمحرك الاستوديو</span>
                </div>

                {/* Live Dialect Switcher Tabs */}
                <div
                  role="tablist"
                  aria-label="تجربة اللهجات واللغات في المعاينة"
                  className="flex flex-wrap items-center gap-1"
                >
                  {COVER_DIALECT_OPTIONS.map((opt) => {
                    const isActive = opt.id === selectedDialect;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => {
                          uiSounds.playAction();
                          setSelectedDialect(opt.id);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                          isActive
                            ? 'btn-fx btn-teal'
                            : 'text-[#062B31] dark:text-[#CBEFF4] hover:bg-white/75 dark:hover:bg-[#134650]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cinema Frame + Synchronized Dialogue Preview */}
              <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between">
                {/* Video Screen Stage */}
                <div className="relative rounded-xl bg-[#052026] border border-[#19626C] p-4 sm:p-5 min-h-[190px] flex flex-col justify-between overflow-hidden">
                  {/* Subtle Geometric Lighting Rays inside Dark Cinema Stage */}
                  <svg
                    viewBox="0 0 600 220"
                    aria-hidden="true"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
                  >
                    <path d="M0 220 L140 0 L240 0 L95 220 Z" fill="#0D4A52" />
                    <path d="M310 220 L430 0 L520 0 L410 220 Z" fill="#005CB9" opacity="0.45" />
                  </svg>

                  {/* Top Frame Info Row */}
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#CBEFF4]">
                    <span className="font-bold">
                      {activeScene.stageTitle} · {activeDialectMeta.tag}
                    </span>
                    <span className="font-mono text-[#7AD9F5] tabular-nums">
                      {activeScene.rangeLabel}
                    </span>
                  </div>

                  {/* Center Enter-Studio Play Button */}
                  <div className="relative z-10 my-3 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        uiSounds.playAction();
                        onStartWorkspace();
                      }}
                      className="group flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#0D4A52]/90 hover:bg-[#0077B6] border border-[#38C6F4]/70 text-white text-xs font-extrabold cursor-pointer transition-[background-color,transform] duration-150 hover:-translate-y-0.5"
                    >
                      <span className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center">
                        <Play className="w-3.5 h-3.5" />
                      </span>
                      <span>تشغيل في مساحة العمل</span>
                    </button>
                  </div>

                  {/* Dynamic Subtitle Overlay Box */}
                  <div className="relative z-10 mx-auto w-full max-w-xl rounded-lg bg-[#031417]/92 border border-[#1E5B66] px-4 py-2.5 text-center">
                    <p
                      dir={activeDialectMeta.dir}
                      className="text-xs sm:text-sm font-extrabold text-white leading-relaxed"
                    >
                      {activeScene.lines[selectedDialect]}
                    </p>
                    <div className="mt-1 flex items-center justify-center gap-2 text-[10px] font-semibold text-[#7AD9F5]">
                      <span>{activeScene.speakerLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {isDubbingMixActive ? 'دبلجة ناطقة 100% + خلفية 28%' : 'ترجمة نصية متزامنة'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Interactive Timeline Scenes + Waveform Scrubber + Dubbing Toggle */}
                <div className="space-y-3">
                  {/* 3 Clickable Scene Selector Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {COVER_PREVIEW_SCENES.map((scene, idx) => {
                      const isCurrent = idx === selectedSceneIdx;
                      return (
                        <button
                          key={scene.id}
                          type="button"
                          onClick={() => {
                            uiSounds.playAction();
                            setSelectedSceneIdx(idx);
                          }}
                          className={`text-right rounded-xl px-3 py-2 border cursor-pointer transition-colors duration-150 ${
                            isCurrent
                              ? 'bg-[#D2EBEF] dark:bg-[#103A42] border-[#0077B6] dark:border-[#38C6F4]'
                              : 'bg-[#F2FAFB] dark:bg-[#092328] border-[#9CC8CF] dark:border-[#1C5560] hover:border-[#0086C9]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono font-bold text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                            <span>{scene.timeLabel}</span>
                            <span>{scene.speakerLabel}</span>
                          </div>
                          <div className="text-[11px] font-extrabold text-[#062B31] dark:text-white mt-0.5 truncate">
                            {scene.stageTitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Interactive Acoustic Waveform & Dubbing Mixer Bar */}
                  <div className="rounded-xl bg-[#E8F5F7] dark:bg-[#0C2B32] border border-[#9CC8CF] dark:border-[#1E5B66] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                      <Waves className="w-4 h-4 text-[#0077B6] dark:text-[#38C6F4] shrink-0" />
                      <div
                        className="flex items-end gap-1 h-7 flex-1"
                        role="group"
                        aria-label="الموجة الصوتية التفاعلية"
                      >
                        {WAVEFORM_BARS.map((height, barIdx) => {
                          const [startIdx, endIdx] = activeScene.waveformSlice;
                          const inActiveRange = barIdx >= startIdx && barIdx <= endIdx;
                          const targetScene = barIdx < 9 ? 0 : barIdx < 18 ? 1 : 2;
                          return (
                            <button
                              key={barIdx}
                              type="button"
                              aria-label={`الانتقال إلى اللقطة ${targetScene + 1}`}
                              onClick={() => {
                                uiSounds.playAction();
                                setSelectedSceneIdx(targetScene);
                              }}
                              style={{ height: `${Math.max(22, Math.round((height / 52) * 100))}%` }}
                              className={`flex-1 min-w-[3px] rounded-sm cursor-pointer transition-colors duration-150 ${
                                inActiveRange
                                  ? 'bg-[#C96E00] dark:bg-[#FFB340]'
                                  : 'bg-[#0077B6]/55 dark:bg-[#38C6F4]/55 hover:bg-[#0086C9]'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    {/* Interactive Audio Dubbing Mix Switch */}
                    <button
                      type="button"
                      onClick={() => {
                        uiSounds.playAction();
                        setIsDubbingMixActive((v) => !v);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 btn-fx ${
                        isDubbingMixActive ? 'btn-emerald' : 'btn-surface'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{isDubbingMixActive ? 'مكساج الدبلجة مفعّل' : 'تفعيل مكساج الدبلجة'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Asymmetric Bento Grid: Studio Capabilities Showcase */}
      <div className="p-5 sm:p-7 lg:p-8 space-y-9">
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#005CB9] dark:text-[#38C6F4]">
                <Layers className="w-4 h-4" />
                <span>دليل الاستوديو التفاعلي</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#062B31] dark:text-white">
                ماذا يقدّم لك TranslatAR Studio في كل مرحلة؟
              </h2>
            </div>

            <a
              href="/blog"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                uiSounds.playAction();
                onOpenBlog();
              }}
              className="text-xs font-extrabold text-[#005CB9] dark:text-[#38C6F4] hover:underline flex items-center gap-1"
            >
              <span>دليل الشرح المفصل لكل زر</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Asymmetric 12-Column Bento Layout (7 + 5, then 5 + 7) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Bento Card 01 (Wide Marquee - 7 cols): ASR + Whisper Amplification */}
            <article className="lg:col-span-7 rounded-2xl bg-white/90 dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1E5B66] overflow-hidden flex flex-col justify-between transition-colors">
              <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                <div className="md:col-span-6 space-y-2">
                  <div className="text-[11px] font-bold text-[#225159] dark:text-[#96CBD2] tabular-nums">
                    01 · ضبط زمني بالمللي ثانية · فصل المتحدثين
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#062B31] dark:text-white">
                    تفريغ وترجمة دقيقة بالكلام والهمسات
                  </h3>
                  <p className="text-xs sm:text-[13px] leading-relaxed text-[#1E4C54] dark:text-[#CBEFF4]">
                    تحليل متقدم للمسار الصوتي بدقة 16kHz مع تضخيم الكلام الخافت وفصل أصوات المتحدثين تلقائياً لتخرج كل جملة متطابقة مع حركة الشفاه على الشاشة.
                  </p>
                </div>
                <div className="md:col-span-6">
                  <CapabilityDrawingASR />
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 bg-[#E8F5F7] dark:bg-[#0C2B32] border-t border-[#9CC8CF]/80 dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#2E626B] dark:text-[#8DC4CC]">
                  التقاط الهمسات · تخطي الصمت التلقائي (VAD) · فحص جودة فوري
                </span>
                <div className="flex items-center gap-2.5">
                  <a
                    href="/blog/video-player-and-vad-guide"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      uiSounds.playAction();
                      onOpenBlog('video-player-and-vad-guide');
                    }}
                    className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] hover:underline whitespace-nowrap"
                  >
                    الشرح
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      onStartWorkspace();
                    }}
                    className="px-3.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-teal whitespace-nowrap"
                  >
                    <Play className="w-3 h-3" />
                    <span>ابدأ في المشغل</span>
                  </button>
                </div>
              </div>
            </article>

            {/* Bento Card 02 (Interactive Dialect Switcher - 5 cols) */}
            <article className="lg:col-span-5 rounded-2xl bg-white/90 dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1E5B66] overflow-hidden flex flex-col justify-between transition-colors">
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-[#225159] dark:text-[#96CBD2] tabular-nums">
                    02 · +40 لغة عالمية · 6 لهجات عربية
                  </div>
                  <Globe className="w-4 h-4 text-[#0077B6] dark:text-[#38C6F4]" />
                </div>

                <h3 className="text-sm sm:text-base font-extrabold text-[#062B31] dark:text-white">
                  فهم اللهجات العربية والترجمة السياقية
                </h3>

                {/* Interactive Dialect Buttons */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {BENTO_DIALECT_SAMPLES.map((d) => {
                    const isSelected = d.id === activeBentoDialect;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          uiSounds.playAction();
                          setActiveBentoDialect(d.id);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          isSelected
                            ? 'btn-fx btn-orange'
                            : 'bg-[#E5F4F7] dark:bg-[#0E3138] text-[#062B31] dark:text-[#CBEFF4] border border-[#9CC8CF] dark:border-[#1E5B66]'
                        }`}
                      >
                        {d.name}
                      </button>
                    );
                  })}
                </div>

                {/* Live Dialect Output Phrase */}
                <div className="rounded-xl bg-[#EBF7F8] dark:bg-[#0A2930] border border-[#9CC8CF]/80 dark:border-[#1C5560] px-3.5 py-2.5">
                  <div className="text-[10.5px] font-bold text-[#2E626B] dark:text-[#8DC4CC]">
                    نموذج صياغة باللهجة ({activeBentoSample.name}):
                  </div>
                  <div className="text-xs sm:text-[13px] font-extrabold text-[#062B31] dark:text-white mt-1">
                    {activeBentoSample.sample}
                  </div>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 bg-[#E8F5F7] dark:bg-[#0C2B32] border-t border-[#9CC8CF]/80 dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#2E626B] dark:text-[#8DC4CC]">
                  تبديل عكسي فوري بين اللغات
                </span>
                <div className="flex items-center gap-2.5">
                  <a
                    href="/blog/subtitle-appearance-dialects-standards"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      uiSounds.playAction();
                      onOpenBlog('subtitle-appearance-dialects-standards');
                    }}
                    className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] hover:underline whitespace-nowrap"
                  >
                    الشرح
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      onOpenDialectModal();
                    }}
                    className="px-3.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer btn-fx btn-teal whitespace-nowrap"
                  >
                    اختر اللهجة العربية
                  </button>
                </div>
              </div>
            </article>

            {/* Bento Card 03 (Interactive Audio Dubbing Mixer - 5 cols) */}
            <article className="lg:col-span-5 rounded-2xl bg-white/90 dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1E5B66] overflow-hidden flex flex-col justify-between transition-colors">
              <div className="p-4 sm:p-5 space-y-3">
                <CapabilityDrawingDubbing />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#062B31] dark:text-white">
                    دبلجة صوتية ومكساج سينمائي فوري
                  </h3>

                  {/* Interactive Preset Switch */}
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#D2EBEF] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
                    <button
                      type="button"
                      onClick={() => {
                        uiSounds.playAction();
                        setMixerBalanceMode('cinema');
                      }}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-bold cursor-pointer ${
                        mixerBalanceMode === 'cinema'
                          ? 'btn-fx btn-indigo'
                          : 'text-[#062B31] dark:text-[#CBEFF4]'
                      }`}
                    >
                      مكساج 28%
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        uiSounds.playAction();
                        setMixerBalanceMode('voice-only');
                      }}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-bold cursor-pointer ${
                        mixerBalanceMode === 'voice-only'
                          ? 'btn-fx btn-indigo'
                          : 'text-[#062B31] dark:text-[#CBEFF4]'
                      }`}
                    >
                      صوت صافي
                    </button>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-[#1E4C54] dark:text-[#CBEFF4]">
                  {mixerBalanceMode === 'cinema'
                    ? 'يحافظ الوضع السينمائي على 28% من المؤثرات والموسيقى الأصلية خلف صوت الدبلجة الواضح (100%) مع تصدير WAV متزامن.'
                    : 'يعزل الصوت المدبلج بنسبة 100% دون موسيقى خلفية ليناسب الشروحات التعليمية والدورات التدريبية.'}
                </p>
              </div>

              <div className="px-4 sm:px-5 py-3 bg-[#E8F5F7] dark:bg-[#0C2B32] border-t border-[#9CC8CF]/80 dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#2E626B] dark:text-[#8DC4CC]">
                  معاينة حية داخل المشغل · WAV
                </span>
                <div className="flex items-center gap-2.5">
                  <a
                    href="/blog/dubbing-and-final-export"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      uiSounds.playAction();
                      onOpenBlog('dubbing-and-final-export');
                    }}
                    className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] hover:underline whitespace-nowrap"
                  >
                    الشرح
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      onOpenDubbingModal();
                    }}
                    className="px-3.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-indigo whitespace-nowrap"
                  >
                    <Mic className="w-3 h-3" />
                    <span>افتح أداة الدبلجة</span>
                  </button>
                </div>
              </div>
            </article>

            {/* Bento Card 04 (Wide Export & Styling Card - 7 cols) */}
            <article className="lg:col-span-7 rounded-2xl bg-white/90 dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1E5B66] overflow-hidden flex flex-col justify-between transition-colors">
              <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                <div className="md:col-span-6 space-y-2.5">
                  <div className="text-[11px] font-bold text-[#225159] dark:text-[#96CBD2] tabular-nums">
                    04 · معايير Netflix وBBC · حفظ تلقائي محلي
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#062B31] dark:text-white">
                    تخصيص الخطوط وتصدير SRT / MP4 مدمج
                  </h3>

                  {/* Interactive Export Target Selector */}
                  <div className="flex flex-wrap gap-1.5">
                    {(['srt', 'vtt', 'mp4'] as const).map((presetKey) => {
                      const isActive = presetKey === exportPreset;
                      return (
                        <button
                          key={presetKey}
                          type="button"
                          onClick={() => {
                            uiSounds.playAction();
                            setExportPreset(presetKey);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                            isActive
                              ? 'btn-fx btn-emerald'
                              : 'bg-[#E5F4F7] dark:bg-[#0E3138] text-[#062B31] dark:text-[#CBEFF4] border border-[#9CC8CF] dark:border-[#1E5B66]'
                          }`}
                        >
                          {EXPORT_PRESET_DETAILS[presetKey].label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <div className="text-xs font-extrabold text-[#0C822E] dark:text-[#56D364]">
                      {activeExportMeta.title}
                    </div>
                    <p className="text-xs leading-relaxed text-[#1E4C54] dark:text-[#CBEFF4]">
                      {activeExportMeta.spec}
                    </p>
                  </div>
                </div>

                <div className="md:col-span-6 space-y-2">
                  <CapabilityDrawingExport />
                  <div className="text-[11px] font-semibold text-[#225159] dark:text-[#96CBD2] text-center">
                    {activeExportMeta.previewStyle}
                  </div>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 bg-[#E8F5F7] dark:bg-[#0C2B32] border-t border-[#9CC8CF]/80 dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#2E626B] dark:text-[#8DC4CC]">
                  بحث واستبدال شامل · تصدير TXT وJSON · حفظ تلقائي
                </span>
                <div className="flex items-center gap-2.5">
                  <a
                    href="/blog/transcript-editing-and-quality-control"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      uiSounds.playAction();
                      onOpenBlog('transcript-editing-and-quality-control');
                    }}
                    className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] hover:underline whitespace-nowrap"
                  >
                    الشرح
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      onOpenStyleSettings();
                    }}
                    className="px-3.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-teal whitespace-nowrap"
                  >
                    <Sliders className="w-3 h-3" />
                    <span>تخصيص المظهر والمعايير</span>
                  </button>
                </div>
              </div>
            </article>
          </div>
        </div>

        {/* 3. Drawn 4-Step Workflow Timeline Strip */}
        <div className="pt-7 border-t border-[#9CC8CF]/80 dark:border-[#1B535E] space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#062B31] dark:text-white">
                من رفع الفيديو إلى التصدير الاحترافي في 4 خطوات واضحة
              </h2>
              <p className="text-xs text-[#225159] dark:text-[#96CBD2] mt-0.5">
                اضغط على أي خطوة لقراءة دليلها المصور بالمحاكيات في المدونة التعليمية
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {WORKFLOW_CARDS.map((item) => (
              <a
                key={item.step}
                href={`/blog/${item.blogSlug}`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  uiSounds.playAction();
                  onOpenBlog(item.blogSlug);
                }}
                className={`group rounded-xl bg-white/90 dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1E5B66] ${item.activeBorder} p-4 flex flex-col justify-between gap-3 transition-[border-color,transform] duration-150 hover:-translate-y-0.5`}
              >
                <div className="space-y-2.5">
                  <WorkflowStepDrawing step={item.step} />
                  <h3 className={`text-xs sm:text-sm font-extrabold tabular-nums ${item.accentText}`}>
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#1E4C54] dark:text-[#B5DFE5]">
                    {item.description}
                  </p>
                </div>
                <span className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] group-hover:underline flex items-center gap-1">
                  <span>عرض الشرح المفصل</span>
                  <ArrowLeft className="w-3 h-3" />
                </span>
              </a>
            ))}
          </div>
        </div>

        {/* 4. Interactive Illustrated FAQ Section */}
        <div
          id="cover-faq-section"
          className="pt-7 border-t border-[#9CC8CF]/80 dark:border-[#1B535E] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#062B31] dark:text-white">
                الأسئلة الشائعة حول الاستخدام والخصوصية
              </h2>
              <p className="text-xs text-[#225159] dark:text-[#96CBD2] mt-0.5 tabular-nums">
                {filteredFaqs.length} إجابات واضحة حول التنسيقات المدعومة، اللهجات، الدبلجة، وحماية بياناتك
              </p>
            </div>

            {/* Interactive FAQ Category Filter */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#D2EBEF] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              {(
                [
                  { id: 'all', label: 'جميع الأسئلة' },
                  { id: 'technical', label: 'التقنية والتنسيقات' },
                  { id: 'privacy', label: 'الخصوصية والحقوق' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    setFaqFilter(tab.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    faqFilter === tab.id
                      ? 'btn-fx btn-teal'
                      : 'text-[#062B31] dark:text-[#CBEFF4] hover:bg-white/60 dark:hover:bg-[#134650]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredFaqs.map((faq) => {
              const isTipOpen = expandedFaqTipId === faq.id;
              return (
                <article
                  key={faq.id}
                  className="rounded-xl bg-white/90 dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1E5B66] p-4 flex items-start gap-3.5 transition-colors hover:border-[#0086C9] dark:hover:border-[#38C6F4]"
                >
                  <FaqEmblemDrawing id={faq.id} />

                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="text-[11px] font-bold text-[#2E626B] dark:text-[#8DC4CC]">
                      {faq.categoryLabel}
                    </div>
                    <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white leading-snug">
                      {faq.question}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#1E4C54] dark:text-[#C5EAEF]">
                      {faq.answer}
                    </p>

                    {isTipOpen && (
                      <div className="pt-2 mt-1 border-t border-[#9CC8CF]/60 dark:border-[#1C5560] text-[11px] font-bold text-[#0D4A52] dark:text-[#7AD9F5] leading-relaxed">
                        {faq.quickTip}
                      </div>
                    )}

                    <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={`/blog/${faq.blogSlug}`}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          uiSounds.playAction();
                          onOpenBlog(faq.blogSlug);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] hover:underline"
                      >
                        <span>اقرأ الدرس المرتبط</span>
                        <ArrowLeft className="w-3 h-3" />
                      </a>

                      <button
                        type="button"
                        onClick={() => {
                          uiSounds.playAction();
                          setExpandedFaqTipId(isTipOpen ? null : faq.id);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#225159] dark:text-[#96CBD2] hover:text-[#062B31] dark:hover:text-white cursor-pointer"
                      >
                        <span>{isTipOpen ? 'إخفاء النصيحة' : 'نصيحة تطبيقية'}</span>
                        {isTipOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* 5. High-Contrast Editorial Direct Entry Banner */}
        <div className="pt-6 border-t border-[#9CC8CF]/80 dark:border-[#1B535E]">
          <div className="rounded-2xl bg-[#0D4A52] dark:bg-[#0B2D34] border border-[#19626C] dark:border-[#246C7A] p-6 sm:p-7 flex flex-wrap items-center justify-between gap-5 text-white">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-[#9CE5F0]">
                <span className="inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-[#56D364]" />
                  تجربة فورية بدون حساب
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-[#56D364]" />
                  حفظ تلقائي في المتصفح
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-[#56D364]" />
                  تصدير SRT وMP4 وWAV
                </span>
              </div>

              <h2 className="text-lg sm:text-xl font-extrabold text-white">
                جاهز للدخول إلى استوديو الترجمة والدبلجة الآن؟
              </h2>
              <p className="text-xs sm:text-sm text-[#D6F3F7] leading-relaxed">
                اضغط على زر «ابدأ الآن» للانتقال مباشرة إلى مشغل الفيديو، اختيار اللغة واللهجة، وتحويل أي فيديو إلى ترجمة احترافية ودبلجة متزامنة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  onStartWorkspace();
                }}
                className="px-7 py-3.5 rounded-xl text-sm sm:text-base font-extrabold flex items-center gap-2.5 cursor-pointer bg-white text-[#062B31] hover:bg-[#E2F6F9] shadow-lg transition-[background-color,transform] duration-150 hover:-translate-y-0.5 whitespace-nowrap"
              >
                <Play className="w-4 h-4 text-[#0D4A52]" />
                <span>ابدأ الآن</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
