import React from 'react';
import { createPortal } from 'react-dom';
import { User } from 'firebase/auth';
import {
  X,
  UserCheck,
  Cloud,
  Laptop,
  MessageSquare,
  CheckCircle2,
  LogIn,
  LogOut,
  RefreshCw,
  Database,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { uiSounds } from '../utils/soundEffects';

interface VisitorAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  firebaseUser: User | null;
  savedProjectsCount: number;
  cloudSyncedCount: number;
  isSyncingCloud: boolean;
  authBusy: boolean;
  authError: string | null;
  syncFeedback: string | null;
  onSignInWithGoogle: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
  onOpenSavedProjects: () => void;
}

export const VisitorAccountModal: React.FC<VisitorAccountModalProps> = ({
  isOpen,
  onClose,
  firebaseUser,
  savedProjectsCount,
  cloudSyncedCount,
  isSyncingCloud,
  authBusy,
  authError,
  syncFeedback,
  onSignInWithGoogle,
  onSignOut,
  onSyncNow,
  onOpenSavedProjects,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      className="fixed inset-0 z-[26000] flex items-center justify-center p-3 sm:p-4 bg-[#041518]/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visitor-account-modal-title"
    >
      <div className="bg-[#F2FAFB] dark:bg-[#092328] border-2 border-[#8EC1C9] dark:border-[#1E5B66] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 bg-[#0D4A52] dark:bg-[#062429] text-white border-b border-[#19626C] dark:border-[#18525C] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0077B6] text-white flex items-center justify-center shrink-0 shadow-sm">
              {firebaseUser ? <Cloud className="w-5 h-5" /> : <UserCheck className="w-5 h-5" />}
            </div>
            <div>
              <h2 id="visitor-account-modal-title" className="font-extrabold text-sm sm:text-base text-white">
                {firebaseUser ? 'حسابك ومزامنة المشاريع السحابية' : 'أنت تتصفح وتترجم بحرية بدون تسجيل!'}
              </h2>
              <p className="text-[11px] text-[#CBEFF4]">
                {firebaseUser
                  ? 'المزامنة الاختيارية مفعّلة لحفظ أعمالك عبر أجهزتك'
                  : 'وضع الزائر السريع مفعّل تلقائياً — والتسجيل اختياري بالكامل'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              uiSounds.playAction();
              onClose();
            }}
            className="btn-fx btn-magenta p-2 rounded-xl cursor-pointer"
            aria-label="إغلاق"
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs sm:text-sm">
          {authError && (
            <div className="p-3 rounded-xl bg-[#FCE2EE] dark:bg-[#3A0C22] border border-[#C4005B] text-[#80003B] dark:text-[#FF9AC8] text-xs font-bold">
              {authError}
            </div>
          )}

          {syncFeedback && (
            <div className="p-3 rounded-xl bg-[#DFF5E6] dark:bg-[#0A2E1A] border border-[#0E9435]/60 text-[#074A1C] dark:text-[#8EEAA5] text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{syncFeedback}</span>
            </div>
          )}

          {!firebaseUser ? (
            <>
              {/* Reassuring Guest Status */}
              <div className="p-4 rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#8EC1C9] dark:border-[#1E5B66] space-y-2">
                <div className="flex items-center gap-2 font-extrabold text-[#062B31] dark:text-white text-xs sm:text-sm">
                  <ShieldCheck className="w-4 h-4 text-[#0C822E] dark:text-[#56D364] shrink-0" />
                  <span>وضع الزائر يعمل الآن بكامل راحتك (بدون حساب):</span>
                </div>
                <p className="text-xs text-[#225159] dark:text-[#A4D5DC] leading-relaxed">
                  يمكنك رفع الفيديوهات، ترجمتها، تصدير الملفات، والتعليق فوراً دون أي نموذج تسجيل.
                  {savedProjectsCount > 0 && (
                    <span className="font-bold text-[#005CB9] dark:text-[#38C6F4] tabular-nums">
                      {' '}لديك حالياً {savedProjectsCount} مشاريع محفوظة بأمان على هذا المتصفح.
                    </span>
                  )}
                </p>
              </div>

              {/* Gentle Persuasive Benefits for Optional Google Sign-In */}
              <div className="space-y-2.5">
                <h3 className="font-extrabold text-xs text-[#062B31] dark:text-[#D5F2F6]">
                  لماذا قد يفضّل البعض ربط حساب Google اختيارياً؟
                </h3>

                <div className="grid grid-cols-1 gap-2.5">
                  <div className="p-3 rounded-xl bg-white/80 dark:bg-[#061D22] border border-[#9CC8CF]/80 dark:border-[#1B535E] flex items-start gap-2.5">
                    <Laptop className="w-4 h-4 text-[#0077B6] dark:text-[#38C6F4] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-xs text-[#062B31] dark:text-white">
                        افتح ترجماتك من أي جهاز (جوال أو كمبيوتر)
                      </div>
                      <p className="text-[11px] text-[#2E626B] dark:text-[#8DC4CC] mt-0.5">
                        يتم حفظ نسخة سحابية خاصة بك فقط، وترحيل أعمالك الحالية تلقائياً دون ضياع أي سطر.
                      </p>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-white/80 dark:bg-[#061D22] border border-[#9CC8CF]/80 dark:border-[#1B535E] flex items-start gap-2.5">
                    <MessageSquare className="w-4 h-4 text-[#0C822E] dark:text-[#56D364] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-xs text-[#062B31] dark:text-white">
                        اسم موثّق في التعليقات وتعديلها من أي مكان
                      </div>
                      <p className="text-[11px] text-[#2E626B] dark:text-[#8DC4CC] mt-0.5">
                        يُملأ اسمك تلقائياً عند التعليق، ويمكنك تعديل أو حذف تعليقاتك من أي متصفح آخر.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#9CC8CF]/70 dark:border-[#1B535E]">
                <button
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer btn-fx btn-surface"
                >
                  الاستمرار كزائر بدون تسجيل
                </button>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    uiSounds.playAction();
                    onSignInWithGoogle();
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer btn-fx btn-sky disabled:opacity-50"
                >
                  {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                  <span>المتابعة بحساب Google (اختياري)</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Signed-In User Summary */}
              <div className="p-4 rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#8EC1C9] dark:border-[#1E5B66] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-extrabold text-sm text-[#062B31] dark:text-white truncate">
                    {firebaseUser.displayName || 'مستخدم مسجّل'}
                  </div>
                  {firebaseUser.email && (
                    <div className="text-[11px] text-[#2E626B] dark:text-[#8DC4CC] truncate font-mono">
                      {firebaseUser.email}
                    </div>
                  )}
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0C822E] dark:text-[#56D364] tabular-nums">
                  {isSyncingCloud ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>جاري المزامنة...</span>
                    </>
                  ) : (
                    <>
                      <Cloud className="w-4 h-4" />
                      <span>متزامن ({cloudSyncedCount} مشروع سحابي)</span>
                    </>
                  )}
                </span>
              </div>

              <p className="text-xs text-[#225159] dark:text-[#A4D5DC] leading-relaxed">
                جميع ترجماتك المحفوظة تتزامن تلقائياً مع حسابك الخاص بشكل مشفّر ومنفصل لا يطّلع عليه أحد سواك، كما يمكنك العودة إلى وضع الزائر في أي وقت.
              </p>

              {/* Signed-In Actions */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#9CC8CF]/70 dark:border-[#1B535E]">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    uiSounds.playAction();
                    onSignOut();
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-magenta disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>العودة لوضع الزائر</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      onClose();
                      onOpenSavedProjects();
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-cobalt"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>فتح المحفوظات</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSyncingCloud}
                    onClick={() => {
                      uiSounds.playAction();
                      onSyncNow();
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer btn-fx btn-emerald disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                    <span>مزامنة الآن</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
