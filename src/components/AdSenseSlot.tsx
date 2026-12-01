import React, { useEffect, useRef } from 'react';
import { Megaphone, ShieldCheck } from 'lucide-react';
import {
  ensureAdSenseScriptLoaded,
  isValidAdSenseClientId,
  isValidAdSenseSlotId,
} from '../services/adsenseConfig';
import { SiteSettingsData } from '../services/siteSettingsService';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

export type AdPlacementVariant = 'leaderboard' | 'rectangle' | 'bottom-banner';

interface AdSenseSlotProps {
  variant: AdPlacementVariant;
  siteSettings: SiteSettingsData;
  isOwnerPreview?: boolean;
  onOpenOwnerPanel?: () => void;
  className?: string;
}

const VARIANT_META: Record<
  AdPlacementVariant,
  {
    slotField: 'slotTopLeaderboard' | 'slotSidebarRectangle' | 'slotBottomBanner';
    titleAr: string;
    sizeLabel: string;
    adFormat: 'horizontal' | 'rectangle' | 'auto';
    containerMinHeight: string;
    innerMaxWidth: string;
    insStyle: React.CSSProperties;
  }
> = {
  leaderboard: {
    slotField: 'slotTopLeaderboard',
    titleAr: 'إعلان علوي (Leaderboard)',
    sizeLabel: '728×90 / 970×90 · متجاوب',
    adFormat: 'horizontal',
    containerMinHeight: 'min-h-[100px]',
    innerMaxWidth: 'max-w-[970px]',
    insStyle: { display: 'block', width: '100%', minHeight: '90px' },
  },
  rectangle: {
    slotField: 'slotSidebarRectangle',
    titleAr: 'إعلان جانبي (Rectangle)',
    sizeLabel: '336×280 / 300×250',
    adFormat: 'rectangle',
    containerMinHeight: 'min-h-[268px]',
    innerMaxWidth: 'max-w-[360px]',
    insStyle: { display: 'block', width: '100%', minHeight: '250px' },
  },
  'bottom-banner': {
    slotField: 'slotBottomBanner',
    titleAr: 'إعلان سفلي (Display)',
    sizeLabel: '970×90 / 728×90 · متجاوب',
    adFormat: 'auto',
    containerMinHeight: 'min-h-[108px]',
    innerMaxWidth: 'max-w-[970px]',
    insStyle: { display: 'block', width: '100%', minHeight: '100px' },
  },
};

/**
 * Clean, policy-compliant Google AdSense placement:
 * - For regular visitors: renders real Google AdSense unit when configured; renders nothing if unconfigured or disabled.
 * - For signed-in verified owner ONLY: shows a subtle placement preview before AdSense IDs are linked.
 */
export const AdSenseSlot: React.FC<AdSenseSlotProps> = ({
  variant,
  siteSettings,
  isOwnerPreview = false,
  onOpenOwnerPanel,
  className = '',
}) => {
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedKeyRef = useRef<string>('');

  const meta = VARIANT_META[variant];
  const clientId = siteSettings.adsenseClientId || '';
  const slotId = siteSettings[meta.slotField] || '';
  const hasValidClient = isValidAdSenseClientId(clientId);
  const hasValidSlot = isValidAdSenseSlotId(slotId);
  const isLiveReady = siteSettings.adsEnabled && hasValidClient && hasValidSlot;

  useEffect(() => {
    if (!siteSettings.adsEnabled || !hasValidClient) return;
    ensureAdSenseScriptLoaded(clientId);
  }, [siteSettings.adsEnabled, clientId, hasValidClient]);

  useEffect(() => {
    if (!isLiveReady || !insRef.current) return;
    const renderKey = `${clientId}:${slotId}:${siteSettings.adsTestMode ? 'test' : 'prod'}`;
    if (pushedKeyRef.current === renderKey) return;

    if (insRef.current.getAttribute('data-adsbygoogle-status')) {
      pushedKeyRef.current = renderKey;
      return;
    }

    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
      pushedKeyRef.current = renderKey;
    } catch (err) {
      console.warn('[AdSense] Unable to initialize ad unit:', err);
    }
  }, [isLiveReady, clientId, slotId, siteSettings.adsTestMode]);

  // Completely invisible to regular visitors when ads are disabled or not yet configured
  if (!isLiveReady && !isOwnerPreview) {
    return null;
  }

  // Even for owner preview, hide if owner explicitly disabled ads
  if (!siteSettings.adsEnabled && !isOwnerPreview) {
    return null;
  }

  return (
    <aside
      dir="rtl"
      aria-label="إعلان"
      className={`w-full rounded-2xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] shadow-xs overflow-hidden transition-colors duration-200 ${className}`}
    >
      {/* Minimal policy-compliant "إعلان" disclosure strip (no config buttons for visitors) */}
      <div className="px-3.5 py-1 bg-[#D2EBEF] dark:bg-[#0E3138] border-b border-[#9CC8CF] dark:border-[#1C5560] flex items-center justify-between gap-2 text-[11px]">
        <span className="text-[#26565E] dark:text-[#96CBD2] font-bold">إعلان</span>
        {isOwnerPreview && !isLiveReady && onOpenOwnerPanel && (
          <button
            type="button"
            onClick={onOpenOwnerPanel}
            className="px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 cursor-pointer btn-fx btn-orange"
          >
            <ShieldCheck className="w-3 h-3" />
            <span>معاينة المالك · ضبط من /admin</span>
          </button>
        )}
      </div>

      <div
        className={`w-full ${meta.containerMinHeight} px-3 py-2 flex items-center justify-center bg-[#E8F5F7]/70 dark:bg-[#061B20]/80`}
      >
        {isLiveReady ? (
          <div className={`w-full ${meta.innerMaxWidth} mx-auto flex items-center justify-center overflow-hidden`}>
            <ins
              key={`${clientId}-${slotId}-${siteSettings.adsTestMode ? 't' : 'p'}`}
              ref={insRef}
              className="adsbygoogle"
              style={meta.insStyle}
              data-ad-client={clientId}
              data-ad-slot={slotId}
              data-ad-format={meta.adFormat}
              data-full-width-responsive="true"
              {...(siteSettings.adsTestMode ? { 'data-adtest': 'on' } : {})}
            />
          </div>
        ) : (
          /* Owner-only unconfigured slot preview (never shown to regular visitors) */
          <div
            className={`w-full ${meta.innerMaxWidth} ${
              variant === 'rectangle' ? 'min-h-[244px]' : 'min-h-[78px]'
            } mx-auto rounded-xl border border-dashed border-[#6AA8B3] dark:border-[#246875] bg-[#DFF1F4]/60 dark:bg-[#0B2A30]/70 px-4 py-3 flex flex-col items-center justify-center text-center gap-1.5`}
          >
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#062B31] dark:text-white">
              <Megaphone className="w-4 h-4 text-[#C96E00] dark:text-[#FFB340]" />
              <span>{meta.titleAr}</span>
              <span className="font-mono text-[10px] text-[#265A63] dark:text-[#86C3CC]">({meta.sizeLabel})</span>
            </div>
            <p className="text-[11px] text-[#225159] dark:text-[#AEDAE0]">
              {siteSettings.adsEnabled
                ? 'مرئي لك كمالك فقط حتى يتم إدخال معرّف الناشر ومعرّف الوحدة في لوحة /admin.'
                : 'الإعلانات متوقفة حالياً من لوحة المالك (/admin).'}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
