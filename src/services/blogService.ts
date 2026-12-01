import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isVerifiedOwner, OperationType } from '../firebase';
import { BUILT_IN_BLOG_POSTS } from '../data/blogPosts';
import {
  BLOG_CATEGORIES,
  BlogCategory,
  BlogPost,
  BlogPostStatus,
  BlogSection,
  BlogTroubleshootingItem,
  StudioActionTarget,
} from '../types/blog';

const BLOG_COLLECTION = 'blogPosts';

const VALID_TARGETS: ReadonlyArray<StudioActionTarget> = [
  'player',
  'dialect',
  'style',
  'gemini',
  'dubbing',
  'database',
];

function sanitizeSection(raw: any, index: number): BlogSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const heading = String(raw.heading || '').trim().slice(0, 200);
  if (!heading) return null;
  const id =
    String(raw.id || `section-${index + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .slice(0, 80) || `section-${index + 1}`;
  const paragraphs = Array.isArray(raw.paragraphs)
    ? raw.paragraphs.map((p: unknown) => String(p || '').trim()).filter(Boolean)
    : [];

  const section: BlogSection = {
    id,
    heading,
    paragraphs: paragraphs.length > 0 ? paragraphs : ['شرح عملي تفصيلي لهذه الخطوة داخل الاستوديو.'],
  };

  if (typeof raw.whereToClick === 'string' && raw.whereToClick.trim()) {
    section.whereToClick = raw.whereToClick.trim().slice(0, 250);
  }
  if (Array.isArray(raw.steps) && raw.steps.length > 0) {
    section.steps = raw.steps
      .filter((s: any) => s && typeof s === 'object' && (s.title || s.action))
      .map((s: any) => ({
        title: String(s.title || '').trim(),
        action: String(s.action || '').trim(),
        result: String(s.result || '').trim(),
      }));
  }
  if (typeof raw.mockupId === 'string' && raw.mockupId.trim()) {
    section.mockupId = raw.mockupId.trim() as BlogSection['mockupId'];
  }
  if (raw.table && typeof raw.table === 'object' && Array.isArray(raw.table.headers) && Array.isArray(raw.table.rows)) {
    section.table = {
      caption: String(raw.table.caption || '').trim(),
      headers: raw.table.headers.map((h: unknown) => String(h || '').trim()),
      rows: raw.table.rows.map((r: unknown) =>
        Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []
      ),
    };
  }
  if (typeof raw.tip === 'string' && raw.tip.trim()) {
    section.tip = raw.tip.trim();
  }
  if (typeof raw.warning === 'string' && raw.warning.trim()) {
    section.warning = raw.warning.trim();
  }

  return section;
}

function fromFirestoreDoc(docId: string, data: Record<string, any>): BlogPost | null {
  const slug = String(data.slug || docId).trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;

  const title = String(data.title || '').trim();
  const excerpt = String(data.excerpt || '').trim();
  if (!title || !excerpt) return null;

  const category: BlogCategory = BLOG_CATEGORIES.includes(data.category)
    ? data.category
    : 'البدء والأساسيات';

  const sections: BlogSection[] = Array.isArray(data.sections)
    ? data.sections
        .map((s: any, idx: number) => sanitizeSection(s, idx))
        .filter((s: BlogSection | null): s is BlogSection => Boolean(s))
    : [];

  if (sections.length === 0) return null;

  const troubleshooting: BlogTroubleshootingItem[] = Array.isArray(data.troubleshooting)
    ? data.troubleshooting
        .filter((t: any) => t && typeof t === 'object' && t.question && t.answer)
        .slice(0, 15)
        .map((t: any) => ({
          question: String(t.question).trim().slice(0, 300),
          answer: String(t.answer).trim().slice(0, 1500),
        }))
    : [];

  const whatYouWillLearn = Array.isArray(data.whatYouWillLearn)
    ? data.whatYouWillLearn.map((item: unknown) => String(item || '').trim().slice(0, 300)).filter(Boolean).slice(0, 10)
    : [];

  const studioTargetTab: StudioActionTarget = VALID_TARGETS.includes(data.studioTargetTab)
    ? data.studioTargetTab
    : 'player';

  const status: BlogPostStatus = data.status === 'draft' ? 'draft' : 'published';

  return {
    slug,
    order: typeof data.order === 'number' && data.order >= 1 ? Math.round(data.order) : 99,
    title,
    excerpt,
    category,
    readingMinutes:
      typeof data.readingMinutes === 'number' && data.readingMinutes >= 1
        ? Math.min(120, Math.round(data.readingMinutes))
        : 5,
    updatedAtLabel: String(data.updatedAtLabel || 'نوفمبر 2026').trim().slice(0, 40),
    whereToFind: String(data.whereToFind || 'واجهة الاستوديو الرئيسية').trim().slice(0, 300),
    heroSummary: String(data.heroSummary || excerpt).trim().slice(0, 600),
    whatYouWillLearn,
    sections,
    troubleshooting,
    studioTargetTab,
    studioActionLabel: String(data.studioActionLabel || 'جرّب في الاستوديو').trim().slice(0, 80),
    status,
    isBuiltIn: BUILT_IN_BLOG_POSTS.some((b) => b.slug === slug),
    hasCloudOverride: true,
  };
}

export function mergeBlogPosts(cloudPosts: BlogPost[], includeDrafts = false): BlogPost[] {
  const map = new Map<string, BlogPost>();
  for (const builtIn of BUILT_IN_BLOG_POSTS) {
    map.set(builtIn.slug, { ...builtIn, isBuiltIn: true, hasCloudOverride: false });
  }
  for (const cloud of cloudPosts) {
    const isBuiltIn = BUILT_IN_BLOG_POSTS.some((b) => b.slug === cloud.slug);
    if (!includeDrafts && cloud.status === 'draft') {
      map.delete(cloud.slug);
      continue;
    }
    map.set(cloud.slug, { ...cloud, isBuiltIn, hasCloudOverride: true });
  }
  return Array.from(map.values())
    .filter((post) => includeDrafts || post.status === 'published')
    .sort((a, b) => a.order - b.order);
}

/**
 * Real-time public subscription to published blog posts merged cleanly over built-in lessons.
 * Built-in lessons render immediately with zero loading state.
 */
export function subscribePublishedBlogPosts(
  onUpdate: (posts: BlogPost[]) => void
): () => void {
  onUpdate(mergeBlogPosts([], false));
  const q = query(collection(db, BLOG_COLLECTION), where('status', '==', 'published'));

  return onSnapshot(
    q,
    (snapshot) => {
      const cloudPosts: BlogPost[] = [];
      snapshot.docs.forEach((d) => {
        const parsed = fromFirestoreDoc(d.id, d.data());
        if (parsed) cloudPosts.push(parsed);
      });
      onUpdate(mergeBlogPosts(cloudPosts, false));
    },
    (error) => {
      console.warn('[Blog] Falling back to built-in lessons:', error);
      onUpdate(mergeBlogPosts([], false));
    }
  );
}

/**
 * Owner-only subscription including both published and draft blog lessons in Firestore.
 */
export function subscribeAllBlogPostsForAdmin(
  onUpdate: (posts: BlogPost[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!isVerifiedOwner(auth.currentUser)) {
    onUpdate(mergeBlogPosts([], true));
    return () => {};
  }

  return onSnapshot(
    collection(db, BLOG_COLLECTION),
    (snapshot) => {
      const cloudPosts: BlogPost[] = [];
      snapshot.docs.forEach((d) => {
        const parsed = fromFirestoreDoc(d.id, d.data());
        if (parsed) cloudPosts.push(parsed);
      });
      onUpdate(mergeBlogPosts(cloudPosts, true));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, BLOG_COLLECTION);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function normalizeBlogSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

/**
 * Owner-only create or update of a tutorial blog post in /blogPosts/{slug}.
 * Strictly enforces every boundary declared in firebase-blueprint.json & firestore.rules.
 */
export async function upsertBlogPost(input: BlogPost): Promise<void> {
  const user = auth.currentUser;
  if (!isVerifiedOwner(user) || !user) {
    throw new Error('غير مصرح لك بتعديل أو نشر مقالات المدونة.');
  }

  const slug = normalizeBlogSlug(input.slug);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error('رابط الدرس (Slug) يجب أن يكون بالإنجليزية بحروف صغيرة وأرقام وشرطات فقط (مثال: my-new-lesson).');
  }

  const title = (input.title || '').trim().slice(0, 160);
  const excerpt = (input.excerpt || '').trim().slice(0, 400);
  const whereToFind = (input.whereToFind || '').trim().slice(0, 300);
  const heroSummary = (input.heroSummary || '').trim().slice(0, 600);

  if (title.length < 3 || excerpt.length < 10 || whereToFind.length < 3 || heroSummary.length < 10) {
    throw new Error('يرجى التأكد من استيفاء العنوان والملخص ومكان الأداة والوصف التمهيدي بالأطوال المطلوبة.');
  }

  const sections = (input.sections || [])
    .map((s, idx) => sanitizeSection(s, idx))
    .filter((s): s is BlogSection => Boolean(s))
    .slice(0, 20);

  if (sections.length === 0) {
    throw new Error('يجب أن يحتوي الدرس على قسم شرح واحد على الأقل.');
  }

  const whatYouWillLearn = (input.whatYouWillLearn || [])
    .map((x) => String(x || '').trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, 10);

  const troubleshooting = (input.troubleshooting || [])
    .filter((t) => t && t.question.trim() && t.answer.trim())
    .slice(0, 15)
    .map((t) => ({
      question: t.question.trim().slice(0, 300),
      answer: t.answer.trim().slice(0, 1500),
    }));

  const category: BlogCategory = BLOG_CATEGORIES.includes(input.category)
    ? input.category
    : 'البدء والأساسيات';

  const studioTargetTab: StudioActionTarget = VALID_TARGETS.includes(input.studioTargetTab)
    ? input.studioTargetTab
    : 'player';

  const status: BlogPostStatus = input.status === 'draft' ? 'draft' : 'published';
  const docRef = doc(db, BLOG_COLLECTION, slug);
  const docPath = `${BLOG_COLLECTION}/${slug}`;

  try {
    const existingSnap = await getDoc(docRef);
    const mutableFields = {
      order: Math.max(1, Math.min(999, Math.round(Number(input.order) || 1))),
      title,
      excerpt,
      category,
      readingMinutes: Math.max(1, Math.min(120, Math.round(Number(input.readingMinutes) || 5))),
      updatedAtLabel: (input.updatedAtLabel || 'نوفمبر 2026').trim().slice(0, 40) || 'نوفمبر 2026',
      whereToFind,
      heroSummary,
      whatYouWillLearn,
      sections: sections.map((s) => {
        const cleaned: Record<string, unknown> = {
          id: s.id,
          heading: s.heading,
          paragraphs: s.paragraphs,
        };
        if (s.whereToClick) cleaned.whereToClick = s.whereToClick;
        if (s.steps && s.steps.length > 0) cleaned.steps = s.steps;
        if (s.mockupId) cleaned.mockupId = s.mockupId;
        if (s.table) cleaned.table = s.table;
        if (s.tip) cleaned.tip = s.tip;
        if (s.warning) cleaned.warning = s.warning;
        return cleaned;
      }),
      troubleshooting,
      studioTargetTab,
      studioActionLabel: (input.studioActionLabel || 'جرّب الآن في الاستوديو').trim().slice(0, 80),
      status,
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(docRef, mutableFields);
    } else {
      await setDoc(docRef, {
        slug,
        ...mutableFields,
        authorUid: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteCloudBlogPost(slug: string): Promise<void> {
  if (!isVerifiedOwner(auth.currentUser)) {
    throw new Error('غير مصرح لك بحذف أو استعادة المقالات.');
  }
  const cleanSlug = normalizeBlogSlug(slug);
  const docPath = `${BLOG_COLLECTION}/${cleanSlug}`;
  try {
    await deleteDoc(doc(db, BLOG_COLLECTION, cleanSlug));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
