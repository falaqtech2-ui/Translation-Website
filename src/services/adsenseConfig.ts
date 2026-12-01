export interface AdSenseConfig {
  enabled: boolean;
  clientId: string; // e.g. ca-pub-1234567890123456
  slots: {
    topLeaderboard: string;
    sidebarRectangle: string;
    bottomBanner: string;
  };
  testMode: boolean; // adds data-adtest="on" for safe local/preview testing
}

const STORAGE_KEY = 'translatar_adsense_config_v1';
const CHANGE_EVENT = 'translatar:adsense-config-changed';

export function normalizeAdSenseClientId(raw: string): string {
  const cleaned = (raw || '').trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  if (/^ca-pub-\d+$/i.test(cleaned)) {
    return cleaned.toLowerCase();
  }
  if (/^pub-\d+$/i.test(cleaned)) {
    return `ca-${cleaned.toLowerCase()}`;
  }
  if (/^\d{10,20}$/.test(cleaned)) {
    return `ca-pub-${cleaned}`;
  }
  return cleaned;
}

export function isValidAdSenseClientId(clientId: string): boolean {
  return /^ca-pub-\d{10,20}$/i.test((clientId || '').trim());
}

export function isValidAdSenseSlotId(slotId: string): boolean {
  return /^\d{6,16}$/.test((slotId || '').trim());
}

export function getEnvAdSenseConfig(): AdSenseConfig {
  const env = (import.meta as any).env || {};
  const clientId = normalizeAdSenseClientId(env.VITE_ADSENSE_CLIENT_ID || '');
  return {
    enabled: true,
    clientId,
    slots: {
      topLeaderboard: String(env.VITE_ADSENSE_SLOT_TOP || '').trim(),
      sidebarRectangle: String(env.VITE_ADSENSE_SLOT_SIDEBAR || '').trim(),
      bottomBanner: String(env.VITE_ADSENSE_SLOT_BOTTOM || '').trim(),
    },
    testMode: String(env.VITE_ADSENSE_TEST_MODE || '').toLowerCase() === 'true',
  };
}

export function loadAdSenseConfig(): AdSenseConfig {
  const envCfg = getEnvAdSenseConfig();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        enabled: parsed.enabled !== false,
        clientId: normalizeAdSenseClientId(parsed.clientId || envCfg.clientId),
        slots: {
          topLeaderboard: String(parsed.slots?.topLeaderboard ?? envCfg.slots.topLeaderboard ?? '').trim(),
          sidebarRectangle: String(parsed.slots?.sidebarRectangle ?? envCfg.slots.sidebarRectangle ?? '').trim(),
          bottomBanner: String(parsed.slots?.bottomBanner ?? envCfg.slots.bottomBanner ?? '').trim(),
        },
        testMode: typeof parsed.testMode === 'boolean' ? parsed.testMode : envCfg.testMode,
      };
    }
  } catch {
    // ignore storage errors
  }
  return envCfg;
}

export function saveAdSenseConfig(config: AdSenseConfig): AdSenseConfig {
  const normalized: AdSenseConfig = {
    enabled: config.enabled !== false,
    clientId: normalizeAdSenseClientId(config.clientId),
    slots: {
      topLeaderboard: (config.slots.topLeaderboard || '').trim(),
      sidebarRectangle: (config.slots.sidebarRectangle || '').trim(),
      bottomBanner: (config.slots.bottomBanner || '').trim(),
    },
    testMode: Boolean(config.testMode),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: normalized }));
  }
  return normalized;
}

export function subscribeAdSenseConfig(listener: (config: AdSenseConfig) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<AdSenseConfig>;
    listener(customEvent.detail || loadAdSenseConfig());
  };
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      listener(loadAdSenseConfig());
    }
  };
  window.addEventListener(CHANGE_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

/**
 * Dynamically injects Google AdSense script and account verification meta tag once
 * when a valid Publisher ID (ca-pub-XXXXXXXXXXXXXXXX) is configured.
 */
export function ensureAdSenseScriptLoaded(clientId: string): void {
  if (typeof document === 'undefined' || !isValidAdSenseClientId(clientId)) return;

  // 1. Ensure verification meta tag exists
  let meta = document.querySelector<HTMLMetaElement>('meta[name="google-adsense-account"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'google-adsense-account';
    document.head.appendChild(meta);
  }
  meta.content = clientId;

  // 2. Inject adsbygoogle.js once
  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[data-translatar-adsense="true"], script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
  );
  if (existingScript) return;

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
  script.crossOrigin = 'anonymous';
  script.setAttribute('data-translatar-adsense', 'true');
  document.head.appendChild(script);
}

export function buildAdsTxtLine(clientId: string): string {
  const normalized = normalizeAdSenseClientId(clientId);
  const pubId = normalized.replace(/^ca-/i, '');
  if (!/^pub-\d{10,20}$/i.test(pubId)) {
    return 'google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0';
  }
  return `google.com, ${pubId}, DIRECT, f08c47fec0942fa0`;
}
