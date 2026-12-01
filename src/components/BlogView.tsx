import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  HelpCircle,
  Lightbulb,
  List,
  MapPin,
  Play,
  RotateCcw,
  Search,
  Share2,
  Check,
} from 'lucide-react';
import {
  QUICK_START_FOUR_STEPS,
  UI_BUTTON_GLOSSARY,
} from '../data/blogPosts';
import {
  BLOG_CATEGORIES,
  BlogCategory,
  BlogPost,
  StudioActionTarget,
} from '../types/blog';
import { SiteSettingsData } from '../services/siteSettingsService';
import { AdSenseSlot } from './AdSenseSlot';
import { BlogInteractiveMockups } from './BlogInteractiveMockups';
import { uiSounds } from '../utils/soundEffects';

interface BlogViewProps {
  posts: BlogPost[];
  activeSlug: string | null;
  siteSettings: SiteSettingsData;
  isOwner: boolean;
  onNavigate: (path: string) => void;
  onPracticeInStudio: (target: StudioActionTarget) => void;
}

export const BlogView: React.FC<BlogViewProps> = ({
  posts,
  activeSlug,
  siteSettings,
  isOwner,
  onNavigate,
  onPracticeInStudio,
}) => {
  const activePost = useMemo(
    () => (activeSlug ? posts.find((p) => p.slug === activeSlug) ?? null : null),
    [posts, activeSlug]
  );

  if (activeSlug && !activePost) {
    return (
      <div dir="rtl" className="max-w-3xl mx-auto w-full py-8">
        <div className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#0D4A52] text-white flex items-center justify-center">
            <BookOpen className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold text-[#062B31] dark:text-white">
            الدرس المطلوب غير موجود
          </h1>
          <p className="text-sm text-[#225159] dark:text-[#AEDAE0]">
            ربما تم تغيير رابط المقال أو ما زال قيد المراجعة. يمكنك استعراض جميع الدروس المتاحة من فهرس المدونة.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <a
              href="/blog"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                uiSounds.playAction();
                onNavigate('/blog');
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold btn-fx btn-teal"
            >
              العودة إلى فهرس المدونة
            </a>
            <a
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                uiSounds.playAction();
                onNavigate('/');
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold btn-fx btn-surface"
            >
              فتح الاستوديو
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (activePost) {
    return (
      <BlogArticleView
        post={activePost}
        allPosts={posts}
        siteSettings={siteSettings}
        isOwner={isOwner}
        onNavigate={onNavigate}
        onPracticeInStudio={onPracticeInStudio}
      />
    );
  }

  return (
    <BlogIndexView
      posts={posts}
      siteSettings={siteSettings}
      isOwner={isOwner}
      onNavigate={onNavigate}
    />
  );
};

interface BlogIndexViewProps {
  posts: BlogPost[];
  siteSettings: SiteSettingsData;
  isOwner: boolean;
  onNavigate: (path: string) => void;
}

const BlogIndexView: React.FC<BlogIndexViewProps> = ({
  posts,
  siteSettings,
  isOwner,
  onNavigate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | BlogCategory>('all');
  const [showGlossary, setShowGlossary] = useState(false);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    uiSounds.playAction();
    onNavigate(path);
  };

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (selectedCategory !== 'all' && post.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const hay = [
        post.title,
        post.excerpt,
        post.heroSummary,
        post.whereToFind,
        post.category,
        ...post.whatYouWillLearn,
        ...post.sections.map((s) => `${s.heading} ${s.paragraphs.join(' ')}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [posts, searchQuery, selectedCategory]);

  const leadPost = filteredPosts[0] ?? null;
  const remainingPosts = leadPost ? filteredPosts.slice(1) : [];

  return (
    <div dir="rtl" className="max-w-6xl mx-auto w-full space-y-6 py-2">
      {/* Breadcrumb & Studio Return */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="مسار الصفحة" className="flex items-center gap-2 text-xs text-[#225159] dark:text-[#96CBD2]">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="font-bold hover:underline text-[#005CB9] dark:text-[#38C6F4]"
          >
            الرئيسية (الاستوديو)
          </a>
          <span aria-hidden="true">/</span>
          <span className="font-extrabold text-[#062B31] dark:text-white">المدونة والشروحات التعليمية</span>
        </nav>

        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          className="px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-teal"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>العودة إلى استوديو الترجمة</span>
        </a>
      </div>

      {/* Balanced Top Leaderboard AdSense Slot (hidden until configured) */}
      <AdSenseSlot
        variant="leaderboard"
        siteSettings={siteSettings}
        isOwnerPreview={isOwner}
        onOpenOwnerPanel={() => onNavigate('/admin')}
      />

      {/* Editorial Hero Header + 3-Minute Quick-Start Roadmap */}
      <section className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] overflow-hidden shadow-xs">
        <div className="p-6 sm:p-8 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#E5F4F7] dark:bg-[#0D3037] space-y-3">
          <div className="text-xs font-bold text-[#005CB9] dark:text-[#38C6F4] flex items-center gap-2">
            <BookOpen className="w-4 h-4" />
            <span>سلسلة الدروس الرسمية · {posts.length} شروحات مفصلة خطوة بخطوة</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#062B31] dark:text-white leading-snug text-balance">
            مدونة شروحات TranslatAR Studio: تعلّم كل واجهة وأداة بوضوح تام
          </h1>
          <p className="text-sm sm:text-base text-[#1E4C54] dark:text-[#C5EAEF] leading-relaxed max-w-3xl">
            دليل عملي منظم يشرح لك كل زر وقائمة ونافذة داخل الاستوديو بالترتيب: أين تجد الأداة على الشاشة، ماذا تضغط بالضبط، وماذا سيظهر أمامك، مع محاكاة تفاعلية وحلول فورية لأي عقبة.
          </p>
        </div>

        {/* 3-Minute Quick Start 4-Step Strip */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-[#062B31] dark:text-white flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#0C822E] dark:text-[#56D364]" />
              <span>دليل البدء السريع في 3 دقائق (للزائر لأول مرة)</span>
            </h2>
            <button
              type="button"
              onClick={() => {
                uiSounds.playAction();
                setShowGlossary((prev) => !prev);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-surface"
            >
              <List className="w-3.5 h-3.5" />
              <span>{showGlossary ? 'إخفاء مرجع الأزرار السريع' : 'مرجع سريع: معنى كل زر في التطبيق'}</span>
              {showGlossary ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {QUICK_START_FOUR_STEPS.map((item) => (
              <a
                key={item.step}
                href={`/blog/${item.targetSlug}`}
                onClick={(e) => handleLinkClick(e, `/blog/${item.targetSlug}`)}
                className="group p-4 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0077B6] dark:hover:border-[#38C6F4] transition-colors flex flex-col justify-between gap-2"
              >
                <div className="space-y-1.5">
                  <span className="text-xs font-extrabold font-mono text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                    الخطوة {item.step}
                  </span>
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white group-hover:underline">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#225159] dark:text-[#AEDAE0] leading-relaxed">
                    {item.detail}
                  </p>
                </div>
                <span className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] inline-flex items-center gap-1 pt-1">
                  <span>اقرأ شرح الخطوة</span>
                  <ArrowLeft className="w-3 h-3 transition-transform group-hover:-translate-x-0.5" />
                </span>
              </a>
            ))}
          </div>

          {/* Expandable UI Glossary */}
          {showGlossary && (
            <div className="pt-3 border-t border-[#9CC8CF]/70 dark:border-[#1B535E]">
              <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white mb-3">
                معجم الأزرار والأدوات الرئيسية ومكان كل أداة على الشاشة
              </h3>
              <div className="overflow-x-auto rounded-xl border border-[#9CC8CF] dark:border-[#1E5B66]">
                <table className="w-full text-right text-xs bg-white dark:bg-[#061D22]">
                  <thead className="bg-[#D2EBEF] dark:bg-[#0E3138] text-[#062B31] dark:text-white">
                    <tr>
                      <th className="px-3.5 py-2.5 font-extrabold">اسم الزر / الأداة</th>
                      <th className="px-3.5 py-2.5 font-extrabold">مكانها في الشاشة</th>
                      <th className="px-3.5 py-2.5 font-extrabold">ماذا تفعل تحديداً؟</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#9CC8CF]/60 dark:divide-[#1B535E]">
                    {UI_BUTTON_GLOSSARY.map((row) => (
                      <tr key={row.control} className="hover:bg-[#E8F5F7]/70 dark:hover:bg-[#0C2B32]">
                        <td className="px-3.5 py-2.5 font-extrabold text-[#005CB9] dark:text-[#38C6F4] whitespace-nowrap">
                          {row.control}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#225159] dark:text-[#96CBD2]">
                          {row.location}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#1E4C54] dark:text-[#D5F2F6] leading-relaxed">
                          {row.purpose}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Search & Category Filter Controls */}
      <section className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#225159] dark:text-[#96CBD2] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن أداة أو خطوة (مثل: الدبلجة، مفتاح API، SRT، اللهجة)..."
              aria-label="ابحث في دروس المدونة"
              className="w-full pr-10 pl-3 py-2 rounded-xl bg-white dark:bg-[#061D22] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs sm:text-sm text-[#062B31] dark:text-white outline-none focus:border-[#0077B6]"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="تصنيف الدروس">
            <button
              type="button"
              onClick={() => {
                uiSounds.playAction();
                setSelectedCategory('all');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer btn-fx ${
                selectedCategory === 'all' ? 'btn-teal' : 'btn-surface'
              }`}
            >
              الكل ({posts.length})
            </button>
            {BLOG_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  setSelectedCategory(cat);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer btn-fx ${
                  selectedCategory === cat ? 'btn-teal' : 'btn-surface'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Empty State */}
        {filteredPosts.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <Search className="w-8 h-8 mx-auto text-[#5A8B94]" />
            <h3 className="text-base font-extrabold text-[#062B31] dark:text-white">
              لا توجد دروس مطابقة لبحثك
            </h3>
            <p className="text-xs text-[#225159] dark:text-[#AEDAE0]">
              جرّب البحث بكلمة أبسط أو استعرض جميع الدروس التعليمية بالضغط أدناه.
            </p>
            <button
              type="button"
              onClick={() => {
                uiSounds.playAction();
                setSearchQuery('');
                setSelectedCategory('all');
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer btn-fx btn-teal"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة ضبط البحث</span>
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Lead Featured Lesson */}
            {leadPost && (
              <a
                href={`/blog/${leadPost.slug}`}
                onClick={(e) => handleLinkClick(e, `/blog/${leadPost.slug}`)}
                className="group block rounded-2xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#8EC1C9] dark:border-[#1E5C68] hover:border-[#0077B6] dark:hover:border-[#38C6F4] p-5 sm:p-6 transition-colors space-y-3"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#225159] dark:text-[#96CBD2]">
                  <span className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                    الدرس {String(leadPost.order).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{leadPost.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{leadPost.readingMinutes} دقائق قراءة</span>
                  <span aria-hidden="true">·</span>
                  <span>{leadPost.updatedAtLabel}</span>
                </div>

                <h2 className="text-lg sm:text-xl font-extrabold text-[#062B31] dark:text-white group-hover:underline text-balance">
                  {leadPost.title}
                </h2>

                <p className="text-sm text-[#1E4C54] dark:text-[#D5F2F6] leading-relaxed max-w-3xl">
                  {leadPost.excerpt}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#9CC8CF]/70 dark:border-[#1B535E]">
                  <span className="text-xs text-[#225159] dark:text-[#96CBD2] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#0077B6] dark:text-[#38C6F4] shrink-0" />
                    <span>{leadPost.whereToFind}</span>
                  </span>
                  <span className="text-xs font-extrabold text-[#005CB9] dark:text-[#38C6F4] inline-flex items-center gap-1.5 shrink-0">
                    <span>بدء قراءة الدرس كاملاً</span>
                    <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
                  </span>
                </div>
              </a>
            )}

            {/* Remaining Lessons 2-Column Grid */}
            {remainingPosts.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {remainingPosts.map((post) => (
                  <a
                    key={post.slug}
                    href={`/blog/${post.slug}`}
                    onClick={(e) => handleLinkClick(e, `/blog/${post.slug}`)}
                    className="group rounded-2xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0077B6] dark:hover:border-[#38C6F4] p-5 transition-colors flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#225159] dark:text-[#96CBD2]">
                        <span className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                          الدرس {String(post.order).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{post.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{post.readingMinutes} دقائق</span>
                      </div>

                      <h3 className="text-base font-extrabold text-[#062B31] dark:text-white group-hover:underline leading-snug text-balance">
                        {post.title}
                      </h3>

                      <p className="text-xs sm:text-sm text-[#1E4C54] dark:text-[#D5F2F6] leading-relaxed">
                        {post.excerpt}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#9CC8CF]/60 dark:border-[#1B535E] flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#225159] dark:text-[#96CBD2] truncate">
                        {post.whatYouWillLearn.length} محاور تطبيقية
                      </span>
                      <span className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] inline-flex items-center gap-1 shrink-0">
                        <span>اقرأ الدرس</span>
                        <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

interface BlogArticleViewProps {
  post: BlogPost;
  allPosts: BlogPost[];
  siteSettings: SiteSettingsData;
  isOwner: boolean;
  onNavigate: (path: string) => void;
  onPracticeInStudio: (target: StudioActionTarget) => void;
}

const BlogArticleView: React.FC<BlogArticleViewProps> = ({
  post,
  allPosts,
  siteSettings,
  isOwner,
  onNavigate,
  onPracticeInStudio,
}) => {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeSectionId, setActiveSectionId] = useState<string>(post.sections[0]?.id || '');
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    uiSounds.playAction();
    onNavigate(path);
  };

  // Scroll depth progress bar
  useEffect(() => {
    const onScroll = () => {
      const docEl = document.documentElement;
      const total = docEl.scrollHeight - window.innerHeight;
      if (total <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(100, Math.max(0, (window.scrollY / total) * 100)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [post.slug]);

  // Active TOC section observer
  useEffect(() => {
    setActiveSectionId(post.sections[0]?.id || '');
    if (typeof IntersectionObserver === 'undefined') return;
    const ids = [
      ...post.sections.map((s) => s.id),
      ...(post.troubleshooting.length > 0 ? ['lesson-troubleshooting'] : []),
    ];
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0 }
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [post]);

  // Inject structured Schema.org JSON-LD (BlogPosting + BreadcrumbList) for this tutorial page
  useEffect(() => {
    const origin = window.location.origin;
    const pageUrl = `${origin}/blog/${post.slug}`;
    const schemaData = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BlogPosting',
          headline: post.title,
          description: post.excerpt,
          inLanguage: 'ar',
          mainEntityOfPage: pageUrl,
          author: {
            '@type': 'Organization',
            name: 'TranslatAR Studio',
          },
          publisher: {
            '@type': 'Organization',
            name: 'TranslatAR Studio',
          },
          articleSection: post.category,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'المدونة والشروحات', item: `${origin}/blog` },
            { '@type': 'ListItem', position: 3, name: post.title, item: pageUrl },
          ],
        },
      ],
    };

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'blog-article-jsonld';
    script.textContent = JSON.stringify(schemaData);
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, [post]);

  const currentIdx = allPosts.findIndex((p) => p.slug === post.slug);
  const prevPost = currentIdx > 0 ? allPosts[currentIdx - 1] : null;
  const nextPost = currentIdx >= 0 && currentIdx < allPosts.length - 1 ? allPosts[currentIdx + 1] : null;
  const relatedPosts = allPosts
    .filter((p) => p.slug !== post.slug)
    .sort((a, b) => (a.category === post.category ? -1 : 1) - (b.category === post.category ? -1 : 1))
    .slice(0, 3);

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/blog/${post.slug}`);
      setCopiedLink(true);
      uiSounds.playAction();
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const scrollToSection = (id: string) => {
    setMobileTocOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div dir="rtl" className="max-w-6xl mx-auto w-full space-y-5 py-2">
      {/* Subtle Top Scroll Reading Progress Indicator */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-1 z-[16000] pointer-events-none bg-transparent"
      >
        <div
          className="h-full bg-[#0086C9] dark:bg-[#38C6F4] transition-all duration-100"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      {/* Breadcrumb & Back Links */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="مسار الدرس" className="flex items-center gap-2 text-xs text-[#225159] dark:text-[#96CBD2] flex-wrap">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="font-bold hover:underline text-[#005CB9] dark:text-[#38C6F4]"
          >
            الرئيسية
          </a>
          <span aria-hidden="true">/</span>
          <a
            href="/blog"
            onClick={(e) => handleLinkClick(e, '/blog')}
            className="font-bold hover:underline text-[#005CB9] dark:text-[#38C6F4]"
          >
            المدونة والشروحات
          </a>
          <span aria-hidden="true">/</span>
          <span className="font-extrabold text-[#062B31] dark:text-white truncate max-w-[260px]">
            الدرس {String(post.order).padStart(2, '0')}
          </span>
        </nav>

        <div className="flex items-center gap-2">
          <a
            href="/blog"
            onClick={(e) => handleLinkClick(e, '/blog')}
            className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 btn-fx btn-surface"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>كل الدروس</span>
          </a>
          <button
            type="button"
            onClick={() => {
              uiSounds.playAction();
              onPracticeInStudio(post.studioTargetTab);
            }}
            className="px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-teal"
          >
            <Play className="w-3.5 h-3.5" />
            <span>جرّب في الاستوديو</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Asymmetric Grid (Prose + Sticky TOC Sidebar) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Article Column (8 cols) */}
        <article className="lg:col-span-8 rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] overflow-hidden shadow-xs">
          {/* Article Header */}
          <header className="p-6 sm:p-8 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#E5F4F7] dark:bg-[#0D3037] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#225159] dark:text-[#96CBD2]">
                <span className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                  الدرس {String(post.order).padStart(2, '0')}
                </span>
                <span aria-hidden="true">·</span>
                <span>{post.category}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{post.readingMinutes} دقائق قراءة</span>
                <span aria-hidden="true">·</span>
                <span>{post.updatedAtLabel}</span>
              </div>

              <button
                type="button"
                onClick={handleCopyShareLink}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-surface"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#0E9435]" /> : <Share2 className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'تم نسخ الرابط' : 'نسخ رابط الدرس'}</span>
              </button>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#062B31] dark:text-white leading-snug text-balance">
              {post.title}
            </h1>

            <p className="text-sm sm:text-base text-[#1E4C54] dark:text-[#D5F2F6] leading-[1.8] max-w-[70ch]">
              {post.heroSummary}
            </p>

            {/* Exact Interface Location Box */}
            <div className="p-3.5 rounded-xl bg-white/85 dark:bg-[#061D22] border border-[#8EC1C9] dark:border-[#1E5B66] flex items-start gap-2.5 text-xs sm:text-sm">
              <MapPin className="w-4 h-4 text-[#005CB9] dark:text-[#38C6F4] shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold text-[#062B31] dark:text-white">أين تجد هذه الواجهة في التطبيق؟ </span>
                <span className="text-[#1E4C54] dark:text-[#AEDAE0]">{post.whereToFind}</span>
              </div>
            </div>

            {/* Learning Objectives Checklist */}
            {post.whatYouWillLearn.length > 0 && (
              <div className="pt-2 space-y-2">
                <h2 className="text-xs font-extrabold text-[#062B31] dark:text-white">
                  ماذا ستتقن بعد قراءة هذا الدرس؟
                </h2>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#1E4C54] dark:text-[#C5EAEF]">
                  {post.whatYouWillLearn.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0C822E] dark:text-[#56D364] shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </header>

          {/* Mobile Collapsible TOC */}
          <div className="lg:hidden px-5 py-3 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF]/60 dark:bg-[#0B2A30]">
            <button
              type="button"
              onClick={() => setMobileTocOpen((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-extrabold text-[#062B31] dark:text-white cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <List className="w-4 h-4 text-[#005CB9] dark:text-[#38C6F4]" />
                <span>فهرس أقسام هذا الدرس</span>
              </span>
              {mobileTocOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {mobileTocOpen && (
              <ul className="mt-2.5 space-y-1.5 pt-2 border-t border-[#9CC8CF]/60 dark:border-[#1B535E] text-xs">
                {post.sections.map((sec) => (
                  <li key={sec.id}>
                    <button
                      type="button"
                      onClick={() => scrollToSection(sec.id)}
                      className="text-right w-full py-1 font-bold text-[#005CB9] dark:text-[#38C6F4] hover:underline cursor-pointer"
                    >
                      {sec.heading}
                    </button>
                  </li>
                ))}
                {post.troubleshooting.length > 0 && (
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('lesson-troubleshooting')}
                      className="text-right w-full py-1 font-bold text-[#005CB9] dark:text-[#38C6F4] hover:underline cursor-pointer"
                    >
                      حلول المشكلات والأخطاء الشائعة
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>

          {/* Article Body Sections */}
          <div className="p-6 sm:p-8 space-y-10 max-w-[72ch]">
            {post.sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-28 space-y-4">
                <div className="space-y-1.5">
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#062B31] dark:text-white leading-snug">
                    {section.heading}
                  </h2>
                  {section.whereToClick && (
                    <p className="text-xs font-semibold text-[#005CB9] dark:text-[#38C6F4] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>الموقع الفعلي: {section.whereToClick}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-3 text-sm sm:text-[15px] leading-[1.85] text-[#17424A] dark:text-[#D5F2F6]">
                  {section.paragraphs.map((para, i) => (
                    <p key={i}>{para}</p>
                  ))}
                </div>

                {/* Numbered "What You Click -> What Happens" Walkthrough Steps */}
                {section.steps && section.steps.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    {section.steps.map((st, sIdx) => (
                      <div
                        key={sIdx}
                        className="p-4 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-2"
                      >
                        <div className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white tabular-nums">
                          {String(sIdx + 1).padStart(2, '0')}. {st.title}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs leading-relaxed">
                          <div className="p-2.5 rounded-lg bg-[#E5F4F7] dark:bg-[#061D22]">
                            <span className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] block mb-0.5">
                              ماذا تفعل؟
                            </span>
                            <span className="text-[#1E4C54] dark:text-[#D5F2F6]">{st.action}</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-[#DFF5E6]/70 dark:bg-[#0A2E1A]/60">
                            <span className="font-extrabold text-[#0C822E] dark:text-[#56D364] block mb-0.5">
                              ماذا يحدث على الشاشة؟
                            </span>
                            <span className="text-[#17424A] dark:text-[#C5EAEF]">{st.result}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Interactive UI Mockup Inside Lesson */}
                {section.mockupId && <BlogInteractiveMockups mockupId={section.mockupId} />}

                {/* Structured Table (Shortcuts / Comparison / Settings) */}
                {section.table && (
                  <div className="space-y-2 pt-1">
                    {section.table.caption && (
                      <div className="text-xs font-extrabold text-[#062B31] dark:text-white">
                        {section.table.caption}
                      </div>
                    )}
                    <div className="overflow-x-auto rounded-xl border border-[#9CC8CF] dark:border-[#1E5B66]">
                      <table className="w-full text-right text-xs bg-white dark:bg-[#061D22]">
                        <thead className="bg-[#D2EBEF] dark:bg-[#0E3138] text-[#062B31] dark:text-white">
                          <tr>
                            {section.table.headers.map((head, hIdx) => (
                              <th key={hIdx} className="px-3.5 py-2.5 font-extrabold">
                                {head}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#9CC8CF]/60 dark:divide-[#1B535E]">
                          {section.table.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-[#E8F5F7]/70 dark:hover:bg-[#0C2B32]">
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`px-3.5 py-2.5 leading-relaxed ${
                                    cIdx === 0
                                      ? 'font-extrabold text-[#005CB9] dark:text-[#38C6F4]'
                                      : 'text-[#1E4C54] dark:text-[#D5F2F6]'
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Clean Hairline Tip / Warning Callouts (No thick left accent stripes) */}
                {section.tip && (
                  <div className="p-4 rounded-xl bg-[#DFF5E6]/80 dark:bg-[#0A2E1A]/75 border border-[#0E9435]/40 text-xs sm:text-sm leading-relaxed text-[#074A1C] dark:text-[#B9F2C9] flex items-start gap-2.5">
                    <Lightbulb className="w-4 h-4 text-[#0E9435] dark:text-[#56D364] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-extrabold">نصيحة عملية: </span>
                      <span>{section.tip}</span>
                    </div>
                  </div>
                )}

                {section.warning && (
                  <div className="p-4 rounded-xl bg-[#FFF3DC]/90 dark:bg-[#2F1E06]/80 border border-[#EB8900]/45 text-xs sm:text-sm leading-relaxed text-[#663600] dark:text-[#FFE0A8] flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-[#C96E00] dark:text-[#FFB340] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-extrabold">تنبيه مهم: </span>
                      <span>{section.warning}</span>
                    </div>
                  </div>
                )}
              </section>
            ))}

            {/* Lesson Troubleshooting Section */}
            {post.troubleshooting.length > 0 && (
              <section
                id="lesson-troubleshooting"
                className="scroll-mt-28 pt-6 border-t border-[#9CC8CF] dark:border-[#1C5560] space-y-4"
              >
                <h2 className="text-lg sm:text-xl font-extrabold text-[#062B31] dark:text-white flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-[#005CB9] dark:text-[#38C6F4]" />
                  <span>أسئلة وأخطاء شائعة وحلولها الفورية</span>
                </h2>
                <div className="space-y-3">
                  {post.troubleshooting.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-1.5"
                    >
                      <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white">
                        {item.question}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#1E4C54] dark:text-[#C5EAEF] leading-relaxed">
                        {item.answer}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Sequential Previous / Next Lesson Links */}
            <nav
              aria-label="التنقل بين الدروس"
              className="pt-6 border-t border-[#9CC8CF] dark:border-[#1C5560] grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              {prevPost ? (
                <a
                  href={`/blog/${prevPost.slug}`}
                  onClick={(e) => handleLinkClick(e, `/blog/${prevPost.slug}`)}
                  className="p-4 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0077B6] transition-colors space-y-1"
                >
                  <span className="text-[11px] font-bold text-[#225159] dark:text-[#96CBD2] flex items-center gap-1">
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>الدرس السابق</span>
                  </span>
                  <div className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white line-clamp-2">
                    {prevPost.title}
                  </div>
                </a>
              ) : (
                <div />
              )}

              {nextPost && (
                <a
                  href={`/blog/${nextPost.slug}`}
                  onClick={(e) => handleLinkClick(e, `/blog/${nextPost.slug}`)}
                  className="p-4 rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#8EC1C9] dark:border-[#1E5C68] hover:border-[#0077B6] transition-colors space-y-1 text-left sm:text-right"
                >
                  <span className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] flex items-center gap-1 justify-end sm:justify-start">
                    <span>الدرس التالي</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </span>
                  <div className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white line-clamp-2">
                    {nextPost.title}
                  </div>
                </a>
              )}
            </nav>
          </div>
        </article>

        {/* Sticky Sidebar TOC + Direct Studio Action (4 cols on desktop) */}
        <aside className="lg:col-span-4 lg:sticky lg:top-28 space-y-4">
          <div className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] p-5 space-y-4">
            <h2 className="text-sm font-extrabold text-[#062B31] dark:text-white flex items-center gap-2 pb-2 border-b border-[#9CC8CF]/70 dark:border-[#1B535E]">
              <List className="w-4 h-4 text-[#005CB9] dark:text-[#38C6F4]" />
              <span>محتويات هذا الدرس</span>
            </h2>

            <nav aria-label="فهرس الأقسام" className="space-y-1">
              {post.sections.map((sec) => {
                const isActive = activeSectionId === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => scrollToSection(sec.id)}
                    className={`w-full text-right px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer block ${
                      isActive
                        ? 'bg-[#D2EBEF] dark:bg-[#0E3138] font-extrabold text-[#005CB9] dark:text-[#38C6F4]'
                        : 'text-[#1E4C54] dark:text-[#AEDAE0] hover:bg-[#E5F4F7] dark:hover:bg-[#0C2B32]'
                    }`}
                  >
                    {sec.heading}
                  </button>
                );
              })}
              {post.troubleshooting.length > 0 && (
                <button
                  type="button"
                  onClick={() => scrollToSection('lesson-troubleshooting')}
                  className={`w-full text-right px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer block ${
                    activeSectionId === 'lesson-troubleshooting'
                      ? 'bg-[#D2EBEF] dark:bg-[#0E3138] font-extrabold text-[#005CB9] dark:text-[#38C6F4]'
                      : 'text-[#1E4C54] dark:text-[#AEDAE0] hover:bg-[#E5F4F7] dark:hover:bg-[#0C2B32]'
                  }`}
                >
                  أسئلة وأخطاء شائعة
                </button>
              )}
            </nav>

            <div className="pt-3 border-t border-[#9CC8CF]/70 dark:border-[#1B535E] space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  onPracticeInStudio(post.studioTargetTab);
                }}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer btn-fx btn-emerald"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{post.studioActionLabel}</span>
              </button>
              <a
                href="/blog"
                onClick={(e) => handleLinkClick(e, '/blog')}
                className="w-full py-2 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 btn-fx btn-surface"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>عرض كافة الدروس ({allPosts.length})</span>
              </a>
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom AdSense Banner Placed Cleanly After Reading Prose */}
      <AdSenseSlot
        variant="bottom-banner"
        siteSettings={siteSettings}
        isOwnerPreview={isOwner}
        onOpenOwnerPanel={() => onNavigate('/admin')}
      />

      {/* Related Lessons */}
      {relatedPosts.length > 0 && (
        <section className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] p-5 space-y-3.5">
          <h2 className="text-sm sm:text-base font-extrabold text-[#062B31] dark:text-white">
            دروس أخرى مقترحة لإكمال تعلّم الاستوديو
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {relatedPosts.map((rel) => (
              <a
                key={rel.slug}
                href={`/blog/${rel.slug}`}
                onClick={(e) => handleLinkClick(e, `/blog/${rel.slug}`)}
                className="group p-4 rounded-xl bg-white dark:bg-[#0D2C33] border border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#0077B6] transition-colors space-y-1.5"
              >
                <div className="text-[11px] text-[#225159] dark:text-[#96CBD2] tabular-nums">
                  الدرس {String(rel.order).padStart(2, '0')} · {rel.category}
                </div>
                <h3 className="text-xs sm:text-sm font-extrabold text-[#062B31] dark:text-white group-hover:underline leading-snug">
                  {rel.title}
                </h3>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
