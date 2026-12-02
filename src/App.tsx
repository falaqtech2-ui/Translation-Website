import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { SAMPLE_VIDEOS } from './data/sampleVideos';
import { 
  SubtitleStyleConfig, 
  DEFAULT_SUBTITLE_STYLE_CONFIG,
  WhisperConfig, 
  SubtitleSegment, 
  ArabicDialect,
  ARABIC_DIALECTS,
  WORLD_LANGUAGES,
  getLanguageInfo,
  GeminiSettingsConfig,
  DEFAULT_GEMINI_CONFIG,
  ApiKeyItem,
  ApiKeyRotationResult,
} from './types';
import { VideoPlayer } from './components/VideoPlayer';
import { UploadSetupSelection } from './components/VideoUploadSetupOverlay';
import { TranscriptList } from './components/TranscriptList';
import { AudioChunkVisualizer } from './components/AudioChunkVisualizer';
import { SubtitleCustomizer } from './components/SubtitleCustomizer';
import { DesktopCodeHub } from './components/DesktopCodeHub';
import { TranslationStatsSidebar } from './components/TranslationStatsSidebar';

import { DatabaseManagerModal } from './components/DatabaseManagerModal';
import { AudioDubbingGeneratorModal } from './components/AudioDubbingGeneratorModal';
import { ArabicDialectModal } from './components/ArabicDialectModal';
import { VisitorApiKeyModal, VisitorKeyModalReason } from './components/VisitorApiKeyModal';
import { VisitorAccountModal } from './components/VisitorAccountModal';
import {
  QuickStartGuideModal,
  QUICK_START_SEEN_STORAGE_KEY,
} from './components/QuickStartGuideModal';
import { SpeedTestModal } from './components/SpeedTestModal';
import { SpeedTestResult } from './utils/speedTest';
import {
  TopInfoSocialBar,
  InfoPageModal,
  SocialPlatformModal,
  InfoModalType,
  SocialPlatformId,
} from './components/InfoAndSocialModals';
import { AdSenseSlot } from './components/AdSenseSlot';
import { AdminDashboard } from './components/AdminDashboard';
import { CommentsSection } from './components/CommentsSection';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider, isVerifiedOwner } from './firebase';
import {
  deleteCloudProject,
  syncProjectsWithCloud,
  upsertCloudProject,
} from './services/userProjectsService';
import {
  getDefaultSiteSettings,
  SiteSettingsData,
  subscribePublicSiteSettings,
} from './services/siteSettingsService';
import { ensureAdSenseScriptLoaded } from './services/adsenseConfig';

import { transcribeVideoFile, prepareFullVideo, preAnalyzeVideoAudio, PreparationProgress, getAudioSliceForTimeRange } from './utils/audioProcessor';
import { cleanApiKey, isStandaloneBloggerMode, validateGeminiKeyClient } from './utils/clientGeminiEngine';
import { LiveTranslateSocketClient } from './utils/liveTranslateSocket';
import { arabicTTS } from './utils/ttsSpeaker';
import {
  saveProjectToStorage,
  findLatestProjectForVideo,
  exportProjectToFile,
  parseProjectFile,
  deleteProjectFromStorage,
  getProjectStorageKey,
  getAllSavedProjectsFromStorage,
  ProjectBackupState,
} from './utils/projectStorage';
import { burnInSubtitlesAndExport } from './utils/videoBurnInExporter';
import { exportSynchronizedArabicAudio, triggerBlobDownload } from './utils/audioExporter';
import { deduplicateSubtitleSegments } from './utils/subtitleStandards';
import { uiSounds } from './utils/soundEffects';
import {
  Film, Code, Settings, Sparkles, Download, Layers,
  CheckCircle, Play, Laptop, FileText, Globe, Mic, Music, Key, Cpu,
  ShieldCheck, Loader2, CheckCircle2, AlertCircle, RotateCcw, Save,
  FolderDown, FolderUp, AlertTriangle, X, Trash2, Video, Zap, Database, PlusCircle, ArrowLeftRight,
  Sun, Moon, MessageSquare, UserCheck, Cloud, Gauge
} from 'lucide-react';

// In-memory cache for sample video blobs to eliminate repeated network downloads
const sampleVideoBlobCache = new Map<string, Blob>();

export default function App() {
  // Navigation View
  const [activeTab, setActiveTab] = useState<'player' | 'desktop-code'>('player');

  // Top Bar Info & Social Modals
  const [activeInfoModal, setActiveInfoModal] = useState<InfoModalType>(null);
  const [activeSocialModal, setActiveSocialModal] = useState<SocialPlatformId | null>(null);

  // Comments Section Smooth-Scroll & Live Counter
  const commentsSectionRef = useRef<HTMLElement | null>(null);
  const [commentsCount, setCommentsCount] = useState<number>(0);
  const [commentsHighlight, setCommentsHighlight] = useState<boolean>(false);
  const COMMENT_INVITE_DISMISSED_KEY = 'translatar_comment_invite_dismissed_v1';
  const [showCommentInvite, setShowCommentInvite] = useState<boolean>(false);

  const handleDismissCommentInvite = useCallback(() => {
    setShowCommentInvite(false);
    try {
      localStorage.setItem(COMMENT_INVITE_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleScrollToComments = useCallback((focusComposer?: boolean | unknown) => {
    setActiveInfoModal(null);
    setActiveSocialModal(null);
    if (activeTab !== 'player') {
      setActiveTab('player');
    }
    requestAnimationFrame(() => {
      const target = commentsSectionRef.current || document.getElementById('comments-section');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setCommentsHighlight(true);
        window.setTimeout(() => setCommentsHighlight(false), 1600);
        if (focusComposer === true) {
          window.setTimeout(() => {
            const box = document.getElementById('comment-content-box') as HTMLTextAreaElement | null;
            if (box) {
              box.focus({ preventScroll: true });
            }
          }, 380);
        }
      }
    });
  }, [activeTab]);

  // Hidden Owner Route Detection (/admin or #/admin) — never linked in visitor UI
  const checkIsAdminRoute = () => {
    if (typeof window === 'undefined') return false;
    const path = window.location.pathname.replace(/\/+$/, '');
    const hash = window.location.hash.replace(/\/+$/, '');
    return path === '/admin' || hash === '#/admin';
  };
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(checkIsAdminRoute);

  const navigateToPath = useCallback((targetPath: '/' | '/admin') => {
    if (typeof window === 'undefined') return;
    if (isStandaloneBloggerMode()) {
      // Preserve Blogger's own Static Page URL (e.g. /p/studio.html) by routing via hash
      if (targetPath === '/admin') {
        window.location.hash = '#/admin';
      } else if (window.location.hash) {
        window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
      }
      setIsAdminRoute(targetPath === '/admin');
      return;
    }
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState({}, '', targetPath);
    }
    setIsAdminRoute(targetPath === '/admin');
  }, []);

  useEffect(() => {
    const syncRoute = () => setIsAdminRoute(checkIsAdminRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Passive Firebase auth check (visitors are never forced to sign in)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(auth.currentUser);
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => setFirebaseUser(u));
  }, []);
  const isOwner = isVerifiedOwner(firebaseUser);

  // Optional Account & Cross-Device Cloud Sync states
  const [isAccountModalOpen, setIsAccountModalOpen] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [cloudSyncedCount, setCloudSyncedCount] = useState<number>(0);
  const [accountAuthBusy, setAccountAuthBusy] = useState<boolean>(false);
  const [accountAuthError, setAccountAuthError] = useState<string | null>(null);
  const [cloudSyncFeedback, setCloudSyncFeedback] = useState<string | null>(null);

  // Public site settings synced live from Firestore (/siteSettings/public)
  const [siteSettings, setSiteSettings] = useState<SiteSettingsData>(() => getDefaultSiteSettings());
  useEffect(() => {
    return subscribePublicSiteSettings((nextSettings) => {
      setSiteSettings(nextSettings);
      if (nextSettings.adsEnabled && nextSettings.adsenseClientId) {
        ensureAdSenseScriptLoaded(nextSettings.adsenseClientId);
      }
    });
  }, []);

  const canSeeDesktopTab = isOwner || siteSettings.showDesktopTabToVisitors;
  const canSeeApiKeyControls = isOwner || siteSettings.showApiKeyControlsToVisitors;

  // Ensure visitors cannot stay on desktop-code tab when hidden by owner
  useEffect(() => {
    if (!canSeeDesktopTab && activeTab === 'desktop-code') {
      setActiveTab('player');
    }
  }, [canSeeDesktopTab, activeTab]);

  // Dual Theme (Light / Dark) with persistence in localStorage
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('translatar_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore storage errors
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('translatar_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Dynamically resolve canonical & OpenGraph URL to the active deployed domain (never overwrite Blogger's native SEO tags)
  useEffect(() => {
    if (isStandaloneBloggerMode()) return;
    try {
      const resolvedUrl = `${window.location.origin}${window.location.pathname}`;
      let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = resolvedUrl;

      let ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
      if (!ogUrl) {
        ogUrl = document.createElement('meta');
        ogUrl.setAttribute('property', 'og:url');
        document.head.appendChild(ogUrl);
      }
      ogUrl.content = resolvedUrl;
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
    uiSounds.playAction();
  };

  // Video State
  const [selectedVideoId, setSelectedVideoId] = useState<string>(SAMPLE_VIDEOS[0].id);
  const [customVideo, setCustomVideo] = useState<{ url: string; name: string; file?: File; segments?: SubtitleSegment[]; duration?: number } | null>(null);
  const [isReadyForNewVideo, setIsReadyForNewVideo] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; play: boolean; nonce: number } | null>(null);

  // First-Visit Quick Start Guide Modal (auto-opens once on first visit to the studio)
  const [isQuickStartOpen, setIsQuickStartOpen] = useState<boolean>(() => {
    try {
      if (window.location.pathname.startsWith('/admin')) return false;
      return localStorage.getItem(QUICK_START_SEEN_STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });

  // Internet Speed Test Modal & Latest Session Measurement
  const [isSpeedTestOpen, setIsSpeedTestOpen] = useState<boolean>(false);
  const [lastSpeedTestResult, setLastSpeedTestResult] = useState<SpeedTestResult | null>(null);

  // Full-Screen Pre-Translation Setup Overlay (shown inside VideoPlayer right after uploading a video)
  const [showUploadSetupOverlay, setShowUploadSetupOverlay] = useState<boolean>(false);

  const handleDismissQuickStart = useCallback((dontShowAgain: boolean) => {
    setIsQuickStartOpen(false);
    if (dontShowAgain) {
      try {
        localStorage.setItem(QUICK_START_SEEN_STORAGE_KEY, '1');
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  // Full Video Preparation & Translation states (ترجمة وتجهيز الفيديو كاملاً قبل المشاهدة)
  const [isPreparingFullVideo, setIsPreparingFullVideo] = useState<boolean>(false);
  const [prepProgress, setPrepProgress] = useState<number>(0);
  const [prepStageName, setPrepStageName] = useState<string>('');
  const [prepDetail, setPrepDetail] = useState<string>('');
  const [isFullyPrepared, setIsFullyPrepared] = useState<boolean>(false);
  const [showTranslationCompleteOverlay, setShowTranslationCompleteOverlay] = useState<boolean>(false);

  // Real AI Transcription states
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [transcriptionStatus, setTranscriptionStatus] = useState<string>('');
  const [quotaNotice, setQuotaNotice] = useState<string | null>(null);

  // Transcription Mode (Full vs Segment vs Live)
  const [transcriptionMode, setTranscriptionMode] = useState<'full' | 'segment' | 'live'>('full');
  const [selectedRange, setSelectedRange] = useState<{ start: number; end: number }>({ start: 0, end: 10 });

  // Subtitle & Whisper Configuration
  const [styleConfig, setStyleConfig] = useState<SubtitleStyleConfig>(() => {
    try {
      const saved = localStorage.getItem('translatar_style_config');
      if (saved) {
        return {
          ...DEFAULT_SUBTITLE_STYLE_CONFIG,
          ...JSON.parse(saved),
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SUBTITLE_STYLE_CONFIG;
  });

  const handleUpdateStyleConfig = (newConfig: SubtitleStyleConfig) => {
    setStyleConfig(newConfig);
    try {
      localStorage.setItem('translatar_style_config', JSON.stringify(newConfig));
    } catch {
      // ignore
    }
  };

  const [whisperConfig, setWhisperConfig] = useState<WhisperConfig>(() => {
    const defaults: WhisperConfig = {
      modelSize: 'base',
      device: 'cpu',
      chunkDuration: 4.0,
      chunkOverlap: 0.5,
      beamSize: 3,
      vadFilter: true,
      sourceLanguage: 'auto',
      customSourceLanguage: '',
      targetLanguage: 'ar',
      customTargetLanguage: '',
      targetDialect: 'msa',
    };
    try {
      const saved = localStorage.getItem('translatar_whisper_config');
      const migratedToMsa = localStorage.getItem('translatar_default_dialect_msa_v2') === '1';
      if (saved) {
        const parsed = JSON.parse(saved);
        const resolvedDialect: ArabicDialect = !migratedToMsa
          ? 'msa'
          : (parsed.targetDialect || 'msa');
        const nextConfig: WhisperConfig = {
          ...defaults,
          ...parsed,
          targetLanguage: parsed.targetLanguage || 'ar',
          sourceLanguage: parsed.sourceLanguage || 'auto',
          targetDialect: resolvedDialect,
        };
        if (!migratedToMsa) {
          localStorage.setItem('translatar_whisper_config', JSON.stringify(nextConfig));
          localStorage.setItem('translatar_default_dialect_msa_v2', '1');
        }
        return nextConfig;
      }
      if (!migratedToMsa) {
        localStorage.setItem('translatar_default_dialect_msa_v2', '1');
      }
    } catch {
      // ignore
    }
    return defaults;
  });

  const latestWhisperConfigRef = useRef<WhisperConfig>(whisperConfig);
  useEffect(() => {
    latestWhisperConfigRef.current = whisperConfig;
  }, [whisperConfig]);

  const handleUpdateWhisperConfig = (newConfig: WhisperConfig) => {
    latestWhisperConfigRef.current = newConfig;
    setWhisperConfig(newConfig);
    try {
      localStorage.setItem('translatar_whisper_config', JSON.stringify(newConfig));
    } catch {
      // ignore
    }
  };



  const normalizeSavedApiKey = (raw: string): string => cleanApiKey(raw).replace(/['"`\s]/g, '');

  const deduplicateGeminiConfig = (config: GeminiSettingsConfig): GeminiSettingsConfig => {
    const rawKeys = Array.isArray(config.customKeys) ? config.customKeys : [];
    const seen = new Map<string, string>();
    const dedupedKeys: ApiKeyItem[] = [];
    let resolvedActiveId = config.activeKeyId;

    for (const item of rawKeys) {
      const normalized = normalizeSavedApiKey(item?.key || '');
      if (!normalized) continue;
      const existingId = seen.get(normalized);
      if (existingId) {
        if (resolvedActiveId === item.id) {
          resolvedActiveId = existingId;
        }
        continue;
      }
      seen.set(normalized, item.id);
      dedupedKeys.push({ ...item, key: normalized });
    }

    return {
      ...config,
      customKeys: dedupedKeys,
      activeKeyId: resolvedActiveId,
    };
  };

  // Gemini AI Keys & Models Configuration (with localStorage persistence)
  const [geminiConfig, setGeminiConfig] = useState<GeminiSettingsConfig>(() => {
    try {
      const saved = localStorage.getItem('translatar_gemini_config');
      if (saved) return deduplicateGeminiConfig(JSON.parse(saved));
    } catch {
      // ignore
    }
    return DEFAULT_GEMINI_CONFIG;
  });

  const handleUpdateGeminiConfig = (newConfig: GeminiSettingsConfig) => {
    const sanitizedConfig = deduplicateGeminiConfig(newConfig);
    setGeminiConfig(sanitizedConfig);
    try {
      localStorage.setItem('translatar_gemini_config', JSON.stringify(sanitizedConfig));
    } catch {
      // ignore
    }
  };

  // Active custom key string
  const activeCustomApiKey = useMemo(() => {
    if (geminiConfig.activeKeyId === 'default') return undefined;
    const keys = geminiConfig.customKeys || [];
    const found = keys.find(k => k.id === geminiConfig.activeKeyId);
    return found?.key;
  }, [geminiConfig]);

  const activeCustomKeyName = useMemo(() => {
    if (geminiConfig.activeKeyId === 'default') return undefined;
    const keys = geminiConfig.customKeys || [];
    const found = keys.find(k => k.id === geminiConfig.activeKeyId);
    return found?.name || 'مفتاحي الشخصي';
  }, [geminiConfig]);

  const maskedCustomKey = useMemo(() => {
    if (!activeCustomApiKey || activeCustomApiKey.length < 8) return '';
    return `${activeCustomApiKey.slice(0, 6)}••••${activeCustomApiKey.slice(-4)}`;
  }, [activeCustomApiKey]);

  const hasVisitorPersonalKey = useMemo(() => {
    const hasGemini = Boolean(activeCustomApiKey && activeCustomApiKey.trim().length >= 15);
    const hasGroq = Boolean(geminiConfig.groqKey && geminiConfig.groqKey.trim().length >= 10);
    const hasDeepseek = Boolean(geminiConfig.deepseekKey && geminiConfig.deepseekKey.trim().length >= 10);
    return hasGemini || hasGroq || hasDeepseek;
  }, [activeCustomApiKey, geminiConfig.groqKey, geminiConfig.deepseekKey]);

  // Keep synchronous refs so queued callbacks run with freshly activated keys immediately
  const latestActiveCustomApiKeyRef = useRef<string | undefined>(activeCustomApiKey);
  const latestGeminiConfigRef = useRef<GeminiSettingsConfig>(geminiConfig);
  useEffect(() => {
    latestActiveCustomApiKeyRef.current = activeCustomApiKey;
    latestGeminiConfigRef.current = geminiConfig;
  }, [activeCustomApiKey, geminiConfig]);

  // 30-second welcome free trial tracker (browser-local, capped cleanly)
  const FREE_TRIALS_STORAGE_KEY = 'translatar_free_trials_v1';
  const MAX_FREE_TRIAL_VIDEOS = 2;

  const getConsumedTrialKeys = (): string[] => {
    try {
      const raw = localStorage.getItem(FREE_TRIALS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };

  const hasFreeTrialRemainingFor = (videoKey: string): boolean => {
    const consumed = getConsumedTrialKeys();
    if (consumed.includes(videoKey)) return false;
    return consumed.length < MAX_FREE_TRIAL_VIDEOS;
  };

  const markFreeTrialConsumed = (videoKey: string) => {
    try {
      const consumed = getConsumedTrialKeys();
      if (!consumed.includes(videoKey)) {
        const next = [...consumed, videoKey].slice(-10);
        localStorage.setItem(FREE_TRIALS_STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }
  };

  // Visitor Guided API Key Wizard State + Pending Translation Callback
  const [visitorKeyModalState, setVisitorKeyModalState] = useState<{
    isOpen: boolean;
    reason: VisitorKeyModalReason;
    videoTitle?: string;
    resumeFromLabel?: string;
    actionLabel?: string;
  }>({
    isOpen: false,
    reason: 'upload',
  });
  const pendingVisitorKeyActionRef = useRef<(() => void) | null>(null);

  const handleActivateVisitorKey = (cleanedKey: string, label?: string) => {
    const normalizedKey = normalizeSavedApiKey(cleanedKey);
    if (!normalizedKey) return;

    const existingKeys = latestGeminiConfigRef.current.customKeys || [];
    const duplicate = existingKeys.find((k) => normalizeSavedApiKey(k.key) === normalizedKey);
    if (duplicate) {
      return;
    }

    const targetId = `key-${Date.now()}`;
    const updatedKeys = [
      ...existingKeys,
      {
        id: targetId,
        name: label || `مفتاحي الشخصي ${existingKeys.length + 1}`,
        key: normalizedKey,
        createdAt: Date.now(),
      },
    ];

    const nextConfig: GeminiSettingsConfig = {
      ...latestGeminiConfigRef.current,
      activeKeyId: targetId,
      preferredProvider: 'gemini',
      customKeys: updatedKeys,
    };

    latestActiveCustomApiKeyRef.current = normalizedKey;
    latestGeminiConfigRef.current = nextConfig;
    handleUpdateGeminiConfig(nextConfig);
    setQuotaNotice(null);
    setVisitorKeyModalState((prev) => ({ ...prev, isOpen: false }));
    uiSounds.playSuccess();

    const pending = pendingVisitorKeyActionRef.current;
    pendingVisitorKeyActionRef.current = null;
    if (pending) {
      window.setTimeout(() => {
        pending();
      }, 40);
    }
  };

  const handleSelectVisitorSavedKey = (keyId: string) => {
    const existingKeys = latestGeminiConfigRef.current.customKeys || [];
    const found = existingKeys.find((k) => k.id === keyId);
    if (!found) return;

    const nextConfig: GeminiSettingsConfig = {
      ...latestGeminiConfigRef.current,
      activeKeyId: found.id,
      preferredProvider: 'gemini',
    };
    latestActiveCustomApiKeyRef.current = found.key;
    latestGeminiConfigRef.current = nextConfig;
    handleUpdateGeminiConfig(nextConfig);
    setQuotaNotice(null);
    uiSounds.playSuccess();

    const pending = pendingVisitorKeyActionRef.current;
    if (pending) {
      pendingVisitorKeyActionRef.current = null;
      setVisitorKeyModalState((prev) => ({ ...prev, isOpen: false }));
      window.setTimeout(() => {
        pending();
      }, 40);
    }
  };

  const handleDeleteVisitorSavedKey = (keyId: string) => {
    const existingKeys = latestGeminiConfigRef.current.customKeys || [];
    const remainingKeys = existingKeys.filter((k) => k.id !== keyId);
    const wasActive = latestGeminiConfigRef.current.activeKeyId === keyId;
    const nextActiveItem = wasActive ? remainingKeys[0] : existingKeys.find((k) => k.id === latestGeminiConfigRef.current.activeKeyId);
    const nextActiveId = nextActiveItem ? nextActiveItem.id : 'default';

    const nextConfig: GeminiSettingsConfig = {
      ...latestGeminiConfigRef.current,
      activeKeyId: nextActiveId,
      customKeys: remainingKeys,
    };

    latestActiveCustomApiKeyRef.current = nextActiveItem?.key;
    latestGeminiConfigRef.current = nextConfig;
    handleUpdateGeminiConfig(nextConfig);
    uiSounds.playAction();
  };

  const handleClearVisitorKeys = () => {
    const nextConfig: GeminiSettingsConfig = {
      ...latestGeminiConfigRef.current,
      activeKeyId: 'default',
      customKeys: [],
      groqKey: '',
      deepseekKey: '',
    };
    latestActiveCustomApiKeyRef.current = undefined;
    latestGeminiConfigRef.current = nextConfig;
    handleUpdateGeminiConfig(nextConfig);
    setVisitorKeyModalState((prev) => ({ ...prev, isOpen: false }));
    setQuickTestStatus({
      testing: false,
      success: true,
      message: 'تم مسح مفتاح API الشخصي من هذا المتصفح بنجاح.',
    });
    window.setTimeout(() => setQuickTestStatus(null), 5000);
    setTranscriptionStatus('تم مسح مفتاحك الشخصي من هذا الجهاز.');
    uiSounds.playAction();
  };

  /**
   * Automatically advances sequentially across user-saved Gemini API keys on quota (429):
   * Key 1 -> Key 2 -> Key 3 -> ... -> Last saved key.
   * Concurrency-safe for parallel chunk requests: if another chunk already rotated off `failedKey`,
   * returns the newly active key instead of double-advancing.
   */
  const rotateToNextSavedGeminiKey = useCallback(
    (failedKey: string, exhaustedKeys?: Set<string>): ApiKeyRotationResult | null => {
      const cleanedFailed = (failedKey || '').trim();
      const keys = (latestGeminiConfigRef.current.customKeys || []).filter(
        (k) => Boolean(k.key && k.key.trim())
      );
      if (keys.length === 0) return null;

      if (cleanedFailed && exhaustedKeys) {
        exhaustedKeys.add(cleanedFailed);
      }

      // Concurrency guard: another parallel chunk may have already rotated to the next key
      const currentActiveKey = (latestActiveCustomApiKeyRef.current || '').trim();
      if (
        currentActiveKey &&
        currentActiveKey !== cleanedFailed &&
        (!exhaustedKeys || !exhaustedKeys.has(currentActiveKey))
      ) {
        const alreadyActiveIdx = keys.findIndex((k) => k.key.trim() === currentActiveKey);
        if (alreadyActiveIdx !== -1) {
          const activeItem = keys[alreadyActiveIdx];
          return {
            apiKey: activeItem.key.trim(),
            keyId: activeItem.id,
            keyName: activeItem.name || `مفتاح ${alreadyActiveIdx + 1}`,
            index: alreadyActiveIdx + 1,
            total: keys.length,
          };
        }
      }

      let failedIdx = cleanedFailed
        ? keys.findIndex((k) => k.key.trim() === cleanedFailed)
        : -1;
      if (failedIdx === -1) {
        failedIdx = keys.findIndex((k) => k.id === latestGeminiConfigRef.current.activeKeyId);
      }

      // Strictly advance forward sequentially: failedIdx + 1 -> ... -> last saved key
      for (let nextIdx = failedIdx + 1; nextIdx < keys.length; nextIdx++) {
        const candidate = keys[nextIdx];
        const candidateKey = candidate.key.trim();
        if (!candidateKey || candidateKey === cleanedFailed) continue;
        if (exhaustedKeys && exhaustedKeys.has(candidateKey)) continue;

        const nextConfig: GeminiSettingsConfig = {
          ...latestGeminiConfigRef.current,
          activeKeyId: candidate.id,
          preferredProvider: 'gemini',
        };
        latestActiveCustomApiKeyRef.current = candidateKey;
        latestGeminiConfigRef.current = nextConfig;
        handleUpdateGeminiConfig(nextConfig);
        setQuotaNotice(null);

        const nextName = candidate.name || `مفتاح ${nextIdx + 1}`;
        setTranscriptionStatus(
          `انتهت حصة المفتاح السابق — تم الانتقال تلقائياً إلى المفتاح «${nextName}» (${nextIdx + 1}/${keys.length}) ومتابعة العمل.`
        );

        return {
          apiKey: candidateKey,
          keyId: candidate.id,
          keyName: nextName,
          index: nextIdx + 1,
          total: keys.length,
        };
      }

      return null;
    },
    []
  );

  // Active transcription model (auto-maps legacy aliases to active Gemini 4 Hydrogen)
  const activeTranscriptionModel = useMemo(() => {
    const rawModel = geminiConfig.transcriptionModel === 'custom'
      ? (geminiConfig.customTranscriptionModel || 'models/gemini-4-hydrogen')
      : (geminiConfig.transcriptionModel || 'models/gemini-4-hydrogen');
    if (rawModel === 'models/gemini-flash-latest' || rawModel === 'gemini-flash-latest' || rawModel === 'models/gemini-3.8-flash' || rawModel === 'gemini-3.8-flash') {
      return 'models/gemini-4-hydrogen';
    }
    return rawModel;
  }, [geminiConfig]);

  // Arabic Dialect Selection Popup Modal state (shown whenever target language is Arabic)
  const [isArabicDialectModalOpen, setIsArabicDialectModalOpen] = useState(false);
  const [pendingArabicTranslation, setPendingArabicTranslation] = useState<{
    label: string;
    onConfirm: (chosenDialect: ArabicDialect) => void;
  } | null>(null);

  // Handle Target Dialect changes across Whisper transcription
  const handleDialectChange = (newDialect: ArabicDialect) => {
    handleUpdateWhisperConfig({ ...whisperConfig, targetDialect: newDialect });
    arabicTTS.stop();
    arabicTTS.clearCache();
  };

  // Handle Target Language changes across translation & dubbing (default: Arabic 'ar')
  const handleTargetLanguageChange = (newLangCode: string) => {
    const resolvedCode = newLangCode || 'ar';
    handleUpdateWhisperConfig({
      ...whisperConfig,
      targetLanguage: resolvedCode,
      targetDialect: whisperConfig.targetDialect || 'msa',
    });
    arabicTTS.stop();
    arabicTTS.clearCache();
    // Show the Arabic Dialect Selection Popup whenever target language is set to Arabic
    if (resolvedCode === 'ar') {
      setPendingArabicTranslation(null);
      setIsArabicDialectModalOpen(true);
    }
  };

  // Gate translation launch with the Arabic Dialect Popup Modal whenever target language is Arabic
  const runWithArabicDialectCheck = (
    actionLabel: string,
    execute: (chosenDialect: ArabicDialect) => void
  ) => {
    const targetLang = (whisperConfig.targetLanguage || 'ar').trim().toLowerCase();
    if (targetLang === 'ar') {
      setPendingArabicTranslation({
        label: actionLabel,
        onConfirm: execute,
      });
      setIsArabicDialectModalOpen(true);
      return;
    }
    execute(whisperConfig.targetDialect || 'msa');
  };

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'style' | 'dialect' | 'gemini'>('style');

  // Translated segments map for sample clips (isolated from static definitions)
  const [sampleSegmentsMap, setSampleSegmentsMap] = useState<Record<string, SubtitleSegment[]>>({});

  // Auto-Save in IndexedDB & Disaster Recovery states
  const [lastAutoSavedTime, setLastAutoSavedTime] = useState<number | null>(null);
  const [recoveredProject, setRecoveredProject] = useState<ProjectBackupState | null>(null);
  const [showRecoveryBanner, setShowRecoveryBanner] = useState<boolean>(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<boolean>(false);
  const [mismatchDraftProject, setMismatchDraftProject] = useState<ProjectBackupState | null>(null);

  // Database Manager Modal state
  const [isDatabaseModalOpen, setIsDatabaseModalOpen] = useState<boolean>(false);
  const [savedProjectsCount, setSavedProjectsCount] = useState<number>(0);

  // Audio Dubbing Generator Modal state
  const [isAudioDubbingModalOpen, setIsAudioDubbingModalOpen] = useState<boolean>(false);

  // Synced Dubbed Audio track state for live video playback & direct WAV download
  const [dubbedAudioUrl, setDubbedAudioUrl] = useState<string | null>(null);
  const [isDubbedAudioActive, setIsDubbedAudioActive] = useState<boolean>(true);
  const [isGeneratingDubbingAudio, setIsGeneratingDubbingAudio] = useState<boolean>(false);
  const [dubbingProgress, setDubbingProgress] = useState<number>(0);
  const [dubbingStageDetail, setDubbingStageDetail] = useState<string>('');

  // Clear dubbed audio track on video switch
  useEffect(() => {
    setDubbedAudioUrl(null);
  }, [selectedVideoId, customVideo?.url, isReadyForNewVideo]);

  const refreshSavedProjectsCount = async () => {
    try {
      const all = await getAllSavedProjectsFromStorage();
      setSavedProjectsCount(all.length);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshSavedProjectsCount();
  }, [lastAutoSavedTime, isDatabaseModalOpen]);

  // Automatic & manual cross-device sync for users who optionally signed in with Google
  const runCloudSync = useCallback(async (uid: string, showMessage = false) => {
    setIsSyncingCloud(true);
    try {
      const result = await syncProjectsWithCloud(uid);
      setCloudSyncedCount(result.cloudTotal);
      await refreshSavedProjectsCount();
      if (showMessage) {
        if (result.uploadedCount > 0 || result.downloadedCount > 0) {
          setCloudSyncFeedback(
            `تمت المزامنة بنجاح (رُفع ${result.uploadedCount} مشروع، واستُورد ${result.downloadedCount} مشروع من السحابة).`
          );
        } else {
          setCloudSyncFeedback('جميع مشاريعك محدثة ومتزامنة بالفعل مع حسابك.');
        }
        window.setTimeout(() => setCloudSyncFeedback(null), 5000);
      }
    } catch (err) {
      console.warn('[CloudSync] Sync skipped:', err);
    } finally {
      setIsSyncingCloud(false);
    }
  }, []);

  useEffect(() => {
    if (firebaseUser?.uid && firebaseUser.emailVerified) {
      void runCloudSync(firebaseUser.uid, false);
    } else {
      setCloudSyncedCount(0);
    }
  }, [firebaseUser?.uid, firebaseUser?.emailVerified, runCloudSync]);

  const handleVisitorGoogleSignIn = async () => {
    setAccountAuthBusy(true);
    setAccountAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      uiSounds.playComplete();
      if (cred.user?.uid && cred.user.emailVerified) {
        await runCloudSync(cred.user.uid, true);
      }
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setAccountAuthError('تعذر إتمام تسجيل الدخول عبر Google حالياً، يمكنك متابعة العمل كزائر بكل حرية.');
      }
    } finally {
      setAccountAuthBusy(false);
    }
  };

  const handleVisitorGoogleSignOut = async () => {
    setAccountAuthBusy(true);
    setAccountAuthError(null);
    try {
      await signOut(auth);
      setCloudSyncedCount(0);
      setCloudSyncFeedback(null);
      uiSounds.playAction();
    } finally {
      setAccountAuthBusy(false);
    }
  };

  // Hardcoded Video Export (Burn-in subtitles) states
  const [isExportingBurnIn, setIsExportingBurnIn] = useState<boolean>(false);
  const [burnInProgress, setBurnInProgress] = useState<number>(0);
  const [burnInStage, setBurnInStage] = useState<string>('');
  const [burnInDownloadUrl, setBurnInDownloadUrl] = useState<string | null>(null);
  const [burnInFileName, setBurnInFileName] = useState<string>('');
  const burnInAbortControllerRef = useRef<AbortController | null>(null);

  // Ref to cancel ongoing preparations (ترجمة) to prevent overlap/accumulation when switching videos or re-translating
  const prepControllerRef = useRef<AbortController | null>(null);
  // Monotonic session counter & key to strictly isolate every video upload/reset from stale async callbacks
  const videoSessionIdRef = useRef<number>(0);
  const [videoSessionKey, setVideoSessionKey] = useState<number>(0);

  // One-time cleanup of any legacy persisted subtitles to prevent cross-video accumulation
  // and migration of legacy Gemini model names
  useEffect(() => {
    try {
      // 1. Subtitle Cleanup
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('translatar_data_')) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));

      // 2. Local Storage sanity check
      const saved = localStorage.getItem('translatar_gemini_config');
      if (saved) {
        const config = JSON.parse(saved);
        // Ensure keys exist even if legacy config
        if (!config.transcriptionModel) config.transcriptionModel = DEFAULT_GEMINI_CONFIG.transcriptionModel;
        if (!config.ttsModel) config.ttsModel = DEFAULT_GEMINI_CONFIG.ttsModel;
        setGeminiConfig(config);
      }
    } catch {
      // Ignore
    }
  }, []);

  // Quick test state for active custom key from banner
  const [quickTestStatus, setQuickTestStatus] = useState<{
    testing: boolean;
    message?: string;
    success?: boolean;
    isQuotaLimited?: boolean;
  } | null>(null);

  const handleQuickTestActiveKey = async () => {
    if (!activeCustomApiKey) return;
    setQuickTestStatus({ testing: true });
    try {
      let data: any;
      if (isStandaloneBloggerMode()) {
        data = await validateGeminiKeyClient(activeCustomApiKey);
      } else {
        const res = await fetch('/api/validate-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey: activeCustomApiKey }),
        });
        data = await res.json();
      }
      setQuickTestStatus({
        testing: false,
        success: data.success,
        isQuotaLimited: data.isQuotaLimited,
        message: data.message,
      });
      setTimeout(() => setQuickTestStatus(null), 7000);
    } catch {
      setQuickTestStatus({
        testing: false,
        success: false,
        message: 'تعذر الاتصال بالخادم لفحص المفتاح.',
      });
      setTimeout(() => setQuickTestStatus(null), 5000);
    }
  };

  // Active Video details
  const currentVideo = useMemo(() => {
    if (customVideo) {
      return {
        id: 'custom',
        title: customVideo.name,
        description: 'الفيديو المرفوع من جهازك',
        url: customVideo.url,
        duration: customVideo.duration || 14400, // Default to 4 hours if detection is slow to allow dragging
        segments: customVideo.segments || [],
      };
    }
    if (isReadyForNewVideo) {
      return {
        id: 'new-video-ready',
        title: 'ارفع فيديو من جهازك للترجمة',
        description: 'اضغط على أيقونة الرفع في وسط شاشة العرض لاختيار فيديو من جهازك وبدء الترجمة',
        url: '',
        duration: 0,
        segments: [],
      };
    }
    const sample = SAMPLE_VIDEOS.find((v) => v.id === selectedVideoId) || SAMPLE_VIDEOS[0];
    return {
      ...sample,
      segments: sampleSegmentsMap[sample.id] || sample.segments || [],
    };
  }, [selectedVideoId, customVideo, sampleSegmentsMap, isReadyForNewVideo]);

  // Live Translate WebSocket state and client connection
  const [liveStatusMessage, setLiveStatusMessage] = useState<string>('');
  const liveSocketRef = useRef<LiveTranslateSocketClient | null>(null);
  const sentLiveChunksRef = useRef<Set<string>>(new Set());
  const inFlightLiveChunksRef = useRef<Set<string>>(new Set());
  const isPumpingLookaheadRef = useRef<boolean>(false);
  const [liveBufferAheadSec, setLiveBufferAheadSec] = useState<number>(0);

  // Reset sent live chunks tracking on video or mode change
  useEffect(() => {
    sentLiveChunksRef.current.clear();
    inFlightLiveChunksRef.current.clear();
    setLiveBufferAheadSec(0);
  }, [selectedVideoId, customVideo?.url, transcriptionMode, isReadyForNewVideo]);

/**
 * Merges new segments into existing segments while removing any shortened/summarized duplicates.
 * ALWAYS prefers the full, complete translation over any shortened or partial translation for the same timestamp.
 */
function mergeSegmentsPreferringLongest(
  existingSegments: SubtitleSegment[],
  newSegments: SubtitleSegment[]
): SubtitleSegment[] {
  if (!newSegments || newSegments.length === 0) return deduplicateSubtitleSegments(existingSegments || []);
  if (!existingSegments || existingSegments.length === 0) return deduplicateSubtitleSegments(newSegments);

  return deduplicateSubtitleSegments([...existingSegments, ...newSegments]);
}

  // Lookahead Pre-buffering Pipeline for Real-time Vocal Articulation Synchronization
  const pumpLookaheadPipeline = useCallback(async () => {
    if (
      transcriptionMode !== 'live' ||
      !liveSocketRef.current ||
      !liveSocketRef.current.isConnected() ||
      isPumpingLookaheadRef.current
    ) {
      return;
    }

    isPumpingLookaheadRef.current = true;

    try {
      const CHUNK_DURATION = 3.6;
      const CHUNK_STEP = 3.0; // 0.6s overlap preserves words crossing chunk boundaries
      const LOOKAHEAD_HORIZON = 15.0; // Maintain lookahead buffer up to 15s ahead of video playhead
      const MAX_CONCURRENT = 3; // High-speed parallel inference for smoother VPN playback

      const maxDur = currentVideo.duration || 14400;
      const startIndex = Math.max(0, Math.floor(currentTime / CHUNK_STEP));
      const endIndex = Math.min(
        Math.floor(maxDur / CHUNK_STEP),
        Math.floor((currentTime + LOOKAHEAD_HORIZON) / CHUNK_STEP)
      );

      const vidKey = customVideo ? 'custom' : selectedVideoId;
      const sessionAtDispatch = videoSessionIdRef.current;

      // Compute how many seconds ahead are currently buffered
      let furthestBufferedTime = currentTime;
      for (let idx = startIndex; idx <= endIndex; idx++) {
        const cId = `live-${vidKey}-s${sessionAtDispatch}-${idx}`;
        if (sentLiveChunksRef.current.has(cId)) {
          furthestBufferedTime = Math.max(furthestBufferedTime, (idx + 1) * CHUNK_STEP);
        }
      }
      setLiveBufferAheadSec(Math.max(0, Number((furthestBufferedTime - currentTime).toFixed(1))));

      // Find chunks within the lookahead window that need sending
      const pendingIndices: number[] = [];
      for (let idx = startIndex; idx <= endIndex; idx++) {
        const cId = `live-${vidKey}-s${sessionAtDispatch}-${idx}`;
        if (!sentLiveChunksRef.current.has(cId) && !inFlightLiveChunksRef.current.has(cId)) {
          pendingIndices.push(idx);
        }
      }

      if (pendingIndices.length === 0) {
        return;
      }

      const availableSlots = Math.max(0, MAX_CONCURRENT - inFlightLiveChunksRef.current.size);
      if (availableSlots <= 0) {
        return;
      }

      const indicesToDispatch = pendingIndices.slice(0, availableSlots);

      let targetBlob: Blob | null = customVideo?.file || null;
      if (!targetBlob) {
        if (sampleVideoBlobCache.has(currentVideo.url)) {
          targetBlob = sampleVideoBlobCache.get(currentVideo.url)!;
        } else {
          const res = await fetch(currentVideo.url);
          targetBlob = await res.blob();
          sampleVideoBlobCache.set(currentVideo.url, targetBlob);
        }
      }

      if (!targetBlob) return;

      for (const idx of indicesToDispatch) {
        const chunkStart = Number((idx * CHUNK_STEP).toFixed(2));
        const chunkEnd = Number(Math.min(maxDur, chunkStart + CHUNK_DURATION).toFixed(2));
        const chunkId = `live-${vidKey}-s${sessionAtDispatch}-${idx}`;

        sentLiveChunksRef.current.add(chunkId);
        inFlightLiveChunksRef.current.add(chunkId);

        getAudioSliceForTimeRange(targetBlob, chunkStart, chunkEnd)
          .then(({ wavBase64, compactBytes, hasSpeech }) => {
            if (videoSessionIdRef.current !== sessionAtDispatch) {
              inFlightLiveChunksRef.current.delete(chunkId);
              return;
            }
            if (!hasSpeech) {
              // Silent or instrumental-only slice: skip sending cleanly
              inFlightLiveChunksRef.current.delete(chunkId);
              return;
            }
            if (wavBase64 && liveSocketRef.current && liveSocketRef.current.isConnected()) {
              liveSocketRef.current.sendAudioChunk(chunkId, wavBase64, chunkStart, chunkEnd, compactBytes);
            } else {
              inFlightLiveChunksRef.current.delete(chunkId);
            }
          })
          .catch((err) => {
            console.warn('[Lookahead] Extraction error for chunk', chunkId, err);
            inFlightLiveChunksRef.current.delete(chunkId);
          });
      }
    } catch (pipelineErr) {
      console.warn('[LookaheadPipeline] notice:', pipelineErr);
    } finally {
      isPumpingLookaheadRef.current = false;
    }
  }, [
    transcriptionMode,
    currentTime,
    currentVideo.duration,
    currentVideo.url,
    customVideo,
    selectedVideoId,
  ]);

  const pumpLookaheadPipelineRef = useRef(pumpLookaheadPipeline);
  useEffect(() => {
    pumpLookaheadPipelineRef.current = pumpLookaheadPipeline;
  }, [pumpLookaheadPipeline]);

  const isCustomVideoRef = useRef(Boolean(customVideo));
  useEffect(() => {
    isCustomVideoRef.current = Boolean(customVideo);
  }, [customVideo]);

  // Connect WebSocket when live mode is active and a video is loaded
  useEffect(() => {
    if (transcriptionMode === 'live' && currentVideo.url) {
      const socketSessionId = videoSessionIdRef.current;
      const liveExhaustedKeys = new Set<string>();
      const socket = new LiveTranslateSocketClient(
        {
          sourceLanguage: whisperConfig.sourceLanguage || 'auto',
          customSourceLanguage: whisperConfig.customSourceLanguage,
          targetLanguage: whisperConfig.targetLanguage || 'ar',
          customTargetLanguage: whisperConfig.customTargetLanguage,
          targetDialect: whisperConfig.targetDialect,
          apiKey: latestActiveCustomApiKeyRef.current || activeCustomApiKey,
          getActiveApiKey: () => latestActiveCustomApiKeyRef.current ?? activeCustomApiKey,
          onApiKeyQuotaExhausted: (failedKey) => rotateToNextSavedGeminiKey(failedKey, liveExhaustedKeys),
          deepseekKey: latestGeminiConfigRef.current.deepseekKey,
          groqKey: latestGeminiConfigRef.current.groqKey,
          preferredProvider: latestGeminiConfigRef.current.preferredProvider,
          model: activeTranscriptionModel,
          uncensoredMode: latestGeminiConfigRef.current.uncensoredMode !== false,
          enforceGlobalStandardsInAI: latestGeminiConfigRef.current.enforceGlobalStandardsInAI !== false,
        },
        (newSegments, _range) => {
          if (videoSessionIdRef.current !== socketSessionId) return;
          if (!newSegments || newSegments.length === 0) return;
          const isCustom = isCustomVideoRef.current;
          const vidKey = isCustom ? 'custom' : selectedVideoId;

          const liveNonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const normalizedLiveSegments = newSegments.map((seg, idx) => ({
            ...seg,
            id: seg.id && !/^seg-\d+$/.test(seg.id) ? seg.id : `seg-live-${liveNonce}-${idx}`,
          }));

          if (isCustom) {
            setCustomVideo((prev) => {
              if (!prev) return prev;
              const currentSegs = prev.segments || [];
              const merged = mergeSegmentsPreferringLongest(currentSegs, normalizedLiveSegments);
              return { ...prev, segments: merged };
            });
          } else {
            setSampleSegmentsMap((prev) => {
              const currentSegs = prev[vidKey] || (SAMPLE_VIDEOS.find((v) => v.id === vidKey)?.segments || []);
              const merged = mergeSegmentsPreferringLongest(currentSegs, normalizedLiveSegments);
              return { ...prev, [vidKey]: merged };
            });
          }
        },
        (_status, message) => {
          if (videoSessionIdRef.current !== socketSessionId) return;
          setLiveStatusMessage(message || '');
          if (_status === 'connected') {
            pumpLookaheadPipelineRef.current();
          }
        },
        (chunkId, _range) => {
          if (videoSessionIdRef.current !== socketSessionId) return;
          inFlightLiveChunksRef.current.delete(chunkId);
          pumpLookaheadPipelineRef.current();
        }
      );

      socket.connect();
      liveSocketRef.current = socket;

      return () => {
        socket.disconnect();
        liveSocketRef.current = null;
      };
    }
  }, [
    transcriptionMode,
    whisperConfig.sourceLanguage,
    whisperConfig.customSourceLanguage,
    whisperConfig.targetLanguage,
    whisperConfig.customTargetLanguage,
    whisperConfig.targetDialect,
    geminiConfig.deepseekKey,
    geminiConfig.groqKey,
    geminiConfig.preferredProvider,
    geminiConfig.uncensoredMode,
    geminiConfig.enforceGlobalStandardsInAI,
    activeTranscriptionModel,
    selectedVideoId,
    currentVideo.url,
  ]);

  // Sync updated API key into live socket without tearing down active retries/connections
  useEffect(() => {
    if (liveSocketRef.current) {
      liveSocketRef.current.updateConfig({ apiKey: activeCustomApiKey });
    }
  }, [activeCustomApiKey]);

  // Continuously pump the lookahead pipeline as video plays or seeks
  useEffect(() => {
    if (transcriptionMode === 'live') {
      pumpLookaheadPipeline();
    }
  }, [currentTime, transcriptionMode, pumpLookaheadPipeline]);

  // Active Chunk Index for Audio Chunker Visualizer
  const activeChunkIndex = useMemo(() => {
    const step = whisperConfig.chunkDuration - whisperConfig.chunkOverlap;
    return Math.max(0, Math.floor(currentTime / step));
  }, [currentTime, whisperConfig]);

  // Helper to get video duration from File with fallback (optimized for 4-hour+ cinema content)
  const getVideoDuration = (file: File): Promise<number> => {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      let resolved = false;

      const finish = (dur: number) => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timer);
        try { window.URL.revokeObjectURL(video.src); } catch {}
        console.log(`[DurationProbe] Detected: ${dur}s for file ${file.name}`);
        resolve(dur > 0 && !isNaN(dur) && dur !== Infinity ? dur : 0);
      };

      // 60-second generous timeout for 4-hour+ film containers (they can be slow to probe)
      const timer = setTimeout(() => {
        finish(0);
      }, 60000);

      video.onloadedmetadata = () => {
        if (video.duration && !isNaN(video.duration) && video.duration !== Infinity && video.duration > 0) {
          finish(video.duration);
        } else {
          // In some Chromium builds, duration is Infinity until seek to the very end
          video.currentTime = 1e101; 
          video.ontimeupdate = () => {
            if (video.currentTime > 0) {
              video.ontimeupdate = null;
              finish(video.duration || 0);
            }
          };
        }
      };

      video.onerror = () => {
        console.warn(`[DurationProbe] Error probing ${file.name}`);
        finish(0);
      };

      video.src = URL.createObjectURL(file);
    });
  };

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };
  
  // Prepare application completely for a brand-new video translation:
  // Saves current video's translation to browser IndexedDB first, then clears ONLY the UI cards & player state.
  const handlePrepareForNewVideo = async () => {
    // 0. Capture current video state before resetting UI so its translation is safely persisted in IndexedDB
    const hasCurrentTranslation =
      currentVideo.id !== 'new-video-ready' &&
      Boolean(customVideo || currentVideo.url) &&
      Array.isArray(currentVideo.segments) &&
      currentVideo.segments.length > 0;

    const backupToSave: ProjectBackupState | null = hasCurrentTranslation
      ? {
          id: getProjectStorageKey(currentVideo.title, customVideo?.file?.size, currentVideo.duration),
          videoName: currentVideo.title,
          videoFileSize: customVideo?.file?.size,
          videoDuration: currentVideo.duration,
          lastUpdated: Date.now(),
          segments: currentVideo.segments,
          transcriptionMode: transcriptionMode,
          selectedRange: selectedRange,
          sourceLanguage: whisperConfig.sourceLanguage || 'auto',
          customSourceLanguage: whisperConfig.customSourceLanguage,
          targetLanguage: whisperConfig.targetLanguage || 'ar',
          customTargetLanguage: whisperConfig.customTargetLanguage,
          targetDialect: whisperConfig.targetDialect,
        }
      : null;

    const prevCustomUrl = customVideo?.url;
    const prevDubbedUrl = dubbedAudioUrl;
    const prevBurnInUrl = burnInDownloadUrl;

    // 1. Advance session counter immediately to invalidate any pending async jobs/callbacks
    videoSessionIdRef.current += 1;
    setVideoSessionKey(videoSessionIdRef.current);

    // 2. Cancel any active AI preparation / burn-in export
    if (prepControllerRef.current) {
      prepControllerRef.current.abort();
      prepControllerRef.current = null;
    }
    if (burnInAbortControllerRef.current) {
      burnInAbortControllerRef.current.abort();
      burnInAbortControllerRef.current = null;
    }

    // 3. Disconnect live translation WebSocket if running
    if (liveSocketRef.current) {
      liveSocketRef.current.disconnect();
      liveSocketRef.current = null;
    }
    sentLiveChunksRef.current.clear();
    inFlightLiveChunksRef.current.clear();
    setLiveBufferAheadSec(0);
    setLiveStatusMessage('');

    // 4. Stop audio playback & clear TTS cache
    arabicTTS.stop();
    arabicTTS.clearCache();

    // 5. Persist the current video's translation in browser IndexedDB (and cloud if signed in) BEFORE clearing the UI
    let savedToDb = false;
    if (backupToSave) {
      try {
        await saveProjectToStorage(backupToSave);
        await refreshSavedProjectsCount();
        savedToDb = true;
        if (firebaseUser?.uid && firebaseUser.emailVerified) {
          upsertCloudProject(firebaseUser.uid, backupToSave).catch((err) =>
            console.warn('[NewVideo] Cloud mirror skipped:', err)
          );
        }
      } catch (err) {
        console.warn('[NewVideo] Failed to persist current translation to IndexedDB:', err);
      }
    }

    // 6. Revoke any temporary object URLs to free memory
    if (prevCustomUrl && prevCustomUrl.startsWith('blob:')) {
      window.URL.revokeObjectURL(prevCustomUrl);
    }
    if (prevDubbedUrl && prevDubbedUrl.startsWith('blob:')) {
      window.URL.revokeObjectURL(prevDubbedUrl);
    }
    if (prevBurnInUrl && prevBurnInUrl.startsWith('blob:')) {
      window.URL.revokeObjectURL(prevBurnInUrl);
    }

    // 7. Clear ONLY the UI cards and active player state (browser database stays intact)
    setCustomVideo(null);
    setSampleSegmentsMap({});
    setIsReadyForNewVideo(true);

    // 8. Reset playback, progress, banners, and auxiliary states
    setCurrentTime(0);
    setSeekRequest(null);
    setSelectedRange({ start: 0, end: 10 });
    setIsPreparingFullVideo(false);
    setPrepProgress(0);
    setPrepStageName('');
    setPrepDetail('');
    setIsFullyPrepared(false);
    setShowTranslationCompleteOverlay(false);
    setShowUploadSetupOverlay(false);
    setIsTranscribing(false);
    setTranscriptionStatus(
      savedToDb
        ? 'تم حفظ ترجمة الفيديو السابق في قاعدة بيانات المتصفح، وتم تفريغ البطاقات في الواجهة لاستقبال فيديو جديد.'
        : 'التطبيق مهيأ الآن لاستقبال فيديو جديد — اختر ملف فيديو أو اسحبه للبدء.'
    );
    setQuotaNotice(null);
    setDubbedAudioUrl(null);
    setIsGeneratingDubbingAudio(false);
    setDubbingProgress(0);
    setDubbingStageDetail('');
    setIsExportingBurnIn(false);
    setBurnInDownloadUrl(null);
    setBurnInProgress(0);
    setBurnInStage('');
    setBurnInFileName('');
    setShowRecoveryBanner(false);
    setRecoveredProject(null);
    setMismatchDraftProject(null);
    setLastAutoSavedTime(null);
    handleUpdateWhisperConfig({ ...latestWhisperConfigRef.current, targetDialect: 'msa' });
    setActiveTab('player');

    uiSounds.playAction();
  };

  // Handle custom video upload and automatically trigger fresh FULL video preparation & translation
  const handleCustomVideoUpload = async (file: File) => {
    // 0. Advance session counter and abort any lingering jobs from previous videos
    videoSessionIdRef.current += 1;
    const uploadSessionId = videoSessionIdRef.current;
    setVideoSessionKey(uploadSessionId);

    if (prepControllerRef.current) {
      prepControllerRef.current.abort();
      prepControllerRef.current = null;
    }
    if (liveSocketRef.current) {
      liveSocketRef.current.disconnect();
      liveSocketRef.current = null;
    }
    sentLiveChunksRef.current.clear();
    inFlightLiveChunksRef.current.clear();

    // Reset state immediately to prevent old video data from persisting during duration/backup checks
    setIsReadyForNewVideo(false);
    setTranscriptionStatus('جاري تجهيز الفيديو الجديد...');
    setIsFullyPrepared(false);
    setShowTranslationCompleteOverlay(false);
    setShowUploadSetupOverlay(false);
    setIsPreparingFullVideo(false);
    setShowRecoveryBanner(false);
    setRecoveredProject(null);
    setLastAutoSavedTime(null);
    setDubbedAudioUrl(null);
    setSampleSegmentsMap({}); // CLEAR ALL sample segments to ensure no crosstalk
    
    // Revoke previous custom object URL if one existed
    if (customVideo?.url && customVideo.url.startsWith('blob:')) {
      window.URL.revokeObjectURL(customVideo.url);
    }

    // Initialize video container IMMEDIATELY with empty segments and open setup overlay (prevents premature autoplay)
    const localUrl = URL.createObjectURL(file);
    handleUpdateWhisperConfig({ ...latestWhisperConfigRef.current, targetDialect: 'msa' });
    setCustomVideo({
      url: localUrl,
      name: file.name,
      file: file,
      segments: [],
      duration: 0,
    });
    setShowUploadSetupOverlay(true);

    setCurrentTime(0);
    arabicTTS.stop();
    arabicTTS.clearCache();

    // Perform asynchronous checks (duration probe and backup detection in browser IndexedDB)
    const duration = await getVideoDuration(file);
    if (videoSessionIdRef.current !== uploadSessionId) return;

    // Check browser IndexedDB for saved translation matching this exact video (name + file size)
    const existingBackup = await findLatestProjectForVideo(file.name, file.size, duration);
    if (videoSessionIdRef.current !== uploadSessionId) return;

    if (existingBackup && existingBackup.segments && existingBackup.segments.length > 0) {
      const restoredSegments = existingBackup.segments;
      setCustomVideo((prev) => (prev ? { ...prev, duration, segments: restoredSegments } : null));
      if (existingBackup.targetDialect) {
        setWhisperConfig((prev) => ({ ...prev, targetDialect: existingBackup.targetDialect! }));
      }
      setLastAutoSavedTime(existingBackup.lastUpdated);
      setIsFullyPrepared(false);

      const maxEndTime = Math.max(...restoredSegments.map((s) => s.end), 0);
      const isPartialBackup = duration > 0 && maxEndTime < duration - 3;

      // Always present the saved-session recovery screen inside the VideoPlayer viewport
      // whether the uploaded video has partial OR complete saved translation.
      setShowUploadSetupOverlay(false);
      setRecoveredProject(existingBackup);
      setShowRecoveryBanner(true);

      if (isPartialBackup) {
        const nextStart = Math.min(maxEndTime, Math.max(0, duration - 1));
        setSelectedRange({ start: nextStart, end: duration });
        setTranscriptionStatus(
          `تم العثور على جلسة محفوظة (${restoredSegments.length} مقطع حتى ${formatTime(maxEndTime)}). اختر الإجراء المناسب من نافذة عرض الفيديو.`
        );
      } else {
        setSelectedRange({ start: 0, end: duration > 0 ? Math.min(duration, 14400) : 14400 });
        setTranscriptionStatus(
          `تم العثور على ترجمة محفوظة لهذا الفيديو (${restoredSegments.length} مقطع). اختر الاستعادة أو البدء من جديد من نافذة عرض الفيديو.`
        );
      }
      uiSounds.playSuccess();
    } else {
      setCustomVideo((prev) => (prev ? { ...prev, duration, segments: [] } : null));
      setShowRecoveryBanner(false);
      setRecoveredProject(null);
      setSelectedRange({ start: 0, end: duration > 0 ? Math.min(duration, 14400) : 14400 });
      // Present full-viewport Language / Dialect / Mode setup overlay inside VideoPlayer before starting translation
      setShowUploadSetupOverlay(true);
      // Warm up local-only browser audio decode + VAD map silently in background (zero server upload)
      // so Stage 1 completes in 0ms the instant the user clicks Start Translation
      void preAnalyzeVideoAudio(file, duration, undefined, undefined, true).catch(() => {});
      setTranscriptionStatus(
        'تم تحميل الفيديو — اختر لغة الترجمة واللهجة ونطاق المعالجة من نافذة عرض الفيديو للبدء.'
      );
      uiSounds.playAction();
    }
  };

  // Start translation directly from the Full-Viewport Video Upload Setup Overlay
  const handleConfirmUploadSetup = (selection: UploadSetupSelection) => {
    const nextWhisper: WhisperConfig = {
      ...latestWhisperConfigRef.current,
      sourceLanguage: selection.sourceLanguage,
      customSourceLanguage: selection.customSourceLanguage,
      targetLanguage: selection.targetLanguage,
      customTargetLanguage: selection.customTargetLanguage,
      targetDialect: selection.targetDialect,
    };
    handleUpdateWhisperConfig(nextWhisper);

    const nextGemini: GeminiSettingsConfig = {
      ...latestGeminiConfigRef.current,
      enforceGlobalStandardsInAI: selection.enforceGlobalStandardsInAI,
      uncensoredMode: selection.uncensoredMode,
    };
    latestGeminiConfigRef.current = nextGemini;
    handleUpdateGeminiConfig(nextGemini);

    setTranscriptionMode(selection.transcriptionMode);
    setSelectedRange({ start: selection.segmentStart, end: selection.segmentEnd });
    setShowUploadSetupOverlay(false);

    const fileToUse = customVideo?.file;
    const dur = customVideo?.duration || currentVideo.duration || 0;
    const vTitle = customVideo?.name || currentVideo.title;
    const storageKey = getProjectStorageKey(vTitle, fileToUse?.size, dur);
    const activeSessionId = videoSessionIdRef.current;

    if (selection.transcriptionMode === 'live') {
      gateVisitorTranslation({
        actionLabel: 'بدء الترجمة الفورية المباشرة',
        videoTitle: vTitle,
        videoKey: storageKey,
        videoDuration: dur,
        executeFull: () => {
          setTranscriptionMode('live');
          setTranscriptionStatus('تم تفعيل الترجمة الفورية المباشرة — اضغط تشغيل لمتابعة البث.');
        },
      });
      return;
    }

    const videoOverride = customVideo
      ? {
          url: customVideo.url,
          name: customVideo.name,
          duration: dur,
          fileSize: fileToUse?.size,
          isCustom: true,
          sessionId: activeSessionId,
        }
      : undefined;

    if (selection.transcriptionMode === 'segment') {
      gateVisitorTranslation({
        actionLabel: 'ترجمة المقطع المحدد',
        videoTitle: vTitle,
        videoKey: storageKey,
        videoDuration: dur,
        startOffset: selection.segmentStart,
        executeFull: () => {
          void handleFullVideoPreparation(
            fileToUse,
            dur,
            selection.segmentStart,
            selection.segmentEnd,
            videoOverride,
            selection.targetDialect
          );
        },
      });
      return;
    }

    gateVisitorTranslation({
      actionLabel: 'بدء ترجمة الفيديو بالكامل',
      videoTitle: vTitle,
      videoKey: storageKey,
      videoDuration: dur,
      executeFull: (trialOverride) => {
        void handleFullVideoPreparation(
          fileToUse,
          dur,
          trialOverride?.start,
          trialOverride?.end,
          videoOverride,
          selection.targetDialect,
          trialOverride?.isTrial
            ? {
                isTrial: true,
                trialStorageKey: trialOverride.trialStorageKey || storageKey,
                fullDuration: dur,
              }
            : undefined
        );
      },
    });
  };

  // Audio Generation states
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationStage, setGenerationStage] = useState<string>('');

  // Gate translation actions according to Owner's Visitor API Key Policy
  const gateVisitorTranslation = (params: {
    actionLabel: string;
    videoTitle?: string;
    videoKey?: string;
    videoDuration?: number;
    startOffset?: number;
    executeFull: (overrideRange?: { start: number; end: number; isTrial?: boolean; trialStorageKey?: string }) => void;
  }) => {
    const effectiveKey = latestActiveCustomApiKeyRef.current;
    const cfg = latestGeminiConfigRef.current;
    const hasAnyKey =
      Boolean(effectiveKey && effectiveKey.trim().length >= 15) ||
      Boolean(cfg.groqKey && cfg.groqKey.trim().length >= 10) ||
      Boolean(cfg.deepseekKey && cfg.deepseekKey.trim().length >= 10);

    const mode = siteSettings.visitorApiKeyMode || 'required';
    const isBloggerStandalone = isStandaloneBloggerMode();

    // In Blogger standalone mode there is no server-side API key, so every user (including owner) needs a personal key saved locally
    if (hasAnyKey || (!isBloggerStandalone && (isOwner || mode === 'open'))) {
      params.executeFull();
      return;
    }

    const vTitle = params.videoTitle || currentVideo.title;
    const vDur = params.videoDuration ?? currentVideo.duration;
    const vKey = params.videoKey || getProjectStorageKey(vTitle, customVideo?.file?.size, vDur);

    if (
      !isBloggerStandalone &&
      mode === 'trial_30s' &&
      (params.startOffset === undefined || params.startOffset === 0) &&
      hasFreeTrialRemainingFor(vKey)
    ) {
      const trialEnd = Math.min(vDur && vDur > 0 ? vDur : 30, 30);
      setTranscriptionStatus('تجربة ترحيبية مجانية: جاري ترجمة أول 30 ثانية لتجربة جودة التطبيق...');
      params.executeFull({ start: 0, end: trialEnd, isTrial: true, trialStorageKey: vKey });
      return;
    }

    pendingVisitorKeyActionRef.current = () => params.executeFull();
    setVisitorKeyModalState({
      isOpen: true,
      reason: 'upload',
      videoTitle: vTitle,
      actionLabel: params.actionLabel,
    });
    setTranscriptionStatus('أضف مفتاح Google Gemini المجاني في النافذة المنبثقة لبدء الترجمة فوراً.');
    uiSounds.playAction();
  };

  // Full Video Preparation & Translation Pipeline (ترجمة وتجهيز الفيديو بالكامل أو جزء منه قبل البدء بالمشاهدة)
  const handleFullVideoPreparation = async (
    targetFile?: File,
    forceDuration?: number,
    startOffset?: number,
    endOffset?: number,
    overrideVideoInfo?: {
      url: string;
      name: string;
      duration?: number;
      fileSize?: number;
      isCustom: boolean;
      sessionId: number;
    },
    overrideDialect?: ArabicDialect,
    trialMeta?: {
      isTrial: boolean;
      trialStorageKey: string;
      fullDuration: number;
    }
  ) => {
    const activeSessionId = overrideVideoInfo?.sessionId ?? videoSessionIdRef.current;
    const effectiveDialect: ArabicDialect = overrideDialect || whisperConfig.targetDialect || 'msa';
    const isCustomTarget = overrideVideoInfo ? overrideVideoInfo.isCustom : Boolean(customVideo || targetFile);
    const resolvedVideoUrl = overrideVideoInfo?.url ?? currentVideo.url;
    const fileOrBlob = targetFile || customVideo?.file;

    if (!fileOrBlob && !resolvedVideoUrl) {
      setIsPreparingFullVideo(false);
      setTranscriptionStatus('يرجى اختيار فيديو أو رفع ملف للبدء بالترجمة.');
      return;
    }

    setIsPreparingFullVideo(true);
    setShowTranslationCompleteOverlay(false);
    setShowUploadSetupOverlay(false);
    setPrepProgress(10);
    setPrepStageName(startOffset !== undefined ? 'بدء ترجمة المقطع المختار...' : 'بدء استخراج وترجمة مسار الصوت بالكامل...');
    setPrepDetail('قراءة ملف الوسائط وتجهيز ترددات 16kHz PCM...');

    const vName = overrideVideoInfo?.name || targetFile?.name || customVideo?.name || currentVideo.title;
    const vSize = overrideVideoInfo?.fileSize || targetFile?.size || customVideo?.file?.size;
    const vDur = forceDuration || overrideVideoInfo?.duration || customVideo?.duration || currentVideo.duration || 14400;
    const storageKey = getProjectStorageKey(vName, vSize, vDur);

    // Save state directly to IndexedDB (and cloud if optionally signed in)
    const saveCurrentState = async (updatedSegments: SubtitleSegment[]) => {
      if (videoSessionIdRef.current !== activeSessionId) return;
      if (!updatedSegments || updatedSegments.length === 0) return;
      const snapshot: ProjectBackupState = {
        id: storageKey,
        videoName: vName,
        videoFileSize: vSize,
        videoDuration: vDur,
        lastUpdated: Date.now(),
        segments: updatedSegments,
        transcriptionMode: transcriptionMode,
        selectedRange: selectedRange,
        sourceLanguage: whisperConfig.sourceLanguage || 'auto',
        customSourceLanguage: whisperConfig.customSourceLanguage,
        targetLanguage: whisperConfig.targetLanguage || 'ar',
        customTargetLanguage: whisperConfig.customTargetLanguage,
        targetDialect: effectiveDialect,
      };
      await saveProjectToStorage(snapshot);
      if (firebaseUser?.uid && firebaseUser.emailVerified) {
        upsertCloudProject(firebaseUser.uid, snapshot).catch((err) =>
          console.warn('[AutoSave] Cloud mirror skipped:', err)
        );
      }
      if (videoSessionIdRef.current === activeSessionId) {
        setLastAutoSavedTime(Date.now());
      }
    };

    // Incremental live-saver: commits every finished audio chunk immediately into state & IndexedDB
    const onChunkIncrementalSave = (newChunkRawSegments: any[], completedUpToSec: number) => {
      if (controller.signal.aborted || videoSessionIdRef.current !== activeSessionId) return;
      if (!newChunkRawSegments || newChunkRawSegments.length === 0) return;
      const batchTimestamp = Date.now();
      const batchNonce = Math.random().toString(36).slice(2, 6);
      const newFormatted: SubtitleSegment[] = newChunkRawSegments.map((seg, idx) => ({
        id: (seg.id && !/^seg-\d+$/.test(seg.id)) ? seg.id : `seg-${batchTimestamp}-${batchNonce}-${idx}-${Math.round(seg.start * 10)}`,
        start: seg.start,
        end: seg.end,
        sourceText: seg.sourceText || '',
        arabicText: seg.arabicText || '',
        sourceLang: seg.sourceLang || 'en',
        dialect: seg.dialect || seg.sourceDialect || effectiveDialect || 'تلقائي',
        confidence: seg.confidence || 0.99,
        chunkIndex: seg.chunkIndex ?? idx,
        speakerType: seg.speakerType || 'male',
        speakerTone: seg.speakerTone || 'طبيعي',
        isSimultaneous: seg.isSimultaneous || false,
        speakerLines: seg.speakerLines || [],
      }));

      if (isCustomTarget) {
        setCustomVideo((prev) => {
          if (!prev) return null;
          const currentList = prev.segments || [];
          const merged = mergeSegmentsPreferringLongest(currentList, newFormatted);
          saveCurrentState(merged);
          return { ...prev, segments: merged };
        });
      } else {
        setSampleSegmentsMap((prev) => {
          const currentList = prev[selectedVideoId] || [];
          const merged = mergeSegmentsPreferringLongest(currentList, newFormatted);
          saveCurrentState(merged);
          return { ...prev, [selectedVideoId]: merged };
        });
      }
    };

    if (transcriptionMode === 'full' && startOffset === undefined) {
      // Clear only the UI cards before starting fresh translation; keep any previous IndexedDB backup intact until new segments arrive
      if (isCustomTarget) {
        setCustomVideo((prev) => (prev ? { ...prev, segments: [] } : null));
      } else {
        setSampleSegmentsMap((prev) => ({ ...prev, [selectedVideoId]: [] }));
      }
    } else if (startOffset !== undefined) {
      // If translating a specific range, clear that range from UI immediately so old subtitles don't show during processing
      const rangeStart = startOffset;
      const rangeEnd = endOffset ?? Infinity;
      if (isCustomTarget) {
        setCustomVideo((prev) => {
          if (!prev) return null;
          const filtered = (prev.segments || []).filter(s => s.end <= rangeStart || s.start >= rangeEnd);
          if (filtered.length > 0) saveCurrentState(filtered);
          return { ...prev, segments: filtered };
        });
      } else {
        setSampleSegmentsMap((prev) => {
          const filtered = (prev[selectedVideoId] || []).filter(s => s.end <= rangeStart || s.start >= rangeEnd);
          if (filtered.length > 0) saveCurrentState(filtered);
          return { ...prev, [selectedVideoId]: filtered };
        });
      }
    }

    // Cancel any previous preparation task to prevent accumulation of subtitles from different videos
    if (prepControllerRef.current) {
      prepControllerRef.current.abort();
    }
    const controller = new AbortController();
    prepControllerRef.current = controller;
    setQuotaNotice(null);

    try {
      let mediaBlob: Blob;
      let durationSec = forceDuration || overrideVideoInfo?.duration || customVideo?.duration || currentVideo.duration || 45;

      if (fileOrBlob) {
        mediaBlob = fileOrBlob;
      } else {
        const cachedBlob = sampleVideoBlobCache.get(resolvedVideoUrl);
        if (cachedBlob) {
          mediaBlob = cachedBlob;
        } else {
          // Fetch video blob for real AI acoustic analysis
          setPrepDetail('جاري تحميل عينة الفيديو وفحص مسار الحوار الصوتي...');
          // Use proxy for remote URLs only when backend server is available (direct fetch in Blogger standalone mode)
          const targetUrl =
            resolvedVideoUrl.startsWith('http') && !isStandaloneBloggerMode()
              ? `/api/media-proxy?url=${encodeURIComponent(resolvedVideoUrl)}`
              : resolvedVideoUrl;
            
          const res = await fetch(targetUrl, { signal: controller.signal });
          if (!res.ok) throw new Error('فشل تحميل بيانات الفيديو للمعالجة. قد يكون الرابط منتهي الصلاحية أو الموقع يمنع الوصول التلقائي.');
          mediaBlob = await res.blob();
          sampleVideoBlobCache.set(resolvedVideoUrl, mediaBlob);
        }
      }

      if (controller.signal.aborted || videoSessionIdRef.current !== activeSessionId) return;

      const runExhaustedKeys = new Set<string>();
      const result = await prepareFullVideo(
        mediaBlob,
        durationSec,
        (progress: PreparationProgress) => {
          if (controller.signal.aborted || videoSessionIdRef.current !== activeSessionId) return;
          setPrepProgress(progress.percent);
          setPrepStageName(progress.stageName);
          setPrepDetail(progress.detail);
        },
        effectiveDialect,
        { 
          apiKey: latestActiveCustomApiKeyRef.current ?? activeCustomApiKey,
          getActiveApiKey: () => latestActiveCustomApiKeyRef.current ?? activeCustomApiKey,
          onApiKeyQuotaExhausted: (failedKey) => rotateToNextSavedGeminiKey(failedKey, runExhaustedKeys),
          model: activeTranscriptionModel,
          deepseekKey: latestGeminiConfigRef.current.deepseekKey,
          groqKey: latestGeminiConfigRef.current.groqKey,
          preferredProvider: latestGeminiConfigRef.current.preferredProvider,
          uncensoredMode: latestGeminiConfigRef.current.uncensoredMode !== false,
          enforceGlobalStandardsInAI: latestGeminiConfigRef.current.enforceGlobalStandardsInAI !== false,
          sourceLanguage: latestWhisperConfigRef.current.sourceLanguage || 'auto',
          customSourceLanguage: latestWhisperConfigRef.current.customSourceLanguage,
          targetLanguage: latestWhisperConfigRef.current.targetLanguage || 'ar',
          customTargetLanguage: latestWhisperConfigRef.current.customTargetLanguage,
        },
        controller.signal,
        startOffset,
        endOffset,
        onChunkIncrementalSave
      );

      if (controller.signal.aborted || videoSessionIdRef.current !== activeSessionId) return;

      if (result && result.segments && result.segments.length > 0) {
        const batchTimestamp = Date.now();
        const formattedSegments: SubtitleSegment[] = result.segments.map((seg, idx) => ({
          id: `seg-${batchTimestamp}-${idx}-${Math.round(seg.start * 10)}`,
          start: seg.start,
          end: seg.end,
          sourceText: seg.sourceText,
          arabicText: seg.arabicText,
          sourceLang: result.detectedLanguage || 'en',
          dialect: (seg as any).dialect || (seg as any).sourceDialect || 'تلقائي',
          confidence: seg.confidence || 0.99,
          chunkIndex: idx,
          speakerType: seg.speakerType || 'male',
          speakerTone: seg.speakerTone || 'طبيعي',
          isSimultaneous: seg.isSimultaneous || false,
          speakerLines: seg.speakerLines || [],
        }));

        if (formattedSegments.length > 0) {
          const verifiedMovieDuration = Math.max(durationSec, result.duration || 0);
          
          if (isCustomTarget) {
            setCustomVideo((prev) => {
              if (!prev) return null;
              
              const rangeStart = startOffset ?? 0;
              const rangeEnd = endOffset ?? Infinity;

              // Filter out old segments that fall within the new translated range to "replace" them
              const existing = prev.segments || [];
              const keptSegments = startOffset !== undefined 
                ? existing.filter(s => s.end <= rangeStart || s.start >= rangeEnd)
                : [];
              
              const merged = deduplicateSubtitleSegments([...keptSegments, ...formattedSegments]);
              saveCurrentState(merged);
              
              return { ...prev, segments: merged, duration: verifiedMovieDuration };
            });
          } else {
            setSampleSegmentsMap((prev) => {
              const rangeStart = startOffset ?? 0;
              const rangeEnd = endOffset ?? Infinity;

              const existing = prev[selectedVideoId] || [];
              const keptSegments = startOffset !== undefined 
                ? existing.filter(s => s.end <= rangeStart || s.start >= rangeEnd)
                : [];
                
              const merged = deduplicateSubtitleSegments([...keptSegments, ...formattedSegments]);
              saveCurrentState(merged);
              return { ...prev, [selectedVideoId]: merged };
            });
          }
          setIsFullyPrepared(true);
          const isPartialFreeTrial = Boolean(
            trialMeta?.isTrial && (trialMeta.fullDuration || durationSec || 0) > 32
          );
          const lastTranslatedEnd = Math.max(...formattedSegments.map((s) => s.end), 0);
          const effectiveTotalDur = verifiedMovieDuration || vDur || 0;
          const reachedVideoEnd =
            startOffset === undefined ||
            endOffset === undefined ||
            (effectiveTotalDur > 0 && (endOffset >= effectiveTotalDur - 3 || lastTranslatedEnd >= effectiveTotalDur - 3));

          if (!isPartialFreeTrial && reachedVideoEnd) {
            setShowTranslationCompleteOverlay(true);
          }

          try {
            if (localStorage.getItem(COMMENT_INVITE_DISMISSED_KEY) !== '1') {
              setShowCommentInvite(true);
            }
          } catch {
            setShowCommentInvite(true);
          }
          // If in segment mode, advance the start handle automatically to the end of the newly translated segment!
          if (startOffset !== undefined) {
            const lastSegmentEnd = endOffset || lastTranslatedEnd;
            const videoDur = vDur || 14400;
            const nextStart = Math.min(lastSegmentEnd, Math.max(0, videoDur - 1));
            // Default next segment window to 5 minutes or to the end of the video
            const nextEnd = Math.min(videoDur, nextStart + 300);
            
            setSelectedRange({ start: nextStart, end: nextEnd });
            setCurrentTime(reachedVideoEnd ? 0 : nextStart);
            setTranscriptionStatus(
              reachedVideoEnd
                ? 'تم الانتهاء من ترجمة الفيديو كاملاً بنجاح! يمكنك الآن حفظ الترجمة أو مراجعتها.'
                : `اكتملت ترجمة المقطع! تم ضبط مقبض البداية تلقائياً عند (${formatTime(nextStart)}) لمتابعة المقطع التالي.`
            );
            if (reachedVideoEnd) {
              uiSounds.playComplete();
            }
          } else {
            setCurrentTime(0);
            setTranscriptionStatus('تم الانتهاء من ترجمة الفيديو كاملاً بنجاح! يمكنك الآن حفظ الترجمة بصيغة SRT أو VTT أو TXT.');
            uiSounds.playComplete();
          }
        } else {
          setIsFullyPrepared(true);
          setTranscriptionStatus('تم تحليل المقطع وتخطي فترات الصمت والموسيقى الخالصة (لا يوجد كلام منطوق أو مهموس).');
        }
      } else {
        setIsFullyPrepared(true);
        setTranscriptionStatus('تم تحليل المقطع وتخطي فترات الصمت والموسيقى الخالصة (لا يوجد كلام منطوق أو مهموس).');
      }

      // If this run was the 30s welcome free trial, record it and prompt visitor to continue smoothly from 00:30
      if (trialMeta?.isTrial && !controller.signal.aborted && videoSessionIdRef.current === activeSessionId) {
        markFreeTrialConsumed(trialMeta.trialStorageKey);
        const fullDur = trialMeta.fullDuration || durationSec || 0;
        if (fullDur > 32) {
          const resumeStart = Math.min(30, fullDur);
          pendingVisitorKeyActionRef.current = () => {
            void handleFullVideoPreparation(
              targetFile,
              fullDur,
              resumeStart,
              fullDur,
              overrideVideoInfo,
              effectiveDialect
            );
          };
          setVisitorKeyModalState({
            isOpen: true,
            reason: 'trial_completed',
            videoTitle: vName,
            resumeFromLabel: formatTime(resumeStart),
            actionLabel: `استكمال الترجمة من ${formatTime(resumeStart)}`,
          });
          setTranscriptionStatus(
            `انتهت معاينة أول 30 ثانية مجاناً! أضف مفتاحك المجاني في النافذة لاستكمال بقية الفيديو من ${formatTime(resumeStart)}.`
          );
        }
      }
    } catch (err: any) {
      if (controller.signal.aborted || videoSessionIdRef.current !== activeSessionId) return;
      setIsFullyPrepared(false);
      const errMsg = err?.message || 'تعذر تجهيز الترجمة النصية بالكامل.';
      setTranscriptionStatus(errMsg);
      uiSounds.playAlert();
      
      const isQuota = Boolean(
        err?.isQuotaError ||
        err?.status === 429 ||
        errMsg.includes('429') || 
        errMsg.includes('Daily Quota') || 
        errMsg.includes('RESOURCE_EXHAUSTED') || 
        errMsg.includes('حد الاستخدام المجاني')
      );

      if (isQuota) {
        setQuotaNotice(errMsg);
        pendingVisitorKeyActionRef.current = () => {
          void handleFullVideoPreparation(
            targetFile,
            forceDuration,
            startOffset,
            endOffset,
            overrideVideoInfo,
            effectiveDialect
          );
        };
      } else {
        console.warn('Full video preparation warning:', err);
      }
    } finally {
      if (prepControllerRef.current === controller) {
        setIsPreparingFullVideo(false);
        prepControllerRef.current = null;
      }
    }
  };

  const handleUpdateSegment = (segmentId: string, updates: Partial<SubtitleSegment>) => {
    if (customVideo) {
      setCustomVideo(prev => {
        if (!prev) return null;
        const segments = prev.segments || [];
        return {
          ...prev,
          segments: segments.map(seg => seg.id === segmentId ? { ...seg, ...updates } : seg)
        };
      });
    } else {
      setSampleSegmentsMap(prev => {
        const segments = prev[selectedVideoId] || [];
        return {
          ...prev,
          [selectedVideoId]: segments.map(seg => seg.id === segmentId ? { ...seg, ...updates } : seg)
        };
      });
    }
  };

  // Run Real AI Transcription & Translation (On-Demand)
  const runRealAITranscription = async (targetFile?: File) => {
    const dur = targetFile ? await getVideoDuration(targetFile) : currentVideo.duration;
    gateVisitorTranslation({
      actionLabel: 'بدء الترجمة',
      videoTitle: targetFile?.name || currentVideo.title,
      videoDuration: dur,
      executeFull: (trialOverride) => {
        runWithArabicDialectCheck(
          trialOverride?.isTrial ? 'بدء المعاينة المجانية (أول 30 ثانية)' : 'بدء الترجمة',
          (chosenDialect) => {
            void handleFullVideoPreparation(
              targetFile,
              dur,
              trialOverride?.start,
              trialOverride?.end,
              undefined,
              chosenDialect,
              trialOverride?.isTrial
                ? {
                    isTrial: true,
                    trialStorageKey: trialOverride.trialStorageKey || getProjectStorageKey(targetFile?.name || currentVideo.title, targetFile?.size, dur),
                    fullDuration: dur,
                  }
                : undefined
            );
          }
        );
      },
    });
  };

  const handleUpdateAllSegments = (updatedSegments: SubtitleSegment[]) => {
    if (customVideo) {
      setCustomVideo(prev => prev ? { ...prev, segments: updatedSegments } : null);
    } else {
      setSampleSegmentsMap(prev => ({
        ...prev,
        [selectedVideoId]: updatedSegments
      }));
    }
  };

  const handleClearSegments = () => {
    if (customVideo) {
      setCustomVideo(prev => prev ? { ...prev, segments: [] } : null);
      const storageKey = getProjectStorageKey(customVideo.name, customVideo.file?.size, customVideo.duration);
      deleteProjectFromStorage(storageKey).catch(() => {});
    } else {
      setSampleSegmentsMap(prev => ({
        ...prev,
        [selectedVideoId]: []
      }));
      const storageKey = getProjectStorageKey(currentVideo.title, undefined, currentVideo.duration);
      deleteProjectFromStorage(storageKey).catch(() => {});
    }
    setIsFullyPrepared(false);
    setLastAutoSavedTime(null);
  };

  // Auto-Save Effect: Automatically persists segments in IndexedDB whenever segments change
  useEffect(() => {
    if (currentVideo.id === 'new-video-ready' || !currentVideo.url) return;
    const segments = currentVideo.segments;
    if (!segments || segments.length === 0) return;

    const timer = setTimeout(() => {
      const fileSize = customVideo?.file?.size;
      const storageKey = getProjectStorageKey(currentVideo.title, fileSize, currentVideo.duration);
      const backupData: ProjectBackupState = {
        id: storageKey,
        videoName: currentVideo.title,
        videoFileSize: fileSize,
        videoDuration: currentVideo.duration,
        lastUpdated: Date.now(),
        segments: segments,
        transcriptionMode: transcriptionMode,
        selectedRange: selectedRange,
        sourceLanguage: whisperConfig.sourceLanguage || 'auto',
        customSourceLanguage: whisperConfig.customSourceLanguage,
        targetLanguage: whisperConfig.targetLanguage || 'ar',
        customTargetLanguage: whisperConfig.customTargetLanguage,
        targetDialect: whisperConfig.targetDialect,
      };

      saveProjectToStorage(backupData)
        .then(() => {
          setLastAutoSavedTime(Date.now());
        })
        .catch((err) => {
          console.warn('[AutoSave] Error saving to storage:', err);
        });
    }, 1200); // 1.2s debounce to ensure smooth UI

    return () => clearTimeout(timer);
  }, [currentVideo.id, currentVideo.url, currentVideo.segments, currentVideo.title, currentVideo.duration, customVideo?.file?.size, transcriptionMode, selectedRange, whisperConfig.sourceLanguage, whisperConfig.targetLanguage, whisperConfig.targetDialect]);

  // Disaster Recovery: Restore previous project session
  const handleRestoreProjectSession = () => {
    if (!recoveredProject) return;

    const restoredSegments = recoveredProject.segments || [];

    if (customVideo) {
      setCustomVideo((prev) => (prev ? { ...prev, segments: restoredSegments } : null));
    } else {
      setSampleSegmentsMap((prev) => ({
        ...prev,
        [selectedVideoId]: restoredSegments,
      }));
    }

    if (recoveredProject.transcriptionMode) {
      setTranscriptionMode(recoveredProject.transcriptionMode);
    }

    // Automatically set the start handle to the end of the last translated segment (or 00:00 if fully translated)
    if (restoredSegments.length > 0) {
      const maxEndTime = Math.max(...restoredSegments.map((s) => s.end));
      const videoDur = customVideo?.duration || currentVideo.duration || 14400;
      const isCompleteBackup = videoDur > 0 && maxEndTime >= videoDur - 3;
      if (isCompleteBackup) {
        setSelectedRange({ start: 0, end: Math.min(videoDur, 14400) });
        setCurrentTime(0);
      } else {
        const nextStart = Math.min(maxEndTime, Math.max(0, videoDur - 1));
        const nextEnd = Math.min(videoDur, nextStart + 300);
        setSelectedRange({ start: nextStart, end: nextEnd });
        setCurrentTime(nextStart);
      }
    } else if (recoveredProject.selectedRange) {
      setSelectedRange(recoveredProject.selectedRange);
    }

    if (
      recoveredProject.targetDialect ||
      recoveredProject.targetLanguage ||
      recoveredProject.sourceLanguage
    ) {
      handleUpdateWhisperConfig({
        ...whisperConfig,
        ...(recoveredProject.sourceLanguage ? { sourceLanguage: recoveredProject.sourceLanguage } : {}),
        ...(recoveredProject.customSourceLanguage !== undefined ? { customSourceLanguage: recoveredProject.customSourceLanguage } : {}),
        ...(recoveredProject.targetLanguage ? { targetLanguage: recoveredProject.targetLanguage } : {}),
        ...(recoveredProject.customTargetLanguage !== undefined ? { customTargetLanguage: recoveredProject.customTargetLanguage } : {}),
        ...(recoveredProject.targetDialect ? { targetDialect: recoveredProject.targetDialect } : {}),
      });
    }

    setIsFullyPrepared(true);
    setShowRecoveryBanner(false);
    setLastAutoSavedTime(recoveredProject.lastUpdated);
    setTranscriptionStatus(`تمت استعادة ${restoredSegments.length} مقطع مترجم بنجاح، وضبط مقبض البداية تلقائياً عند آخر توقيت تم ترجمته!`);
    uiSounds.playSuccess();
  };

  const handleDismissRecovery = () => {
    setShowRecoveryBanner(false);
  };

  // One-click resume for long movies from the exact interrupted timestamp without restarting
  const handleResumeRemainingTranslation = async () => {
    if (!recoveredProject) return;

    const restoredSegments = recoveredProject.segments || [];
    const maxEndTime = restoredSegments.length > 0 ? Math.max(...restoredSegments.map((s) => s.end)) : 0;
    const videoDur = customVideo?.duration || recoveredProject.videoDuration || currentVideo.duration || 14400;

    // Apply restored segments to video immediately
    if (customVideo) {
      setCustomVideo((prev) => (prev ? { ...prev, segments: restoredSegments, duration: videoDur } : null));
    } else {
      setSampleSegmentsMap((prev) => ({
        ...prev,
        [selectedVideoId]: restoredSegments,
      }));
    }

    if (
      recoveredProject.targetDialect ||
      recoveredProject.targetLanguage ||
      recoveredProject.sourceLanguage
    ) {
      handleUpdateWhisperConfig({
        ...whisperConfig,
        ...(recoveredProject.sourceLanguage ? { sourceLanguage: recoveredProject.sourceLanguage } : {}),
        ...(recoveredProject.customSourceLanguage !== undefined ? { customSourceLanguage: recoveredProject.customSourceLanguage } : {}),
        ...(recoveredProject.targetLanguage ? { targetLanguage: recoveredProject.targetLanguage } : {}),
        ...(recoveredProject.customTargetLanguage !== undefined ? { customTargetLanguage: recoveredProject.customTargetLanguage } : {}),
        ...(recoveredProject.targetDialect ? { targetDialect: recoveredProject.targetDialect } : {}),
      });
    }

    setShowRecoveryBanner(false);
    setIsFullyPrepared(true);

    if (maxEndTime >= videoDur - 3 && videoDur > 0) {
      setTranscriptionStatus(`الفيلم مترجم بالكامل بالفعل (${restoredSegments.length} مقطع حتى الدقيقة ${formatTime(maxEndTime)}).`);
      return;
    }

    // Set position and resume translation from maxEndTime to videoDur
    setCurrentTime(maxEndTime);
    setSelectedRange({ start: maxEndTime, end: videoDur });
    const fileToUse = customVideo?.file;
    gateVisitorTranslation({
      actionLabel: `استئناف الترجمة من ${formatTime(maxEndTime)}`,
      videoTitle: customVideo?.name || recoveredProject.videoName,
      videoDuration: videoDur,
      startOffset: maxEndTime,
      executeFull: () => {
        setTranscriptionStatus(`جاري استئناف ترجمة بقية الفيلم تلقائياً من الدقيقة (${formatTime(maxEndTime)})...`);
        uiSounds.playAction();
        void handleFullVideoPreparation(fileToUse, videoDur, maxEndTime, videoDur);
      },
    });
  };

  // Start over fresh from 00:00 (discards previous draft and opens full-screen setup overlay)
  const handleStartFresh = async () => {
    setShowRecoveryBanner(false);
    if (recoveredProject) {
      await deleteProjectFromStorage(recoveredProject.id);
      setRecoveredProject(null);
    }
    if (customVideo) {
      setCustomVideo((prev) => (prev ? { ...prev, segments: [] } : null));
    }
    handleUpdateWhisperConfig({ ...latestWhisperConfigRef.current, targetDialect: 'msa' });
    uiSounds.playAction();
    setShowUploadSetupOverlay(true);
    setTranscriptionStatus('اختر لغة الترجمة واللهجة ونطاق المعالجة للبدء من الصفر.');
  };

  // Delete saved project permanently from browser IndexedDB
  const handleDeleteSavedWork = async () => {
    if (recoveredProject) {
      await deleteProjectFromStorage(recoveredProject.id);
      if (customVideo) {
        setCustomVideo((prev) => (prev ? { ...prev, segments: [] } : null));
      }
      setIsFullyPrepared(false);
      setLastAutoSavedTime(null);
      setShowDeleteConfirm(false);
      setShowRecoveryBanner(false);
      setRecoveredProject(null);
      setTranscriptionStatus('تم حذف الجلسة السابقة نهائياً من المتصفح.');
      uiSounds.playSuccess();
    }
  };

  // Export Project Draft (.translatar file)
  const handleExportProjectDraft = () => {
    if (!currentVideo.segments || currentVideo.segments.length === 0) return;
    const storageKey = getProjectStorageKey(currentVideo.title, currentVideo.duration);
    const projectState: ProjectBackupState = {
      id: storageKey,
      videoName: currentVideo.title,
      videoDuration: currentVideo.duration,
      lastUpdated: Date.now(),
      segments: currentVideo.segments,
      transcriptionMode: transcriptionMode,
      selectedRange: selectedRange,
      sourceLanguage: whisperConfig.sourceLanguage || 'auto',
      customSourceLanguage: whisperConfig.customSourceLanguage,
      targetLanguage: whisperConfig.targetLanguage || 'ar',
      customTargetLanguage: whisperConfig.customTargetLanguage,
      targetDialect: whisperConfig.targetDialect,
    };
    exportProjectToFile(projectState);
  };

  // Apply project state into application
  const applyProjectState = (project: ProjectBackupState) => {
    if (customVideo) {
      setCustomVideo((prev) => (prev ? { ...prev, segments: project.segments } : null));
    } else {
      setSampleSegmentsMap((prev) => ({
        ...prev,
        [selectedVideoId]: project.segments,
      }));
    }

    if (project.transcriptionMode) {
      setTranscriptionMode(project.transcriptionMode);
    }

    const projectSegments = project.segments || [];
    if (projectSegments.length > 0) {
      const maxEndTime = Math.max(...projectSegments.map((s) => s.end));
      const videoDur = customVideo?.duration || currentVideo.duration || 14400;
      const nextStart = Math.min(maxEndTime, Math.max(0, videoDur - 1));
      const nextEnd = Math.min(videoDur, nextStart + 300);
      setSelectedRange({ start: nextStart, end: nextEnd });
      setCurrentTime(nextStart);
    } else if (project.selectedRange) {
      setSelectedRange(project.selectedRange);
    }

    if (
      project.targetDialect ||
      project.targetLanguage ||
      project.sourceLanguage
    ) {
      handleUpdateWhisperConfig({
        ...whisperConfig,
        ...(project.sourceLanguage ? { sourceLanguage: project.sourceLanguage } : {}),
        ...(project.customSourceLanguage !== undefined ? { customSourceLanguage: project.customSourceLanguage } : {}),
        ...(project.targetLanguage ? { targetLanguage: project.targetLanguage } : {}),
        ...(project.customTargetLanguage !== undefined ? { customTargetLanguage: project.customTargetLanguage } : {}),
        ...(project.targetDialect ? { targetDialect: project.targetDialect } : {}),
      });
    }

    setIsFullyPrepared(true);
    setLastAutoSavedTime(Date.now());
    setTranscriptionStatus(`تم فتح مسودة المشروع بنجاح (${project.segments.length} مقطع).`);
  };

  // Import Project Draft (.translatar or JSON file)
  const handleImportProjectDraft = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const project = parseProjectFile(content);

        // Check if the imported draft matches the current video title
        const currentTitle = currentVideo.title.trim().toLowerCase();
        const draftVideoName = (project.videoName || '').trim().toLowerCase();

        // Normalize names by removing extensions for comparison
        const normCurrent = currentTitle.replace(/\.[^/.]+$/, '');
        const normDraft = draftVideoName.replace(/\.[^/.]+$/, '');

        if (normDraft && normCurrent && normDraft !== normCurrent) {
          // Names do not match: show mismatch warning modal
          setMismatchDraftProject(project);
        } else {
          // Names match or draft is general: apply directly
          applyProjectState(project);
        }
      } catch (err: any) {
        alert(err.message || 'تعذر استيراد ملف مسودة المشروع.');
      }
    };
    reader.readAsText(file);
  };

  // Hardcoded Video Export (Burn-in Arabic subtitles into MP4/WebM)
  const handleTriggerBurnInExport = async () => {
    if (!currentVideo.segments || currentVideo.segments.length === 0) {
      alert('لا توجد مقاطع مترجمة لدمجها مع الفيديو. يرجى ترجمة الفيديو أولاً.');
      return;
    }

    setIsExportingBurnIn(true);
    setBurnInProgress(5);
    setBurnInStage('تجهيز مسار الفيديو والترجمة للدمج المباشر...');
    setBurnInDownloadUrl(null);
    setBurnInFileName('');

    const controller = new AbortController();
    burnInAbortControllerRef.current = controller;

    try {
      const source = customVideo?.file || currentVideo.url;
      await burnInSubtitlesAndExport({
        videoBlobOrUrl: source,
        videoTitle: currentVideo.title,
        segments: currentVideo.segments,
        styleConfig: styleConfig,
        onProgress: (percent, statusText) => {
          setBurnInProgress(percent);
          setBurnInStage(statusText);
        },
        onComplete: (downloadUrl, fileName) => {
          setBurnInDownloadUrl(downloadUrl);
          setBurnInFileName(fileName);
          setBurnInProgress(100);
          setBurnInStage('تم إنتاج الفيديو بنجاح!');
          uiSounds.playComplete();
        },
        onError: (err) => {
          alert(`خطأ أثناء تصدير الفيديو: ${err}`);
          setIsExportingBurnIn(false);
          uiSounds.playAlert();
        },
        abortSignal: controller.signal,
      });
    } catch (err: any) {
      console.warn('Burn-in export error:', err);
      setIsExportingBurnIn(false);
    }
  };

  const handleCancelBurnInExport = () => {
    if (burnInAbortControllerRef.current) {
      burnInAbortControllerRef.current.abort();
    }
    setIsExportingBurnIn(false);
  };

  // One-click Dubbing Audio Synthesizer: Assembles all side cards, renders synced WAV track, downloads file, and sets for live preview
  const handleGenerateAndDownloadDubbingAudio = async () => {
    const segs = currentVideo.segments;
    if (!segs || segs.length === 0) {
      alert('لا توجد أي بطاقات ترجمة بعد. يرجى البدء بترجمة الفيديو أولاً لتجميع المقطع الصوتي المتزامن.');
      return;
    }

    setIsGeneratingDubbingAudio(true);
    setDubbingProgress(5);
    setDubbingStageDetail('تجميع بطاقات النص الجانبية ومطابقة التوقيت الزمني...');
    uiSounds.playAction();

    try {
      const activeModel = geminiConfig.ttsModel === 'custom'
        ? (geminiConfig.customTtsModel || 'models/gemini-3.8-flash-tts')
        : (geminiConfig.ttsModel || 'models/gemini-3.8-flash-tts');

      const dubbingExhaustedKeys = new Set<string>();
      const result = await exportSynchronizedArabicAudio(
        {
          segments: segs,
          videoDuration: currentVideo.duration,
          currentVoice: 'Fenrir',
          includeOriginalAudio: true,
          videoUrlOrBlob: customVideo?.file || currentVideo.url,
          targetDialect: whisperConfig.targetDialect || 'msa',
          targetLanguage: whisperConfig.targetLanguage || 'ar',
          customTargetLanguage: whisperConfig.customTargetLanguage,
          geminiOptions: {
            apiKey: latestActiveCustomApiKeyRef.current ?? activeCustomApiKey,
            getActiveApiKey: () => latestActiveCustomApiKeyRef.current ?? activeCustomApiKey,
            onApiKeyQuotaExhausted: (failedKey) => rotateToNextSavedGeminiKey(failedKey, dubbingExhaustedKeys),
            model: activeModel,
            preferredTtsEngine: geminiConfig.preferredTtsEngine || 'auto',
          },
          onProgress: (prog) => {
            setDubbingProgress(prog.percent);
            setDubbingStageDetail(prog.detail);
          },
        },
        currentVideo.title
      );

      // 1. Trigger direct browser file download of the synchronized WAV audio
      triggerBlobDownload(result.blob, result.fileName);

      // 2. Set for immediate synchronized preview inside VideoPlayer!
      setDubbedAudioUrl(result.url);
      setIsDubbedAudioActive(true);

      uiSounds.playComplete();
      setTranscriptionStatus(`تم تجميع وتوليد المقطع الصوتي المتزامن لجميع بطاقات الترجمة (${segs.length} بطاقة) وتحميله بنجاح! يتم الآن استعراضه مباشرة مع الفيديو.`);
    } catch (err: any) {
      console.error('Audio Dubbing generation error:', err);
      uiSounds.playAlert();
      alert(`تعذر توليد المقطع الصوتي: ${err.message || err}`);
    } finally {
      setIsGeneratingDubbingAudio(false);
    }
  };

  // Render hidden Owner-Only Control Panel when navigating directly to /admin
  if (isAdminRoute) {
    return (
      <AdminDashboard
        siteSettings={siteSettings}
        theme={theme}
        onToggleTheme={toggleTheme}
        onExitAdmin={() => navigateToPath('/')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#DDEEEF] text-[#062B31] dark:bg-[#041518] dark:text-[#F0FAFB] flex flex-col font-sans selection:bg-[#0D4A52] selection:text-white transition-colors duration-200">
      {/* Sticky Top Application Header (Pinned while scrolling up & down) */}
      <header className="border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#EBF7F8]/95 dark:bg-[#072025]/95 backdrop-blur-xl sticky top-0 z-[15000] shadow-sm transition-colors duration-200">
        {/* Top Interactive Info & Social Links Strip */}
        <TopInfoSocialBar
          activeInfoModal={activeInfoModal}
          activeSocialModal={activeSocialModal}
          onOpenInfoModal={(type) => {
            setActiveSocialModal(null);
            setActiveInfoModal(type);
          }}
          onOpenSocialModal={(platform) => {
            setActiveInfoModal(null);
            setActiveSocialModal(platform);
          }}
          onScrollToComments={handleScrollToComments}
          onOpenQuickStart={() => setIsQuickStartOpen(true)}
          commentsCount={commentsCount}
        />

        {/* Primary Studio Toolbar */}
        <div className="px-4 sm:px-6 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand (Icon only — logo colors, no logo image) */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0D4A52] via-[#005CB9] to-[#009CE6] flex items-center justify-center shadow-md shadow-[#0D4A52]/30 text-white shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display font-extrabold text-[15px] tracking-tight text-[#062B31] dark:text-white">
                  TranslatAR Studio
                </h1>
                <span className="text-[11px] font-medium text-[#5A8B94] hidden sm:inline">
                  ·
                </span>
                <span className="text-[11px] font-bold text-[#005CB9] dark:text-[#38C6F4] hidden sm:inline">
                  Polyglot AI
                </span>
              </div>
              <p className="text-[11px] font-medium text-[#24555D] dark:text-[#96CBD2]">
                استوديو الترجمة والدبلجة متعددة اللغات
              </p>
            </div>
          </div>

          {/* Mode Switcher (Visible only when Desktop Hub is enabled for visitors or for signed-in owner) */}
          {canSeeDesktopTab && (
            <div className="flex items-center gap-1 bg-[#CBE7EB] dark:bg-[#0E3138] p-1 rounded-xl border border-[#8EC1C9] dark:border-[#1F5D68]">
              <button
                onClick={() => setActiveTab('player')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  activeTab === 'player'
                    ? 'btn-fx btn-teal'
                    : 'text-[#062B31] dark:text-[#D5F2F6] hover:bg-[#0D4A52]/12 dark:hover:bg-[#174A54] transition-colors'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>استوديو الترجمة</span>
              </button>

              <button
                onClick={() => setActiveTab('desktop-code')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  activeTab === 'desktop-code'
                    ? 'btn-fx btn-indigo'
                    : 'text-[#062B31] dark:text-[#D5F2F6] hover:bg-[#0D4A52]/12 dark:hover:bg-[#174A54] transition-colors'
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>نسخة سطح المكتب</span>
              </button>
            </div>
          )}

          {/* Quick Actions & Theme Switcher */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              onClick={handlePrepareForNewVideo}
              className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-sky whitespace-nowrap shrink-0"
              title="حفظ ترجمة الفيديو الحالي في قاعدة بيانات المتصفح وتفريغ البطاقات لاستقبال فيديو جديد"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>فيديو جديد</span>
            </button>

            <button
              type="button"
              onClick={() => {
                uiSounds.playAction();
                setIsSpeedTestOpen(true);
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx whitespace-nowrap shrink-0 ${
                lastSpeedTestResult?.assessment.overallLevel === 'optimal'
                  ? 'btn-emerald'
                  : lastSpeedTestResult?.assessment.overallLevel === 'limited'
                  ? 'btn-orange'
                  : 'btn-surface'
              }`}
              title="اختبار سرعة الإنترنت للتحقق من جاهزية الترجمة الفورية ورفع الفيديوهات الكبيرة"
            >
              <Gauge className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline tabular-nums">
                {lastSpeedTestResult
                  ? `${lastSpeedTestResult.uploadMbps.toFixed(1)}↑ Mbps`
                  : 'سرعة النت'}
              </span>
            </button>

            {(canSeeApiKeyControls || hasVisitorPersonalKey || (siteSettings.visitorApiKeyMode || 'required') !== 'open') && (
              <button
                onClick={() => {
                  if (canSeeApiKeyControls) {
                    setSettingsInitialTab('gemini');
                    setIsSettingsOpen(true);
                  } else {
                    pendingVisitorKeyActionRef.current = null;
                    setVisitorKeyModalState({
                      isOpen: true,
                      reason: 'manual',
                      videoTitle: customVideo?.name,
                    });
                  }
                }}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx ${
                  activeCustomApiKey ? 'btn-emerald' : 'btn-orange'
                }`}
                title={activeCustomApiKey ? 'إدارة أو مسح مفتاح Gemini API الشخصي' : 'أضف مفتاح Gemini API المجاني'}
              >
                <Key className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline max-w-[130px] truncate">
                  {activeCustomApiKey ? activeCustomKeyName : 'أضف مفتاح API'}
                </span>
              </button>
            )}

            {/* Database Manager Button */}
            <button
              onClick={() => setIsDatabaseModalOpen(true)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-cobalt"
              title="استعراض قاعدة البيانات المحفوظة وإدارة الفيديوهات"
            >
              <Database className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">المحفوظات</span>
              {savedProjectsCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-md bg-white/20 text-white text-[10px] font-extrabold tabular-nums">
                  {savedProjectsCount}
                </span>
              )}
            </button>

            {/* Optional Visitor Account & Cloud Sync Button (Zero Mandatory Login) */}
            <button
              type="button"
              onClick={() => {
                uiSounds.playAction();
                setIsAccountModalOpen(true);
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer btn-fx ${
                firebaseUser ? 'btn-emerald' : 'btn-surface'
              }`}
              title={
                firebaseUser
                  ? 'حسابك مرتبط بالمزامنة السحابية — اضغط لعرض حالة المزامنة أو الخروج'
                  : 'تعمل الآن بدون تسجيل دخول — اضغط للمزامنة الاختيارية بحساب Google'
              }
            >
              {firebaseUser ? (
                <>
                  <Cloud className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden xl:inline max-w-[110px] truncate">
                    {(firebaseUser.displayName || 'حسابي').split(' ')[0]}
                  </span>
                </>
              ) : (
                <>
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden xl:inline">دخول اختياري</span>
                </>
              )}
            </button>

            {/* AI Audio Dubbing Generator Button */}
            <button
              onClick={() => setIsAudioDubbingModalOpen(true)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-indigo"
              title="توليد المسار الصوتي المدبلج بالذكاء الاصطناعي مع التزامن الدقيق"
            >
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">الدبلجة</span>
            </button>

            {/* Settings Button */}
            <button
              onClick={() => {
                setSettingsInitialTab('style');
                setIsSettingsOpen(true);
              }}
              className="p-2 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-teal"
              title="إعدادات الاستوديو والترجمة"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">الإعدادات</span>
            </button>

            {/* Light / Dark Mode Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              title={theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              className={`px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 text-xs font-bold cursor-pointer btn-fx ${
                theme === 'dark' ? 'btn-orange' : 'btn-indigo'
              }`}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">نهاري</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">ليلي</span>
                </>
              )}
            </button>
          </div>
        </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 flex flex-col gap-4">
        {activeTab === 'player' ? (
          <div className="space-y-4">
            {/* Unified Studio Control Strip: Languages + API Status */}
            <div
              dir="rtl"
              className="rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-sm transition-colors duration-200 overflow-hidden"
            >
              {/* Primary Row: Any-Language-to-Any-Language Quick Bar */}
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
                  <div className="flex items-center gap-1.5 text-[#062B31] dark:text-white font-extrabold shrink-0">
                    <div className="w-7 h-7 rounded-lg bg-[#0D4A52] text-white flex items-center justify-center shadow-xs">
                      <Globe className="w-4 h-4" />
                    </div>
                    <span>لغات الترجمة</span>
                  </div>

                  {/* Source Language */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#1F4F57] dark:text-[#96CBD2] text-[11px] font-bold">من:</span>
                    <select
                      value={whisperConfig.sourceLanguage || 'auto'}
                      onChange={(e) => handleUpdateWhisperConfig({ ...whisperConfig, sourceLanguage: e.target.value })}
                      className="bg-white dark:bg-[#0E3138] border border-[#8EC1C9] dark:border-[#21616D] hover:border-[#0086C9] dark:hover:border-[#38C6F4] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#062B31] dark:text-[#ECF8FA] outline-none cursor-pointer transition-colors"
                      title="لغة الفيديو الأصلية (المصدر)"
                    >
                      <option value="auto">🌐 تلقائي (أي لغة)</option>
                      {WORLD_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.flag} {lang.nameAr}
                        </option>
                      ))}
                      <option value="custom">🌍 لغة أخرى (يدوي)...</option>
                    </select>
                  </div>

                  {(whisperConfig.sourceLanguage || 'auto') === 'custom' && (
                    <input
                      type="text"
                      value={whisperConfig.customSourceLanguage || ''}
                      onChange={(e) => handleUpdateWhisperConfig({ ...whisperConfig, customSourceLanguage: e.target.value })}
                      placeholder="اسم لغة المصدر..."
                      className="w-32 bg-white dark:bg-[#0E3138] border border-[#0086C9] rounded-xl px-2.5 py-1.5 text-xs text-[#062B31] dark:text-white outline-none"
                    />
                  )}

                  {/* Swap Languages Button */}
                  {(whisperConfig.sourceLanguage || 'auto') !== 'auto' && (
                    <button
                      type="button"
                      onClick={() => {
                        const prevSrc = whisperConfig.sourceLanguage || 'auto';
                        const prevTgt = whisperConfig.targetLanguage || 'ar';
                        handleUpdateWhisperConfig({
                          ...whisperConfig,
                          sourceLanguage: prevTgt,
                          customSourceLanguage: whisperConfig.customTargetLanguage,
                          targetLanguage: prevSrc,
                          customTargetLanguage: whisperConfig.customSourceLanguage,
                        });
                        arabicTTS.stop();
                        arabicTTS.clearCache();
                        if (prevSrc === 'ar') {
                          setPendingArabicTranslation(null);
                          setIsArabicDialectModalOpen(true);
                        }
                      }}
                      className="p-1.5 rounded-xl cursor-pointer btn-fx btn-sky"
                      title="تبديل لغة المصدر والهدف"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Target Language */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#1F4F57] dark:text-[#96CBD2] text-[11px] font-bold">إلى:</span>
                    <select
                      value={whisperConfig.targetLanguage || 'ar'}
                      onChange={(e) => handleTargetLanguageChange(e.target.value)}
                      className="bg-[#D2EBEF] dark:bg-[#113C46] border border-[#0077B6] dark:border-[#009CE6] rounded-xl px-2.5 py-1.5 text-xs font-extrabold text-[#062B31] dark:text-white outline-none cursor-pointer transition-colors"
                      title="لغة الترجمة المستهدفة (الافتراضي: العربية)"
                    >
                      {WORLD_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code} className="bg-white dark:bg-[#092328] text-[#062B31] dark:text-white">
                          {lang.flag} {lang.nameAr}
                        </option>
                      ))}
                      <option value="custom" className="bg-white dark:bg-[#092328] text-[#062B31] dark:text-white">
                        🌍 أي لغة أخرى (كتابة يدوية)...
                      </option>
                    </select>
                  </div>

                  {(whisperConfig.targetLanguage || 'ar') === 'custom' && (
                    <input
                      type="text"
                      value={whisperConfig.customTargetLanguage || ''}
                      onChange={(e) => handleUpdateWhisperConfig({ ...whisperConfig, customTargetLanguage: e.target.value })}
                      placeholder="اكتب اسم أي لغة..."
                      className="w-36 bg-white dark:bg-[#0E3138] border border-[#2D2A7D] dark:border-[#7B76E8] rounded-xl px-2.5 py-1.5 text-xs text-[#062B31] dark:text-white outline-none"
                    />
                  )}

                  {/* Arabic Dialect Popup Trigger Button */}
                  {(whisperConfig.targetLanguage || 'ar') === 'ar' && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#1F4F57] dark:text-[#96CBD2] text-[11px] font-bold">اللهجة:</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingArabicTranslation(null);
                          setIsArabicDialectModalOpen(true);
                        }}
                        className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer btn-fx btn-orange"
                        title="انقر لفتح شاشة اختيار اللهجة العربية"
                      >
                        <span>
                          {ARABIC_DIALECTS.find((d) => d.id === (whisperConfig.targetDialect || 'msa'))?.flag || '📚'}{' '}
                          {ARABIC_DIALECTS.find((d) => d.id === (whisperConfig.targetDialect || 'msa'))?.name || 'اللغة العربية الفصحى'}
                        </span>
                        <span className="text-[10px]">▾</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(whisperConfig.targetLanguage || 'ar') !== 'ar' && (
                    <button
                      type="button"
                      onClick={() => handleTargetLanguageChange('ar')}
                      className="px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer btn-fx btn-emerald"
                    >
                      🇸🇦 العودة للعربية
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsInitialTab('dialect');
                      setIsSettingsOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer btn-fx btn-teal"
                  >
                    كل اللغات
                  </button>
                </div>
              </div>

              {/* Secondary Subtle Row: Engine & API Key Status (Shown to owner or when visitor has an active personal key) */}
              {(isOwner || hasVisitorPersonalKey) && (
                <div className="px-4 py-2 border-t border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Key className={`w-3.5 h-3.5 shrink-0 ${activeCustomApiKey ? 'text-[#0C822E] dark:text-[#56D364]' : 'text-[#C96E00] dark:text-[#FFB340]'}`} />
                    {activeCustomApiKey ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#062B31] dark:text-[#ECF8FA]">مفتاحك النشط:</span>
                        <span className="font-extrabold text-[#0C822E] dark:text-[#56D364]">{activeCustomKeyName}</span>
                        {maskedCustomKey && (
                          <span dir="ltr" className="font-mono text-[11px] text-[#24555D] dark:text-[#96CBD2]">
                            ({maskedCustomKey})
                          </span>
                        )}
                        <span className="text-[#5A8B94]">·</span>
                        <span className="text-[#0D4A52] dark:text-[#86E0EE] font-semibold text-[11px]">محفوظ في متصفحك فقط</span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5 text-[#1B4A52] dark:text-[#AEDAE0]">
                        <span className="font-extrabold text-[#062B31] dark:text-white">المحرك الافتراضي:</span>
                        <span>أضف مفتاح API خاص بك لرفع الحصة اليومية وضمان أعلى سرعة.</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {activeCustomApiKey && (
                      <button
                        type="button"
                        onClick={handleQuickTestActiveKey}
                        disabled={quickTestStatus?.testing}
                        className="px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1.5 disabled:opacity-50 btn-fx btn-emerald"
                      >
                        {quickTestStatus?.testing ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-3 h-3" />
                        )}
                        <span>فحص الاتصال</span>
                      </button>
                    )}

                    {hasVisitorPersonalKey && (
                      <button
                        type="button"
                        onClick={handleClearVisitorKeys}
                        className="px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 btn-fx btn-magenta"
                        title="حذف مفتاح API الشخصي من ذاكرة هذا المتصفح"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>مسح مفتاحي</span>
                      </button>
                    )}

                    <button
                      onClick={() => {
                        if (canSeeApiKeyControls) {
                          setSettingsInitialTab('gemini');
                          setIsSettingsOpen(true);
                        } else {
                          pendingVisitorKeyActionRef.current = null;
                          setVisitorKeyModalState({
                            isOpen: true,
                            reason: 'manual',
                            videoTitle: customVideo?.name,
                          });
                        }
                      }}
                      className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 btn-fx ${
                        activeCustomApiKey ? 'btn-cobalt' : 'btn-orange'
                      }`}
                    >
                      <span>{activeCustomApiKey ? (canSeeApiKeyControls ? 'إدارة المحرك' : 'تبديل المفتاح') : 'إعداد المفتاح'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Test Inline Banner Feedback */}
            {quickTestStatus && quickTestStatus.message && (
              <div
                dir="rtl"
                className={`p-3 rounded-xl text-xs flex items-center gap-2 animate-in fade-in duration-200 ${
                  quickTestStatus.success
                    ? quickTestStatus.isQuotaLimited
                      ? 'bg-[#FFF3DC] dark:bg-[#2F1E06] text-[#7D4500] dark:text-[#FFD080] border border-[#EB8900]/60'
                      : 'bg-[#DFF5E6] dark:bg-[#0A2E1A] text-[#074A1C] dark:text-[#8EEAA5] border border-[#0E9435]/60'
                    : 'bg-[#FCE3EE] dark:bg-[#33081C] text-[#8A0040] dark:text-[#FF94C5] border border-[#D80066]/60'
                }`}
              >
                {quickTestStatus.success ? (
                  <CheckCircle2 className="w-4 h-4 text-[#0E9435] dark:text-[#56D364] shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#D80066] dark:text-[#FF6EB3] shrink-0" />
                )}
                <span className="font-semibold leading-relaxed">{quickTestStatus.message}</span>
              </div>
            )}

            {/* Quota Notice Banner */}
            {quotaNotice && (
              <div
                dir="rtl"
                className="p-3.5 rounded-2xl border border-[#EB8900]/70 bg-[#FFF3DC] dark:bg-[#2B1A05] text-[#663600] dark:text-[#FFE0A8] text-xs flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-1 shadow-xs"
              >
                <div className="flex items-start gap-2.5 max-w-3xl">
                  <AlertCircle className="w-4 h-4 text-[#C96E00] dark:text-[#FFB340] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-extrabold text-[#592E00] dark:text-[#FFC566] block mb-0.5">
                      تنبيه الحصة اليومية لنماذج الترجمة:
                    </span>
                    <span className="text-[#663600] dark:text-[#F5D6A3] leading-relaxed">{quotaNotice}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setVisitorKeyModalState({
                        isOpen: true,
                        reason: 'quota_exceeded',
                        videoTitle: customVideo?.name || currentVideo.title,
                      });
                    }}
                    className="px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer btn-fx btn-orange"
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>إضافة مفتاح احتياطي والاستكمال</span>
                  </button>
                  {canSeeApiKeyControls && (
                    <button
                      onClick={() => {
                        setSettingsInitialTab('gemini');
                        setIsSettingsOpen(true);
                      }}
                      className="px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer btn-fx btn-cobalt"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>إدارة المحرك</span>
                    </button>
                  )}
                  <button
                    onClick={() => setQuotaNotice(null)}
                    className="p-1.5 rounded-lg cursor-pointer btn-fx btn-magenta"
                    title="إغلاق التنبيه"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Subtle Post-Translation "Golden Moment" Comment Invitation Banner */}
            {showCommentInvite && !isPreparingFullVideo && (
              <div
                dir="rtl"
                className="bg-[#E5F4F7] dark:bg-[#0D3037] border border-[#6BBAC8] dark:border-[#1E6D7A] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm transition-colors duration-200"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#D0EDF2] dark:bg-[#134650] flex items-center justify-center shrink-0 text-[#0D4A52] dark:text-[#38C6F4]">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-extrabold text-[#062B31] dark:text-[#F0FAFB] block">
                      كيف كانت جودة الترجمة؟ رأيك السريع يهمّنا!
                    </span>
                    <span className="text-[11px] text-[#2B5A62] dark:text-[#96CBD2]">
                      يمكنك مشاركة تقييمك أو تعليقك في ثوانٍ بضغطة زر — دون الحاجة لتسجيل أو كتابة اسم.
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleDismissCommentInvite();
                      handleScrollToComments(true);
                    }}
                    className="px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer btn-fx btn-sky"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>كتابة تعليق سريع</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissCommentInvite}
                    className="p-1.5 rounded-lg cursor-pointer btn-fx btn-surface"
                    title="إخفاء"
                    aria-label="إخفاء دعوة التعليق"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Top Leaderboard AdSense Placement (728x90 / 970x90 Desktop, 320x100 Mobile) */}
            <AdSenseSlot
              variant="leaderboard"
              siteSettings={siteSettings}
              isOwnerPreview={isOwner}
              onOpenOwnerPanel={() => navigateToPath('/admin')}
            />

            {/* Video Player (Left in RTL) + Live Transcript & Stats Sidebar (Right in RTL) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Column on Desktop (Video Player + Buffer Visualizer) */}
              <div className="lg:col-span-8 lg:order-2 space-y-4">
                <VideoPlayer
                  key={`player-${videoSessionKey}`}
                  videoUrl={currentVideo.url}
                  videoTitle={currentVideo.title}
                  segments={currentVideo.segments}
                  currentTime={currentTime}
                  seekRequest={seekRequest}
                  onTimeUpdate={setCurrentTime}
                  styleConfig={styleConfig}
                  whisperConfig={whisperConfig}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                  onDialectChange={handleDialectChange}
                  onTargetLanguageChange={handleTargetLanguageChange}
                  onCustomVideoUploaded={handleCustomVideoUpload}
                  onRunAITranscription={() => runRealAITranscription()}
                  isTranscribing={isTranscribing}
                  transcriptionStatus={transcriptionStatus}
                  isPreparingFullVideo={isPreparingFullVideo}
                  prepProgress={prepProgress}
                  prepStageName={prepStageName}
                  prepDetail={prepDetail}
                  isFullyPrepared={isFullyPrepared}
                  onTriggerFullPreparation={(start, end) =>
                    gateVisitorTranslation({
                      actionLabel: start !== undefined ? 'ترجمة المقطع المحدد' : 'ترجمة كامل الفيديو',
                      videoTitle: currentVideo.title,
                      videoDuration: currentVideo.duration,
                      startOffset: start,
                      executeFull: (trialOverride) => {
                        runWithArabicDialectCheck(
                          trialOverride?.isTrial
                            ? 'بدء المعاينة المجانية (أول 30 ثانية)'
                            : start !== undefined
                            ? 'ترجمة المقطع المحدد'
                            : 'ترجمة كامل الفيديو',
                          (chosenDialect) => {
                            void handleFullVideoPreparation(
                              undefined,
                              undefined,
                              trialOverride ? trialOverride.start : start,
                              trialOverride ? trialOverride.end : end,
                              undefined,
                              chosenDialect,
                              trialOverride?.isTrial
                                ? {
                                    isTrial: true,
                                    trialStorageKey:
                                      trialOverride.trialStorageKey ||
                                      getProjectStorageKey(currentVideo.title, customVideo?.file?.size, currentVideo.duration),
                                    fullDuration: currentVideo.duration,
                                  }
                                : undefined
                            );
                          }
                        );
                      },
                    })
                  }
                  onCancelPreparation={() => {
                    if (prepControllerRef.current) {
                      prepControllerRef.current.abort();
                    }
                    setIsPreparingFullVideo(false);
                    setTranscriptionStatus('تم إلغاء عملية الترجمة.');
                  }}
                  onStartWatching={() => {}}
                  onUpdateSegment={handleUpdateSegment}
                  transcriptionMode={transcriptionMode}
                  onTranscriptionModeChange={(nextMode) => {
                    if (nextMode === 'live' && transcriptionMode !== 'live') {
                      gateVisitorTranslation({
                        actionLabel: 'بدء الترجمة الفورية المباشرة',
                        videoTitle: currentVideo.title,
                        videoDuration: currentVideo.duration,
                        executeFull: () => {
                          if ((whisperConfig.targetLanguage || 'ar') === 'ar') {
                            runWithArabicDialectCheck('بدء الترجمة الفورية المباشرة', () => {
                              setTranscriptionMode('live');
                            });
                          } else {
                            setTranscriptionMode('live');
                          }
                        },
                      });
                    } else {
                      setTranscriptionMode(nextMode);
                    }
                  }}
                  selectedRange={selectedRange}
                  onRangeChange={setSelectedRange}
                  dubbedAudioUrl={dubbedAudioUrl}
                  isDubbedAudioActive={isDubbedAudioActive}
                  onToggleDubbedAudio={setIsDubbedAudioActive}
                  onGenerateAndDownloadDubbing={handleGenerateAndDownloadDubbingAudio}
                  isGeneratingDubbingAudio={isGeneratingDubbingAudio}
                  dubbingProgress={dubbingProgress}
                  dubbingStageDetail={dubbingStageDetail}
                  liveBufferAheadSec={liveBufferAheadSec}
                  liveStatusMessage={liveStatusMessage}
                  onPrepareNewVideo={handlePrepareForNewVideo}
                  isReadyForNewVideo={isReadyForNewVideo}
                  onOpenSpeedTest={() => {
                    uiSounds.playAction();
                    setIsSpeedTestOpen(true);
                  }}
                  lastSpeedTestResult={lastSpeedTestResult}
                  onExportBurnInVideo={handleTriggerBurnInExport}
                  onOpenAudioDubbing={() => setIsAudioDubbingModalOpen(true)}
                  showTranslationCompleteOverlay={showTranslationCompleteOverlay}
                  onDismissTranslationCompleteOverlay={() => setShowTranslationCompleteOverlay(false)}
                  uploadSetupOverlay={
                    showUploadSetupOverlay && customVideo && !showRecoveryBanner
                      ? {
                          videoName: customVideo.name,
                          videoDuration: customVideo.duration || currentVideo.duration || 0,
                          videoFileSize: customVideo.file?.size,
                          sourceLanguage: whisperConfig.sourceLanguage || 'auto',
                          customSourceLanguage: whisperConfig.customSourceLanguage,
                          targetLanguage: whisperConfig.targetLanguage || 'ar',
                          customTargetLanguage: whisperConfig.customTargetLanguage,
                          targetDialect: whisperConfig.targetDialect || 'msa',
                          transcriptionMode,
                          selectedRange,
                          enforceGlobalStandardsInAI: geminiConfig.enforceGlobalStandardsInAI !== false,
                          uncensoredMode: geminiConfig.uncensoredMode !== false,
                          onStartTranslation: handleConfirmUploadSetup,
                          onDismissWatchOnly: () => {
                            uiSounds.playAction();
                            setShowUploadSetupOverlay(false);
                          },
                          onReplaceVideoFile: handleCustomVideoUpload,
                          onOpenSpeedTest: () => {
                            uiSounds.playAction();
                            setIsSpeedTestOpen(true);
                          },
                        }
                      : null
                  }
                  savedSessionRecovery={
                    showRecoveryBanner && recoveredProject
                      ? (() => {
                          const lastSec = Math.max(
                            ...(recoveredProject.segments || []).map((s) => s.end),
                            0
                          );
                          const refDuration =
                            customVideo?.duration ||
                            recoveredProject.videoDuration ||
                            currentVideo.duration ||
                            0;
                          const isComplete = refDuration > 0 && lastSec >= refDuration - 3;
                          return {
                            videoName: recoveredProject.videoName,
                            segmentsCount: (recoveredProject.segments || []).length,
                            lastTranslatedSec: lastSec,
                            isFullyTranslated: isComplete,
                            onResumeTranslation: handleResumeRemainingTranslation,
                            onRestoreOnly: handleRestoreProjectSession,
                            onStartFresh: handleStartFresh,
                            onDeleteSession: () => setShowDeleteConfirm(true),
                            onDismiss: handleDismissRecovery,
                          };
                        })()
                      : null
                  }
                />

                {/* Audio Chunk & QThread Visualizer with Interactive Waveform & VAD */}
                <AudioChunkVisualizer
                  key={`viz-${videoSessionKey}`}
                  currentTime={currentTime}
                  duration={currentVideo.duration}
                  whisperConfig={whisperConfig}
                  activeChunkIndex={activeChunkIndex}
                  isProcessing={true}
                  totalChunks={Math.ceil(currentVideo.duration / 3.5)}
                  segments={currentVideo.segments}
                  onSeekTo={(sec) => setCurrentTime(sec)}
                  onJumpToNextSpeech={(targetSec) => {
                    setCurrentTime(targetSec);
                    if (transcriptionMode === 'segment') {
                      const dur = currentVideo.duration || 14400;
                      const nextEnd = Math.min(dur, targetSec + Math.max(30, selectedRange.end - selectedRange.start));
                      setSelectedRange({ start: targetSec, end: nextEnd });
                    }
                  }}
                />
              </div>

              {/* Right Column on Desktop (Live Transcript + Stats + Sidebar AdSense Unit) */}
              <div className="lg:col-span-4 lg:order-1 space-y-4">
                <div className="h-[580px]">
                  <TranscriptList
                    key={`transcript-${videoSessionKey}`}
                    segments={currentVideo.segments}
                    currentTime={currentTime}
                    onSeekTo={(sec, play) => {
                      setCurrentTime(sec);
                      if (play) {
                        setSeekRequest({ time: sec, play: true, nonce: Date.now() });
                      }
                    }}
                    videoTitle={currentVideo.title}
                    onUpdateSegment={handleUpdateSegment}
                    onClearSegments={handleClearSegments}
                    onExportProject={handleExportProjectDraft}
                    onImportProject={handleImportProjectDraft}
                    onExportBurnInVideo={handleTriggerBurnInExport}
                    lastAutoSavedTime={lastAutoSavedTime}
                    onRetranslateRange={(start, end) =>
                      gateVisitorTranslation({
                        actionLabel: 'إعادة ترجمة المقطع المحدد',
                        videoTitle: currentVideo.title,
                        videoDuration: currentVideo.duration,
                        startOffset: start,
                        executeFull: () => {
                          runWithArabicDialectCheck('إعادة ترجمة المقطع المحدد', (chosenDialect) => {
                            void handleFullVideoPreparation(undefined, undefined, start, end, undefined, chosenDialect);
                          });
                        },
                      })
                    }
                    isProcessing={isPreparingFullVideo}
                    onUpdateAllSegments={handleUpdateAllSegments}
                    onOpenAudioDubbing={() => setIsAudioDubbingModalOpen(true)}
                    onDownloadDubbingAudio={handleGenerateAndDownloadDubbingAudio}
                    isGeneratingDubbingAudio={isGeneratingDubbingAudio}
                    dubbingProgress={dubbingProgress}
                    hasDubbedAudioUrl={!!dubbedAudioUrl}
                    targetLanguage={whisperConfig.targetLanguage || 'ar'}
                    sourceLanguage={whisperConfig.sourceLanguage || 'auto'}
                    customSourceLanguage={whisperConfig.customSourceLanguage}
                    customTargetLanguage={whisperConfig.customTargetLanguage}
                    targetDialect={whisperConfig.targetDialect || 'msa'}
                  />
                </div>

                {/* Accurate Translation Analytics & Timeline Distribution Chart Sidebar */}
                <TranslationStatsSidebar
                  segments={currentVideo.segments}
                  duration={currentVideo.duration}
                  currentTime={currentTime}
                  theme={theme}
                  onSeekTo={(sec) => {
                    setCurrentTime(sec);
                    setSeekRequest({ time: sec, play: true, nonce: Date.now() });
                  }}
                />

                {/* High-RPM Sidebar Rectangle AdSense Placement (336x280 / 300x250) */}
                <AdSenseSlot
                  variant="rectangle"
                  siteSettings={siteSettings}
                  isOwnerPreview={isOwner}
                  onOpenOwnerPanel={() => navigateToPath('/admin')}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 space-y-4">
            <AdSenseSlot
              variant="leaderboard"
              siteSettings={siteSettings}
              isOwnerPreview={isOwner}
              onOpenOwnerPanel={() => navigateToPath('/admin')}
            />
            <DesktopCodeHub />
          </div>
        )}

        {/* Public Community Comments & Ratings Section (Firebase Firestore) */}
        <CommentsSection
          sectionRef={commentsSectionRef}
          firebaseUser={firebaseUser}
          isOwner={isOwner}
          highlightPulse={commentsHighlight}
          onCountChange={setCommentsCount}
        />

        {/* Bottom Display / Multiplex AdSense Placement above Footer */}
        <AdSenseSlot
          variant="bottom-banner"
          siteSettings={siteSettings}
          isOwnerPreview={isOwner}
          onOpenOwnerPanel={() => navigateToPath('/admin')}
          className="mt-2"
        />
      </main>

      {/* Settings Modal */}
      {isSettingsOpen && (
        <SubtitleCustomizer
          styleConfig={styleConfig}
          onUpdateStyle={handleUpdateStyleConfig}
          whisperConfig={whisperConfig}
          onUpdateWhisper={handleUpdateWhisperConfig}
          geminiConfig={geminiConfig}
          onUpdateGeminiConfig={handleUpdateGeminiConfig}
          initialTab={settingsInitialTab}
          showApiKeyTab={canSeeApiKeyControls}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}

      {/* Mismatch Warning Modal */}
      {mismatchDraftProject && (
        <div className="fixed inset-0 z-[20000] bg-[#031417]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#EB8900]/50 rounded-2xl p-6 shadow-2xl relative text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#C96E00] text-white flex items-center justify-center mb-4 shadow-sm">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <h3 className="text-base sm:text-lg font-extrabold text-[#062B31] dark:text-white mb-2">
              تنبيه عدم تطابق ملف المسودة
            </h3>

            <p className="text-xs sm:text-sm text-[#225159] dark:text-[#AEDAE0] leading-relaxed mb-4">
              الملف لا يوافق اسم الفيديو المعروض
            </p>

            <div className="bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] rounded-xl p-3 text-right text-xs mb-5 space-y-1.5" dir="rtl">
              <div className="flex justify-between items-center text-[#26565E] dark:text-[#96CBD2]">
                <span>الفيديو الحالي:</span>
                <span className="font-bold text-[#062B31] dark:text-white truncate max-w-[200px]">{currentVideo.title}</span>
              </div>
              <div className="flex justify-between items-center text-[#26565E] dark:text-[#96CBD2]">
                <span>فيديو المسودة:</span>
                <span className="font-bold text-[#C96E00] dark:text-[#FFB340] truncate max-w-[200px]">{mismatchDraftProject.videoName}</span>
              </div>
              <div className="flex justify-between items-center text-[#26565E] dark:text-[#96CBD2]">
                <span>عدد المقاطع:</span>
                <span className="font-mono font-bold tabular-nums text-[#0C822E] dark:text-[#56D364]">{mismatchDraftProject.segments.length} مقطع</span>
              </div>
            </div>

            <div className="flex items-center gap-3 justify-center">
              <button
                onClick={() => {
                  applyProjectState(mismatchDraftProject);
                  setMismatchDraftProject(null);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl font-bold text-xs cursor-pointer btn-fx btn-orange"
              >
                الاستيراد على أي حال
              </button>

              <button
                onClick={() => setMismatchDraftProject(null)}
                className="flex-1 py-2.5 px-4 rounded-xl font-bold text-xs cursor-pointer btn-fx btn-surface"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[20000] bg-[#031417]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-sm w-full bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#D80066]/50 rounded-2xl p-6 shadow-2xl relative text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#C4005B] text-white flex items-center justify-center mb-4 shadow-sm">
              <Trash2 className="w-6 h-6" />
            </div>

            <h3 className="text-base sm:text-lg font-extrabold text-[#062B31] dark:text-white mb-2">
              تأكيد الحذف
            </h3>

            <p className="text-sm text-[#225159] dark:text-[#AEDAE0] leading-relaxed mb-6">
              هل تريد حذف هذه الجلسة نهائياً؟
            </p>

            <div className="flex items-center gap-3 justify-center">
              <button
                onClick={handleDeleteSavedWork}
                className="flex-1 py-2.5 px-4 rounded-xl font-bold text-xs cursor-pointer btn-fx btn-magenta"
              >
                نعم، احذف
              </button>

              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-xl font-bold text-xs cursor-pointer btn-fx btn-surface"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Burn-In Video Export Progress & Download Modal */}
      {isExportingBurnIn && (
        <div className="fixed inset-0 z-[20000] bg-[#031417]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-[#F2FAFB] dark:bg-[#092328] border border-[#8EC1C9] dark:border-[#1E5C68] rounded-2xl p-6 shadow-2xl relative text-center" dir="rtl">
            <button
              onClick={handleCancelBurnInExport}
              title="إغلاق أو إلغاء"
              className="absolute top-4 left-4 p-1.5 rounded-lg cursor-pointer btn-fx btn-magenta"
            >
              <X className="w-5 h-5" />
            </button>

            <div className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-4 text-white shadow-md ${
              burnInDownloadUrl ? 'bg-[#0C822E]' : 'bg-[#005CB9]'
            }`}>
              {burnInDownloadUrl ? (
                <CheckCircle2 className="w-7 h-7" />
              ) : (
                <Video className="w-7 h-7" />
              )}
            </div>

            <h3 className="text-lg font-extrabold text-[#062B31] dark:text-white mb-2">
              {burnInDownloadUrl ? 'تم إنتاج الفيديو بالترجمة المدمجة بنجاح' : 'تصدير وحرق الترجمة على الفيديو (MP4)'}
            </h3>

            <p className="text-xs sm:text-sm text-[#225159] dark:text-[#AEDAE0] leading-relaxed mb-4">
              {burnInStage}
            </p>

            <div className="w-full bg-[#CBE7EB] dark:bg-[#041518] border border-[#9CC8CF] dark:border-[#1C5560] rounded-full h-2.5 p-0.5 mb-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  burnInDownloadUrl ? 'bg-[#0E9435]' : 'bg-gradient-to-r from-[#0D4A52] via-[#005CB9] to-[#009CE6]'
                }`}
                style={{ width: `${burnInProgress}%` }}
              />
            </div>

            <div className="flex justify-between items-center text-[11px] text-[#26565E] dark:text-[#96CBD2] mb-5 px-1 font-mono font-bold tabular-nums">
              <span>{burnInProgress}%</span>
              <span>
                {burnInDownloadUrl ? 'جاهز للحفظ والتحميل' : 'معالجة إطارات الفيديو والصوت...'}
              </span>
            </div>

            {burnInDownloadUrl && (
              <div className="bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#0E9435]/50 rounded-xl p-3.5 mb-5 text-right text-xs space-y-1.5">
                <div className="flex justify-between items-center text-[#1F4F57] dark:text-[#AEDAE0]">
                  <span>اسم الملف:</span>
                  <span className="font-bold text-[#0C822E] dark:text-[#56D364] font-mono truncate max-w-[280px]" dir="ltr">
                    {burnInFileName}
                  </span>
                </div>
                <div className="flex justify-between items-center text-[#1F4F57] dark:text-[#AEDAE0]">
                  <span>جودة الإخراج:</span>
                  <span className="font-bold text-[#062B31] dark:text-white">عالية الدقة 4.5Mbps مع ترجمة مدمجة</span>
                </div>
              </div>
            )}

            {burnInDownloadUrl ? (
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <a
                  href={burnInDownloadUrl}
                  download={burnInFileName}
                  className="w-full py-2.5 px-5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer btn-fx btn-emerald"
                >
                  <Download className="w-4 h-4" />
                  <span>تحميل الفيديو المترجم الآن</span>
                </a>
                <button
                  onClick={() => setIsExportingBurnIn(false)}
                  className="w-full sm:w-auto py-2.5 px-5 rounded-xl font-bold text-xs cursor-pointer btn-fx btn-surface"
                >
                  إغلاق
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 justify-center">
                <button
                  onClick={handleCancelBurnInExport}
                  className="py-2.5 px-6 rounded-xl font-bold text-xs cursor-pointer btn-fx btn-magenta"
                >
                  إلغاء المعالجة
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Database Manager Modal */}
      <DatabaseManagerModal
        isOpen={isDatabaseModalOpen}
        onClose={() => setIsDatabaseModalOpen(false)}
        firebaseUser={firebaseUser}
        isSyncingCloud={isSyncingCloud}
        cloudSyncedCount={cloudSyncedCount}
        onRequestGoogleSync={() => {
          setIsDatabaseModalOpen(false);
          setIsAccountModalOpen(true);
        }}
        onManualCloudSync={() => {
          if (firebaseUser?.uid) {
            void runCloudSync(firebaseUser.uid, true);
          }
        }}
        onDeleteProjectCloud={async (localId) => {
          if (firebaseUser?.uid && firebaseUser.emailVerified) {
            await deleteCloudProject(firebaseUser.uid, localId);
          }
        }}
        onLoadProject={(project) => {
          setIsReadyForNewVideo(false);
          const matchedSample = SAMPLE_VIDEOS.find(
            (v) => v.id === project.id || v.title.toLowerCase() === project.videoName.toLowerCase()
          );

          if (matchedSample) {
            setCustomVideo(null);
            setSelectedVideoId(matchedSample.id);
            setSampleSegmentsMap((prev) => ({ ...prev, [matchedSample.id]: project.segments }));
          } else if (customVideo && customVideo.name === project.videoName) {
            setCustomVideo((prev) =>
              prev
                ? {
                    ...prev,
                    segments: project.segments,
                    duration: project.videoDuration || prev.duration,
                  }
                : null
            );
          } else {
            setCustomVideo({
              url: '',
              name: project.videoName,
              segments: project.segments,
              duration: project.videoDuration || 0,
            });
          }

          if (project.targetDialect || project.targetLanguage || project.sourceLanguage) {
            handleUpdateWhisperConfig({
              ...whisperConfig,
              sourceLanguage: project.sourceLanguage || whisperConfig.sourceLanguage || 'auto',
              customSourceLanguage: project.customSourceLanguage ?? whisperConfig.customSourceLanguage,
              targetLanguage: project.targetLanguage || whisperConfig.targetLanguage || 'ar',
              customTargetLanguage: project.customTargetLanguage ?? whisperConfig.customTargetLanguage,
              targetDialect: project.targetDialect || whisperConfig.targetDialect || 'msa',
            });
          }
          if (project.selectedRange) {
            setSelectedRange(project.selectedRange);
          }
          if (project.transcriptionMode) {
            setTranscriptionMode(project.transcriptionMode);
          }
          setIsFullyPrepared(project.segments.length > 0);
          setLastAutoSavedTime(project.lastUpdated || Date.now());
          uiSounds.playSuccess();
          setTranscriptionStatus(`تم تحميل واستعادة الترجمة المحفوظة بنجاح للفيديو: "${project.videoName}"`);
        }}
        onCurrentProjectDeleted={() => {
          refreshSavedProjectsCount();
        }}
      />

      {/* Optional Guest Comfort & Cloud Sync Account Modal */}
      <VisitorAccountModal
        isOpen={isAccountModalOpen}
        onClose={() => setIsAccountModalOpen(false)}
        firebaseUser={firebaseUser}
        savedProjectsCount={savedProjectsCount}
        cloudSyncedCount={cloudSyncedCount}
        isSyncingCloud={isSyncingCloud}
        authBusy={accountAuthBusy}
        authError={accountAuthError}
        syncFeedback={cloudSyncFeedback}
        onSignInWithGoogle={handleVisitorGoogleSignIn}
        onSignOut={handleVisitorGoogleSignOut}
        onSyncNow={() => {
          if (firebaseUser?.uid) {
            void runCloudSync(firebaseUser.uid, true);
          }
        }}
        onOpenSavedProjects={() => setIsDatabaseModalOpen(true)}
      />

      {/* AI Audio Dubbing Generator Modal */}
      <AudioDubbingGeneratorModal
        isOpen={isAudioDubbingModalOpen}
        onClose={() => setIsAudioDubbingModalOpen(false)}
        segments={currentVideo.segments}
        videoDuration={currentVideo.duration}
        videoTitle={currentVideo.title}
        videoUrlOrBlob={customVideo?.file || currentVideo.url}
        geminiConfig={geminiConfig}
        activeCustomApiKey={activeCustomApiKey}
        getActiveApiKey={() => latestActiveCustomApiKeyRef.current ?? activeCustomApiKey}
        onApiKeyQuotaExhausted={(failedKey) => rotateToNextSavedGeminiKey(failedKey)}
        targetDialect={whisperConfig.targetDialect || 'msa'}
        targetLanguage={whisperConfig.targetLanguage || 'ar'}
        customTargetLanguage={whisperConfig.customTargetLanguage}
        onAudioGenerated={(url) => setDubbedAudioUrl(url)}
      />

      {/* Arabic Dialect Selection Popup Modal (Egyptian, Saudi, Lebanese, Syrian, Yemeni, MSA) */}
      <ArabicDialectModal
        isOpen={isArabicDialectModalOpen}
        currentDialect={whisperConfig.targetDialect || 'msa'}
        pendingActionLabel={pendingArabicTranslation?.label || null}
        onConfirm={(chosenDialect) => {
          handleDialectChange(chosenDialect);
          const pending = pendingArabicTranslation;
          setIsArabicDialectModalOpen(false);
          setPendingArabicTranslation(null);
          if (pending) {
            pending.onConfirm(chosenDialect);
          }
        }}
        onClose={() => {
          setIsArabicDialectModalOpen(false);
          setPendingArabicTranslation(null);
        }}
      />

      {/* Visitor Guided API Key Wizard Modal */}
      <VisitorApiKeyModal
        isOpen={visitorKeyModalState.isOpen}
        reason={visitorKeyModalState.reason}
        videoTitle={visitorKeyModalState.videoTitle}
        resumeFromLabel={visitorKeyModalState.resumeFromLabel}
        hasExistingCustomKey={hasVisitorPersonalKey}
        existingKeysCount={(geminiConfig.customKeys || []).length}
        activeKeyMasked={maskedCustomKey}
        savedKeys={geminiConfig.customKeys || []}
        activeKeyId={geminiConfig.activeKeyId}
        pendingActionLabel={visitorKeyModalState.actionLabel || null}
        onActivateKey={handleActivateVisitorKey}
        onSelectSavedKey={handleSelectVisitorSavedKey}
        onDeleteSavedKey={handleDeleteVisitorSavedKey}
        onClearAllVisitorKeys={handleClearVisitorKeys}
        onClose={() => {
          pendingVisitorKeyActionRef.current = null;
          setVisitorKeyModalState((prev) => ({ ...prev, isOpen: false }));
        }}
      />

      {/* About Us, Privacy Policy & Contact Us Interactive Modal */}
      <InfoPageModal
        activeModal={activeInfoModal}
        onChangeTab={(tab) => setActiveInfoModal(tab)}
        onClose={() => setActiveInfoModal(null)}
        onOpenSocial={(platform) => setActiveSocialModal(platform)}
      />

      {/* Social Media Interactive Hub Modal (Facebook, WhatsApp, Twitter, YouTube, Telegram) */}
      <SocialPlatformModal
        activePlatform={activeSocialModal}
        socialLinks={{
          facebook: siteSettings.socialFacebook,
          whatsapp: siteSettings.socialWhatsapp,
          twitter: siteSettings.socialTwitter,
          youtube: siteSettings.socialYoutube,
          telegram: siteSettings.socialTelegram,
        }}
        onSelectPlatform={(platform) => setActiveSocialModal(platform)}
        onClose={() => setActiveSocialModal(null)}
      />

      {/* First-Visit Quick Start Guide Modal (3 Core Steps: Upload, Dialect, Translate) */}
      <QuickStartGuideModal
        isOpen={isQuickStartOpen}
        onDismiss={handleDismissQuickStart}
        onUploadVideoDirect={handleCustomVideoUpload}
        onOpenDialectPicker={() => {
          setSettingsInitialTab('dialect');
          setIsSettingsOpen(true);
        }}
      />

      {/* Cloud Internet Speed Test Modal */}
      <SpeedTestModal
        isOpen={isSpeedTestOpen}
        onClose={() => setIsSpeedTestOpen(false)}
        lastResult={lastSpeedTestResult}
        onResultReady={(res) => setLastSpeedTestResult(res)}
      />

      {/* Quiet Brand-Tinted Footer (Zero admin/AdSense setup buttons visible to visitors) */}
      <footer
        dir="rtl"
        className="border-t border-[#19626C] dark:border-[#18525C] bg-[#0D4A52] dark:bg-[#062429] px-4 sm:px-6 py-3 text-xs text-[#D3F3F7] transition-colors"
      >
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-extrabold text-white">TranslatAR Studio</span>
            <span aria-hidden="true" className="text-[#59A5B0]">·</span>
            <span>
              {getLanguageInfo(whisperConfig.sourceLanguage || 'auto', whisperConfig.customSourceLanguage).nameAr} ←{' '}
              {getLanguageInfo(whisperConfig.targetLanguage || 'ar', whisperConfig.customTargetLanguage).nameAr}
              {(whisperConfig.targetLanguage || 'ar') === 'ar'
                ? ` (${ARABIC_DIALECTS.find((d) => d.id === (whisperConfig.targetDialect || 'msa'))?.name || 'العربية الفصحى'})`
                : ''}
            </span>
          </div>

          {isOwner && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  uiSounds.playAction();
                  navigateToPath('/admin');
                }}
                className="px-3 py-1 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1.5 btn-fx btn-emerald"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>لوحة المالك</span>
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
