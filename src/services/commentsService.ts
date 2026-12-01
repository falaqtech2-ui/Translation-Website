import {
  collection,
  deleteDoc,
  doc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isVerifiedOwner, OperationType } from '../firebase';

export type CommentAvatarColor =
  | 'teal'
  | 'sky'
  | 'cobalt'
  | 'indigo'
  | 'magenta'
  | 'orange'
  | 'emerald';

export type CommentStatus = 'published' | 'deleted';

export interface CommentRecord {
  id: string;
  parentId: string;
  authorName: string;
  authorUid: string;
  avatarColor: CommentAvatarColor;
  content: string;
  rating: number;
  likesCount: number;
  isOwner: boolean;
  isPinned: boolean;
  status: CommentStatus;
  deleteProof: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

const COMMENTS_COLLECTION = 'comments';
const COMMENT_SECRETS_COLLECTION = 'commentSecrets';

// Exact schema limits synced verbatim with firebase-blueprint.json
export const COMMENT_LIMITS = {
  AUTHOR_MIN: 2,
  AUTHOR_MAX: 60,
  CONTENT_MIN: 2,
  CONTENT_MAX: 1500,
} as const;

const AVATAR_COLORS: CommentAvatarColor[] = [
  'teal',
  'sky',
  'cobalt',
  'indigo',
  'magenta',
  'orange',
  'emerald',
];

const LS_LIKED_KEY = 'translatar_liked_comments_v1';
const LS_GUEST_TOKENS_KEY = 'translatar_guest_comment_tokens_v1';
const LS_GUEST_NAME_KEY = 'translatar_guest_comment_name_v1';
const LS_GUEST_AUTO_NAME_KEY = 'translatar_guest_auto_name_v1';
const LS_COMMENT_DRAFT_KEY = 'translatar_comment_draft_v1';
const LS_REPLY_DRAFT_PREFIX = 'translatar_reply_draft_v1_';

function generateSafeId(prefix: string, length = 24): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}_${out}`;
}

export function pickAvatarColor(seed: string): CommentAvatarColor {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function getSavedGuestName(): string {
  try {
    return localStorage.getItem(LS_GUEST_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGuestName(name: string): void {
  try {
    localStorage.setItem(LS_GUEST_NAME_KEY, name.trim().slice(0, COMMENT_LIMITS.AUTHOR_MAX));
  } catch {
    // ignore storage errors
  }
}

export function getOrCreateGuestAutoName(): string {
  try {
    const existing = localStorage.getItem(LS_GUEST_AUTO_NAME_KEY);
    if (existing && existing.trim().length >= COMMENT_LIMITS.AUTHOR_MIN) {
      return existing.trim();
    }
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    const created = `زائر #${randomNum}`;
    localStorage.setItem(LS_GUEST_AUTO_NAME_KEY, created);
    return created;
  } catch {
    return 'زائر كريم';
  }
}

export function getSavedCommentDraft(): string {
  try {
    return localStorage.getItem(LS_COMMENT_DRAFT_KEY) || '';
  } catch {
    return '';
  }
}

export function saveCommentDraft(content: string): void {
  try {
    if (!content) {
      localStorage.removeItem(LS_COMMENT_DRAFT_KEY);
    } else {
      localStorage.setItem(LS_COMMENT_DRAFT_KEY, content.slice(0, COMMENT_LIMITS.CONTENT_MAX));
    }
  } catch {
    // ignore storage errors
  }
}

export function getSavedReplyDraft(parentId: string): string {
  try {
    return localStorage.getItem(`${LS_REPLY_DRAFT_PREFIX}${parentId}`) || '';
  } catch {
    return '';
  }
}

export function saveReplyDraft(parentId: string, content: string): void {
  try {
    if (!content) {
      localStorage.removeItem(`${LS_REPLY_DRAFT_PREFIX}${parentId}`);
    } else {
      localStorage.setItem(`${LS_REPLY_DRAFT_PREFIX}${parentId}`, content.slice(0, COMMENT_LIMITS.CONTENT_MAX));
    }
  } catch {
    // ignore storage errors
  }
}

export function getLikedCommentIds(): Set<string> {
  try {
    const raw = localStorage.getItem(LS_LIKED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveLikedCommentIds(set: Set<string>): void {
  try {
    localStorage.setItem(LS_LIKED_KEY, JSON.stringify(Array.from(set).slice(-500)));
  } catch {
    // ignore storage errors
  }
}

export function getGuestCommentTokens(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LS_GUEST_TOKENS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveGuestCommentToken(commentId: string, token: string): void {
  try {
    const tokens = getGuestCommentTokens();
    tokens[commentId] = token;
    localStorage.setItem(LS_GUEST_TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // ignore storage errors
  }
}

function removeGuestCommentToken(commentId: string): void {
  try {
    const tokens = getGuestCommentTokens();
    delete tokens[commentId];
    localStorage.setItem(LS_GUEST_TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // ignore storage errors
  }
}

function mapDocToComment(id: string, data: Record<string, any>): CommentRecord {
  return {
    id,
    parentId: typeof data.parentId === 'string' ? data.parentId : '',
    authorName: typeof data.authorName === 'string' ? data.authorName : 'مستخدم',
    authorUid: typeof data.authorUid === 'string' ? data.authorUid : '',
    avatarColor: AVATAR_COLORS.includes(data.avatarColor) ? data.avatarColor : 'teal',
    content: typeof data.content === 'string' ? data.content : '',
    rating: typeof data.rating === 'number' ? data.rating : 0,
    likesCount: typeof data.likesCount === 'number' ? Math.max(0, data.likesCount) : 0,
    isOwner: Boolean(data.isOwner),
    isPinned: Boolean(data.isPinned),
    status: data.status === 'deleted' ? 'deleted' : 'published',
    deleteProof: typeof data.deleteProof === 'string' ? data.deleteProof : '',
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt : null,
    updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt : null,
  };
}

/**
 * Subscribe live to all published public comments & replies.
 * Uses a single-field where('status', '==', 'published') filter (no composite index required,
 * strictly satisfies Pillar 8 list rule).
 */
export function subscribePublishedComments(
  onData: (comments: CommentRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, COMMENTS_COLLECTION),
    where('status', '==', 'published'),
    limit(250)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapDocToComment(d.id, d.data()));
      onData(items);
    },
    (err) => {
      console.error('Firestore comments list error:', err);
      if (onError) {
        onError(new Error('تعذر تحميل التعليقات من قاعدة البيانات حالياً.'));
      }
    }
  );
}

/**
 * Owner-only live subscription to all comments (for /admin moderation panel).
 */
export function subscribeAllCommentsForAdmin(
  onData: (comments: CommentRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, COMMENTS_COLLECTION), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToComment(d.id, d.data()))
        .filter((c) => c.status === 'published')
        .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
      try {
        handleFirestoreError(err, OperationType.LIST, COMMENTS_COLLECTION);
      } catch {
        // already logged
      }
    }
  );
}

export interface CreateCommentInput {
  authorName: string;
  content: string;
  parentId?: string;
  rating?: number;
}

/**
 * Create a new top-level comment or 1-level reply.
 * For signed-in verified users, binds authorUid to request.auth.uid.
 * For guest visitors, atomically writes a private unreadable /commentSecrets/{id} token
 * so only the originating browser can soft-delete its own comment.
 */
export async function createComment(input: CreateCommentInput): Promise<string> {
  const currentUser = auth.currentUser;
  const owner = isVerifiedOwner(currentUser);
  const verifiedSignedIn = Boolean(currentUser && currentUser.emailVerified);

  const typedName = input.authorName.trim();
  const cleanName = (
    typedName
      ? typedName
      : verifiedSignedIn
        ? currentUser?.displayName || (owner ? 'مالك الموقع' : 'مستخدم')
        : getOrCreateGuestAutoName()
  )
    .trim()
    .slice(0, COMMENT_LIMITS.AUTHOR_MAX);

  const cleanContent = input.content.trim().slice(0, COMMENT_LIMITS.CONTENT_MAX);
  const cleanParentId = (input.parentId || '').trim().slice(0, 128);
  const cleanRating =
    cleanParentId !== ''
      ? 0
      : Math.max(0, Math.min(5, Math.round(Number(input.rating) || 0)));

  if (cleanName.length < COMMENT_LIMITS.AUTHOR_MIN) {
    throw new Error('يرجى إدخال اسم لا يقل عن حرفين.');
  }
  if (cleanContent.length < COMMENT_LIMITS.CONTENT_MIN) {
    throw new Error('يرجى كتابة تعليق لا يقل عن حرفين.');
  }

  const commentId = generateSafeId('cmt', 20);
  const commentRef = doc(db, COMMENTS_COLLECTION, commentId);

  const payload = {
    parentId: cleanParentId,
    authorName: cleanName,
    authorUid: verifiedSignedIn && currentUser ? currentUser.uid : '',
    avatarColor: owner ? 'teal' : pickAvatarColor(cleanName),
    content: cleanContent,
    rating: cleanRating,
    likesCount: 0,
    isOwner: owner,
    isPinned: false,
    status: 'published' as const,
    deleteProof: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (verifiedSignedIn) {
      await setDoc(commentRef, payload);
    } else {
      const secretToken = generateSafeId('sec', 28);
      const secretRef = doc(db, COMMENT_SECRETS_COLLECTION, commentId);
      const batch = writeBatch(db);
      batch.set(commentRef, payload);
      batch.set(secretRef, {
        token: secretToken,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      saveGuestCommentToken(commentId, secretToken);
      if (typedName) {
        saveGuestName(typedName);
      }
    }
    return commentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${COMMENTS_COLLECTION}/${commentId}`);
  }
}

/**
 * Toggle like on a comment or reply (+1 or -1 strictly bounded by Firestore rules).
 */
export async function toggleCommentLike(
  commentId: string,
  currentlyLiked: boolean,
  currentLikesCount: number
): Promise<boolean> {
  const willLike = !currentlyLiked;
  const delta = willLike ? 1 : currentLikesCount > 0 ? -1 : 0;
  const likedSet = getLikedCommentIds();

  if (delta === 0) {
    likedSet.delete(commentId);
    saveLikedCommentIds(likedSet);
    return false;
  }

  const ref = doc(db, COMMENTS_COLLECTION, commentId);
  try {
    await updateDoc(ref, {
      likesCount: increment(delta),
      updatedAt: serverTimestamp(),
    });
    if (willLike) {
      likedSet.add(commentId);
    } else {
      likedSet.delete(commentId);
    }
    saveLikedCommentIds(likedSet);
    return willLike;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COMMENTS_COLLECTION}/${commentId}`);
  }
}

/**
 * Check if current user/browser can edit a published comment or reply.
 */
export function canCurrentUserEditComment(
  comment: CommentRecord,
  currentUid: string | null | undefined,
  emailVerified: boolean | undefined,
  guestTokens: Record<string, string>
): boolean {
  if (emailVerified && currentUid && comment.authorUid && comment.authorUid === currentUid) {
    return true;
  }
  if (!comment.authorUid && Boolean(guestTokens[comment.id])) {
    return true;
  }
  return false;
}

/**
 * Edit own published comment text (available for verified signed-in authors AND guest authors via rotating capability token).
 */
export async function editCommentContent(
  comment: CommentRecord,
  nextContent: string
): Promise<Record<string, string>> {
  const cleanContent = nextContent.trim().slice(0, COMMENT_LIMITS.CONTENT_MAX);
  if (cleanContent.length < COMMENT_LIMITS.CONTENT_MIN) {
    throw new Error('يرجى كتابة نص تعليق لا يقل عن حرفين.');
  }

  const currentUser = auth.currentUser;
  const verifiedSignedIn = Boolean(currentUser && currentUser.emailVerified);
  const commentRef = doc(db, COMMENTS_COLLECTION, comment.id);

  try {
    if (verifiedSignedIn && comment.authorUid && comment.authorUid === currentUser?.uid) {
      await updateDoc(commentRef, {
        content: cleanContent,
        updatedAt: serverTimestamp(),
      });
      return getGuestCommentTokens();
    }

    const tokens = getGuestCommentTokens();
    const currentSecret = tokens[comment.id];
    if (!comment.authorUid && currentSecret) {
      const nextSecret = generateSafeId('sec', 28);
      const secretRef = doc(db, COMMENT_SECRETS_COLLECTION, comment.id);
      const batch = writeBatch(db);
      batch.update(commentRef, {
        content: cleanContent,
        deleteProof: currentSecret,
        updatedAt: serverTimestamp(),
      });
      batch.update(secretRef, {
        token: nextSecret,
      });
      await batch.commit();
      saveGuestCommentToken(comment.id, nextSecret);
      return getGuestCommentTokens();
    }

    throw new Error('لا تملك صلاحية تعديل هذا التعليق.');
  } catch (err) {
    if (err instanceof Error && err.message.includes('لا تملك صلاحية')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `${COMMENTS_COLLECTION}/${comment.id}`);
  }
}

/**
 * Owner-only pin / unpin action.
 */
export async function toggleCommentPin(commentId: string, nextPinned: boolean): Promise<void> {
  const ref = doc(db, COMMENTS_COLLECTION, commentId);
  try {
    await updateDoc(ref, {
      isPinned: Boolean(nextPinned),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COMMENTS_COLLECTION}/${commentId}`);
  }
}

/**
 * Check if current browser/user is authorized to delete a given comment.
 */
export function canCurrentUserDeleteComment(
  comment: CommentRecord,
  isOwner: boolean,
  currentUid: string | null | undefined,
  guestTokens: Record<string, string>
): boolean {
  if (isOwner) return true;
  if (currentUid && comment.authorUid && comment.authorUid === currentUid) return true;
  if (!comment.authorUid && Boolean(guestTokens[comment.id])) return true;
  return false;
}

/**
 * Delete a comment or reply:
 * - Verified Owner or Verified Signed-in Author -> hard delete document.
 * - Guest author (matching local ownership secret) -> soft-delete verified by /commentSecrets/{id}.
 */
export async function deleteComment(comment: CommentRecord): Promise<void> {
  const currentUser = auth.currentUser;
  const owner = isVerifiedOwner(currentUser);
  const verifiedSignedIn = Boolean(currentUser && currentUser.emailVerified);
  const ref = doc(db, COMMENTS_COLLECTION, comment.id);

  try {
    if (owner || (verifiedSignedIn && comment.authorUid && comment.authorUid === currentUser?.uid)) {
      await deleteDoc(ref);
      removeGuestCommentToken(comment.id);
      return;
    }

    const tokens = getGuestCommentTokens();
    const secret = tokens[comment.id];
    if (!comment.authorUid && secret) {
      await updateDoc(ref, {
        status: 'deleted',
        deleteProof: secret,
        updatedAt: serverTimestamp(),
      });
      removeGuestCommentToken(comment.id);
      return;
    }

    throw new Error('لا تملك صلاحية حذف هذا التعليق.');
  } catch (err) {
    if (err instanceof Error && err.message.includes('لا تملك صلاحية')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.DELETE, `${COMMENTS_COLLECTION}/${comment.id}`);
  }
}
