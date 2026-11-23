'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

interface DropdownProps {
  label: string;
  isActive?: boolean;
  align?: 'start' | 'end';
  id?: string;
  className?: string;
  children: React.ReactNode;
}

export function Dropdown({
  label,
  isActive = false,
  align = 'start',
  id,
  className = '',
  children,
}: DropdownProps) {
  const generatedId = useId();
  const panelId = id || `brim-dd-${generatedId.replace(/:/g, '')}`;

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const isHoverPreviewRef = useRef(false);

  const [isWide, setIsWide] = useState(true);
  const [supportsPopover, setSupportsPopover] = useState(true);
  const [isOpen, setIsOpen] = useState(false);

  const positionFallback = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel || typeof window === 'undefined') return;
    if (window.CSS?.supports?.('position-area', 'block-end')) return;

    const tr = trigger.getBoundingClientRect();
    // Measure opened popover panel bounds
    panel.style.left = '0px';
    panel.style.top = `${tr.bottom + 8}px`;
    const pr = panel.getBoundingClientRect();

    let left = align === 'end' ? tr.right - pr.width : tr.left;
    left = Math.max(12, Math.min(left, window.innerWidth - pr.width - 12));

    let top = tr.bottom + 8;
    if (top + pr.height > window.innerHeight - 12 && tr.top - pr.height - 8 > 12) {
      top = tr.top - pr.height - 8;
    }

    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
  }, [align]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasNativePopover =
      typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
    setSupportsPopover(hasNativePopover);

    const mq = window.matchMedia('(min-width: 1024px)');
    const syncLayout = () => {
      const wide = mq.matches;
      setIsWide(wide);
      const panel = panelRef.current;
      if (!panel) return;

      if (wide && hasNativePopover) {
        panel.setAttribute('popover', 'auto');
        panel.hidden = false;
      } else {
        panel.removeAttribute('popover');
        panel.hidden = true;
      }
      isHoverPreviewRef.current = false;
      setIsOpen(false);
    };

    syncLayout();
    mq.addEventListener('change', syncLayout);
    return () => mq.removeEventListener('change', syncLayout);
  }, []);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const handleBeforeToggle = (e: Event) => {
      const te = e as ToggleEvent;
      const openNow = te.newState === 'open';
      setIsOpen(openNow);
      if (!openNow) {
        isHoverPreviewRef.current = false;
      }
    };

    const handleToggle = (e: Event) => {
      const te = e as ToggleEvent;
      const openNow = te.newState === 'open';
      setIsOpen(openNow);
      if (openNow) {
        positionFallback();
      } else {
        isHoverPreviewRef.current = false;
      }
    };

    panel.addEventListener('beforetoggle', handleBeforeToggle);
    panel.addEventListener('toggle', handleToggle);
    return () => {
      panel.removeEventListener('beforetoggle', handleBeforeToggle);
      panel.removeEventListener('toggle', handleToggle);
    };
  }, [positionFallback]);

  const closeDropdown = useCallback(() => {
    const panel = panelRef.current;
    isHoverPreviewRef.current = false;
    if (!panel) return;
    if (isWide && supportsPopover) {
      try {
        if (panel.matches(':popover-open')) {
          (panel as HTMLElement & { hidePopover: () => void }).hidePopover();
        }
      } catch {
        setIsOpen(false);
      }
    } else {
      panel.hidden = true;
      setIsOpen(false);
    }
  }, [isWide, supportsPopover]);

  const openPopoverPreview = () => {
    const panel = panelRef.current as
      | (HTMLDivElement & { showPopover?: (opts?: { source?: HTMLElement }) => void })
      | null;
    const trigger = triggerRef.current;
    if (!panel || !trigger || !isWide || !supportsPopover) return;
    try {
      if (!panel.matches(':popover-open')) {
        isHoverPreviewRef.current = true;
        try {
          panel.showPopover?.({ source: trigger });
        } catch {
          panel.showPopover?.();
        }
      }
    } catch {
      // Ignore if already open or top-layer transition conflict
    }
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isWide || !supportsPopover || e.pointerType === 'touch') return;
    if (!window.matchMedia('(hover: hover)').matches) return;
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    openPopoverPreview();
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isWide || !supportsPopover || e.pointerType === 'touch') return;
    if (isHoverPreviewRef.current) {
      hoverTimerRef.current = window.setTimeout(() => {
        if (isHoverPreviewRef.current) {
          closeDropdown();
        }
      }, 95);
    }
  };

  const handleTriggerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const panel = panelRef.current;
    if (!panel) return;

    if (isWide && supportsPopover) {
      // Clicking while merely hover-previewed pins the popover open rather than toggling it closed
      if (isHoverPreviewRef.current && panel.matches(':popover-open')) {
        e.preventDefault();
        isHoverPreviewRef.current = false;
      }
      return;
    }

    // Fallback or narrow accordion disclosure toggle
    const nextOpen = !isOpen;
    panel.hidden = !nextOpen;
    setIsOpen(nextOpen);
    if (!isWide) return;
    positionFallback();
  };

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextFocus = e.relatedTarget as Node | null;
    if (nextFocus && !containerRef.current?.contains(nextFocus)) {
      closeDropdown();
    }
  };

  const handlePanelClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('a[href]')) {
      closeDropdown();
    }
  };

  return (
    <div
      ref={containerRef}
      className={`nav__item brim-dropdown ${align === 'end' ? 'brim-dropdown--end' : ''} ${className}`.trim()}
      data-open={isOpen ? 'true' : undefined}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onBlur={handleBlur}
    >
      <button
        ref={triggerRef}
        type="button"
        className="nav__link brim-dropdown__trigger"
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-current={isActive ? 'page' : undefined}
        popoverTarget={isWide && supportsPopover ? panelId : undefined}
        onClick={handleTriggerClick}
      >
        <span>{label}</span>
        <svg className="brim-dropdown__chev" viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M3 4.5l3 3 3-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <div
        ref={panelRef}
        id={panelId}
        className={`brim-dropdown__panel ${align === 'end' ? 'brim-dropdown__panel--end' : ''}`}
        hidden={isWide && supportsPopover ? undefined : !isOpen}
        onClick={handlePanelClick}
      >
        {children}
      </div>
    </div>
  );
}
