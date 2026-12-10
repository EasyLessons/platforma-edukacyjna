'use client';

/**
 * ============================================================================
 * PLIK: src/_new/features/board-engine/components/excalidraw-header.tsx
 * ============================================================================
 *
 * Nagłówek tablicy Excalidraw (układ jak na starym silniku):
 * 1. Lewy górny róg – karta (`header-left-card.tsx`): logo, przycisk panelu tablic, ⋮ = ustawienia
 *    tablicy, nazwa tablicy przy szerokim nagłówku. Przy otwartym panelu tablic (desktop) karty nie
 *    ma - panel ma własne logo, ⋮ i przycisk zamknięcia.
 * 2. Góra, środek – slot na JEDNĄ wyszukiwarkę wzorów. Samą SmartSearchBar renderuje `PanelLayer`
 *    portalem (tam jest wstawianie wzorów i karta CKE); nagłówek daje miejsce i wymiary kolumny.
 * 3. Prawy górny róg – karta (`header-right-card.tsx`): historia, osoby na tablicy, własny awatar,
 *    „Rozmowa” i czarny „Udostępnij” (jedyne wejście do udostępniania).
 *
 * Desktop: jedna siatka [lewa karta | wyszukiwarka | prawa karta] - nic na siebie nie wchodzi.
 * Szerokość mierzona na nagłówku i kolumnie (nie na oknie): przy wąskiej tablicy prawa karta
 * przechodzi na same ikony, a wyszukiwarka na kółko.
 * ============================================================================
 */

import { useState, useEffect, useCallback } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import {
  useWhiteboardUiMetrics,
  safeInset,
} from '@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics';
import { getUserAvatarColorClass, getUserInitials } from '@/_new/shared/hooks/use-user-avatar';
import type { BoardPanelsState, BoardPanelId } from '../panels/board-panels';
import { HeaderLeftCard } from './header-left-card';
import { HeaderRightCard, useBoardPresence } from './header-right-card';

// Header width (px, without the 16px side insets) below which the right card shows icons only
const COMPACT_HEADER_MAX = 900;
// ...and from which the left card shows the board name
const BOARD_NAME_MIN = 1200;
// Search slot: max column width, round button size, max width of the opened field
const SEARCH_COLUMN_MAX = 500;
const SEARCH_CIRCLE_DESKTOP = 56;
const SEARCH_CIRCLE_PHONE = 44;
const SEARCH_EXPANDED_MAX = 640;

export interface ExcalidrawHeaderProps {
  boardId: string;
  boardName?: string;
  workspaceId?: number | null;
  userRole?: 'owner' | 'editor' | 'viewer';
  isSidebarOpen?: boolean;
  onSidebarToggle?: () => void;
  onSettingsClick?: () => void;
  onShareClick?: () => void;
  panels: BoardPanelsState;
  available: readonly BoardPanelId[];
  guest?: { id: number; username: string };
  currentUser?: { id: number; username: string } | null;
  isHistoryOpen?: boolean;
  onToggleHistory?: () => void;
  /** API Excalidraw - stąd lista osób na tablicy (`appState.collaborators`). */
  api?: ExcalidrawImperativeAPI | null;
}

/** Width and horizontal centre (relative to the offset parent) of an element, via ResizeObserver. */
function useElementBox(el: HTMLElement | null) {
  const [box, setBox] = useState({ width: 0, center: 0 });
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      const center = el.offsetLeft + width / 2;
      setBox((prev) => (prev.width === width && prev.center === center ? prev : { width, center }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return box;
}

export function ExcalidrawHeader({
  boardId,
  boardName,
  workspaceId,
  userRole = 'editor',
  isSidebarOpen = false,
  onSidebarToggle,
  onSettingsClick,
  onShareClick,
  panels,
  available,
  guest,
  currentUser,
  onToggleHistory,
  api,
}: ExcalidrawHeaderProps) {
  const metrics = useWhiteboardUiMetrics();
  const [linkCopied, setLinkCopied] = useState(false);
  const [headerEl, setHeaderEl] = useState<HTMLDivElement | null>(null);
  const [slotEl, setSlotEl] = useState<HTMLDivElement | null>(null);
  const { width: headerWidth } = useElementBox(headerEl);
  const slotBox = useElementBox(slotEl);
  const others = useBoardPresence(api);

  const isPhone = metrics.isPhoneLayout;
  const isCompact = isPhone || (headerWidth > 0 && headerWidth < COMPACT_HEADER_MAX);
  // Panel tablic (desktop) ma logo, ⋮ i zamknięcie - druga karta byłaby duplikatem.
  // Renderuje się tylko przy przestrzeni roboczej (whiteboard/page.tsx).
  const showLeftCard = !(isSidebarOpen && !isPhone && !!workspaceId);

  const isDemo = boardId.startsWith('demo-') || !!guest;
  const homeHref = isDemo
    ? '/'
    : workspaceId
      ? `/dashboard?workspace=${workspaceId}`
      : '/dashboard';

  // Slot wyszukiwarki: PanelLayer renderuje w nim SmartSearchBar z wymiarami tej kolumny
  const canSearch = available.includes('search');
  const searchStore = panels.searchSlot;
  const fitWidth = isPhone ? 0 : slotBox.width > 0 ? slotBox.width : SEARCH_COLUMN_MAX;
  const compactSize = isPhone ? SEARCH_CIRCLE_PHONE : SEARCH_CIRCLE_DESKTOP;
  // Otwarte pole w trybie kółka: wyśrodkowane na kolumnie, nie dalej niż krawędzie nagłówka
  const roomAroundSlot = 2 * Math.min(slotBox.center, headerWidth - slotBox.center) - 16;
  const expandedWidth = isPhone
    ? '100%'
    : `${Math.max(240, Math.min(SEARCH_EXPANDED_MAX, roomAroundSlot))}px`;

  useEffect(() => {
    if (!canSearch || !slotEl) return;
    return () => searchStore.set(null);
  }, [searchStore, canSearch, slotEl]);

  useEffect(() => {
    if (!canSearch || !slotEl) return;
    searchStore.set({ element: slotEl, fit: { width: fitWidth, compactSize, expandedWidth } });
  }, [searchStore, canSearch, slotEl, fitWidth, compactSize, expandedWidth]);

  const copyBoardLink = useCallback(() => {
    try {
      void navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // fallback
    }
  }, []);

  const handleShareButton = useCallback(() => {
    if (onShareClick) {
      onShareClick();
    } else {
      copyBoardLink();
    }
  }, [onShareClick, copyBoardLink]);

  // Dane użytkownika do awatara
  const displayName = guest?.username || currentUser?.username || 'Użytkownik';
  const userId = guest?.id || currentUser?.id || 1;

  const leftCard = (
    <HeaderLeftCard
      isPhone={isPhone}
      isDemo={isDemo}
      homeHref={homeHref}
      boardName={boardName}
      showBoardName={!isPhone && headerWidth >= BOARD_NAME_MIN}
      isSidebarOpen={isSidebarOpen}
      onSidebarToggle={onSidebarToggle}
      onSettingsClick={onSettingsClick}
    />
  );

  const rightCard = (
    <HeaderRightCard
      isPhone={isPhone}
      isCompact={isCompact}
      others={others}
      displayName={displayName}
      userRole={userRole}
      avatarBg={getUserAvatarColorClass(userId)}
      initials={getUserInitials(displayName)}
      linkCopied={linkCopied}
      onShare={handleShareButton}
      onToggleHistory={onToggleHistory}
    />
  );

  if (isPhone) {
    return (
      <>
        {showLeftCard && (
          <div
            className="absolute z-[45] pointer-events-auto"
            style={{ top: safeInset(16, 'top'), left: safeInset(16, 'left') }}
            data-testid="header-left-card"
          >
            {leftCard}
          </div>
        )}
        <div
          className="absolute z-[45] pointer-events-auto"
          style={{ top: safeInset(16, 'top'), right: safeInset(16, 'right') }}
          data-testid="header-right-card"
        >
          {rightCard}
        </div>
        {/* Telefon: lupa pod logo (pion) albo obok (poziom); otwarte pole bierze cały wiersz */}
        {canSearch && (
          <div
            ref={setSlotEl}
            className="pointer-events-none absolute z-[45]"
            style={{
              top: safeInset(metrics.isPhonePortrait ? 76 : 16, 'top'),
              left: safeInset(metrics.isPhonePortrait ? 16 : 76, 'left'),
              right: safeInset(16, 'right'),
            }}
            data-testid="header-center-search"
          />
        )}
      </>
    );
  }

  // Desktop: kolumny boczne trzymają szerokość treści, środkowa (wyszukiwarka) bierze resztę,
  // max 500 px; przy wolnym miejscu siatka jest symetryczna, więc pasek stoi na środku.
  // z-[45]: wyniki wyszukiwania nad szyną narzędzi, zoomem i panelem właściwości (z-40).
  return (
    <div
      ref={setHeaderEl}
      className="pointer-events-none absolute z-[45] grid grid-cols-[minmax(max-content,1fr)_minmax(0,500px)_minmax(max-content,1fr)] items-start gap-3"
      style={{
        top: safeInset(16, 'top'),
        left: safeInset(16, 'left'),
        right: safeInset(16, 'right'),
      }}
    >
      {showLeftCard ? (
        <div className="pointer-events-auto justify-self-start" data-testid="header-left-card">
          {leftCard}
        </div>
      ) : (
        <div />
      )}
      {/* relative z-10: otwarte pole w trybie kółka może wyjść nad karty */}
      <div
        ref={setSlotEl}
        className="pointer-events-none relative z-10 flex min-w-0 justify-center"
        data-testid="header-center-search"
      />
      <div className="pointer-events-auto justify-self-end" data-testid="header-right-card">
        {rightCard}
      </div>
    </div>
  );
}
