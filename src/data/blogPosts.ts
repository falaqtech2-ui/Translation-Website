import { BlogPost } from '../types/blog';
import { BLOG_POSTS_PART_1 } from './blogPostsPart1';
import { BLOG_POSTS_PART_2 } from './blogPostsPart2';

export const BUILT_IN_BLOG_POSTS: BlogPost[] = [
  ...BLOG_POSTS_PART_1,
  ...BLOG_POSTS_PART_2,
].sort((a, b) => a.order - b.order);

export const QUICK_START_FOUR_STEPS: Array<{
  step: string;
  title: string;
  detail: string;
  targetSlug: string;
}> = [
  {
    step: '01',
    title: 'أضف مفتاح API أو ابدأ بالتجربة',
    detail: 'يمكنك اختبار أول 30 ثانية مجاناً فوراً، أو لصق مفتاح Gemini المجاني لترجمة مقاطع كاملة بلا توقف.',
    targetSlug: 'api-key-and-models-guide',
  },
  {
    step: '02',
    title: 'ارفع الفيديو واختر اللغة واللهجة',
    detail: 'اسحب ملف الفيديو إلى المشغل وحدّد اللغة المصدر والهدف واللهجة العربية المناسبة لنوع المحتوى.',
    targetSlug: 'upload-and-translation-modes',
  },
  {
    step: '03',
    title: 'راجع البطاقات وافحص الجودة',
    detail: 'عدّل أي كلمة في العمود الجانبي أو استخدم البحث والاستبدال وطبّق المواصفات العالمية بضغطة زر.',
    targetSlug: 'transcript-editing-and-quality-control',
  },
  {
    step: '04',
    title: 'صدّر SRT أو دبلجة أو فيديو مدمج',
    detail: 'حمّل ملف الترجمة القياسي، أو أنشئ دبلجة ناطقة متزامنة، أو ادمج الترجمة مباشرة داخل ملف MP4.',
    targetSlug: 'dubbing-and-final-export',
  },
];

export const UI_BUTTON_GLOSSARY: Array<{
  control: string;
  location: string;
  purpose: string;
}> = [
  {
    control: 'فيديو جديد',
    location: 'أعلى الشريط الرئيسي يميناً',
    purpose: 'يحفظ عملك الحالي في المتصفح تلقائياً ويفرّغ الشاشة للبدء بمشروع جديد.',
  },
  {
    control: 'المحفوظات',
    location: 'الشريط الرئيسي العلوي',
    purpose: 'يفتح أرشيف مشاريعك المحفوظة محلياً (IndexedDB) للاستعادة أو التصدير.',
  },
  {
    control: 'دخول اختياري',
    location: 'الشريط الرئيسي العلوي',
    purpose: 'يربط حساب Google اختيارياً لمزامنة نصوص مشاريعك عبر الأجهزة.',
  },
  {
    control: 'الدبلجة',
    location: 'الشريط الرئيسي أو عمود البطاقات',
    purpose: 'يفتح استوديو توليد الصوت الناطق المتزامن ومزجه مع الصوت الأصلي.',
  },
  {
    control: 'الإعدادات',
    location: 'الشريط الرئيسي أو المشغل',
    purpose: 'يتيح تخصيص الخط والألوان والموقع واللهجة ومعايير Netflix / BBC.',
  },
  {
    control: 'المخطط الموجي (VAD)',
    location: 'أسفل مشغل الفيديو مباشرة',
    purpose: 'يعرض مناطق الكلام مقابل الصمت لتنتقل بنقرة إلى الجملة التالية.',
  },
  {
    control: 'فحص الجودة (QC)',
    location: 'أعلى عمود بطاقات الحوار',
    purpose: 'يكشف السطور الطويلة أو المتقاربة زمنياً ويصححها تلقائياً بضغطة زر.',
  },
  {
    control: 'تصدير MP4 مدمج',
    location: 'أدوات عمود البطاقات',
    purpose: 'يدمج الترجمة المنسقة داخل الفيديو ويخرجه كملف جاهز للنشر.',
  },
];

export function findBuiltInBlogPostBySlug(slug: string): BlogPost | undefined {
  return BUILT_IN_BLOG_POSTS.find((p) => p.slug === slug);
}
