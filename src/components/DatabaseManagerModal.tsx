import React, { useState, useEffect } from 'react';
import { User } from 'firebase/auth';
import { 
  ProjectBackupState, 
  getAllSavedProjectsFromStorage, 
  deleteProjectFromStorage, 
  clearAllProjectsFromStorage,
  exportProjectToFile 
} from '../utils/projectStorage';
import { ARABIC_DIALECTS, isRtlLanguage } from '../types';
import { 
  Database, Trash2, RotateCcw, X, Search, FileText, CheckCircle2, 
  HardDrive, Film, Clock, Download, ChevronDown, ChevronUp, AlertTriangle, Play, Sparkles,
  Cloud, RefreshCw, LogIn
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface DatabaseManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadProject: (project: ProjectBackupState) => void;
  onCurrentProjectDeleted?: (deletedId: string) => void;
  firebaseUser?: User | null;
  isSyncingCloud?: boolean;
  cloudSyncedCount?: number;
  onRequestGoogleSync?: () => void;
  onManualCloudSync?: () => void;
  onDeleteProjectCloud?: (localId: string) => Promise<void>;
}

export const DatabaseManagerModal: React.FC<DatabaseManagerModalProps> = ({
  isOpen,
  onClose,
  onLoadProject,
  onCurrentProjectDeleted,
  firebaseUser = null,
  isSyncingCloud = false,
  cloudSyncedCount = 0,
  onRequestGoogleSync,
  onManualCloudSync,
  onDeleteProjectCloud,
}) => {
  const [projects, setProjects] = useState<ProjectBackupState[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [showClearAllConfirm, setShowClearAllConfirm] = useState<boolean>(false);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null);

  // Fetch saved projects from IndexedDB
  const refreshDatabaseList = async () => {
    setLoading(true);
    try {
      const list = await getAllSavedProjectsFromStorage();
      setProjects(list);
    } catch (err) {
      console.error('Failed to query IndexedDB:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      refreshDatabaseList();
      setActionSuccessMessage(null);
      setActionErrorMessage(null);
      setDeleteConfirmId(null);
      setShowClearAllConfirm(false);
    }
  }, [isOpen]);

  const showFeedback = (msg: string) => {
    setActionErrorMessage(null);
    setActionSuccessMessage(msg);
    setTimeout(() => {
      setActionSuccessMessage(null);
    }, 4000);
  };

  // Delete a specific video from database (and cloud backup if signed in)
  const handleDeleteProject = async (id: string, videoName: string) => {
    try {
      await deleteProjectFromStorage(id);
      if (firebaseUser && onDeleteProjectCloud) {
        onDeleteProjectCloud(id).catch((err) => console.warn('Cloud delete skipped:', err));
      }
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setDeleteConfirmId(null);
      if (expandedProjectId === id) setExpandedProjectId(null);
      onCurrentProjectDeleted?.(id);
      showFeedback(`تم حذف البيانات المحفوظة للفيديو "${videoName}" بنجاح.`);
    } catch (err: any) {
      setActionErrorMessage(`فشل حذف البيانات: ${err?.message || err}`);
    }
  };

  // Clear entire IndexedDB store (and cloud backups if signed in)
  const handleClearAll = async () => {
    try {
      const idsToDelete = projects.map((p) => p.id);
      await clearAllProjectsFromStorage();
      if (firebaseUser && onDeleteProjectCloud) {
        await Promise.allSettled(idsToDelete.map((id) => onDeleteProjectCloud(id)));
      }
      setProjects([]);
      setShowClearAllConfirm(false);
      setExpandedProjectId(null);
      showFeedback('تم مسح جميع المحفوظات من قاعدة البيانات بنجاح.');
    } catch (err: any) {
      setActionErrorMessage(`فشل مسح قاعدة البيانات: ${err?.message || err}`);
    }
  };

  const formatTime = (secs?: number) => {
    if (!secs || secs <= 0) return 'غير محدد';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const formatDate = (timestamp: number) => {
    if (!timestamp) return '';
    try {
      const date = new Date(timestamp);
      return new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(date);
    } catch {
      return new Date(timestamp).toLocaleString();
    }
  };

  const formatFileSize = (bytes?: number) => {
    if (!bytes || bytes <= 0) return null;
    const mb = bytes / (1024 * 1024);
    if (mb > 1024) {
      return `${(mb / 1024).toFixed(2)} GB`;
    }
    return `${mb.toFixed(1)} MB`;
  };

  const filteredProjects = projects.filter((p) => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    const nameMatch = p.videoName.toLowerCase().includes(query);
    const dialectMatch = p.targetDialect?.toLowerCase().includes(query);
    return nameMatch || dialectMatch;
  });

  const getDialectBadge = (dialectKey?: string) => {
    const resolvedKey = dialectKey || 'msa';
    const found = ARABIC_DIALECTS.find((d) => d.id === resolvedKey);
    if (found) {
      return { label: found.name, flag: found.flag, badge: found.badge };
    }
    return { label: dialectKey || 'اللغة العربية الفصحى', flag: '📚', badge: 'العربية الفصحى' };
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        dir="rtl"
        className="fixed inset-0 z-[25000] flex items-center justify-center p-3 sm:p-4 bg-[#041518]/75 backdrop-blur-md"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2 }}
          className="bg-[#F2FAFB] dark:bg-[#092328] border-2 border-[#8EC1C9] dark:border-[#1E5B66] rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden relative"
        >
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between gap-3 bg-[#D2EBEF] dark:bg-[#0E3138] sticky top-0 z-20">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0D4A52] flex items-center justify-center text-white shadow-sm shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-base sm:text-lg text-[#062B31] dark:text-[#F0FAFB]">
                    قاعدة البيانات المحفوظة
                  </h2>
                  <span className="text-[#568992] dark:text-[#4F8994]">·</span>
                  <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-[#0077B6] text-white tabular-nums">
                    {projects.length} فيديوهات
                  </span>
                </div>
                <p className="text-xs text-[#225159] dark:text-[#96CBD2]">
                  استعراض جميع جلسات الترجمة المحفوظة محلياً وإدارتها بسهولة
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="btn-fx btn-magenta p-2 rounded-xl cursor-pointer"
              title="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Feedback Success / Error Notices */}
          {actionSuccessMessage && (
            <div className="mx-4 mt-3 p-3 rounded-xl bg-[#D7F5E0] dark:bg-[#0A3519] border border-[#0C822E] dark:border-[#15A840] text-[#074D1B] dark:text-[#A9F2BF] text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-top-1">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionSuccessMessage}</span>
            </div>
          )}

          {actionErrorMessage && (
            <div className="mx-4 mt-3 p-3 rounded-xl bg-[#FCE2EE] dark:bg-[#3A0C22] border border-[#C4005B] text-[#80003B] dark:text-[#FF9AC8] text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{actionErrorMessage}</span>
            </div>
          )}

          {/* Guest Comfort + Optional Cloud Sync Strip */}
          {firebaseUser ? (
            <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#8EC1C9] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-[#062B31] dark:text-[#D5F2F6]">
                <Cloud className="w-4 h-4 text-[#0C822E] dark:text-[#56D364] shrink-0" />
                <span>
                  المزامنة السحابية مفعّلة لحساب{' '}
                  <strong>{firebaseUser.displayName || firebaseUser.email}</strong>
                  {' · '}
                  <span className="tabular-nums font-bold text-[#005CB9] dark:text-[#38C6F4]">
                    {cloudSyncedCount} مشروع متزامن
                  </span>
                </span>
              </div>
              {onManualCloudSync && (
                <button
                  type="button"
                  disabled={isSyncingCloud}
                  onClick={onManualCloudSync}
                  className="btn-fx btn-emerald px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                  <span>{isSyncingCloud ? 'جاري المزامنة...' : 'مزامنة الآن'}</span>
                </button>
              )}
            </div>
          ) : (
            onRequestGoogleSync && (
              <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#8EC1C9] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <div className="flex items-center gap-2 text-[#062B31] dark:text-[#D5F2F6]">
                  <Cloud className="w-4 h-4 text-[#0077B6] dark:text-[#38C6F4] shrink-0" />
                  <span>
                    ترجماتك محفوظة هنا بدون تسجيل — ويمكنك ربط Google اختيارياً لمزامنتها مع أجهزتك الأخرى.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onRequestGoogleSync}
                  className="btn-fx btn-sky px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>مزامنة بحساب Google (اختياري)</span>
                </button>
              </div>
            )
          )}

          {/* Search Bar & Action Controls */}
          <div className="p-4 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#DFF1F4] dark:bg-[#0B2A30] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#225159] dark:text-[#86BEC6]" />
              <input
                type="text"
                placeholder="البحث باسم الفيديو أو اللهجة..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pr-9 pl-3 py-2 rounded-xl bg-[#F8FDFD] dark:bg-[#061D22] border border-[#8EC1C9] dark:border-[#1E5B66] text-[#062B31] dark:text-[#F0FAFB] text-xs font-medium focus:outline-none focus:border-[#0077B6] transition-colors placeholder:text-[#4D7E87] dark:placeholder:text-[#6CA6B0]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={refreshDatabaseList}
                disabled={loading}
                className="btn-fx btn-sky px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="تحديث البيانات من المتصفح"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>

              {projects.length > 0 && (
                <button
                  onClick={() => setShowClearAllConfirm(true)}
                  className="btn-fx btn-magenta px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  title="مسح كافة البيانات المحفوظة نهائياً"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>مسح الكل</span>
                </button>
              )}
            </div>
          </div>

          {/* Clear All Double Confirmation Dialog */}
          {showClearAllConfirm && (
            <div className="mx-4 my-3 p-4 rounded-xl bg-[#FCE2EE] dark:bg-[#3A0C22] border border-[#C4005B] text-xs flex flex-col gap-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-[#80003B] dark:text-[#FF9AC8] font-bold text-sm">
                <AlertTriangle className="w-5 h-5 text-[#C4005B] dark:text-[#FF5CA8] shrink-0" />
                <span>تحذير: هل أنت متأكد من مسح جميع الفيديوهات والترجمات المحفوظة؟</span>
              </div>
              <p className="text-[#5E0A30] dark:text-[#F7CBE0] leading-relaxed">
                سيؤدي هذا الإجراء إلى حذف جميع الجلسات والمقاطع المحفوظة ({projects.length} فيديو) من المتصفح بشكل نهائي. لا يمكن التراجع عن هذه الخطوة.
              </p>
              <div className="flex items-center gap-2 justify-end">
                <button
                  onClick={() => setShowClearAllConfirm(false)}
                  className="btn-fx btn-surface px-3.5 py-1.5 rounded-lg font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  onClick={handleClearAll}
                  className="btn-fx btn-magenta px-4 py-1.5 rounded-lg font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>تأكيد المسح بالكامل</span>
                </button>
              </div>
            </div>
          )}

          {/* Content Body: List of saved projects */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar bg-[#E5F4F6] dark:bg-[#051B20]">
            {loading ? (
              <div className="py-16 text-center text-[#225159] dark:text-[#96CBD2] text-xs flex flex-col items-center justify-center gap-3">
                <RotateCcw className="w-6 h-6 animate-spin text-[#0077B6] dark:text-[#009CE6]" />
                <span>جاري قراءة سجل قاعدة البيانات...</span>
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="py-16 text-center text-[#225159] dark:text-[#96CBD2] text-xs flex flex-col items-center justify-center gap-3 bg-[#F2FAFB] dark:bg-[#092328] rounded-2xl border border-[#9CC8CF] dark:border-[#1C5560] p-6">
                <HardDrive className="w-12 h-12 text-[#0D4A52]/50 dark:text-[#009CE6]/50 stroke-[1.5]" />
                <div className="max-w-md space-y-1">
                  <h3 className="font-bold text-[#062B31] dark:text-[#F0FAFB] text-sm">
                    {searchQuery ? 'لم يتم العثور على نتائج تطابق البحث' : 'لا توجد فيديوهات محفوظة حالياً'}
                  </h3>
                  <p className="text-[#225159] dark:text-[#96CBD2] leading-relaxed text-[11px]">
                    {searchQuery
                      ? 'جرب البحث باسم فيديو آخر أو إزالة كلمة البحث.'
                      : 'عند رفع أو ترجمة فيديو خاص بك، يتم حفظ المقاطع المترجمة هنا تلقائياً لضمان عدم ضياع الجلسة.'}
                  </p>
                </div>
              </div>
            ) : (
              filteredProjects.map((project) => {
                const isExpanded = expandedProjectId === project.id;
                const isDeleteConfirm = deleteConfirmId === project.id;
                const dialectInfo = getDialectBadge(project.targetDialect);
                const fileSizeStr = formatFileSize(project.videoFileSize);

                return (
                  <div
                    key={project.id}
                    className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                      isExpanded
                        ? 'bg-[#F2FAFB] dark:bg-[#0B2D34] border-[#0077B6] dark:border-[#009CE6] shadow-md'
                        : 'bg-[#F2FAFB] dark:bg-[#092328] border-[#9CC8CF] dark:border-[#1C5560] hover:border-[#0077B6] dark:hover:border-[#009CE6]'
                    }`}
                  >
                    {/* Item Row Header */}
                    <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                      {/* Info */}
                      <div className="flex items-start gap-3 min-w-[240px] flex-1">
                        <div className="w-10 h-10 rounded-xl bg-[#D2EBEF] dark:bg-[#0E3138] border border-[#8EC1C9] dark:border-[#1E5B66] flex items-center justify-center text-[#0D4A52] dark:text-[#52C4FF] shrink-0 mt-0.5">
                          <Film className="w-5 h-5" />
                        </div>

                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <h3 className="font-bold text-[#062B31] dark:text-[#F0FAFB] text-sm max-w-md truncate" title={project.videoName}>
                              {project.videoName}
                            </h3>
                            <span className="text-[#568992] dark:text-[#4F8994]">·</span>
                            <span className="text-[#0C822E] dark:text-[#4AD974] text-xs font-bold tabular-nums">
                              {project.segments.length} مقطع
                            </span>
                            <span className="text-[#568992] dark:text-[#4F8994]">·</span>
                            <span className="text-[#005CB9] dark:text-[#52C4FF] text-xs font-bold flex items-center gap-1">
                              <span>{dialectInfo.flag}</span>
                              <span>{dialectInfo.badge}</span>
                            </span>
                          </div>

                          {/* Metadata Row */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#225159] dark:text-[#96CBD2] font-mono tabular-nums">
                            <span className="flex items-center gap-1 font-semibold">
                              <Clock className="w-3 h-3" />
                              <span>{formatDate(project.lastUpdated)}</span>
                            </span>

                            {project.videoDuration && project.videoDuration > 0 && (
                              <span>المدة: {formatTime(project.videoDuration)}</span>
                            )}

                            {fileSizeStr && <span>الحجم: {fileSizeStr}</span>}

                            <span>
                              النمط: {project.transcriptionMode === 'full' ? 'فيديو كامل' : project.transcriptionMode === 'live' ? 'بث مباشر' : 'مقطع محدد'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          onClick={() => {
                            onLoadProject(project);
                            onClose();
                          }}
                          className="btn-fx btn-emerald px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                          title="استعادة وتحميل هذه الترجمة في المشغل والمحرر"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>تحميل</span>
                        </button>

                        <button
                          onClick={() => exportProjectToFile(project)}
                          className="btn-fx btn-sky p-2 rounded-xl cursor-pointer"
                          title="تصدير كملف مسودة (.translatar)"
                        >
                          <Download className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => setExpandedProjectId(isExpanded ? null : project.id)}
                          className="btn-fx btn-surface p-2 rounded-xl cursor-pointer"
                          title={isExpanded ? 'إغلاق المعاينة' : 'استعراض المقاطع المترجمة'}
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>

                        <button
                          onClick={() => setDeleteConfirmId(isDeleteConfirm ? null : project.id)}
                          className="btn-fx btn-magenta p-2 rounded-xl cursor-pointer"
                          title="حذف البيانات المحفوظة لهذا الفيديو"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Single Video Delete Confirmation Box */}
                    {isDeleteConfirm && (
                      <div className="mx-4 mb-4 p-3.5 rounded-xl bg-[#FCE2EE] dark:bg-[#3A0C22] border border-[#C4005B] text-xs flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
                        <div className="flex items-center gap-2 text-[#80003B] dark:text-[#FF9AC8] font-bold">
                          <AlertTriangle className="w-4 h-4 text-[#C4005B] dark:text-[#FF5CA8] shrink-0" />
                          <span>تأكيد حذف البيانات المحفوظة للفيديو "{project.videoName}"؟</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setDeleteConfirmId(null)}
                            className="btn-fx btn-surface px-3 py-1.5 rounded-lg font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                          <button
                            onClick={() => handleDeleteProject(project.id, project.videoName)}
                            className="btn-fx btn-magenta px-3.5 py-1.5 rounded-lg font-bold cursor-pointer flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>نعم، إزالة</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Expanded Preview Drawer */}
                    {isExpanded && (
                      <div className="border-t border-[#9CC8CF] dark:border-[#1C5560] bg-[#DFF1F4] dark:bg-[#071D22] p-4 space-y-3 animate-in slide-in-from-top-1">
                        <div className="flex items-center justify-between text-xs text-[#225159] dark:text-[#96CBD2]">
                          <span className="font-bold text-[#062B31] dark:text-[#F0FAFB] flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-[#0077B6] dark:text-[#52C4FF]" />
                            <span>معاينة أول {Math.min(project.segments.length, 12)} مقطع:</span>
                          </span>
                          <span className="tabular-nums font-bold">إجمالي المقاطع: {project.segments.length}</span>
                        </div>

                        {project.segments.length === 0 ? (
                          <div className="p-3 text-center text-[#225159] dark:text-[#96CBD2] text-xs italic">
                            لا توجد جمل نصية محفوظة لهذا الفيديو حتى الآن.
                          </div>
                        ) : (
                          <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar text-xs">
                            {project.segments.slice(0, 12).map((seg, idx) => (
                              <div
                                key={`${seg.id || 'seg'}-${idx}`}
                                className="p-2.5 rounded-xl bg-[#F2FAFB] dark:bg-[#0A262D] border border-[#9CC8CF] dark:border-[#1C5560] flex flex-col gap-1 text-right"
                              >
                                <div className="flex items-center justify-between text-[10px] text-[#225159] dark:text-[#96CBD2] font-mono tabular-nums">
                                  <span className="text-[#005CB9] dark:text-[#52C4FF] font-bold">
                                    [{formatTime(seg.start)} - {formatTime(seg.end)}]
                                  </span>
                                  {seg.speakerType && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#D2EBEF] dark:bg-[#123942] text-[#062B31] dark:text-[#CBE7EB] font-bold">
                                      {seg.speakerType === 'female' ? 'أنثى 👩' : 'ذكر 👨'}
                                    </span>
                                  )}
                                </div>
                                <div
                                  className={`font-bold text-[#062B31] dark:text-white leading-relaxed ${isRtlLanguage(project.targetLanguage, seg.arabicText) ? 'text-right' : 'text-left'}`}
                                  dir={isRtlLanguage(project.targetLanguage, seg.arabicText) ? 'rtl' : 'ltr'}
                                >
                                  {seg.arabicText}
                                </div>
                                {seg.sourceText && (
                                  <div
                                    className={`text-[11px] text-[#225159] dark:text-[#96CBD2] font-sans italic ${isRtlLanguage(undefined, seg.sourceText) ? 'text-right' : 'text-left'}`}
                                    dir={isRtlLanguage(undefined, seg.sourceText) ? 'rtl' : 'ltr'}
                                  >
                                    {seg.sourceText}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer Info */}
          <div className="p-4 border-t border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] text-xs text-[#225159] dark:text-[#96CBD2] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <Sparkles className="w-4 h-4 text-[#C96E00] dark:text-[#FFB340] shrink-0" />
              <span>التخزين المحلي الآمن يحفظ تقدم الترجمة تلقائياً داخل المتصفح.</span>
            </div>

            <button
              onClick={onClose}
              className="btn-fx btn-teal px-4 py-2 rounded-xl font-bold cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
