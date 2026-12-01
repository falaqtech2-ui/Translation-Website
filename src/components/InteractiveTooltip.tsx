import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';

export type TooltipAccent =
  | 'teal'
  | 'sky'
  | 'cobalt'
  | 'orange'
  | 'emerald'
  | 'indigo'
  | 'magenta';

export interface InteractiveTooltipProps {
  title: string;
  description: string;
  hint?: string;
  accent?: TooltipAccent;
  className?: string;
  disabled?: boolean;
  children: React.ReactNode;
}

const ACCENT_ICON_BG: Record<TooltipAccent, string> = {
  teal: 'bg-[#0D4A52] text-white dark:bg-[#136974]',
  sky: 'bg-[#0077B6] text-white dark:bg-[#0086C9]',
  cobalt: 'bg-[#005CB9] text-white dark:bg-[#0F72D6]',
  orange: 'bg-[#C96E00] text-white dark:bg-[#D97706]',
  emerald: 'bg-[#0C822E] text-white dark:bg-[#109838]',
  indigo: 'bg-[#2D2A7D] text-white dark:bg-[#4844AD]',
  magenta: 'bg-[#C4005B] text-white dark:bg-[#D80066]',
};

const ACCENT_HINT_TEXT: Record<TooltipAccent, string> = {
  teal: 'text-[#0D4A52] dark:text-[#7FE2EF]',
  sky: 'text-[#0069A3] dark:text-[#70D6FF]',
  cobalt: 'text-[#005CB9] dark:text-[#86BFFF]',
  orange: 'text-[#A65600] dark:text-[#FFC46B]',
  emerald: 'text-[#096B25] dark:text-[#6EE787]',
  indigo: 'text-[#2D2A7D] dark:text-[#B4B0FF]',
  magenta: 'text-[#A6004D] dark:text-[#FF8EC4]',
};

interface TooltipCoords {
  top: number;
  left: number;
  arrowLeft: number;
  placement: 'bottom' | 'top';
  ready: boolean;
}

export const InteractiveTooltip: React.FC<InteractiveTooltipProps> = ({
  title,
  description,
  hint,
  accent = 'teal',
  className = '',
  disabled = false,
  children,
}) => {
  const tooltipId = useId();
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const lastPointerTypeRef = useRef<string>('mouse');

  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords>({
    top: -9999,
    left: -9999,
    arrowLeft: 24,
    placement: 'bottom',
    ready: false,
  });

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeImmediately = useCallback(() => {
    clearTimers();
    setIsOpen(false);
    setCoords((prev) => ({ ...prev, ready: false }));
  }, [clearTimers]);

  const scheduleOpen = useCallback(
    (delayMs: number) => {
      if (disabled) return;
      clearTimers();
      openTimerRef.current = window.setTimeout(() => {
        setIsOpen(true);
      }, delayMs);
    },
    [clearTimers, disabled]
  );

  const scheduleClose = useCallback(() => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      setCoords((prev) => ({ ...prev, ready: false }));
    }, 65);
  }, [clearTimers]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || !tooltipRef.current) return;
    const triggerRect = triggerRef.current.getBoundingClientRect();
    const tipRect = tooltipRef.current.getBoundingClientRect();

    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 10;

    const triggerCenterX = triggerRect.left + triggerRect.width / 2;
    const tipWidth = tipRect.width || 272;
    const tipHeight = tipRect.height || 100;

    const fitsBelow = triggerRect.bottom + gap + tipHeight <= viewportH - margin;
    const fitsAbove = triggerRect.top - gap - tipHeight >= margin;
    const placement: 'bottom' | 'top' = fitsBelow || !fitsAbove ? 'bottom' : 'top';

    const top =
      placement === 'bottom'
        ? Math.min(viewportH - tipHeight - margin, triggerRect.bottom + gap)
        : Math.max(margin, triggerRect.top - tipHeight - gap);

    const rawLeft = triggerCenterX - tipWidth / 2;
    const maxLeft = Math.max(margin, viewportW - tipWidth - margin);
    const left = Math.min(maxLeft, Math.max(margin, rawLeft));

    const arrowLeft = Math.min(
      Math.max(18, triggerCenterX - left),
      Math.max(18, tipWidth - 18)
    );

    setCoords({ top, left, arrowLeft, placement, ready: true });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, title, description, hint, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleScrollOrResize = () => {
      closeImmediately();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeImmediately();
      }
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, closeImmediately]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  return (
    <>
      <span
        ref={triggerRef}
        className={`inline-flex items-center ${className}`}
        aria-describedby={isOpen ? tooltipId : undefined}
        onPointerEnter={(e) => {
          lastPointerTypeRef.current = e.pointerType || 'mouse';
          if (e.pointerType === 'touch') return;
          scheduleOpen(110);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'touch') return;
          scheduleClose();
        }}
        onPointerDown={(e) => {
          lastPointerTypeRef.current = e.pointerType || 'mouse';
          closeImmediately();
        }}
        onFocus={() => {
          if (lastPointerTypeRef.current === 'touch') return;
          scheduleOpen(75);
        }}
        onBlur={() => {
          closeImmediately();
        }}
      >
        {children}
      </span>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            dir="rtl"
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
            }}
            className={`fixed z-[40000] pointer-events-none w-max max-w-[min(300px,calc(100vw-24px))] transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
              coords.ready
                ? 'opacity-100 translate-y-0 scale-100'
                : coords.placement === 'bottom'
                ? 'opacity-0 -translate-y-1 scale-[0.98]'
                : 'opacity-0 translate-y-1 scale-[0.98]'
            }`}
          >
            {/* Caret Pointer */}
            <div
              aria-hidden="true"
              style={{ left: `${coords.arrowLeft}px` }}
              className={`absolute -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#F2FAFB] dark:bg-[#092328] border-[#78B5BF] dark:border-[#246C7A] ${
                coords.placement === 'bottom'
                  ? '-top-[5px] border-t border-l'
                  : '-bottom-[5px] border-b border-r'
              }`}
            />

            {/* Tooltip Body */}
            <div className="relative rounded-xl bg-[#F2FAFB] dark:bg-[#092328] border border-[#78B5BF] dark:border-[#246C7A] shadow-xl shadow-[#031417]/20 dark:shadow-black/60 px-3.5 py-2.5 text-right">
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${ACCENT_ICON_BG[accent]}`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </span>

                <div className="space-y-1 min-w-0 flex-1">
                  <div className="text-xs font-extrabold text-[#062B31] dark:text-white leading-snug">
                    {title}
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#1E4C54] dark:text-[#CBEFF4]">
                    {description}
                  </p>
                  {hint && (
                    <div
                      className={`pt-1 mt-1 border-t border-[#9CC8CF]/60 dark:border-[#1C5560] text-[10.5px] font-bold leading-snug ${ACCENT_HINT_TEXT[accent]}`}
                    >
                      {hint}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
