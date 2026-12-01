import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ShieldCheck,
  Info,
  Mail,
  Send,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  Share2,
  Globe,
  Lock,
  Database,
  Mic,
  Languages,
  Loader2,
  MessageSquare,
  FileText,
  ArrowRight,
  Scale,
  BookOpen,
  Compass,
} from 'lucide-react';
import { uiSounds } from '../utils/soundEffects';
import { isStandaloneBloggerMode } from '../utils/clientGeminiEngine';
import {
  isPlaceholderOrEmptySocialUrl,
  submitContactMessage,
} from '../services/siteSettingsService';
import { InteractiveTooltip, TooltipAccent } from './InteractiveTooltip';

export type InfoModalType = 'about' | 'privacy' | 'terms' | 'contact' | null;
export type LegalRoutePath = '/about' | '/privacy' | '/terms' | '/contact';
export type PublicRoutePath = '/' | LegalRoutePath | '/blog' | `/blog/${string}`;
export type SocialPlatformId = 'facebook' | 'whatsapp' | 'twitter' | 'youtube' | 'telegram';

export interface SocialLinksMap {
  facebook: string;
  whatsapp: string;
  twitter: string;
  youtube: string;
  telegram: string;
}

export const SOCIAL_PLATFORMS: Array<{
  id: SocialPlatformId;
  nameAr: string;
  nameEn: string;
  placeholder: string;
  accentBg: string;
  btnClass: string;
  badgeText: string;
  description: string;
  getShareUrl: (appUrl: string, shareText: string) => string | null;
}> = [
  {
    id: 'facebook',
    nameAr: 'فيسبوك',
    nameEn: 'Facebook',
    placeholder: 'https://facebook.com/yourpage',
    accentBg: 'bg-[#005CB9]',
    btnClass: 'btn-fx btn-cobalt',
    badgeText: 'صفحة المجتمع والتحديثات',
    description: 'تابع آخر التحديثات والشروحات وشارك التطبيق مع أصدقائك عبر فيسبوك.',
    getShareUrl: (appUrl, shareText) =>
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(appUrl)}&quote=${encodeURIComponent(shareText)}`,
  },
  {
    id: 'whatsapp',
    nameAr: 'واتساب',
    nameEn: 'WhatsApp',
    placeholder: 'https://wa.me/966500000000',
    accentBg: 'bg-[#0C822E]',
    btnClass: 'btn-fx btn-emerald',
    badgeText: 'تواصل فوري ومشاركة سريعة',
    description: 'تواصل معنا مباشرة أو شارك رابط الاستوديو فوراً عبر محادثات واتساب.',
    getShareUrl: (appUrl, shareText) =>
      `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText}\n${appUrl}`)}`,
  },
  {
    id: 'twitter',
    nameAr: 'تويتر',
    nameEn: 'Twitter / X',
    placeholder: 'https://x.com/yourhandle',
    accentBg: 'bg-[#2D2A7D]',
    btnClass: 'btn-fx btn-indigo',
    badgeText: 'الأخبار والتنبيهات السريعة',
    description: 'تابع أخبار الإصدارات الجديدة والمميزات الفورية أو غرّد حول تجربتك.',
    getShareUrl: (appUrl, shareText) =>
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(appUrl)}`,
  },
  {
    id: 'youtube',
    nameAr: 'يوتيوب',
    nameEn: 'YouTube',
    placeholder: 'https://youtube.com/@yourchannel',
    accentBg: 'bg-[#C4005B]',
    btnClass: 'btn-fx btn-magenta',
    badgeText: 'دروس الفيديو والشروحات',
    description: 'شاهد شروحات استخدام الاستوديو، تقنيات الدبلجة، وتصدير الترجمة المدمجة.',
    getShareUrl: () => null,
  },
  {
    id: 'telegram',
    nameAr: 'تليجرام',
    nameEn: 'Telegram',
    placeholder: 'https://t.me/yourchannel',
    accentBg: 'bg-[#0077B6]',
    btnClass: 'btn-fx btn-sky',
    badgeText: 'القناة الرسمية والدعم الفني',
    description: 'انضم لقناة تليجرام للحصول على التحديثات وملفات الدعم السريعة ومشاركة الرابط.',
    getShareUrl: (appUrl, shareText) =>
      `https://t.me/share/url?url=${encodeURIComponent(appUrl)}&text=${encodeURIComponent(shareText)}`,
  },
];

export const LEGAL_NAV_ITEMS: Array<{
  id: Exclude<InfoModalType, null>;
  path: LegalRoutePath;
  label: string;
  btnClass: string;
}> = [
  { id: 'about', path: '/about', label: 'من نحن', btnClass: 'btn-fx btn-sky' },
  { id: 'privacy', path: '/privacy', label: 'سياسة الخصوصية', btnClass: 'btn-fx btn-emerald' },
  { id: 'terms', path: '/terms', label: 'شروط الاستخدام', btnClass: 'btn-fx btn-cobalt' },
  { id: 'contact', path: '/contact', label: 'اتصل بنا', btnClass: 'btn-fx btn-orange' },
];

export function getActiveConfiguredSocialPlatforms(socialLinks?: Partial<SocialLinksMap>) {
  if (!socialLinks) return [];
  return SOCIAL_PLATFORMS.filter((platform) => {
    const raw = socialLinks[platform.id];
    return !isPlaceholderOrEmptySocialUrl(raw);
  });
}

export const SocialIcon: React.FC<{ id: SocialPlatformId; className?: string }> = ({
  id,
  className = 'w-3.5 h-3.5',
}) => {
  switch (id) {
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.6c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.4v3.2h2.7V22h3.4z" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.33.16 11.9c0 2.1.55 4.14 1.6 5.95L0 24l6.33-1.66a11.84 11.84 0 0 0 5.73 1.46h.01c6.55 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.42zM12.07 21.8h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.76.98 1-3.66-.24-.38a9.84 9.84 0 0 1-1.51-5.25c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.45-4.44 9.89-9.89 9.89zm5.42-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.35z" />
        </svg>
      );
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.5A3.02 3.02 0 0 0 .5 6.19 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.81 3.02 3.02 0 0 0 2.12 2.14c1.88.5 9.38.5 9.38.5s7.5 0 9.38-.5a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.81zM9.6 15.6V8.4l6.27 3.6-6.27 3.6z" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.9 3.66a1.15 1.15 0 0 0-1.18-.2L2.48 10.55a1.12 1.12 0 0 0 .06 2.1l4.46 1.48 1.72 5.4c.16.5.8.65 1.18.28l2.52-2.46 4.78 3.52c.54.4 1.32.1 1.46-.56l3.48-15.4a1.15 1.15 0 0 0-.24-1.25zM8.3 13.7l9.88-6.2-7.82 7.56-.32 3.2-1.24-3.93-.5-.63z" />
        </svg>
      );
  }
};

function renderTabIcon(id: Exclude<InfoModalType, null>) {
  switch (id) {
    case 'about':
      return <Info className="w-3.5 h-3.5" />;
    case 'privacy':
      return <ShieldCheck className="w-3.5 h-3.5" />;
    case 'terms':
      return <Scale className="w-3.5 h-3.5" />;
    case 'contact':
      return <Mail className="w-3.5 h-3.5" />;
  }
}

interface TopInfoSocialBarProps {
  activeInfoModal: InfoModalType;
  activeRoute?: PublicRoutePath;
  activeSocialModal: SocialPlatformId | null;
  socialLinks?: Partial<SocialLinksMap>;
  onNavigate?: (path: PublicRoutePath) => void;
  onOpenInfoModal: (type: Exclude<InfoModalType, null>) => void;
  onOpenSocialModal: (platform: SocialPlatformId) => void;
  onScrollToComments?: () => void;
  onOpenQuickStart?: () => void;
  commentsCount?: number;
}

/**
 * Slim, semantic top navigation & social strip rendered inside the sticky header.
 * Uses crawlable <a href="..."> links for About, Privacy, Terms, and Contact pages
 * and hides unconfigured social platforms automatically.
 */
export const TopInfoSocialBar: React.FC<TopInfoSocialBarProps> = ({
  activeInfoModal,
  activeRoute = '/',
  activeSocialModal,
  socialLinks,
  onNavigate,
  onOpenInfoModal,
  onOpenSocialModal,
  onScrollToComments,
  onOpenQuickStart,
  commentsCount = 0,
}) => {
  const configuredPlatforms = useMemo(
    () => getActiveConfiguredSocialPlatforms(socialLinks),
    [socialLinks]
  );

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    item: (typeof LEGAL_NAV_ITEMS)[number]
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    uiSounds.playAction();
    if (onNavigate) {
      onNavigate(item.path);
    } else {
      onOpenInfoModal(item.id);
    }
  };

  const LEGAL_TOOLTIPS: Record<Exclude<InfoModalType, null>, { title: string; description: string; accent: TooltipAccent }> = {
    about: {
      title: 'من نحن — تعريف المنصة',
      description: 'تعرّف على قدرات TranslatAR Studio في الترجمة، دعم اللهجات العربية، والمعالجة المحلية السريعة.',
      accent: 'teal',
    },
    privacy: {
      title: 'سياسة الخصوصية وحماية البيانات',
      description: 'اطّلع على آلية حفظ الفيديوهات ومفاتيح API داخل متصفحك فقط دون حفظ ملفاتك على خوادم دائمة.',
      accent: 'emerald',
    },
    terms: {
      title: 'شروط الاستخدام والضوابط',
      description: 'الإرشادات المنظمة للاستخدام التعليمي والإعلامي وحقوق الملكية الفكرية للملفات المرفوعة.',
      accent: 'cobalt',
    },
    contact: {
      title: 'التواصل والدعم الفني',
      description: 'أرسل استفسارك التقني أو اقتراحك أو أي ملاحظة مباشرة إلى فريق إدارة المنصة.',
      accent: 'orange',
    },
  };

  return (
    <div
      dir="rtl"
      className="border-b border-[#19626C] dark:border-[#18525C] bg-[#0D4A52] dark:bg-[#062429] px-4 sm:px-6 py-2 transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        {/* Right (RTL start): Crawlable Legal & Info Links + Comments Anchor */}
        <nav aria-label="روابط معلومات التطبيق" className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          {LEGAL_NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.path || activeInfoModal === item.id;
            const tip = LEGAL_TOOLTIPS[item.id];
            return (
              <InteractiveTooltip
                key={item.id}
                title={tip.title}
                description={tip.description}
                accent={tip.accent}
                className="shrink-0"
              >
                <a
                  href={item.path}
                  onClick={(e) => handleNavClick(e, item)}
                  aria-current={activeRoute === item.path ? 'page' : undefined}
                  className={`group px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${item.btnClass} ${
                    isActive ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0D4A52]' : ''
                  }`}
                >
                  <span className="transition-transform duration-150 group-hover:scale-110">
                    {renderTabIcon(item.id)}
                  </span>
                  <span>{item.label}</span>
                </a>
              </InteractiveTooltip>
            );
          })}

          <InteractiveTooltip
            title="المدونة والدروس التعليمية"
            description="8 دروس مفصلة ومصورة بالمحاكيات التفاعلية لشرح كل واجهة وزر في الاستوديو خطوة بخطوة."
            hint="مرجع مثالي للمستخدمين الجدد."
            accent="teal"
            className="shrink-0"
          >
            <a
              href={
                isStandaloneBloggerMode()
                  ? (typeof window !== 'undefined' && window.__TRANSLATAR_BLOGGER_BLOG_URL__) ||
                    (typeof window !== 'undefined' ? window.location.origin : '/')
                  : '/blog'
              }
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                uiSounds.playAction();
                if (onNavigate) {
                  onNavigate('/blog');
                } else if (isStandaloneBloggerMode()) {
                  window.location.href = window.__TRANSLATAR_BLOGGER_BLOG_URL__ || window.location.origin;
                } else {
                  window.location.href = '/blog';
                }
              }}
              aria-current={activeRoute === '/blog' || activeRoute.startsWith('/blog/') ? 'page' : undefined}
              className={`group px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-teal ${
                activeRoute === '/blog' || activeRoute.startsWith('/blog/')
                  ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0D4A52]'
                  : ''
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 transition-transform duration-150 group-hover:scale-110" />
              <span>المدونة والشروحات</span>
            </a>
          </InteractiveTooltip>

          {onScrollToComments && (
            <InteractiveTooltip
              title="آراء المستخدمين والتعليقات"
              description="انتقل مباشرة إلى قسم التقييمات والتعليقات لقراءة تجارب المستخدمين أو إضافة تعليقك دون تسجيل دخول."
              accent="indigo"
              className="shrink-0"
            >
              <a
                href="/#comments-section"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  uiSounds.playAction();
                  onScrollToComments();
                }}
                className="group px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-indigo"
              >
                <MessageSquare className="w-3.5 h-3.5 transition-transform duration-150 group-hover:scale-110" />
                <span className="tabular-nums">
                  {commentsCount > 0 ? `التعليقات (${commentsCount})` : 'التعليقات'}
                </span>
              </a>
            </InteractiveTooltip>
          )}

          {onOpenQuickStart && (
            <InteractiveTooltip
              title="دليل البدء السريع"
              description="ملخص الخطوات الثلاث الأساسية: رفع الفيديو، اختيار اللهجة، وبدء الترجمة الفورية."
              accent="sky"
              className="shrink-0"
            >
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  onOpenQuickStart();
                }}
                className="group px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-sky"
              >
                <Compass className="w-3.5 h-3.5 transition-transform duration-150 group-hover:scale-110" />
                <span>دليل البدء</span>
              </button>
            </InteractiveTooltip>
          )}
        </nav>

        {/* Left (RTL end): Only real, owner-configured social links (never dead/placeholder links) */}
        {configuredPlatforms.length > 0 && (
          <div className="flex items-center gap-1.5" aria-label="حسابات التواصل الاجتماعي">
            <span className="hidden md:inline text-[11px] font-bold text-[#CBEFF4] ml-1 whitespace-nowrap">
              تواصل معنا:
            </span>
            {configuredPlatforms.map((platform) => {
              const isSelected = activeSocialModal === platform.id;
              return (
                <InteractiveTooltip
                  key={platform.id}
                  title={`صفحتنا على ${platform.nameAr}`}
                  description={`افتح نافذة التواصل المباشر عبر ${platform.nameAr} (${platform.nameEn}) لمتابعة التحديثات.`}
                  accent="sky"
                  className="shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      onOpenSocialModal(platform.id);
                    }}
                    aria-label={platform.nameAr}
                    className={`group h-7 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${platform.btnClass} ${
                      isSelected ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0D4A52]' : ''
                    }`}
                  >
                    <SocialIcon id={platform.id} className="w-3.5 h-3.5 shrink-0 transition-transform duration-150 group-hover:scale-110" />
                    <span className="hidden lg:inline">{platform.nameAr}</span>
                  </button>
                </InteractiveTooltip>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface LegalPageContentProps {
  activeTab: Exclude<InfoModalType, null>;
  socialLinks?: Partial<SocialLinksMap>;
  onOpenSocial?: (platform: SocialPlatformId) => void;
}

/**
 * Shared legal, informational, and contact content used by both standalone routes (/about, /privacy, /terms, /contact)
 * and the optional fallback modal view.
 */
const LegalPageContent: React.FC<LegalPageContentProps> = ({
  activeTab,
  socialLinks,
  onOpenSocial,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);

  const configuredPlatforms = useMemo(
    () => getActiveConfiguredSocialPlatforms(socialLinks),
    [socialLinks]
  );

  useEffect(() => {
    setSubmitted(false);
    setFormError('');
  }, [activeTab]);

  const supportEmail = 'falaqtech2@gmail.com';

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(supportEmail);
      setCopiedEmail(true);
      uiSounds.playAction();
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) {
      setFormError('يرجى تعبئة الاسم والبريد الإلكتروني ونص الرسالة.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      await submitContactMessage({
        name: name.trim(),
        email: email.trim(),
        subject: subject.trim() || 'استفسار عام',
        message: message.trim(),
      });
      uiSounds.playComplete();
      setSubmitted(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err: any) {
      uiSounds.playAlert();
      setFormError(err?.message || 'تعذر إرسال الرسالة حالياً. يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 text-sm leading-relaxed text-[#0B3B42] dark:text-[#D5F2F6]">
      {activeTab === 'about' && (
        <div className="space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0D4A52] via-[#005CB9] to-[#009CE6] flex items-center justify-center text-white shrink-0 shadow-md">
              <Globe className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#062B31] dark:text-white">
                من نحن — TranslatAR Studio
              </h1>
              <p className="text-xs text-[#26565E] dark:text-[#96CBD2] mt-0.5">
                منصة ويب عربية متخصصة في ترجمة ودبلجة ملفات الفيديو بالذكاء الاصطناعي متعدد اللغات واللهجات
              </p>
            </div>
          </div>

          <p className="text-[#16444C] dark:text-[#C5EAEF]">
            صُمم تطبيق <strong>TranslatAR Studio</strong> ليمنح صُنّاع المحتوى والمترجمين والمعلمين والباحثين أداة
            عملية وسريعة داخل المتصفح لتحويل الصوتيات والفيديوهات التي يرفعونها من أجهزتهم إلى نصوص مترجمة بدقة عالية
            وتوقيت زمني متزامن، مع اهتمام خاص بدعم اللغة العربية الفصحى واللهجات العربية الأصيلة (المصرية، السعودية،
            اللبنانية، السورية، واليمنية) إلى جانب اللغات العالمية.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#062B31] dark:text-white text-xs sm:text-sm">
                <Languages className="w-4 h-4 text-[#0077B6] dark:text-[#38C6F4]" />
                <span>ترجمة متعددة اللغات واللهجات</span>
              </div>
              <p className="text-xs text-[#225159] dark:text-[#A4D5DC]">
                التقاط دقيق للكلام والهمسات مع فصل المتحدثين وترجمة طبيعية تراعي السياق الثقافي واللغوي.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#062B31] dark:text-white text-xs sm:text-sm">
                <Mic className="w-4 h-4 text-[#2D2A7D] dark:text-[#9D99FF]" />
                <span>دبلجة صوتية وتصدير احترافي</span>
              </div>
              <p className="text-xs text-[#225159] dark:text-[#A4D5DC]">
                توليد مسار صوتي مدبلج متزامن بصيغة WAV، وتصدير ملفات الترجمة SRT وVTT وTXT، أو دمج الترجمة مباشرة في الفيديو.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#062B31] dark:text-white text-xs sm:text-sm">
                <Database className="w-4 h-4 text-[#005CB9] dark:text-[#60B2FF]" />
                <span>حفظ محلي ومزامنة اختيارية</span>
              </div>
              <p className="text-xs text-[#225159] dark:text-[#A4D5DC]">
                تُحفظ مشاريعك تلقائياً في قاعدة بيانات متصفحك (IndexedDB)، مع خيار مزامنة النصوص سحابياً عبر حساب Google لمن يرغب.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#062B31] dark:text-white text-xs sm:text-sm">
                <Lock className="w-4 h-4 text-[#0E9435] dark:text-[#56D364]" />
                <span>شفافية وخصوصية تامة</span>
              </div>
              <p className="text-xs text-[#225159] dark:text-[#A4D5DC]">
                لا يتطلب التطبيق إنشاء حساب إلزامي، ولا يخزّن ملفات الفيديو المرفوعة بشكل دائم على خوادم الموقع.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'privacy' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#0C822E] text-white flex items-center justify-center shrink-0 shadow-sm">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold text-[#062B31] dark:text-white">سياسة الخصوصية</h1>
                <p className="text-xs text-[#26565E] dark:text-[#96CBD2]">
                  توضح هذه السياسة كيفية جمع البيانات واستخدامها وحمايتها في TranslatAR Studio
                </p>
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#2E626B] dark:text-[#8DC4CC]">
              آخر تحديث: 2026-11-28
            </span>
          </div>

          <div className="space-y-3 text-xs sm:text-sm">
            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">1. معالجة ملفات الفيديو والصوت</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                يتم استخراج الصوت وتقطيعه محلياً داخل متصفحك قدر الإمكان، وتُرسل المقاطع الصوتية مؤقتاً عبر اتصال مشفّر
                إلى مزود الذكاء الاصطناعي المختار (Google Gemini أو Groq أو DeepSeek) لغرض التفريغ الصوتي والترجمة
                والدبلجة الفورية فقط، ولا يتم الاحتفاظ بملفات الفيديو الأصلية بشكل دائم على خوادمنا.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">2. التخزين المحلي وحفظ المشاريع ومفاتيح API</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                تُحفظ تفضيلات الواجهة ومشاريع الترجمة ومفاتيح API الشخصية التي يضيفها المستخدم محلياً في متصفحه فقط
                (عبر LocalStorage وIndexedDB)، ويمكنك استعراضها أو حذفها نهائياً في أي وقت من «المحفوظات» أو «إعدادات المفتاح».
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">3. خدمات Firebase وتسجيل الدخول الاختياري بحساب Google</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                نستخدم خدمات <strong>Google Firebase (Firestore وFirebase Authentication)</strong> لحفظ التعليقات العامة
                ورسائل صفحة «اتصل بنا» وإعدادات الموقع، وكذلك لتمكين المزامنة السحابية الاختيارية لمشاريع الترجمة عند
                قيام المستخدم بتسجيل الدخول اختيارياً بحساب Google. لا يُطلب تسجيل الدخول لاستخدام الاستوديو، وتخضع بيانات
                الحساب المسجّل لقواعد وصول صارمة تمنع أي مستخدم آخر من الاطلاع على مشاريعك الخاصة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">4. الإعلانات وملفات تعريف الارتباط (Google AdSense)</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                قد يعرض هذا الموقع إعلانات عبر خدمة <strong>Google AdSense</strong> لدعم استمرارية الخدمة مجاناً. يستخدم
                مورّدو الطرف الثالث، بمن فيهم Google، ملفات تعريف الارتباط (Cookies مثل ملف DART) لعرض إعلانات بناءً على
                زيارات المستخدم السابقة لهذا الموقع أو لمواقع أخرى على الإنترنت. يمكنك تعطيل الإعلانات المخصصة في أي وقت عبر{' '}
                <a
                  href="https://adssettings.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold underline text-[#005CB9] dark:text-[#38C6F4]"
                >
                  إعدادات إعلانات Google
                </a>{' '}
                أو عبر موقع{' '}
                <a
                  href="https://www.aboutads.info/choices/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold underline text-[#005CB9] dark:text-[#38C6F4]"
                >
                  aboutads.info
                </a>
                .
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">5. حقوق المستخدم والتواصل بشأن الخصوصية</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                لا نقوم ببيع أو تأجير بياناتك أو نصوصك المترجمة لأي جهة خارجية. يمكنك تعديل أو حذف تعليقاتك أو مشاريعك
                المزامنة في أي وقت، أو التواصل معنا لطلبات الخصوصية عبر صفحة «اتصل بنا» أو البريد الإلكتروني:{' '}
                <span className="font-mono font-bold text-[#005CB9] dark:text-[#38C6F4]">{supportEmail}</span>
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'terms' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#005CB9] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Scale className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold text-[#062B31] dark:text-white">
                  شروط الاستخدام وإخلاء المسؤولية
                </h1>
                <p className="text-xs text-[#26565E] dark:text-[#96CBD2]">
                  الضوابط المنظمة لاستخدام أدوات الترجمة والدبلجة والمشاركة في المجتمع
                </p>
              </div>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#2E626B] dark:text-[#8DC4CC]">
              آخر تحديث: 2026-11-28
            </span>
          </div>

          <div className="space-y-3 text-xs sm:text-sm">
            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">1. حقوق الملكية الفكرية ومسؤولية المحتوى المرفوع</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                يعمل <strong>TranslatAR Studio</strong> كأداة تقنية محايدة لمعالجة ملفات الفيديو والصوت التي يختار
                المستخدم رفعها محلياً من جهازه. يقرّ المستخدم بأن لديه الحق القانوني أو التصريح اللازم لترجمة أو دبلجة
                أي مادة يقوم برفعها، ويتحمل المسؤولية الكاملة عن محتواها دون أدنى مسؤولية على إدارة الموقع.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">2. دقة الترجمة الآلية وإخلاء المسؤولية</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                تعتمد الترجمة والتفريغ الصوتي والدبلجة على نماذج ذكاء اصطناعي متقدمة؛ ومع ذلك فإن النتائج تُقدَّم
                «كما هي» كأداة مساعدة وإنتاجية، ويُوصى بمراجعة النصوص وتحريرها بشرياً داخل الاستوديو قبل الاعتماد عليها
                في الأغراض الرسمية أو الطبية أو القانونية أو التجارية الحساسة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">3. قواعد النشر في قسم التعليقات</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                نرحب بجميع الآراء والاقتراحات البنّاءة في قسم التعليقات. يُحظر نشر أي محتوى مسيء، أو يحضّ على الكراهية،
                أو ينتهك القوانين وحقوق الغير، أو يحتوي على روابط دعائية عشوائية (Spam)، وتحتفظ إدارة الموقع بحق إزالة
                أي تعليق مخالف.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h2 className="font-bold text-[#062B31] dark:text-white mb-1">4. تعديل الشروط وتوافر الخدمة</h2>
              <p className="text-[#1F4E56] dark:text-[#AEDAE0]">
                نسعى لضمان استمرار عمل الاستوديو بأعلى جودة، مع الاحتفاظ بالحق في تحديث المميزات أو تعديل هذه الشروط
                عند الحاجة. استخدامك المستمر للموقع يعني موافقتك على هذه الشروط.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'contact' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#C96E00] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#062B31] dark:text-white">اتصل بنا</h1>
              <p className="text-xs text-[#26565E] dark:text-[#96CBD2]">
                نسعد باستقبال استفساراتكم، مقترحات التطوير، وملاحظات الدعم الفني
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#D2EBEF] dark:bg-[#0E3138] border border-[#8EC1C9] dark:border-[#21616D]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0D4A52] text-white flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#062B31] dark:text-white">البريد الإلكتروني الرسمي للدعم</div>
                <div className="text-xs font-mono font-bold text-[#005CB9] dark:text-[#38C6F4]">{supportEmail}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyEmail}
                className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-surface"
              >
                {copiedEmail ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#0E9435]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ البريد</span>
                  </>
                )}
              </button>
              <a
                href={`mailto:${supportEmail}?subject=${encodeURIComponent('استفسار حول TranslatAR Studio')}`}
                className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 btn-fx btn-cobalt"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>مراسلة</span>
              </a>
            </div>
          </div>

          {submitted ? (
            <div className="p-5 rounded-xl bg-[#DFF5E6] dark:bg-[#0A2E1A] border border-[#56C93A]/60 text-center space-y-2.5">
              <CheckCircle2 className="w-9 h-9 text-[#0E9435] dark:text-[#56D364] mx-auto" />
              <h2 className="font-bold text-[#073D18] dark:text-[#B9F6CA] text-base">
                تم استلام رسالتك بنجاح!
              </h2>
              <p className="text-xs text-[#155E2A] dark:text-[#8EEAA5]">
                شكراً لتواصلك مع فريق TranslatAR Studio. سنرد عليك في أقرب وقت ممكن.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="mt-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer btn-fx btn-emerald"
              >
                إرسال رسالة أخرى
              </button>
            </div>
          ) : (
            <form onSubmit={handleContactSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#062B31] dark:text-[#D5F2F6] mb-1">
                    الاسم الكامل
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="أدخل اسمك..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40 focus:border-[#0086C9]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#062B31] dark:text-[#D5F2F6] mb-1">
                    البريد الإلكتروني
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40 focus:border-[#0086C9]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#062B31] dark:text-[#D5F2F6] mb-1">
                  الموضوع
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="اقتراح، دعم فني، استفسار..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40 focus:border-[#0086C9]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#062B31] dark:text-[#D5F2F6] mb-1">
                  رسالتك
                </label>
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="اكتب رسالتك أو ملاحظاتك هنا..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40 focus:border-[#0086C9] resize-none"
                />
              </div>

              {formError && (
                <p className="text-xs font-bold text-[#C4005B] dark:text-[#FF73B3]">{formError}</p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {configuredPlatforms.length > 0 && onOpenSocial ? (
                  <div className="flex items-center gap-1.5">
                    {configuredPlatforms.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenSocial(p.id)}
                        title={p.nameAr}
                        className={`p-2 rounded-lg cursor-pointer ${p.btnClass}`}
                      >
                        <SocialIcon id={p.id} className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-[11px] text-[#26565E] dark:text-[#96CBD2]">
                    نرد عادةً على جميع الرسائل عبر البريد الإلكتروني في أقرب وقت.
                  </span>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer btn-fx btn-teal disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{submitting ? 'جاري الإرسال...' : 'إرسال الرسالة'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};

interface LegalPageViewProps {
  activePage: Exclude<InfoModalType, null>;
  socialLinks?: Partial<SocialLinksMap>;
  onNavigate: (path: PublicRoutePath) => void;
  onOpenSocial?: (platform: SocialPlatformId) => void;
}

/**
 * Full standalone page view rendered on /about, /privacy, /terms, and /contact
 * so Google AdSense reviewers and search crawlers see authentic, indexable subpages.
 */
export const LegalPageView: React.FC<LegalPageViewProps> = ({
  activePage,
  socialLinks,
  onNavigate,
  onOpenSocial,
}) => {
  const currentItem = LEGAL_NAV_ITEMS.find((i) => i.id === activePage) || LEGAL_NAV_ITEMS[0];

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: PublicRoutePath) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    uiSounds.playAction();
    onNavigate(path);
  };

  return (
    <div dir="rtl" className="max-w-4xl mx-auto w-full space-y-4">
      {/* Breadcrumb + Back to Studio Navigation */}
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
          <span className="font-extrabold text-[#062B31] dark:text-white">{currentItem.label}</span>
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

      {/* Standalone Page Card */}
      <article className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-sm overflow-hidden">
        {/* Crawlable Cross-Links Header */}
        <div className="px-5 py-3.5 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {LEGAL_NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={item.path}
                onClick={(e) => handleLinkClick(e, item.path)}
                aria-current={activePage === item.id ? 'page' : undefined}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === item.id ? item.btnClass : 'btn-fx btn-surface'
                }`}
              >
                {renderTabIcon(item.id)}
                <span>{item.label}</span>
              </a>
            ))}
          </div>
          <span className="text-[11px] font-semibold text-[#225159] dark:text-[#96CBD2] hidden sm:inline">
            TranslatAR Studio
          </span>
        </div>

        <div className="p-5 sm:p-7">
          <LegalPageContent
            activeTab={activePage}
            socialLinks={socialLinks}
            onOpenSocial={onOpenSocial}
          />
        </div>
      </article>
    </div>
  );
};

interface InfoPageModalProps {
  activeModal: InfoModalType;
  socialLinks?: Partial<SocialLinksMap>;
  onChangeTab: (tab: Exclude<InfoModalType, null>) => void;
  onClose: () => void;
  onOpenSocial: (platform: SocialPlatformId) => void;
}

export const InfoPageModal: React.FC<InfoPageModalProps> = ({
  activeModal,
  socialLinks,
  onChangeTab,
  onClose,
  onOpenSocial,
}) => {
  useEffect(() => {
    if (!activeModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeModal, onClose]);

  if (!activeModal) return null;

  return createPortal(
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[30000] flex items-center justify-center p-4 bg-[#031417]/80 backdrop-blur-md animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#1E5C68] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between gap-3 bg-[#D2EBEF] dark:bg-[#0E3138]">
          <div className="flex items-center gap-2 flex-wrap">
            {LEGAL_NAV_ITEMS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeModal === tab.id ? tab.btnClass : 'btn-fx btn-surface'
                }`}
              >
                {renderTabIcon(tab.id)}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="p-2 rounded-xl btn-fx btn-magenta cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto custom-scrollbar">
          <LegalPageContent
            activeTab={activeModal}
            socialLinks={socialLinks}
            onOpenSocial={(p) => {
              onClose();
              onOpenSocial(p);
            }}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};

interface SocialPlatformModalProps {
  activePlatform: SocialPlatformId | null;
  socialLinks?: Partial<SocialLinksMap>;
  onSelectPlatform: (platform: SocialPlatformId) => void;
  onClose: () => void;
}

export const SocialPlatformModal: React.FC<SocialPlatformModalProps> = ({
  activePlatform,
  socialLinks,
  onSelectPlatform,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const configuredPlatforms = useMemo(
    () => getActiveConfiguredSocialPlatforms(socialLinks),
    [socialLinks]
  );

  useEffect(() => {
    if (!activePlatform) return;
    setCopied(false);
  }, [activePlatform]);

  useEffect(() => {
    if (!activePlatform) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activePlatform, onClose]);

  if (!activePlatform || configuredPlatforms.length === 0) return null;

  const currentPlatform =
    configuredPlatforms.find((p) => p.id === activePlatform) || configuredPlatforms[0];
  const currentUrl = (socialLinks && socialLinks[currentPlatform.id]) || '';
  if (!currentUrl || isPlaceholderOrEmptySocialUrl(currentUrl)) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://translatar.studio';
  const shareText = 'جرّب TranslatAR Studio — استوديو الترجمة والدبلجة الفورية للفيديوهات بالذكاء الاصطناعي!';
  const shareUrl = currentPlatform.getShareUrl(appUrl, shareText);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      uiSounds.playAction();
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return createPortal(
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[30000] flex items-center justify-center p-4 bg-[#031417]/80 backdrop-blur-md animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#1E5C68] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {configuredPlatforms.map((p) => {
              const isActive = p.id === currentPlatform.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    onSelectPlatform(p.id);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive ? `${p.btnClass} ring-2 ring-[#0D4A52] dark:ring-white` : 'btn-fx btn-surface'
                  }`}
                >
                  <SocialIcon id={p.id} className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{p.nameAr}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg btn-fx btn-magenta cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl ${currentPlatform.accentBg} text-white flex items-center justify-center shrink-0 shadow-md`}
            >
              <SocialIcon id={currentPlatform.id} className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-[#062B31] dark:text-white">
                  {currentPlatform.nameAr}
                </h3>
                <span className="text-xs text-[#4C7E87]">·</span>
                <span className="text-xs font-semibold text-[#1D545D] dark:text-[#96CBD2]">
                  {currentPlatform.badgeText}
                </span>
              </div>
              <p className="text-xs text-[#225159] dark:text-[#AEDAE0] mt-1 leading-relaxed">
                {currentPlatform.description}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] flex items-center justify-between gap-2">
            <span dir="ltr" className="text-xs font-mono font-semibold text-[#062B31] dark:text-[#E5F8FA] truncate">
              {currentUrl}
            </span>
            <button
              type="button"
              onClick={handleCopyLink}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 btn-fx btn-surface"
              title="نسخ الرابط"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#0E9435]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 ${currentPlatform.btnClass}`}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>فتح {currentPlatform.nameAr}</span>
            </a>

            {shareUrl && (
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 btn-fx btn-teal"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>مشاركة التطبيق عبر {currentPlatform.nameAr}</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
