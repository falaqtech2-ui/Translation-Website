import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  BLOG_CATEGORIES,
  BlogMockupId,
  BlogPost,
  BlogSection,
  BlogTroubleshootingItem,
  StudioActionTarget,
} from '../types/blog';
import {
  deleteCloudBlogPost,
  normalizeBlogSlug,
  upsertBlogPost,
} from '../services/blogService';
import { uiSounds } from '../utils/soundEffects';

interface AdminBlogManagerProps {
  posts: BlogPost[];
  blogError: string;
  onPreviewPost?: (slug: string) => void;
}

const STUDIO_TARGET_OPTIONS: Array<{ value: StudioActionTarget; label: string }> = [
  { value: 'player', label: 'مشغل الفيديو والترجمة (player)' },
  { value: 'dialect', label: 'اختيار اللهجة العربية (dialect)' },
  { value: 'style', label: 'تخصيص المظهر والمعايير (style)' },
  { value: 'gemini', label: 'مفتاح API والنماذج (gemini)' },
  { value: 'dubbing', label: 'أداة الدبلجة الصوتية (dubbing)' },
  { value: 'database', label: 'إدارة المحفوظات والنسخ (database)' },
];

const MOCKUP_OPTIONS: Array<{ value: '' | BlogMockupId; label: string }> = [
  { value: '', label: 'بدون محاكي تفاعلي' },
  { value: 'topbar-tour', label: 'محاكي الشريط العلوي والتنقل' },
  { value: 'translation-modes', label: 'محاكي أوضاع الترجمة الثلاثة' },
  { value: 'player-and-vad', label: 'محاكي المشغل ومخطط VAD' },
  { value: 'api-key-flow', label: 'محاكي معالج مفتاح API' },
  { value: 'subtitle-customizer', label: 'محاكي تنسيق الخط واللهجات' },
  { value: 'transcript-editor-qc', label: 'محاكي بطاقات الحوار وفحص QC' },
  { value: 'dubbing-and-export', label: 'محاكي الدبلجة والتصدير' },
  { value: 'storage-and-sync', label: 'محاكي المحفوظات والمزامنة' },
];

function createNewBlankPost(nextOrder: number): BlogPost {
  return {
    slug: '',
    order: nextOrder,
    title: '',
    excerpt: '',
    category: 'البدء والأساسيات',
    readingMinutes: 5,
    updatedAtLabel: 'نوفمبر 2026',
    whereToFind: 'الشريط العلوي ← استوديو الترجمة',
    heroSummary: '',
    whatYouWillLearn: ['فهم موقع الأداة في الواجهة وكيفية تشغيلها خطوة بخطوة'],
    sections: [
      {
        id: 'section-1',
        heading: 'الخطوة الأولى: الوصول إلى الأداة وتشغيلها',
        whereToClick: 'من الشريط الرئيسي في أعلى الصفحة',
        paragraphs: ['اشرح هنا للمستخدم أين يضغط بالضبط وماذا يظهر له بعد الضغط.'],
        steps: [
          {
            title: 'تحديد الزر',
            action: 'اضغط على الزر المخصص في الواجهة.',
            result: 'تفتح اللوحة أو تبدأ المعالجة فوراً مع شريط التقدم.',
          },
        ],
      },
    ],
    troubleshooting: [
      {
        question: 'ماذا أفعل إذا لم تظهر النتيجة مباشرة؟',
        answer: 'تأكد من اكتمال تحميل الفيديو وصلاحية الاتصال أو مفتاح API ثم أعد المحاولة.',
      },
    ],
    studioTargetTab: 'player',
    studioActionLabel: 'جرّب الآن في الاستوديو',
    status: 'published',
    isBuiltIn: false,
    hasCloudOverride: false,
  };
}

export const AdminBlogManager: React.FC<AdminBlogManagerProps> = ({
  posts,
  blogError,
  onPreviewPost,
}) => {
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [expandedSectionIdx, setExpandedSectionIdx] = useState<number>(0);

  const openEditForm = (post: BlogPost) => {
    uiSounds.playAction();
    setFeedback(null);
    setIsCreatingNew(false);
    setExpandedSectionIdx(0);
    setEditingPost(JSON.parse(JSON.stringify(post)) as BlogPost);
  };

  const openCreateForm = () => {
    uiSounds.playAction();
    setFeedback(null);
    setIsCreatingNew(true);
    setExpandedSectionIdx(0);
    const maxOrder = posts.reduce((acc, p) => Math.max(acc, p.order || 0), 0);
    setEditingPost(createNewBlankPost(maxOrder + 1));
  };

  const handleCancelEdit = () => {
    uiSounds.playAction();
    setEditingPost(null);
    setIsCreatingNew(false);
    setFeedback(null);
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPost) return;
    setSaving(true);
    setFeedback(null);
    try {
      const normalized = isCreatingNew
        ? { ...editingPost, slug: normalizeBlogSlug(editingPost.slug) }
        : editingPost;
      await upsertBlogPost(normalized);
      uiSounds.playComplete();
      setFeedback({
        type: 'success',
        text: `تم حفظ الدرس «${normalized.title}» ونشر التحديث بنجاح.`,
      });
      setEditingPost(null);
      setIsCreatingNew(false);
    } catch (err: any) {
      uiSounds.playAlert();
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر حفظ الدرس في قاعدة البيانات.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOrRevert = async (post: BlogPost) => {
    setBusySlug(post.slug);
    setFeedback(null);
    try {
      await deleteCloudBlogPost(post.slug);
      uiSounds.playAction();
      setFeedback({
        type: 'success',
        text: post.isBuiltIn
          ? `تمت استعادة النسخة الافتراضية المدمجة للدرس «${post.title}».`
          : `تم حذف الدرس السحابي «${post.title}» بنجاح.`,
      });
    } catch (err: any) {
      uiSounds.playAlert();
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر تنفيذ العملية.',
      });
    } finally {
      setBusySlug(null);
    }
  };

  const updateEditingField = <K extends keyof BlogPost>(key: K, value: BlogPost[K]) => {
    setEditingPost((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateSection = (idx: number, updater: (sec: BlogSection) => BlogSection) => {
    setEditingPost((prev) => {
      if (!prev) return prev;
      const next = [...prev.sections];
      next[idx] = updater(next[idx]);
      return { ...prev, sections: next };
    });
  };

  const addSection = () => {
    setEditingPost((prev) => {
      if (!prev || prev.sections.length >= 20) return prev;
      const nextIndex = prev.sections.length + 1;
      const nextSections: BlogSection[] = [
        ...prev.sections,
        {
          id: `section-${nextIndex}`,
          heading: `القسم ${nextIndex}: عنوان الخطوة`,
          whereToClick: '',
          paragraphs: ['اكتب الشرح العملي الواضح هنا...'],
          steps: [],
        },
      ];
      setExpandedSectionIdx(nextSections.length - 1);
      return { ...prev, sections: nextSections };
    });
  };

  const removeSection = (idx: number) => {
    setEditingPost((prev) => {
      if (!prev || prev.sections.length <= 1) return prev;
      const next = prev.sections.filter((_, i) => i !== idx);
      setExpandedSectionIdx(Math.max(0, Math.min(expandedSectionIdx, next.length - 1)));
      return { ...prev, sections: next };
    });
  };

  const addTroubleshooting = () => {
    setEditingPost((prev) => {
      if (!prev || prev.troubleshooting.length >= 15) return prev;
      const nextItem: BlogTroubleshootingItem = { question: '', answer: '' };
      return { ...prev, troubleshooting: [...prev.troubleshooting, nextItem] };
    });
  };

  const updateTroubleshooting = (idx: number, key: 'question' | 'answer', val: string) => {
    setEditingPost((prev) => {
      if (!prev) return prev;
      const next = [...prev.troubleshooting];
      next[idx] = { ...next[idx], [key]: val };
      return { ...prev, troubleshooting: next };
    });
  };

  const removeTroubleshooting = (idx: number) => {
    setEditingPost((prev) => {
      if (!prev) return prev;
      return { ...prev, troubleshooting: prev.troubleshooting.filter((_, i) => i !== idx) };
    });
  };

  return (
    <div className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 bg-[#D2EBEF] dark:bg-[#0E3138] border-b border-[#9CC8CF] dark:border-[#1C5560] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-[#062B31] dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#0D4A52] dark:text-[#38C6F4]" />
            <span>إدارة المدونة التعليمية والشروحات المفصلة</span>
          </h2>
          <p className="text-xs text-[#225159] dark:text-[#96CBD2] mt-0.5 tabular-nums">
            إجمالي الدروس: {posts.length} · المنشورة: {posts.filter((p) => p.status === 'published').length}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!editingPost ? (
            <button
              type="button"
              onClick={openCreateForm}
              className="px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer btn-fx btn-emerald"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة درس جديد</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-surface"
            >
              <X className="w-4 h-4" />
              <span>العودة للقائمة</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {blogError && (
          <div className="p-3 rounded-xl bg-[#FCE3EE] dark:bg-[#33081C] text-[#8A0040] dark:text-[#FF94C5] text-xs font-bold">
            {blogError}
          </div>
        )}

        {feedback && (
          <div
            className={`p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-[#DFF5E6] dark:bg-[#0A2E1A] border border-[#0E9435]/50 text-[#074A1C] dark:text-[#8EEAA5]'
                : 'bg-[#FCE3EE] dark:bg-[#33081C] border border-[#D80066]/50 text-[#8A0040] dark:text-[#FF94C5]'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {editingPost ? (
          /* Lesson Editor Form */
          <form onSubmit={handleSavePost} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="lg:col-span-2 space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  عنوان الدرس *
                </label>
                <input
                  type="text"
                  required
                  value={editingPost.title}
                  onChange={(e) => updateEditingField('title', e.target.value)}
                  placeholder="مثال: دليل إعداد المسار الصوتي..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  الرابط الإنجليزي (Slug) *
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  disabled={!isCreatingNew}
                  value={editingPost.slug}
                  onChange={(e) => updateEditingField('slug', e.target.value)}
                  placeholder="custom-lesson-slug"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs font-mono text-[#062B31] dark:text-white disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  الحالة
                </label>
                <select
                  value={editingPost.status}
                  onChange={(e) => updateEditingField('status', e.target.value as BlogPost['status'])}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white"
                >
                  <option value="published">منشور للزوار</option>
                  <option value="draft">مسودة مخفية</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  التصنيف
                </label>
                <select
                  value={editingPost.category}
                  onChange={(e) => updateEditingField('category', e.target.value as BlogPost['category'])}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white"
                >
                  {BLOG_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  الترتيب
                </label>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={editingPost.order}
                  onChange={(e) => updateEditingField('order', Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs font-mono text-[#062B31] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  مدة القراءة (دقائق)
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={editingPost.readingMinutes}
                  onChange={(e) => updateEditingField('readingMinutes', Number(e.target.value) || 5)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs font-mono text-[#062B31] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  تاريخ التحديث الظاهر
                </label>
                <input
                  type="text"
                  value={editingPost.updatedAtLabel}
                  onChange={(e) => updateEditingField('updatedAtLabel', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  المقتطف القصير (يظهر في بطاقة الفهرس وSEO) *
                </label>
                <textarea
                  rows={2}
                  required
                  value={editingPost.excerpt}
                  onChange={(e) => updateEditingField('excerpt', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  ملخص البداية المفصل (Hero Summary) *
                </label>
                <textarea
                  rows={2}
                  required
                  value={editingPost.heroSummary}
                  onChange={(e) => updateEditingField('heroSummary', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white resize-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  مكان الأداة في الواجهة *
                </label>
                <input
                  type="text"
                  required
                  value={editingPost.whereToFind}
                  onChange={(e) => updateEditingField('whereToFind', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  الزر المستهدف عند التجربة
                </label>
                <select
                  value={editingPost.studioTargetTab}
                  onChange={(e) =>
                    updateEditingField('studioTargetTab', e.target.value as StudioActionTarget)
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white"
                >
                  {STUDIO_TARGET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                  نص زر «جرّب في الاستوديو»
                </label>
                <input
                  type="text"
                  value={editingPost.studioActionLabel}
                  onChange={(e) => updateEditingField('studioActionLabel', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#062B31] dark:text-white">
                ماذا ستتعلم في هذا الدرس؟ (سطر واحد لكل نقطة)
              </label>
              <textarea
                rows={3}
                value={editingPost.whatYouWillLearn.join('\n')}
                onChange={(e) =>
                  updateEditingField(
                    'whatYouWillLearn',
                    e.target.value.split('\n').map((l) => l.trim()).filter(Boolean)
                  )
                }
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white"
              />
            </div>

            {/* Sections Accordion Editor */}
            <div className="space-y-3 pt-2 border-t border-[#9CC8CF] dark:border-[#1C5560]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white">
                  أقسام الدرس التفصيلية ({editingPost.sections.length})
                </h3>
                <button
                  type="button"
                  onClick={addSection}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer btn-fx btn-sky"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة قسم</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {editingPost.sections.map((sec, sIdx) => {
                  const isOpen = expandedSectionIdx === sIdx;
                  return (
                    <div
                      key={sec.id + sIdx}
                      className="rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] overflow-hidden"
                    >
                      <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedSectionIdx(isOpen ? -1 : sIdx)}
                          className="flex-1 text-right flex items-center gap-2 text-xs font-extrabold text-[#062B31] dark:text-white cursor-pointer"
                        >
                          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          <span className="tabular-nums">{sIdx + 1}.</span>
                          <span className="truncate">{sec.heading || 'قسم بدون عنوان'}</span>
                        </button>
                        {editingPost.sections.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSection(sIdx)}
                            className="p-1.5 rounded-lg cursor-pointer btn-fx btn-magenta"
                            title="حذف القسم"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {isOpen && (
                        <div className="p-4 pt-2 border-t border-[#9CC8CF]/70 dark:border-[#1E5B66] space-y-3 bg-white/60 dark:bg-[#061D22]">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <div className="md:col-span-2 space-y-1">
                              <label className="block text-[11px] font-bold">عنوان القسم *</label>
                              <input
                                type="text"
                                required
                                value={sec.heading}
                                onChange={(e) =>
                                  updateSection(sIdx, (cur) => ({ ...cur, heading: e.target.value }))
                                }
                                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] font-bold">المحاكي التفاعلي</label>
                              <select
                                value={sec.mockupId || ''}
                                onChange={(e) =>
                                  updateSection(sIdx, (cur) => ({
                                    ...cur,
                                    mockupId: (e.target.value || undefined) as BlogMockupId | undefined,
                                  }))
                                }
                                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                              >
                                {MOCKUP_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="block text-[11px] font-bold">أين تضغط؟ (اختياري)</label>
                            <input
                              type="text"
                              value={sec.whereToClick || ''}
                              onChange={(e) =>
                                updateSection(sIdx, (cur) => ({ ...cur, whereToClick: e.target.value }))
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-[11px] font-bold">
                              فقرات الشرح (افصل بين كل فقرة بسطر فارغ)
                            </label>
                            <textarea
                              rows={4}
                              value={sec.paragraphs.join('\n\n')}
                              onChange={(e) =>
                                updateSection(sIdx, (cur) => ({
                                  ...cur,
                                  paragraphs: e.target.value
                                    .split(/\n{2,}/)
                                    .map((p) => p.trim())
                                    .filter(Boolean),
                                }))
                              }
                              className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                            />
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label className="block text-[11px] font-bold">نصيحة إضافية (Tip)</label>
                              <input
                                type="text"
                                value={sec.tip || ''}
                                onChange={(e) =>
                                  updateSection(sIdx, (cur) => ({ ...cur, tip: e.target.value }))
                                }
                                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] font-bold">تنبيه مهم (Warning)</label>
                              <input
                                type="text"
                                value={sec.warning || ''}
                                onChange={(e) =>
                                  updateSection(sIdx, (cur) => ({ ...cur, warning: e.target.value }))
                                }
                                className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                              />
                            </div>
                          </div>

                          {/* Action -> Result Steps */}
                          <div className="space-y-2 pt-2 border-t border-[#9CC8CF]/50 dark:border-[#1E5B66]">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-extrabold">
                                خطوات «ماذا تضغط ← ماذا يحدث» ({sec.steps?.length || 0})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sIdx, (cur) => ({
                                    ...cur,
                                    steps: [
                                      ...(cur.steps || []),
                                      { title: '', action: '', result: '' },
                                    ],
                                  }))
                                }
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer btn-fx btn-teal"
                              >
                                + إضافة خطوة
                              </button>
                            </div>
                            {(sec.steps || []).map((st, stIdx) => (
                              <div
                                key={stIdx}
                                className="p-2.5 rounded-lg bg-[#E5F4F7] dark:bg-[#0B2A30] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-2"
                              >
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    placeholder="عنوان الخطوة"
                                    value={st.title}
                                    onChange={(e) =>
                                      updateSection(sIdx, (cur) => {
                                        const steps = [...(cur.steps || [])];
                                        steps[stIdx] = { ...steps[stIdx], title: e.target.value };
                                        return { ...cur, steps };
                                      })
                                    }
                                    className="flex-1 px-2.5 py-1 rounded bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSection(sIdx, (cur) => ({
                                        ...cur,
                                        steps: (cur.steps || []).filter((_, i) => i !== stIdx),
                                      }))
                                    }
                                    className="p-1 rounded cursor-pointer btn-fx btn-magenta"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    placeholder="ماذا تضغط؟"
                                    value={st.action}
                                    onChange={(e) =>
                                      updateSection(sIdx, (cur) => {
                                        const steps = [...(cur.steps || [])];
                                        steps[stIdx] = { ...steps[stIdx], action: e.target.value };
                                        return { ...cur, steps };
                                      })
                                    }
                                    className="px-2.5 py-1 rounded bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                                  />
                                  <input
                                    type="text"
                                    placeholder="ماذا يحدث؟"
                                    value={st.result}
                                    onChange={(e) =>
                                      updateSection(sIdx, (cur) => {
                                        const steps = [...(cur.steps || [])];
                                        steps[stIdx] = { ...steps[stIdx], result: e.target.value };
                                        return { ...cur, steps };
                                      })
                                    }
                                    className="px-2.5 py-1 rounded bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Troubleshooting Editor */}
            <div className="space-y-2.5 pt-2 border-t border-[#9CC8CF] dark:border-[#1C5560]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white">
                  حل المشكلات والأسئلة المتكررة ({editingPost.troubleshooting.length})
                </h3>
                <button
                  type="button"
                  onClick={addTroubleshooting}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer btn-fx btn-indigo"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة سؤال وجواب</span>
                </button>
              </div>

              {editingPost.troubleshooting.map((qa, qIdx) => (
                <div
                  key={qIdx}
                  className="p-3 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="السؤال أو المشكلة..."
                      value={qa.question}
                      onChange={(e) => updateTroubleshooting(qIdx, 'question', e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeTroubleshooting(qIdx)}
                      className="p-1.5 rounded-lg cursor-pointer btn-fx btn-magenta"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="الحل العملي خطوة بخطوة..."
                    value={qa.answer}
                    onChange={(e) => updateTroubleshooting(qIdx, 'answer', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#9CC8CF] dark:border-[#1C5560]">
              <button
                type="button"
                onClick={handleCancelEdit}
                className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer btn-fx btn-surface"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer btn-fx btn-emerald disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>حفظ ونشر الدرس</span>
              </button>
            </div>
          </form>
        ) : (
          /* Posts Inventory List */
          <div className="space-y-3">
            {posts.map((post) => (
              <div
                key={post.slug}
                className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-extrabold text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                      #{String(post.order).padStart(2, '0')}
                    </span>
                    <span className="text-sm font-extrabold text-[#062B31] dark:text-white">
                      {post.title}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 ${
                        post.status === 'published'
                          ? 'bg-[#DFF5E6] dark:bg-[#0A2E1A] text-[#074A1C] dark:text-[#8EEAA5]'
                          : 'bg-[#FCE3EE] dark:bg-[#33081C] text-[#8A0040] dark:text-[#FF94C5]'
                      }`}
                    >
                      {post.status === 'published' ? (
                        <Eye className="w-3 h-3" />
                      ) : (
                        <EyeOff className="w-3 h-3" />
                      )}
                      <span>{post.status === 'published' ? 'منشور' : 'مسودة'}</span>
                    </span>
                    <span className="text-[11px] font-semibold text-[#225159] dark:text-[#96CBD2]">
                      {post.hasCloudOverride ? 'معدّل سحابياً' : 'مدمج افتراضي'}
                    </span>
                  </div>
                  <p className="text-xs text-[#225159] dark:text-[#AEDAE0] truncate">
                    {post.excerpt}
                  </p>
                  <div className="text-[11px] font-mono text-[#2E626B] dark:text-[#8DC4CC]" dir="ltr">
                    /blog/{post.slug} · {post.sections.length} sections · {post.readingMinutes} min
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {onPreviewPost && (
                    <button
                      type="button"
                      onClick={() => onPreviewPost(post.slug)}
                      className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-sky"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>معاينة</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditForm(post)}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-teal"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تعديل</span>
                  </button>

                  {post.hasCloudOverride && (
                    <button
                      type="button"
                      disabled={busySlug === post.slug}
                      onClick={() => handleDeleteOrRevert(post)}
                      className="px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-magenta disabled:opacity-50"
                    >
                      {busySlug === post.slug ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : post.isBuiltIn ? (
                        <RotateCcw className="w-3.5 h-3.5" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>{post.isBuiltIn ? 'استعادة الافتراضي' : 'حذف'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
