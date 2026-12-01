import React, { useEffect, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  ShieldCheck,
  Lock,
  LogOut,
  ArrowRight,
  Megaphone,
  Share2,
  Sliders,
  Mail,
  Save,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  Sun,
  Moon,
  Archive,
  CheckCheck,
  FileCode2,
  MessageSquare,
  Pin,
  PinOff,
  Heart,
  BookOpen,
} from 'lucide-react';
import { auth, googleProvider, isVerifiedOwner, OWNER_ADMIN_EMAIL } from '../firebase';
import {
  ContactMessageRecord,
  ContactMessageStatus,
  SiteSettingsData,
  deleteContactMessage,
  savePublicSiteSettings,
  subscribeContactMessages,
  updateContactMessageStatus,
} from '../services/siteSettingsService';
import {
  CommentRecord,
  deleteComment,
  subscribeAllCommentsForAdmin,
  toggleCommentPin,
} from '../services/commentsService';
import { subscribeAllBlogPostsForAdmin } from '../services/blogService';
import { BlogPost } from '../types/blog';
import { AdminBlogManager } from './AdminBlogManager';
import { buildAdsTxtLine, normalizeAdSenseClientId } from '../services/adsenseConfig';
import { uiSounds } from '../utils/soundEffects';

interface AdminDashboardProps {
  siteSettings: SiteSettingsData;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onExitAdmin: () => void;
  onPreviewBlogPost?: (slug: string) => void;
}

type AdminTab = 'adsense' | 'social' | 'visibility' | 'messages' | 'comments' | 'blog';

class AdminErrorBoundary extends React.Component<
  { children: React.ReactNode; onReset: () => void },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode; onReset: () => void }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'حدث خطأ غير متوقع في لوحة التحكم.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#DDEEEF] dark:bg-[#041518] text-[#062B31] dark:text-[#F0FAFB] flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#D80066]/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#C4005B] text-white flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-extrabold">تعذر عرض لوحة التحكم</h2>
            <p className="text-xs text-[#225159] dark:text-[#AEDAE0] break-words">
              {this.state.message}
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer btn-fx btn-teal"
              >
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={this.props.onReset}
                className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer btn-fx btn-surface"
              >
                العودة للتطبيق
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AdminDashboardContent: React.FC<AdminDashboardProps> = ({
  siteSettings,
  theme,
  onToggleTheme,
  onExitAdmin,
  onPreviewBlogPost,
}) => {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<AdminTab>('adsense');
  const [form, setForm] = useState<SiteSettingsData>(siteSettings);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedBlock, setCopiedBlock] = useState<'adstxt' | 'env' | null>(null);

  const [messages, setMessages] = useState<ContactMessageRecord[]>([]);
  const [messageFilter, setMessageFilter] = useState<'all' | ContactMessageStatus>('all');
  const [messagesError, setMessagesError] = useState('');

  const [adminComments, setAdminComments] = useState<CommentRecord[]>([]);
  const [commentsError, setCommentsError] = useState('');

  const [adminBlogPosts, setAdminBlogPosts] = useState<BlogPost[]>([]);
  const [blogError, setBlogError] = useState('');

  const ownerAuthenticated = isVerifiedOwner(user);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Keep form synced with latest Firestore settings unless owner is actively editing
  useEffect(() => {
    if (!isDirty) {
      setForm(siteSettings);
    }
  }, [siteSettings, isDirty]);

  // Subscribe to visitor Contact Us inbox, public comments & blog lessons strictly when verified owner is signed in
  useEffect(() => {
    if (!authReady || !ownerAuthenticated) {
      setMessages([]);
      setAdminComments([]);
      setAdminBlogPosts([]);
      return;
    }
    setMessagesError('');
    setCommentsError('');
    setBlogError('');
    const unsubMessages = subscribeContactMessages(
      (items) => setMessages(items),
      (err) => setMessagesError(err.message)
    );
    const unsubComments = subscribeAllCommentsForAdmin(
      (items) => setAdminComments(items),
      (err) => setCommentsError(err.message)
    );
    const unsubBlog = subscribeAllBlogPostsForAdmin(
      (items) => setAdminBlogPosts(items),
      (err) => setBlogError(err.message)
    );
    return () => {
      unsubMessages();
      unsubComments();
      unsubBlog();
    };
  }, [authReady, ownerAuthenticated]);

  const handleOwnerLogin = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
      uiSounds.playAction();
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else {
        setAuthError(err?.message || 'تعذر تسجيل الدخول عبر Google.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOwnerLogout = async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setIsDirty(false);
      uiSounds.playAction();
    } finally {
      setAuthBusy(false);
    }
  };

  const updateField = <K extends keyof SiteSettingsData>(key: K, value: SiteSettingsData[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
    setSaveMessage(null);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      const saved = await savePublicSiteSettings(form);
      setForm(saved);
      setIsDirty(false);
      uiSounds.playComplete();
      setSaveMessage({
        type: 'success',
        text: 'تم حفظ الإعدادات في قاعدة البيانات وتطبيقها فوراً على جميع الزوار.',
      });
    } catch (err: any) {
      uiSounds.playAlert();
      setSaveMessage({
        type: 'error',
        text: err?.message || 'تعذر حفظ الإعدادات.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (text: string, type: 'adstxt' | 'env') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBlock(type);
      uiSounds.playAction();
      setTimeout(() => setCopiedBlock(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const unreadCount = messages.filter((m) => m.status === 'unread').length;
  const filteredMessages =
    messageFilter === 'all' ? messages : messages.filter((m) => m.status === messageFilter);

  // Loading auth state
  if (!authReady) {
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#DDEEEF] dark:bg-[#041518] text-[#062B31] dark:text-[#F0FAFB] flex items-center justify-center p-4"
      >
        <div className="flex items-center gap-2.5 text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin text-[#0077B6]" />
          <span>جاري التحقق من جلسة المالك...</span>
        </div>
      </div>
    );
  }

  // Gate 1: Not signed in OR signed in with a non-owner account
  if (!ownerAuthenticated) {
    const isWrongAccount = Boolean(user && !ownerAuthenticated);
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#DDEEEF] dark:bg-[#041518] text-[#062B31] dark:text-[#F0FAFB] flex flex-col items-center justify-center p-4 transition-colors"
      >
        <div className="w-full max-w-md rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-2xl overflow-hidden">
          <div className="px-6 py-5 bg-[#0D4A52] dark:bg-[#062429] text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#C96E00] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-extrabold">لوحة إدارة المالك</h1>
                <p className="text-[11px] text-[#CBEFF4]">TranslatAR Studio · دخول محصور بالمالك</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="تبديل المظهر"
              className="p-2 rounded-xl cursor-pointer btn-fx btn-sky"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="p-6 space-y-5 text-center">
            {isWrongAccount ? (
              <div className="p-4 rounded-xl bg-[#FCE3EE] dark:bg-[#33081C] border border-[#D80066]/50 text-[#8A0040] dark:text-[#FF94C5] text-xs space-y-1.5">
                <div className="font-extrabold flex items-center justify-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>غير مصرح لهذا الحساب بالوصول</span>
                </div>
                <p>
                  الحساب الحالي (<span className="font-mono font-bold">{user?.email}</span>) ليس حساب مالك الموقع المصرح له.
                </p>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-[#225159] dark:text-[#AEDAE0] leading-relaxed">
                هذه الصفحة مخفية عن الزوار ومخصصة لمالك التطبيق فقط لإدارة إعلانات Google AdSense، وروابط التواصل الاجتماعي، ورسائل الزوار، وإعدادات الظهور.
              </p>
            )}

            {authError && (
              <div className="p-3 rounded-xl bg-[#FCE3EE] dark:bg-[#33081C] border border-[#D80066]/50 text-[#8A0040] dark:text-[#FF94C5] text-xs font-bold">
                {authError}
              </div>
            )}

            <div className="space-y-2.5">
              {isWrongAccount ? (
                <button
                  type="button"
                  onClick={handleOwnerLogout}
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer btn-fx btn-magenta disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج والتبديل لحساب المالك</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOwnerLogin}
                  disabled={authBusy}
                  className="w-full py-3 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer btn-fx btn-teal disabled:opacity-50"
                >
                  {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  <span>تسجيل دخول المالك عبر Google</span>
                </button>
              )}

              <button
                type="button"
                onClick={onExitAdmin}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer btn-fx btn-surface"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة إلى واجهة التطبيق</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Gate 2: Verified Owner Control Panel
  const normalizedClient = normalizeAdSenseClientId(form.adsenseClientId);
  const adsTxtLine = buildAdsTxtLine(normalizedClient);
  const envSnippet = [
    `VITE_ADSENSE_CLIENT_ID="${normalizedClient || 'ca-pub-XXXXXXXXXXXXXXXX'}"`,
    `VITE_ADSENSE_SLOT_TOP="${form.slotTopLeaderboard || '1234567890'}"`,
    `VITE_ADSENSE_SLOT_SIDEBAR="${form.slotSidebarRectangle || '2345678901'}"`,
    `VITE_ADSENSE_SLOT_BOTTOM="${form.slotBottomBanner || '3456789012'}"`,
  ].join('\n');

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#DDEEEF] dark:bg-[#041518] text-[#062B31] dark:text-[#F0FAFB] flex flex-col transition-colors"
    >
      {/* Owner Admin Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#19626C] bg-[#0D4A52] dark:bg-[#062429] text-white px-4 sm:px-6 py-3 shadow-md">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#C96E00] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold text-white">
                لوحة تحكم المالك · TranslatAR Studio
              </h1>
              <p className="text-[11px] text-[#CBEFF4] font-mono">
                {user?.email || OWNER_ADMIN_EMAIL}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onExitAdmin}
              className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-sky"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>معاينة التطبيق</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx ${
                theme === 'dark' ? 'btn-orange' : 'btn-indigo'
              }`}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'نهاري' : 'ليلي'}</span>
            </button>

            <button
              type="button"
              onClick={handleOwnerLogout}
              disabled={authBusy}
              className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-magenta"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Admin Workspace */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Tabs Navigation */}
        <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560]">
          {(
            [
              { id: 'adsense', label: 'إعلانات Google AdSense', icon: <Megaphone className="w-4 h-4" />, activeClass: 'btn-orange' },
              { id: 'social', label: 'روابط التواصل الاجتماعي', icon: <Share2 className="w-4 h-4" />, activeClass: 'btn-cobalt' },
              { id: 'visibility', label: 'ظهور ميزات الزوار', icon: <Sliders className="w-4 h-4" />, activeClass: 'btn-indigo' },
              { id: 'messages', label: `رسائل الزوار (${unreadCount} جديد)`, icon: <Mail className="w-4 h-4" />, activeClass: 'btn-emerald' },
              { id: 'comments', label: `إدارة التعليقات (${adminComments.length})`, icon: <MessageSquare className="w-4 h-4" />, activeClass: 'btn-sky' },
              { id: 'blog', label: `المدونة والشروحات (${adminBlogPosts.length})`, icon: <BookOpen className="w-4 h-4" />, activeClass: 'btn-teal' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                uiSounds.playAction();
                setActiveTab(tab.id);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx ${
                activeTab === tab.id ? tab.activeClass : 'btn-surface'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Save Status Banner */}
        {saveMessage && (
          <div
            className={`p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 ${
              saveMessage.type === 'success'
                ? 'bg-[#DFF5E6] dark:bg-[#0A2E1A] border border-[#0E9435]/50 text-[#074A1C] dark:text-[#8EEAA5]'
                : 'bg-[#FCE3EE] dark:bg-[#33081C] border border-[#D80066]/50 text-[#8A0040] dark:text-[#FF94C5]'
            }`}
          >
            {saveMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{saveMessage.text}</span>
          </div>
        )}

        {/* Tabs 1-3: Settings Form */}
        {activeTab !== 'messages' && activeTab !== 'comments' && activeTab !== 'blog' ? (
          <form
            onSubmit={handleSaveSettings}
            className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-sm overflow-hidden"
          >
            <div className="p-5 sm:p-6 space-y-5">
              {activeTab === 'adsense' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-base font-extrabold text-[#062B31] dark:text-white">
                      إدارة مساحات وإعلانات Google AdSense
                    </h2>
                    <p className="text-xs text-[#225159] dark:text-[#AEDAE0] mt-1">
                      لا يرى الزوار هذه الإعدادات أبداً. بمجرد إدخال معرّف الناشر ومعرّفات الوحدات وحفظها، تبدأ الإعلانات الحقيقية بالظهور لجميع الزوار تلقائياً.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => updateField('adsEnabled', !form.adsEnabled)}
                      className={`p-3.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer btn-fx ${
                        form.adsEnabled ? 'btn-emerald' : 'btn-surface'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {form.adsEnabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        <span>تفعيل عرض الإعلانات للزوار</span>
                      </span>
                      <span>{form.adsEnabled ? 'مفعّل' : 'متوقف'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateField('adsTestMode', !form.adsTestMode)}
                      className={`p-3.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer btn-fx ${
                        form.adsTestMode ? 'btn-orange' : 'btn-surface'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4" />
                        <span>وضع الاختبار الآمن (adtest)</span>
                      </span>
                      <span>{form.adsTestMode ? 'مفعّل' : 'إيقاف (إنتاج)'}</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-extrabold text-[#062B31] dark:text-white">
                      معرّف ناشر Google AdSense (Publisher ID)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={form.adsenseClientId}
                      onChange={(e) => updateField('adsenseClientId', e.target.value)}
                      placeholder="ca-pub-1234567890123456"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs font-mono text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40"
                    />
                  </div>

                  <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-3">
                    <div className="text-xs font-extrabold text-[#062B31] dark:text-white">
                      معرّفات الوحدات الإعلانية الثلاث (Ad Unit Slot IDs)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-[#0B3B42] dark:text-[#D5F2F6] mb-1">
                          1. البانر العلوي (728×90)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={form.slotTopLeaderboard}
                          onChange={(e) => updateField('slotTopLeaderboard', e.target.value)}
                          placeholder="1234567890"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs font-mono text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[#0B3B42] dark:text-[#D5F2F6] mb-1">
                          2. المستطيل الجانبي (336×280)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={form.slotSidebarRectangle}
                          onChange={(e) => updateField('slotSidebarRectangle', e.target.value)}
                          placeholder="2345678901"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs font-mono text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[#0B3B42] dark:text-[#D5F2F6] mb-1">
                          3. البانر السفلي (970×90)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={form.slotBottomBanner}
                          onChange={(e) => updateField('slotBottomBanner', e.target.value)}
                          placeholder="3456789012"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs font-mono text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40"
                        />
                      </div>
                    </div>
                  </div>

                  {/* ads.txt & .env Quick Reference for Server Verification */}
                  <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-[#062B31] dark:text-white">
                        <FileCode2 className="w-4 h-4 text-[#005CB9] dark:text-[#38C6F4]" />
                        <span>دعم التحقق من النطاق (/ads.txt ومتغيرات الخادم)</span>
                      </div>
                      <a
                        href="/ads.txt"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] hover:underline flex items-center gap-1"
                      >
                        <span>معاينة /ads.txt</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold">سطر ads.txt:</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(adsTxtLine, 'adstxt')}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-surface"
                        >
                          {copiedBlock === 'adstxt' ? <Check className="w-3 h-3 text-[#0E9435]" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedBlock === 'adstxt' ? 'تم النسخ' : 'نسخ'}</span>
                        </button>
                      </div>
                      <pre dir="ltr" className="p-2.5 rounded-lg bg-[#041518] text-[#9EE8F5] text-[11px] font-mono overflow-x-auto">
                        {adsTxtLine}
                      </pre>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold">متغيرات البيئة (.env) للخادم:</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(envSnippet, 'env')}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-surface"
                        >
                          {copiedBlock === 'env' ? <Check className="w-3 h-3 text-[#0E9435]" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedBlock === 'env' ? 'تم النسخ' : 'نسخ'}</span>
                        </button>
                      </div>
                      <pre dir="ltr" className="p-2.5 rounded-lg bg-[#041518] text-[#9EE8F5] text-[11px] font-mono overflow-x-auto">
                        {envSnippet}
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'social' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-base font-extrabold text-[#062B31] dark:text-white">
                      روابط حسابات التواصل الاجتماعي الرسمية
                    </h2>
                    <p className="text-xs text-[#225159] dark:text-[#AEDAE0] mt-1">
                      تظهر في الواجهة العامة فقط المنصات التي تُدخل لها رابط حسابك الحقيقي؛ أي حقل فارغ يُخفى تلقائياً لضمان عدم وجود روابط غير مكتملة أمام مراجعي Google AdSense.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {(
                      [
                        { key: 'socialFacebook', label: 'فيسبوك (Facebook)', placeholder: 'https://facebook.com/yourpage' },
                        { key: 'socialWhatsapp', label: 'واتساب (WhatsApp)', placeholder: 'https://wa.me/966500000000' },
                        { key: 'socialTwitter', label: 'تويتر / X', placeholder: 'https://x.com/yourhandle' },
                        { key: 'socialYoutube', label: 'يوتيوب (YouTube)', placeholder: 'https://youtube.com/@yourchannel' },
                        { key: 'socialTelegram', label: 'تليجرام (Telegram)', placeholder: 'https://t.me/yourchannel' },
                      ] as const
                    ).map((item) => (
                      <div key={item.key} className="space-y-1">
                        <label className="block text-xs font-bold text-[#062B31] dark:text-[#D5F2F6]">
                          {item.label}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={form[item.key]}
                          onChange={(e) => updateField(item.key, e.target.value)}
                          placeholder={item.placeholder}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs font-mono text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'visibility' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-base font-extrabold text-[#062B31] dark:text-white">
                      التحكم في العناصر الظاهرة للزوار وسياسة مفتاح API
                    </h2>
                    <p className="text-xs text-[#225159] dark:text-[#AEDAE0] mt-1">
                      اختر آلية تشغيل الترجمة للزوار وتحكّم في العناصر التطويرية الظاهرة لهم.
                    </p>
                  </div>

                  {/* 3 Owner-Controlled Visitor API Key Modes */}
                  <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-extrabold text-[#062B31] dark:text-white">
                        سياسة مفتاح Gemini API للزوار عند رفع أو ترجمة الفيديو
                      </div>
                      <p className="text-[11px] text-[#225159] dark:text-[#AEDAE0]">
                        تُطبق هذه السياسة فوراً على جميع الزوار (تُحفظ في قاعدة البيانات ولا تقيّد حساب المالك عند المعاينة).
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            id: 'required',
                            title: 'مطلوب فوراً (الافتراضي)',
                            badge: 'أمان وحماية كاملة',
                            desc: 'تظهر نافذة إرشاد الزائر لإضافة مفتاحه المجاني فور رفع الفيديو، ثم تبدأ الترجمة تلقائياً.',
                            activeBtn: 'btn-orange',
                          },
                          {
                            id: 'trial_30s',
                            title: 'تجربة 30 ثانية ثم المفتاح',
                            badge: 'أعلى معدل اقتناع',
                            desc: 'يترجم أول 30 ثانية مجاناً ليرى الزائر جودة التطبيق، ثم يطلب مفتاحه المجاني لإكمال البقية.',
                            activeBtn: 'btn-sky',
                          },
                          {
                            id: 'open',
                            title: 'الوضع المفتوح (بمفتاح الخادم)',
                            badge: 'بدون مطالبة الزائر',
                            desc: 'يستخدم الزائر التطبيق مباشرة عبر مفتاح الخادم دون أن تُطلب منه إضافة مفتاح خاص.',
                            activeBtn: 'btn-emerald',
                          },
                        ] as const
                      ).map((mode) => {
                        const isSelected = (form.visitorApiKeyMode || 'required') === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => updateField('visitorApiKeyMode', mode.id)}
                            className={`p-3.5 rounded-xl text-right flex flex-col justify-between gap-2 cursor-pointer transition-all btn-fx ${
                              isSelected ? mode.activeBtn : 'btn-surface'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span className="text-xs font-extrabold">{mode.title}</span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-black/15 dark:bg-white/15 shrink-0">
                                {isSelected ? 'مُفعّل' : mode.badge}
                              </span>
                            </div>
                            <p className="text-[11px] leading-relaxed opacity-90 font-medium">
                              {mode.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5 max-w-lg">
                        <div className="text-xs font-extrabold text-[#062B31] dark:text-white">
                          تبويب «نسخة سطح المكتب» (الأكواد المصدرية)
                        </div>
                        <p className="text-[11px] text-[#225159] dark:text-[#AEDAE0]">
                          الافتراضي: مخفي عن الزوار ليبقى التطبيق مخصصاً لترجمة ودبلجة الفيديو فقط.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateField('showDesktopTabToVisitors', !form.showDesktopTabToVisitors)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx ${
                          form.showDesktopTabToVisitors ? 'btn-emerald' : 'btn-magenta'
                        }`}
                      >
                        {form.showDesktopTabToVisitors ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{form.showDesktopTabToVisitors ? 'ظاهر للزوار' : 'مخفي عن الزوار'}</span>
                      </button>
                    </div>

                    <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5 max-w-lg">
                        <div className="text-xs font-extrabold text-[#062B31] dark:text-white">
                          أزرار وشريط «مفتاح API / إدارة المحرك»
                        </div>
                        <p className="text-[11px] text-[#225159] dark:text-[#AEDAE0]">
                          الافتراضي: مخفي عن الزوار ليبقى الشريط العلوي بسيطاً، مع بقاء معالج المفتاح وزر مسح المفتاح الشخصي متاحَين عند الحاجة.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateField('showApiKeyControlsToVisitors', !form.showApiKeyControlsToVisitors)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx ${
                          form.showApiKeyControlsToVisitors ? 'btn-emerald' : 'btn-magenta'
                        }`}
                      >
                        {form.showApiKeyControlsToVisitors ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{form.showApiKeyControlsToVisitors ? 'ظاهر للزوار' : 'مخفي عن الزوار'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Save Footer */}
            <div className="px-5 py-3.5 bg-[#D2EBEF] dark:bg-[#0E3138] border-t border-[#9CC8CF] dark:border-[#1C5560] flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-[#225159] dark:text-[#96CBD2]">
                {isDirty ? 'لديك تعديلات غير محفوظة.' : 'جميع الإعدادات متزامنة مع قاعدة البيانات.'}
              </span>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer btn-fx btn-emerald disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>حفظ وتطبيق التغييرات</span>
              </button>
            </div>
          </form>
        ) : activeTab === 'blog' ? (
          <AdminBlogManager
            posts={adminBlogPosts}
            blogError={blogError}
            onPreviewPost={onPreviewBlogPost}
          />
        ) : activeTab === 'comments' ? (
          /* Tab 5: Comments Moderation */
          <div className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-sm overflow-hidden">
            <div className="px-5 py-4 bg-[#D2EBEF] dark:bg-[#0E3138] border-b border-[#9CC8CF] dark:border-[#1C5560] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#062B31] dark:text-white">
                  إدارة تعليقات وردود الزوار
                </h2>
                <p className="text-xs text-[#225159] dark:text-[#96CBD2] tabular-nums">
                  إجمالي المنشور: {adminComments.length} · المثبّتة: {adminComments.filter((c) => c.isPinned).length}
                </p>
              </div>
            </div>

            <div className="p-5 space-y-3">
              {commentsError && (
                <div className="p-3 rounded-xl bg-[#FCE3EE] dark:bg-[#33081C] text-[#8A0040] dark:text-[#FF94C5] text-xs font-bold">
                  {commentsError}
                </div>
              )}

              {adminComments.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-[#225159] dark:text-[#96CBD2]">
                  <MessageSquare className="w-8 h-8 mx-auto opacity-60" />
                  <p className="text-xs font-bold">لا توجد تعليقات منشورة حالياً.</p>
                </div>
              ) : (
                adminComments.map((cmt) => (
                  <div
                    key={cmt.id}
                    className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="text-xs text-[#225159] dark:text-[#96CBD2] flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[#062B31] dark:text-white">
                          {cmt.authorName}
                        </span>
                        <span>·</span>
                        <span>{cmt.parentId ? 'رد على تعليق' : 'تعليق رئيسي'}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Heart className="w-3 h-3 text-[#C4005B]" />
                          {cmt.likesCount}
                        </span>
                        {cmt.isPinned && (
                          <>
                            <span>·</span>
                            <span className="font-bold text-[#C96E00] dark:text-[#FFA31A]">مثبّت</span>
                          </>
                        )}
                        {cmt.createdAt && (
                          <>
                            <span>·</span>
                            <span className="tabular-nums">
                              {cmt.createdAt.toDate().toLocaleString('ar-EG')}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!cmt.parentId && (
                          <button
                            type="button"
                            onClick={() => toggleCommentPin(cmt.id, !cmt.isPinned)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx ${
                              cmt.isPinned ? 'btn-orange' : 'btn-indigo'
                            }`}
                          >
                            {cmt.isPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                            <span>{cmt.isPinned ? 'إلغاء التثبيت' : 'تثبيت'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteComment(cmt)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-magenta"
                          title="حذف نهائي"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-[#0B3B42] dark:text-[#D5F2F6] whitespace-pre-wrap leading-relaxed pt-2 border-t border-[#9CC8CF]/60 dark:border-[#1C5560]">
                      {cmt.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          /* Tab 4: Contact Messages Inbox */
          <div className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-sm overflow-hidden">
            <div className="px-5 py-4 bg-[#D2EBEF] dark:bg-[#0E3138] border-b border-[#9CC8CF] dark:border-[#1C5560] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#062B31] dark:text-white">
                  صندوق رسائل «اتصل بنا»
                </h2>
                <p className="text-xs text-[#225159] dark:text-[#96CBD2]">
                  إجمالي الرسائل: {messages.length} · غير مقروءة: {unreadCount}
                </p>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'all', label: 'الكل' },
                    { id: 'unread', label: 'غير مقروءة' },
                    { id: 'read', label: 'مقروءة' },
                    { id: 'archived', label: 'مؤرشفة' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMessageFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer btn-fx ${
                      messageFilter === f.id ? 'btn-teal' : 'btn-surface'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 space-y-3">
              {messagesError && (
                <div className="p-3 rounded-xl bg-[#FCE3EE] dark:bg-[#33081C] text-[#8A0040] dark:text-[#FF94C5] text-xs font-bold">
                  {messagesError}
                </div>
              )}

              {filteredMessages.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-[#225159] dark:text-[#96CBD2]">
                  <Mail className="w-8 h-8 mx-auto opacity-60" />
                  <p className="text-xs font-bold">لا توجد رسائل ضمن هذا التصنيف حالياً.</p>
                </div>
              ) : (
                filteredMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-[#062B31] dark:text-white">
                            {msg.subject}
                          </span>
                          <span className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4]">
                            {msg.status === 'unread' ? 'جديدة' : msg.status === 'read' ? 'مقروءة' : 'مؤرشفة'}
                          </span>
                        </div>
                        <div className="text-xs text-[#225159] dark:text-[#96CBD2] mt-0.5 flex items-center gap-2 flex-wrap">
                          <span className="font-bold">{msg.name}</span>
                          <span>·</span>
                          <span className="font-mono" dir="ltr">{msg.email}</span>
                          {msg.createdAt && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums">
                                {msg.createdAt.toDate().toLocaleString('ar-EG')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <a
                          href={`mailto:${msg.email}?subject=${encodeURIComponent(`رد: ${msg.subject}`)}`}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 btn-fx btn-cobalt"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>رد بالبريد</span>
                        </a>

                        {msg.status !== 'read' && (
                          <button
                            type="button"
                            onClick={() => updateContactMessageStatus(msg.id, 'read')}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-emerald"
                          >
                            <CheckCheck className="w-3 h-3" />
                            <span>تحديد كمقروءة</span>
                          </button>
                        )}

                        {msg.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => updateContactMessageStatus(msg.id, 'archived')}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-surface"
                          >
                            <Archive className="w-3 h-3" />
                            <span>أرشفة</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => deleteContactMessage(msg.id)}
                          className="p-1.5 rounded-lg cursor-pointer btn-fx btn-magenta"
                          title="حذف الرسالة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-[#0B3B42] dark:text-[#D5F2F6] whitespace-pre-wrap leading-relaxed pt-2 border-t border-[#9CC8CF]/60 dark:border-[#1C5560]">
                      {msg.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export const AdminDashboard: React.FC<AdminDashboardProps> = (props) => (
  <AdminErrorBoundary onReset={props.onExitAdmin}>
    <AdminDashboardContent {...props} />
  </AdminErrorBoundary>
);
