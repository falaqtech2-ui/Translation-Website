import React, { useEffect, useMemo, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  MessageSquare,
  Send,
  Heart,
  Reply,
  Trash2,
  Pin,
  PinOff,
  Star,
  Search,
  Edit3,
  Check,
  X,
  ShieldCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  LogIn,
  LogOut,
  Clock,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import {
  COMMENT_LIMITS,
  CommentAvatarColor,
  CommentRecord,
  canCurrentUserDeleteComment,
  canCurrentUserEditComment,
  createComment,
  deleteComment,
  editCommentContent,
  getGuestCommentTokens,
  getLikedCommentIds,
  getOrCreateGuestAutoName,
  getSavedCommentDraft,
  getSavedGuestName,
  getSavedReplyDraft,
  saveCommentDraft,
  saveReplyDraft,
  subscribePublishedComments,
  toggleCommentLike,
  toggleCommentPin,
} from '../services/commentsService';
import { uiSounds } from '../utils/soundEffects';

const QUICK_COMMENT_CHIPS = [
  'الترجمة دقيقة وسريعة ⚡',
  'تجربة ممتازة جداً 👏',
  'أعجبني التزامن والدبلجة 🎯',
  'أقترح إضافة ميزة: ',
  'لدي استفسار بسيط: ',
] as const;

const QUICK_REPLY_CHIPS = [
  'شكراً لك 👍',
  'أتفق معك تماماً 👏',
  'تمت التجربة بنجاح ✅',
] as const;

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '👏', '🎯'] as const;

interface CommentsSectionProps {
  sectionRef?: React.RefObject<HTMLElement | null>;
  firebaseUser: User | null;
  isOwner: boolean;
  highlightPulse?: boolean;
  onCountChange?: (totalCount: number) => void;
}

type SortMode = 'newest' | 'most-liked' | 'oldest';

const MAX_VISUAL_NEST_DEPTH = 4;

const AVATAR_BG_MAP: Record<CommentAvatarColor, string> = {
  teal: 'bg-[#0D4A52] text-white',
  sky: 'bg-[#0077B6] text-white',
  cobalt: 'bg-[#005CB9] text-white',
  indigo: 'bg-[#2D2A7D] text-white',
  magenta: 'bg-[#C4005B] text-white',
  orange: 'bg-[#C96E00] text-white',
  emerald: 'bg-[#0C822E] text-white',
};

function formatArabicRelativeTime(date: Date | null): string {
  if (!date) return 'الآن';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 45) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    if (diffMin === 1) return 'منذ دقيقة';
    if (diffMin === 2) return 'منذ دقيقتين';
    if (diffMin <= 10) return `منذ ${diffMin} دقائق`;
    return `منذ ${diffMin} دقيقة`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    if (diffHours === 1) return 'منذ ساعة';
    if (diffHours === 2) return 'منذ ساعتين';
    if (diffHours <= 10) return `منذ ${diffHours} ساعات`;
    return `منذ ${diffHours} ساعة`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    if (diffDays === 1) return 'منذ يوم';
    if (diffDays === 2) return 'منذ يومين';
    if (diffDays <= 10) return `منذ ${diffDays} أيام`;
    return `منذ ${diffDays} يوماً`;
  }
  return date.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'م';
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export const CommentsSection: React.FC<CommentsSectionProps> = ({
  sectionRef,
  firebaseUser,
  isOwner,
  highlightPulse = false,
  onCountChange,
}) => {
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Composer state (with persistent auto-saved draft + optional auto-guest name)
  const [guestAutoName] = useState<string>(() => getOrCreateGuestAutoName());
  const [authorName, setAuthorName] = useState<string>(() => getSavedGuestName());
  const [content, setContent] = useState<string>(() => getSavedCommentDraft());
  const [isComposerExpanded, setIsComposerExpanded] = useState<boolean>(() =>
    Boolean(getSavedCommentDraft() || getSavedGuestName())
  );
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Filter / Sort / Pagination
  const [sortBy, setSortBy] = useState<SortMode>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(12);

  // Local interactive states
  const [likedIds, setLikedIds] = useState<Set<string>>(() => getLikedCommentIds());
  const [guestTokens, setGuestTokens] = useState<Record<string, string>>(() => getGuestCommentTokens());
  const [likingId, setLikingId] = useState<string | null>(null);

  // Nested Reply state
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyAuthorName, setReplyAuthorName] = useState<string>(() => getSavedGuestName());
  const [replyContent, setReplyContent] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);

  // Root comments default to collapsed replies (toggleable via 'إظهار/إخفاء الردود');
  // Nested sub-threads inside an expanded root default to expanded unless explicitly collapsed.
  const [expandedRootIds, setExpandedRootIds] = useState<Record<string, boolean>>({});
  const [collapsedSubThreadIds, setCollapsedSubThreadIds] = useState<Record<string, boolean>>({});

  // Edit state (signed-in authors AND guest authors via rotating capability token)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  // Two-step inline delete confirmation (never uses window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);

  // Auto-save comment & reply drafts locally so visitors never lose typed text
  useEffect(() => {
    saveCommentDraft(content);
  }, [content]);

  useEffect(() => {
    if (replyingToId) {
      saveReplyDraft(replyingToId, replyContent);
    }
  }, [replyingToId, replyContent]);

  // Sync verified signed-in user's name automatically
  useEffect(() => {
    if (firebaseUser?.displayName) {
      setAuthorName(firebaseUser.displayName);
      setReplyAuthorName(firebaseUser.displayName);
    } else if (isOwner) {
      setAuthorName('مالك الموقع');
      setReplyAuthorName('مالك الموقع');
    }
  }, [firebaseUser, isOwner]);

  // Live Firestore subscription
  useEffect(() => {
    setLoading(true);
    setLoadError('');
    const unsub = subscribePublishedComments(
      (items) => {
        setComments(items);
        setLoading(false);
        if (onCountChange) onCountChange(items.length);
      },
      (err) => {
        setLoadError(err.message);
        setLoading(false);
      }
    );
    return unsub;
  }, [onCountChange]);

  // Build full recursive nested reply tree + descendant counts + search matching
  const {
    topLevelComments,
    childrenByParent,
    commentById,
    descendantCountMap,
    totalLikes,
    avgRating,
    ratedCount,
  } = useMemo(() => {
    const byId: Record<string, CommentRecord> = {};
    for (const c of comments) {
      byId[c.id] = c;
    }

    const childrenMap: Record<string, CommentRecord[]> = {};
    const roots: CommentRecord[] = [];
    let likesSum = 0;
    let ratingSum = 0;
    let ratingCount = 0;

    for (const c of comments) {
      likesSum += c.likesCount;
      // Treat top-level comments (and any comment whose parent was deleted) as root entries
      if (!c.parentId || !byId[c.parentId]) {
        roots.push(c);
        if (c.rating >= 1 && c.rating <= 5) {
          ratingSum += c.rating;
          ratingCount += 1;
        }
      } else {
        if (!childrenMap[c.parentId]) childrenMap[c.parentId] = [];
        childrenMap[c.parentId].push(c);
      }
    }

    // Sort replies chronologically (oldest first for natural threaded reading)
    for (const key of Object.keys(childrenMap)) {
      childrenMap[key].sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
    }

    // Compute total nested descendant count for every node (with cycle guard)
    const countMemo: Record<string, number> = {};
    const countDescendants = (id: string, stack = new Set<string>()): number => {
      if (countMemo[id] !== undefined) return countMemo[id];
      if (stack.has(id)) return 0;
      stack.add(id);
      const kids = childrenMap[id] || [];
      let total = kids.length;
      for (const kid of kids) {
        total += countDescendants(kid.id, stack);
      }
      stack.delete(id);
      countMemo[id] = total;
      return total;
    };

    for (const c of comments) {
      countDescendants(c.id);
    }

    // Recursive search matcher
    const q = searchQuery.trim().toLowerCase();
    const subtreeMatches = (node: CommentRecord, visited = new Set<string>()): boolean => {
      if (visited.has(node.id)) return false;
      visited.add(node.id);
      if (
        node.authorName.toLowerCase().includes(q) ||
        node.content.toLowerCase().includes(q)
      ) {
        return true;
      }
      const kids = childrenMap[node.id] || [];
      return kids.some((kid) => subtreeMatches(kid, visited));
    };

    const filteredRoots = q ? roots.filter((root) => subtreeMatches(root)) : roots;

    // Sort root comments (pinned always first)
    filteredRoots.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (sortBy === 'most-liked') {
        if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
        return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
      }
      if (sortBy === 'oldest') {
        return (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0);
      }
      return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
    });

    return {
      topLevelComments: filteredRoots,
      childrenByParent: childrenMap,
      commentById: byId,
      descendantCountMap: countMemo,
      totalLikes: likesSum,
      avgRating: ratingCount > 0 ? ratingSum / ratingCount : 0,
      ratedCount: ratingCount,
    };
  }, [comments, searchQuery, sortBy]);

  // Helper: find root ancestor ID + all ancestor IDs for any comment/reply
  const getAncestorChain = (commentId: string): string[] => {
    const chain: string[] = [];
    const seen = new Set<string>();
    let cursor: CommentRecord | undefined = commentById[commentId];
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      chain.push(cursor.id);
      cursor = cursor.parentId ? commentById[cursor.parentId] : undefined;
    }
    return chain;
  };

  const expandThreadForComment = (targetCommentId: string) => {
    const chain = getAncestorChain(targetCommentId);
    const rootId = chain[chain.length - 1] || targetCommentId;
    setExpandedRootIds((prev) => ({ ...prev, [rootId]: true }));
    setCollapsedSubThreadIds((prev) => {
      const next = { ...prev };
      for (const id of chain) {
        next[id] = false;
      }
      return next;
    });
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setFeedback(null);
    try {
      await signInWithPopup(auth, googleProvider);
      uiSounds.playAction();
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setFeedback({ type: 'error', text: 'تعذر تسجيل الدخول عبر Google حالياً.' });
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setAuthorName(getSavedGuestName());
      uiSounds.playAction();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreateTopComment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmedName = authorName.trim();
    const trimmedContent = content.trim();

    if (trimmedName.length === 1) {
      setFeedback({ type: 'error', text: 'إذا كتبت اسماً فيجب أن لا يقل عن حرفين (أو اتركه فارغاً للاسم التلقائي).' });
      uiSounds.playAlert();
      return;
    }
    if (trimmedContent.length < COMMENT_LIMITS.CONTENT_MIN) {
      setFeedback({ type: 'error', text: 'يرجى كتابة نص التعليق أو اختيار رد سريع قبل النشر.' });
      uiSounds.playAlert();
      return;
    }

    setSubmitting(true);
    try {
      await createComment({
        authorName: trimmedName,
        content: trimmedContent,
        rating,
      });
      setGuestTokens(getGuestCommentTokens());
      setContent('');
      saveCommentDraft('');
      setRating(0);
      uiSounds.playComplete();
      setFeedback({ type: 'success', text: 'تم نشر تعليقك وحفظه بنجاح! شكراً لمشاركتك.' });
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: any) {
      uiSounds.playAlert();
      setFeedback({
        type: 'error',
        text: err?.message?.startsWith('{')
          ? 'تعذر حفظ التعليق في قاعدة البيانات، يرجى المحاولة مجدداً.'
          : err?.message || 'تعذر نشر التعليق.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenReply = (targetComment: CommentRecord) => {
    uiSounds.playAction();
    const nextTargetId = replyingToId === targetComment.id ? null : targetComment.id;
    setReplyingToId(nextTargetId);
    setReplyContent(nextTargetId ? getSavedReplyDraft(nextTargetId) : '');
    if (!replyAuthorName.trim() && authorName.trim()) {
      setReplyAuthorName(authorName.trim());
    }
    expandThreadForComment(targetComment.id);
  };

  const handleCreateReply = async (e: React.FormEvent, targetParentId: string) => {
    e.preventDefault();
    setFeedback(null);
    const trimmedName = (replyAuthorName || authorName).trim();
    const trimmedContent = replyContent.trim();

    if (trimmedName.length === 1) {
      setFeedback({ type: 'error', text: 'إذا كتبت اسماً فيجب أن لا يقل عن حرفين (أو اتركه فارغاً للاسم التلقائي).' });
      uiSounds.playAlert();
      return;
    }
    if (trimmedContent.length < COMMENT_LIMITS.CONTENT_MIN) {
      setFeedback({ type: 'error', text: 'يرجى كتابة نص الرد قبل الإرسال.' });
      uiSounds.playAlert();
      return;
    }

    setReplySubmitting(true);
    try {
      await createComment({
        parentId: targetParentId,
        authorName: trimmedName,
        content: trimmedContent,
      });
      setGuestTokens(getGuestCommentTokens());
      if (trimmedName) {
        setAuthorName(trimmedName);
        setReplyAuthorName(trimmedName);
      }
      setReplyContent('');
      saveReplyDraft(targetParentId, '');
      setReplyingToId(null);
      expandThreadForComment(targetParentId);
      uiSounds.playComplete();
    } catch (err: any) {
      uiSounds.playAlert();
      setFeedback({
        type: 'error',
        text: err?.message?.startsWith('{')
          ? 'تعذر إرسال الرد حالياً، يرجى إعادة المحاولة.'
          : err?.message || 'تعذر إرسال الرد.',
      });
    } finally {
      setReplySubmitting(false);
    }
  };

  const handleToggleLike = async (comment: CommentRecord) => {
    if (likingId === comment.id) return;
    const isCurrentlyLiked = likedIds.has(comment.id);
    setLikingId(comment.id);
    const nextSet = new Set(likedIds);
    if (isCurrentlyLiked) nextSet.delete(comment.id);
    else nextSet.add(comment.id);
    setLikedIds(nextSet);
    uiSounds.playAction();

    try {
      await toggleCommentLike(comment.id, isCurrentlyLiked, comment.likesCount);
    } catch {
      setLikedIds(likedIds);
      uiSounds.playAlert();
    } finally {
      setLikingId(null);
    }
  };

  const handleSaveEdit = async (comment: CommentRecord) => {
    if (editDraft.trim().length < COMMENT_LIMITS.CONTENT_MIN) return;
    setEditSaving(true);
    try {
      const nextTokens = await editCommentContent(comment, editDraft);
      setGuestTokens(nextTokens);
      setEditingId(null);
      setEditDraft('');
      uiSounds.playComplete();
    } catch (err: any) {
      uiSounds.playAlert();
      setFeedback({
        type: 'error',
        text: err?.message?.startsWith('{') ? 'تعذر حفظ التعديل، تأكد من صلاحية التعديل.' : err?.message || 'تعذر حفظ التعديل.',
      });
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmDelete = async (comment: CommentRecord) => {
    setDeletingId(comment.id);
    try {
      await deleteComment(comment);
      setGuestTokens(getGuestCommentTokens());
      setConfirmDeleteId(null);
      uiSounds.playAction();
    } catch (err: any) {
      uiSounds.playAlert();
      setFeedback({
        type: 'error',
        text: err?.message?.startsWith('{')
          ? 'تعذر حذف التعليق، تأكد من صلاحية الحذف.'
          : err?.message || 'تعذر حذف التعليق.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleTogglePin = async (comment: CommentRecord) => {
    if (!isOwner || pinningId === comment.id) return;
    setPinningId(comment.id);
    try {
      await toggleCommentPin(comment.id, !comment.isPinned);
      uiSounds.playAction();
    } catch {
      uiSounds.playAlert();
    } finally {
      setPinningId(null);
    }
  };

  const toggleRootReplies = (rootId: string) => {
    uiSounds.playAction();
    setExpandedRootIds((prev) => ({ ...prev, [rootId]: !prev[rootId] }));
  };

  const toggleSubThreadReplies = (replyId: string) => {
    uiSounds.playAction();
    setCollapsedSubThreadIds((prev) => ({ ...prev, [replyId]: !prev[replyId] }));
  };

  const visibleRoots = topLevelComments.slice(0, visibleLimit);
  const remainingCount = Math.max(0, topLevelComments.length - visibleRoots.length);
  const isSearching = searchQuery.trim().length > 0;

  /**
   * Recursive renderer for a comment node + its inline reply composer + its nested child replies.
   */
  const renderCommentNode = (
    item: CommentRecord,
    depth: number,
    visitedPath: Set<string>
  ): React.ReactNode => {
    if (visitedPath.has(item.id)) return null;
    const nextVisited = new Set(visitedPath);
    nextVisited.add(item.id);

    const isRoot = depth === 0;
    const isLiked = likedIds.has(item.id);
    const canDelete = canCurrentUserDeleteComment(item, isOwner, firebaseUser?.uid, guestTokens);
    const canEdit = canCurrentUserEditComment(
      item,
      firebaseUser?.uid,
      firebaseUser?.emailVerified,
      guestTokens
    );
    const isEditing = editingId === item.id;
    const isConfirmingDelete = confirmDeleteId === item.id;
    const isReplyingHere = replyingToId === item.id;
    const createdDate = item.createdAt ? item.createdAt.toDate() : null;
    const parentComment = item.parentId ? commentById[item.parentId] : undefined;

    const directChildren = childrenByParent[item.id] || [];
    const totalDescendants = descendantCountMap[item.id] || 0;
    const hasReplies = directChildren.length > 0;

    // Root threads are controlled by explicit 'إظهار/إخفاء الردود' toggle (auto-expanded while searching)
    const areRepliesVisible = isRoot
      ? isSearching || Boolean(expandedRootIds[item.id])
      : isSearching || !collapsedSubThreadIds[item.id];

    const isEdited =
      item.createdAt &&
      item.updatedAt &&
      item.updatedAt.toMillis() - item.createdAt.toMillis() > 5000 &&
      item.likesCount === 0;

    // Cap visual indentation after MAX_VISUAL_NEST_DEPTH so mobile screens stay wide and legible
    const shouldIndentChildren = depth < MAX_VISUAL_NEST_DEPTH;

    return (
      <div
        key={item.id}
        className={
          isRoot
            ? 'border-b border-[#9CC8CF]/75 dark:border-[#1B535E]/80 last:border-b-0'
            : ''
        }
      >
        <article
          className={`transition-colors ${
            isRoot
              ? `p-4 sm:p-5 ${
                  item.isPinned
                    ? 'bg-[#E5F4F7] dark:bg-[#0D3037]'
                    : 'hover:bg-[#EBF7F9]/70 dark:hover:bg-[#0C2B32]/55'
                }`
              : 'py-3.5 px-3 sm:px-4 rounded-xl hover:bg-[#E5F4F7]/65 dark:hover:bg-[#0D3037]/65'
          }`}
        >
          <div className="flex items-start gap-3">
            {/* Avatar */}
            <div
              className={`${
                isRoot ? 'w-10 h-10 text-xs' : depth === 1 ? 'w-8 h-8 text-[11px]' : 'w-7 h-7 text-[10px]'
              } rounded-xl font-extrabold flex items-center justify-center shrink-0 shadow-sm ${
                AVATAR_BG_MAP[item.avatarColor]
              }`}
              aria-hidden="true"
            >
              {getInitials(item.authorName)}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              {/* Unboxed Typographic Metadata Line (Zero Static Pills) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span
                    className={`font-extrabold text-[#062B31] dark:text-white ${
                      isRoot ? 'text-sm' : 'text-xs sm:text-sm'
                    }`}
                  >
                    {item.authorName}
                  </span>

                  {!isRoot && parentComment && (
                    <>
                      <span aria-hidden="true" className="text-[#59919B]">·</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4]">
                        <CornerDownLeft className="w-3 h-3 shrink-0" />
                        <span>رداً على {parentComment.authorName}</span>
                      </span>
                    </>
                  )}

                  {item.isOwner && (
                    <>
                      <span aria-hidden="true" className="text-[#59919B]">·</span>
                      <span className="inline-flex items-center gap-1 font-extrabold text-[#0C822E] dark:text-[#56D364]">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>مالك الموقع</span>
                      </span>
                    </>
                  )}

                  {item.isPinned && isRoot && (
                    <>
                      <span aria-hidden="true" className="text-[#59919B]">·</span>
                      <span className="inline-flex items-center gap-1 font-extrabold text-[#C96E00] dark:text-[#FFA31A]">
                        <Pin className="w-3 h-3" />
                        <span>تعليق مثبّت</span>
                      </span>
                    </>
                  )}

                  <span aria-hidden="true" className="text-[#59919B]">·</span>
                  <time
                    dateTime={createdDate ? createdDate.toISOString() : undefined}
                    title={createdDate ? createdDate.toLocaleString('ar-EG') : 'الآن'}
                    className="inline-flex items-center gap-1 text-[#2E626B] dark:text-[#8DC4CC] tabular-nums"
                  >
                    <Clock className="w-3 h-3 opacity-75" />
                    <span>{formatArabicRelativeTime(createdDate)}</span>
                  </time>

                  {isEdited && (
                    <span className="text-[11px] text-[#4C7E87] dark:text-[#7BB4BD]">(معدّل)</span>
                  )}
                </div>

                {/* Optional Star Rating (Root comments only) */}
                {isRoot && item.rating > 0 && (
                  <div
                    className="flex items-center gap-0.5"
                    aria-label={`التقييم ${item.rating} من 5 نجوم`}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`w-3.5 h-3.5 ${
                          n <= item.rating
                            ? 'text-[#EB8900] fill-[#EB8900]'
                            : 'text-[#9CC8CF] dark:text-[#235C66]'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Body or Inline Edit Form */}
              {isEditing ? (
                <div className="space-y-2 pt-1">
                  <textarea
                    rows={3}
                    maxLength={COMMENT_LIMITS.CONTENT_MAX}
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs sm:text-sm text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40 resize-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={editSaving || editDraft.trim().length < COMMENT_LIMITS.CONTENT_MIN}
                      onClick={() => handleSaveEdit(item)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-emerald disabled:opacity-50"
                    >
                      {editSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>حفظ التعديل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setEditDraft('');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-surface"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>إلغاء</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-[#0B3B42] dark:text-[#DEF5F8] whitespace-pre-wrap break-words">
                  {item.content}
                </p>
              )}

              {/* Action Bar: Like · Reply · Show/Hide Replies · Edit · Pin · Delete */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {/* Like Button */}
                <button
                  type="button"
                  disabled={likingId === item.id}
                  onClick={() => handleToggleLike(item)}
                  aria-pressed={isLiked}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx ${
                    isLiked ? 'btn-magenta' : 'btn-surface'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                  <span>إعجاب</span>
                  <span className="tabular-nums font-mono text-[11px]">{item.likesCount}</span>
                </button>

                {/* Reply Directly to THIS Comment or Nested Reply */}
                <button
                  type="button"
                  onClick={() => handleOpenReply(item)}
                  aria-expanded={isReplyingHere}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx ${
                    isReplyingHere ? 'btn-teal' : 'btn-sky'
                  }`}
                >
                  <Reply className="w-3.5 h-3.5" />
                  <span>{isReplyingHere ? 'إغلاق الرد' : 'رد'}</span>
                </button>

                {/* Show / Hide Replies Toggle Button (Prominent on every Root Comment with replies, and nested sub-threads) */}
                {hasReplies && (
                  <button
                    type="button"
                    onClick={() => (isRoot ? toggleRootReplies(item.id) : toggleSubThreadReplies(item.id))}
                    aria-expanded={areRepliesVisible}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx ${
                      areRepliesVisible ? 'btn-indigo' : 'btn-cobalt'
                    }`}
                  >
                    {areRepliesVisible ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span className="tabular-nums">
                      {areRepliesVisible
                        ? `إخفاء الردود (${totalDescendants})`
                        : `إظهار الردود (${totalDescendants})`}
                    </span>
                  </button>
                )}

                {/* Edit Button (Signed-in Author) */}
                {canEdit && !isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.playAction();
                      setEditingId(item.id);
                      setEditDraft(item.content);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-surface"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تعديل</span>
                  </button>
                )}

                {/* Owner Pin/Unpin Button (Root comments only) */}
                {isOwner && isRoot && (
                  <button
                    type="button"
                    disabled={pinningId === item.id}
                    onClick={() => handleTogglePin(item)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx ${
                      item.isPinned ? 'btn-orange' : 'btn-surface'
                    }`}
                  >
                    {item.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                    <span>{item.isPinned ? 'إلغاء التثبيت' : 'تثبيت'}</span>
                  </button>
                )}

                {/* Delete Button (Author or Owner) with Inline Two-Step Confirmation */}
                {canDelete && (
                  isConfirmingDelete ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleConfirmDelete(item)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-magenta disabled:opacity-50"
                      >
                        {deletingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>تأكيد الحذف</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-surface"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        uiSounds.playAction();
                        setConfirmDeleteId(item.id);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-surface hover:!bg-[#C4005B] hover:!text-white hover:!border-[#E60072]"
                      title="حذف التعليق"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  )
                )}
              </div>

              {/* Inline Nested Reply Composer Directly Under This Comment / Reply */}
              {isReplyingHere && (
                <form
                  onSubmit={(e) => handleCreateReply(e, item.id)}
                  className="mt-3 p-3.5 rounded-xl bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#8EC1C9] dark:border-[#1E5B66] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-[#062B31] dark:text-white inline-flex items-center gap-1.5">
                      <CornerDownLeft className="w-3.5 h-3.5 text-[#0077B6] dark:text-[#38C6F4]" />
                      <span>كتابة رد متداخل على {item.authorName}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingToId(null);
                        setReplyContent('');
                      }}
                      className="text-xs font-bold text-[#C4005B] dark:text-[#FF7BB8] hover:underline cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>

                  {!firebaseUser && (
                    <input
                      type="text"
                      maxLength={COMMENT_LIMITS.AUTHOR_MAX}
                      value={replyAuthorName}
                      onChange={(e) => setReplyAuthorName(e.target.value)}
                      placeholder={`اسمك (اختياري — سيُكتب تلقائياً كـ ${guestAutoName})`}
                      className="w-full sm:max-w-sm px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40"
                    />
                  )}

                  {/* Quick Reply Chips */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_REPLY_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => {
                          uiSounds.playAction();
                          setReplyContent((prev) =>
                            prev.trim() ? `${prev.trimEnd()} ${chip}` : chip
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer btn-fx btn-surface"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={2}
                    maxLength={COMMENT_LIMITS.CONTENT_MAX}
                    value={replyContent}
                    onChange={(e) => setReplyContent(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void handleCreateReply(e, item.id);
                      }
                    }}
                    placeholder={`اكتب ردك على ${item.authorName}...`}
                    autoFocus
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs sm:text-sm text-[#062B31] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40 resize-none"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono tabular-nums text-[#2E626B] dark:text-[#8DC4CC]">
                      {replyContent.length} / {COMMENT_LIMITS.CONTENT_MAX}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingToId(null);
                          setReplyContent('');
                        }}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer btn-fx btn-surface"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        disabled={replySubmitting}
                        className="px-4 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 cursor-pointer btn-fx btn-teal disabled:opacity-50"
                      >
                        {replySubmitting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>إرسال الرد</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>
        </article>

        {/* Recursive Nested Replies Branch */}
        {hasReplies && areRepliesVisible && (
          <div
            className={`${
              isRoot
                ? 'mr-5 sm:mr-10 ml-3 sm:ml-5 mb-4 pr-3 sm:pr-5 border-r border-[#8EC1C9]/80 dark:border-[#1E5B66]/90 bg-[#EBF7F9]/45 dark:bg-[#071E23]/50 rounded-l-xl py-1'
                : shouldIndentChildren
                  ? 'mr-4 sm:mr-7 pr-3 sm:pr-4 mt-1 border-r border-[#8EC1C9]/70 dark:border-[#1E5B66]/80'
                  : 'mt-1'
            }`}
          >
            <div className="divide-y divide-[#9CC8CF]/45 dark:divide-[#1B535E]/55">
              {directChildren.map((child) => renderCommentNode(child, depth + 1, nextVisited))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      id="comments-section"
      ref={sectionRef}
      dir="rtl"
      aria-labelledby="comments-heading"
      className={`scroll-mt-24 rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border transition-all duration-300 shadow-sm overflow-hidden ${
        highlightPulse
          ? 'border-[#009CE6] ring-4 ring-[#009CE6]/30'
          : 'border-[#9CC8CF] dark:border-[#1C5560]'
      }`}
    >
      {/* Section Header */}
      <div className="px-5 sm:px-6 py-4 bg-[#0D4A52] dark:bg-[#062429] text-white border-b border-[#19626C] dark:border-[#18525C] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2D2A7D] text-white flex items-center justify-center shrink-0 shadow-sm">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 id="comments-heading" className="text-base sm:text-lg font-extrabold text-white">
              التعليقات وآراء المستخدمين
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#CBEFF4] tabular-nums">
              <span>{topLevelComments.length} تعليق رئيسي</span>
              <span aria-hidden="true">·</span>
              <span>{Math.max(0, comments.length - topLevelComments.length)} رد متداخل</span>
              <span aria-hidden="true">·</span>
              <span>{totalLikes} إعجاب</span>
              {ratedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#FFD166]">
                    <Star className="w-3.5 h-3.5 fill-current" />
                    <span>{avgRating.toFixed(1)} / 5 ({ratedCount} تقييم)</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Optional Google Sign-In Control (Not Required to Comment) */}
        <div className="flex items-center gap-2">
          {firebaseUser ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#D3F3F7] truncate max-w-[160px]">
                {firebaseUser.displayName || firebaseUser.email}
              </span>
              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogleSignOut}
                className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-magenta disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>خروج</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={handleGoogleSignIn}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-sky disabled:opacity-50"
              title="اختياري: سجّل دخولك لتتمكن من تعديل أو حذف تعليقاتك من أي جهاز"
            >
              {authBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
              <span>دخول بحساب Google (اختياري)</span>
            </button>
          )}
        </div>
      </div>

      {/* Comment Composer Area */}
      <form
        onSubmit={handleCreateTopComment}
        className="p-5 sm:p-6 bg-[#E5F4F7] dark:bg-[#0D3037] border-b border-[#9CC8CF] dark:border-[#1C5560] space-y-3.5"
      >
        {/* Step 1: Optional Displayed Name + Optional Star Rating */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Optional Name Input */}
          <div className="md:col-span-5 space-y-1">
            <label
              htmlFor="comment-author-name"
              className="block text-xs font-extrabold text-[#062B31] dark:text-[#D5F2F6]"
            >
              الاسم الظاهر (اختياري)
            </label>
            <input
              id="comment-author-name"
              type="text"
              maxLength={COMMENT_LIMITS.AUTHOR_MAX}
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder={
                firebaseUser?.displayName
                  ? firebaseUser.displayName
                  : `اتركه فارغاً للنشر كـ ${guestAutoName}`
              }
              className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs sm:text-sm text-[#062B31] dark:text-white placeholder:text-[#5B8B94] focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40 focus:border-[#0086C9]"
            />
          </div>

          {/* Optional Star Rating Picker */}
          <div className="md:col-span-7 flex flex-wrap items-center justify-between gap-2 pb-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-[#062B31] dark:text-[#D5F2F6]">
                تقييمك للتطبيق (اختياري):
              </span>
              <div
                className="flex items-center gap-1"
                onMouseLeave={() => setHoverRating(0)}
                role="radiogroup"
                aria-label="تقييم التطبيق من 5 نجوم"
              >
                {[1, 2, 3, 4, 5].map((starVal) => {
                  const active = (hoverRating || rating) >= starVal;
                  return (
                    <button
                      key={starVal}
                      type="button"
                      onMouseEnter={() => setHoverRating(starVal)}
                      onClick={() => {
                        uiSounds.playAction();
                        setRating((prev) => (prev === starVal ? 0 : starVal));
                      }}
                      aria-label={`${starVal} نجوم`}
                      className="p-1 rounded-lg transition-transform hover:scale-110 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009CE6]"
                    >
                      <Star
                        className={`w-5 h-5 transition-colors ${
                          active
                            ? 'text-[#EB8900] fill-[#EB8900]'
                            : 'text-[#8EC1C9] dark:text-[#28636E]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              {rating > 0 && (
                <span className="text-xs font-bold text-[#C96E00] dark:text-[#FFA31A] tabular-nums">
                  {rating}/5
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Step 2: Comment Prompt + Active Posting Identity + Character Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
          <label
            htmlFor="comment-content-box"
            className="font-extrabold text-[#062B31] dark:text-white flex items-center gap-2"
          >
            <span>شاركنا رأيك بكلمة أو سطر</span>
            <span className="text-[11px] font-semibold text-[#2E626B] dark:text-[#8DC4CC]">
              · النشر باسم:{' '}
              <strong className="text-[#005CB9] dark:text-[#38C6F4]">
                {authorName.trim() || (firebaseUser?.displayName || (isOwner ? 'مالك الموقع' : guestAutoName))}
              </strong>
            </span>
          </label>
          <span className="text-[11px] font-mono tabular-nums text-[#2E626B] dark:text-[#8DC4CC]">
            {content.length} / {COMMENT_LIMITS.CONTENT_MAX}
          </span>
        </div>

        {/* 1-Click Quick Comment Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_COMMENT_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                uiSounds.playAction();
                setIsComposerExpanded(true);
                setContent((prev) => {
                  if (!prev.trim()) return chip;
                  return prev.endsWith(' ') || prev.endsWith(': ') ? `${prev}${chip}` : `${prev.trimEnd()} ${chip}`;
                });
                const box = document.getElementById('comment-content-box') as HTMLTextAreaElement | null;
                if (box) box.focus();
              }}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer btn-fx btn-surface"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Main Single Comment Textarea */}
        <textarea
          id="comment-content-box"
          rows={isComposerExpanded || content.length > 0 ? 3 : 2}
          maxLength={COMMENT_LIMITS.CONTENT_MAX}
          value={content}
          onFocus={() => setIsComposerExpanded(true)}
          onChange={(e) => {
            setContent(e.target.value);
            if (!isComposerExpanded) setIsComposerExpanded(true);
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleCreateTopComment(e);
            }
          }}
          placeholder="اكتب تعليقك مباشرة دون الحاجة لتسجيل... (مسودتك تُحفظ تلقائياً)"
          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-sm text-[#062B31] dark:text-white placeholder:text-[#5B8B94] focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40 focus:border-[#0086C9] resize-y min-h-[72px] transition-all"
        />

        {/* Emoji Bar + Feedback + Submit Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Emoji Strip */}
            <div className="flex items-center gap-1" aria-label="إيموجي سريعة">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    setIsComposerExpanded(true);
                    setContent((prev) => (prev.trim() ? `${prev.trimEnd()} ${emoji}` : emoji));
                  }}
                  className="w-7 h-7 rounded-lg bg-white/80 dark:bg-[#051B20] border border-[#9CC8CF] dark:border-[#1E5B66] hover:border-[#009CE6] text-sm flex items-center justify-center transition-transform hover:scale-110 cursor-pointer"
                  title={`إضافة ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>

            {feedback && (
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                  feedback.type === 'success'
                    ? 'text-[#0C822E] dark:text-[#56D364]'
                    : 'text-[#C4005B] dark:text-[#FF7BB8]'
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
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer btn-fx btn-emerald disabled:opacity-50 mr-auto"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{submitting ? 'جاري النشر...' : 'نشر التعليق'}</span>
          </button>
        </div>
      </form>

      {/* Toolbar: Search + Sort Controls */}
      <div className="px-5 sm:px-6 py-3.5 bg-[#DFF1F4] dark:bg-[#0A2930] border-b border-[#9CC8CF] dark:border-[#1C5560] flex flex-wrap items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-[#2E626B] dark:text-[#8DC4CC] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث في التعليقات والردود..."
            aria-label="ابحث في التعليقات والردود"
            className="w-full pr-9 pl-3 py-2 rounded-xl bg-white dark:bg-[#051B20] border border-[#8EC1C9] dark:border-[#1E5B66] text-xs text-[#062B31] dark:text-white placeholder:text-[#5B8B94] focus:outline-none focus:ring-2 focus:ring-[#009CE6]/40"
          />
        </div>

        {/* Sort Segmented Controls */}
        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="ترتيب التعليقات">
          {(
            [
              { id: 'newest', label: 'الأحدث' },
              { id: 'most-liked', label: 'الأكثر إعجاباً' },
              { id: 'oldest', label: 'الأقدم' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                uiSounds.playAction();
                setSortBy(tab.id);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer btn-fx ${
                sortBy === tab.id ? 'btn-teal' : 'btn-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Comments Feed */}
      <div>
        {loadError && (
          <div className="p-5 text-center text-xs font-bold text-[#C4005B] dark:text-[#FF7BB8] flex items-center justify-center gap-2">
            <AlertCircle className="w-4 h-4" />
            <span>{loadError}</span>
          </div>
        )}

        {loading ? (
          /* Clean Skeleton Loader */
          <div className="divide-y divide-[#9CC8CF]/60 dark:divide-[#1B535E]/70">
            {[1, 2, 3].map((n) => (
              <div key={n} className="p-5 flex items-start gap-3 animate-pulse">
                <div className="w-10 h-10 rounded-xl bg-[#CFE7EC] dark:bg-[#123B43] shrink-0" />
                <div className="flex-1 space-y-2.5">
                  <div className="h-3.5 w-36 rounded bg-[#CFE7EC] dark:bg-[#123B43]" />
                  <div className="h-3 w-full max-w-xl rounded bg-[#CFE7EC] dark:bg-[#123B43]" />
                  <div className="h-3 w-2/3 max-w-md rounded bg-[#CFE7EC] dark:bg-[#123B43]" />
                </div>
              </div>
            ))}
          </div>
        ) : visibleRoots.length === 0 ? (
          /* Empty State */
          <div className="py-12 px-6 text-center space-y-2.5">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#DFF1F4] dark:bg-[#0E3138] text-[#0D4A52] dark:text-[#38C6F4] flex items-center justify-center">
              <MessageSquare className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-extrabold text-[#062B31] dark:text-white">
              {isSearching ? 'لا توجد تعليقات مطابقة لبحثك' : 'كن أول من يترك تعليقاً!'}
            </h3>
            <p className="text-xs text-[#2E626B] dark:text-[#8DC4CC] max-w-md mx-auto">
              {isSearching
                ? 'جرّب كلمات بحث أخرى أو امسح مربع البحث لعرض جميع التعليقات.'
                : 'شاركنا تجربتك مع TranslatAR Studio أو اقترح ميزة جديدة، وسيتم حفظ تعليقك مباشرة في قاعدة البيانات.'}
            </p>
          </div>
        ) : (
          <div>
            {visibleRoots.map((root) => renderCommentNode(root, 0, new Set<string>()))}

            {/* Load More Pagination */}
            {remainingCount > 0 && (
              <div className="p-4 text-center bg-[#E5F4F7] dark:bg-[#0D3037] border-t border-[#9CC8CF] dark:border-[#1C5560]">
                <button
                  type="button"
                  onClick={() => {
                    uiSounds.playAction();
                    setVisibleLimit((prev) => prev + 12);
                  }}
                  className="px-5 py-2 rounded-xl text-xs font-extrabold cursor-pointer btn-fx btn-cobalt tabular-nums"
                >
                  عرض المزيد من التعليقات ({remainingCount} متبقي)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
