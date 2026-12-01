import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isVerifiedOwner, OperationType } from '../firebase';
import {
  getEnvAdSenseConfig,
  isValidAdSenseClientId,
  isValidAdSenseSlotId,
  normalizeAdSenseClientId,
} from './adsenseConfig';

export type VisitorApiKeyMode = 'required' | 'trial_30s' | 'open';

export interface SiteSettingsData {
  adsEnabled: boolean;
  adsTestMode: boolean;
  adsenseClientId: string;
  slotTopLeaderboard: string;
  slotSidebarRectangle: string;
  slotBottomBanner: string;
  socialFacebook: string;
  socialWhatsapp: string;
  socialTwitter: string;
  socialYoutube: string;
  socialTelegram: string;
  showDesktopTabToVisitors: boolean;
  showApiKeyControlsToVisitors: boolean;
  visitorApiKeyMode: VisitorApiKeyMode;
}

export type ContactMessageStatus = 'unread' | 'read' | 'archived';

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactMessageStatus;
  createdAt: Timestamp | null;
}

const SITE_SETTINGS_COLLECTION = 'siteSettings';
const SITE_SETTINGS_DOC_ID = 'public';
const SITE_SETTINGS_PATH = `${SITE_SETTINGS_COLLECTION}/${SITE_SETTINGS_DOC_ID}`;
const CONTACT_MESSAGES_COLLECTION = 'contactMessages';

const LEGACY_PLACEHOLDER_SOCIAL_URLS = new Set([
  'https://www.facebook.com',
  'https://facebook.com',
  'https://wa.me/',
  'https://wa.me',
  'https://x.com',
  'https://twitter.com',
  'https://www.youtube.com',
  'https://youtube.com',
  'https://t.me/',
  'https://t.me',
]);

export function isPlaceholderOrEmptySocialUrl(raw?: string | null): boolean {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '').toLowerCase();
  if (!cleaned) return true;
  if (LEGACY_PLACEHOLDER_SOCIAL_URLS.has(cleaned) || LEGACY_PLACEHOLDER_SOCIAL_URLS.has(`${cleaned}/`)) {
    return true;
  }
  return false;
}

function cleanPublicSocialUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return isPlaceholderOrEmptySocialUrl(trimmed) ? '' : trimmed;
}

export function getDefaultSiteSettings(): SiteSettingsData {
  const envAd = getEnvAdSenseConfig();
  return {
    adsEnabled: true,
    adsTestMode: envAd.testMode,
    adsenseClientId: envAd.clientId,
    slotTopLeaderboard: envAd.slots.topLeaderboard,
    slotSidebarRectangle: envAd.slots.sidebarRectangle,
    slotBottomBanner: envAd.slots.bottomBanner,
    socialFacebook: '',
    socialWhatsapp: '',
    socialTwitter: '',
    socialYoutube: '',
    socialTelegram: '',
    showDesktopTabToVisitors: false,
    showApiKeyControlsToVisitors: false,
    visitorApiKeyMode: 'trial_30s',
  };
}

function sanitizeUrlField(raw: string): string {
  const trimmed = (raw || '').trim().slice(0, 250);
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`.slice(0, 250);
}

function sanitizeSlotField(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, '').slice(0, 32);
  return trimmed;
}

export function validateSiteSettingsBeforeSave(input: SiteSettingsData): {
  valid: boolean;
  error?: string;
  sanitized: SiteSettingsData;
} {
  const clientId = normalizeAdSenseClientId(input.adsenseClientId || '').slice(0, 40);
  const slotTop = sanitizeSlotField(input.slotTopLeaderboard);
  const slotSide = sanitizeSlotField(input.slotSidebarRectangle);
  const slotBottom = sanitizeSlotField(input.slotBottomBanner);

  if (clientId && !isValidAdSenseClientId(clientId)) {
    return {
      valid: false,
      error: 'معرّف ناشر AdSense يجب أن يكون بصيغة ca-pub- متبوعاً بـ 10 إلى 20 رقماً.',
      sanitized: input,
    };
  }
  if (slotTop && !isValidAdSenseSlotId(slotTop)) {
    return { valid: false, error: 'معرّف وحدة البانر العلوي يجب أن يتكون من 6 إلى 16 رقماً.', sanitized: input };
  }
  if (slotSide && !isValidAdSenseSlotId(slotSide)) {
    return { valid: false, error: 'معرّف وحدة المستطيل الجانبي يجب أن يتكون من 6 إلى 16 رقماً.', sanitized: input };
  }
  if (slotBottom && !isValidAdSenseSlotId(slotBottom)) {
    return { valid: false, error: 'معرّف وحدة البانر السفلي يجب أن يتكون من 6 إلى 16 رقماً.', sanitized: input };
  }

  const sanitized: SiteSettingsData = {
    adsEnabled: Boolean(input.adsEnabled),
    adsTestMode: Boolean(input.adsTestMode),
    adsenseClientId: clientId,
    slotTopLeaderboard: slotTop,
    slotSidebarRectangle: slotSide,
    slotBottomBanner: slotBottom,
    socialFacebook: sanitizeUrlField(input.socialFacebook),
    socialWhatsapp: sanitizeUrlField(input.socialWhatsapp),
    socialTwitter: sanitizeUrlField(input.socialTwitter),
    socialYoutube: sanitizeUrlField(input.socialYoutube),
    socialTelegram: sanitizeUrlField(input.socialTelegram),
    showDesktopTabToVisitors: Boolean(input.showDesktopTabToVisitors),
    showApiKeyControlsToVisitors: Boolean(input.showApiKeyControlsToVisitors),
    visitorApiKeyMode:
      input.visitorApiKeyMode === 'trial_30s' || input.visitorApiKeyMode === 'open'
        ? input.visitorApiKeyMode
        : 'required',
  };

  return { valid: true, sanitized };
}

/**
 * Subscribes in real time to /siteSettings/public (readable by all visitors without auth).
 * Falls back to defaults/env values if the owner hasn't saved a Firestore config yet.
 */
export function subscribePublicSiteSettings(
  onUpdate: (settings: SiteSettingsData, hasSavedDoc: boolean) => void
): () => void {
  const defaults = getDefaultSiteSettings();
  const ref = doc(db, SITE_SETTINGS_COLLECTION, SITE_SETTINGS_DOC_ID);

  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate(defaults, false);
        return;
      }
      const data = snapshot.data();
      onUpdate(
        {
          adsEnabled: typeof data.adsEnabled === 'boolean' ? data.adsEnabled : defaults.adsEnabled,
          adsTestMode: typeof data.adsTestMode === 'boolean' ? data.adsTestMode : defaults.adsTestMode,
          adsenseClientId:
            typeof data.adsenseClientId === 'string' && data.adsenseClientId
              ? data.adsenseClientId
              : defaults.adsenseClientId,
          slotTopLeaderboard:
            typeof data.slotTopLeaderboard === 'string'
              ? data.slotTopLeaderboard
              : defaults.slotTopLeaderboard,
          slotSidebarRectangle:
            typeof data.slotSidebarRectangle === 'string'
              ? data.slotSidebarRectangle
              : defaults.slotSidebarRectangle,
          slotBottomBanner:
            typeof data.slotBottomBanner === 'string'
              ? data.slotBottomBanner
              : defaults.slotBottomBanner,
          socialFacebook: cleanPublicSocialUrl(data.socialFacebook) || defaults.socialFacebook,
          socialWhatsapp: cleanPublicSocialUrl(data.socialWhatsapp) || defaults.socialWhatsapp,
          socialTwitter: cleanPublicSocialUrl(data.socialTwitter) || defaults.socialTwitter,
          socialYoutube: cleanPublicSocialUrl(data.socialYoutube) || defaults.socialYoutube,
          socialTelegram: cleanPublicSocialUrl(data.socialTelegram) || defaults.socialTelegram,
          showDesktopTabToVisitors:
            typeof data.showDesktopTabToVisitors === 'boolean'
              ? data.showDesktopTabToVisitors
              : defaults.showDesktopTabToVisitors,
          showApiKeyControlsToVisitors:
            typeof data.showApiKeyControlsToVisitors === 'boolean'
              ? data.showApiKeyControlsToVisitors
              : defaults.showApiKeyControlsToVisitors,
          visitorApiKeyMode:
            data.visitorApiKeyMode === 'required' ||
            data.visitorApiKeyMode === 'trial_30s' ||
            data.visitorApiKeyMode === 'open'
              ? data.visitorApiKeyMode
              : defaults.visitorApiKeyMode,
        },
        true
      );
    },
    (error) => {
      console.warn('[SiteSettings] Listener fallback to defaults:', error);
      onUpdate(defaults, false);
    }
  );
}

/**
 * Owner-only write to /siteSettings/public. Enforces schema bounds strictly matching firestore.rules.
 */
export async function savePublicSiteSettings(input: SiteSettingsData): Promise<SiteSettingsData> {
  const user = auth.currentUser;
  if (!isVerifiedOwner(user) || !user) {
    throw new Error('غير مصرح لك بحفظ إعدادات الموقع.');
  }

  const check = validateSiteSettingsBeforeSave(input);
  if (!check.valid) {
    throw new Error(check.error || 'البيانات المدخلة غير صالحة.');
  }

  const payload = {
    ...check.sanitized,
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  };

  try {
    await setDoc(doc(db, SITE_SETTINGS_COLLECTION, SITE_SETTINGS_DOC_ID), payload);
    return check.sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, SITE_SETTINGS_PATH);
  }
}

/**
 * Public visitor submission for Contact Us messages -> /contactMessages/{autoId}.
 */
export async function submitContactMessage(input: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const name = input.name.trim().slice(0, 120);
  const email = input.email.trim().slice(0, 160);
  const subject = (input.subject.trim() || 'استفسار عام').slice(0, 200);
  const message = input.message.trim().slice(0, 3000);

  if (!name || !email || !message) {
    throw new Error('يرجى تعبئة الاسم والبريد الإلكتروني ونص الرسالة.');
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }

  try {
    await addDoc(collection(db, CONTACT_MESSAGES_COLLECTION), {
      name,
      email,
      subject,
      message,
      status: 'unread',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, CONTACT_MESSAGES_COLLECTION);
  }
}

/**
 * Owner-only live subscription to visitor contact messages.
 */
export function subscribeContactMessages(
  onUpdate: (messages: ContactMessageRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!isVerifiedOwner(auth.currentUser)) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, CONTACT_MESSAGES_COLLECTION),
    orderBy('createdAt', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ContactMessageRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          email: String(data.email || ''),
          subject: String(data.subject || ''),
          message: String(data.message || ''),
          status: (data.status as ContactMessageStatus) || 'unread',
          createdAt: (data.createdAt as Timestamp) || null,
        };
      });
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, CONTACT_MESSAGES_COLLECTION);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function updateContactMessageStatus(
  messageId: string,
  status: ContactMessageStatus
): Promise<void> {
  if (!isVerifiedOwner(auth.currentUser)) {
    throw new Error('غير مصرح لك بتعديل حالة الرسائل.');
  }
  const path = `${CONTACT_MESSAGES_COLLECTION}/${messageId}`;
  try {
    await updateDoc(doc(db, CONTACT_MESSAGES_COLLECTION, messageId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContactMessage(messageId: string): Promise<void> {
  if (!isVerifiedOwner(auth.currentUser)) {
    throw new Error('غير مصرح لك بحذف الرسائل.');
  }
  const path = `${CONTACT_MESSAGES_COLLECTION}/${messageId}`;
  try {
    await deleteDoc(doc(db, CONTACT_MESSAGES_COLLECTION, messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
