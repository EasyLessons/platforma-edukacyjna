'use client';

/**
 * ============================================================================
 * PLIK: src/_new/features/board-engine/components/properties-panel-toggle.tsx
 * ============================================================================
 *
 * Chowanie natywnego panelu właściwości Excalidraw (kolor, grubość, przezroczystość, warstwy).
 * Excalidraw nie ma na to opcji - panel pokazuje się zawsze przy pisaku, kształcie albo
 * zaznaczeniu. Dlatego:
 *   - panel widoczny  -> mały przycisk „Schowaj” w jego prawym górnym rogu,
 *   - panel schowany  -> w tym samym miejscu przycisk „Właściwości” z kropką aktualnego koloru.
 * Wybór zapamiętany w localStorage.
 *
 * Dwa tryby Excalidraw (przełącza je sam, gdy edytor jest węższy niż 730 px - np. wysunięty
 * panel tablic na laptopie; nie da się tego wyłączyć w 0.18):
 *   - desktop: panel `.App-menu_top .App-menu__left`, chowany atrybutem `data-props-hidden`
 *     na `.easylesson-board` (CSS w excalidraw-theme.css),
 *   - mobile:  panel w dolnym pasku (`.App-mobile-menu`), widoczny tylko przy
 *     `appState.openMenu === 'shape'` - ustawiamy to przez API zamiast natywnego przycisku,
 *     który chowamy razem z natywnym paskiem narzędzi.
 * W obu trybach CSS stawia panel w tym samym miejscu: PANEL_TOP / PANEL_LEFT od lewego górnego
 * rogu tablicy (muszą się zgadzać z excalidraw-theme.css).
 * ============================================================================
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI, AppState } from '@excalidraw/excalidraw/types';
import { ChevronsLeft, Palette } from 'lucide-react';
import { Tooltip } from '@/_new/shared/ui/tooltip';

const STORAGE_KEY = 'easylesson.board.propertiesHidden';
// Panel position relative to the board (FixedSideContainer 16px + offsets from excalidraw-theme.css)
const PANEL_TOP = 84;
const PANEL_LEFT = 74;
const DESKTOP_PANEL = '.App-menu_top .App-menu__left';
const MOBILE_PANEL = '.App-bottom-bar .App-mobile-menu';

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHidden(hidden: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, hidden ? '1' : '0');
  } catch {
    // private mode / blocked storage - state lives only in memory
  }
}

/** Same rule Excalidraw uses (showSelectedShapeActions) to decide if the panel applies. */
function wantsShapeActions(appState: AppState): boolean {
  if (appState.viewModeEnabled || appState.openDialog?.name === 'elementLinkSelector') {
    return false;
  }
  const hasSelection = Object.values(appState.selectedElementIds).some(Boolean);
  const tool = appState.activeTool.type;
  if (tool === 'custom') return hasSelection;
  if (appState.editingTextElement) return true;
  if (tool !== 'selection' && tool !== 'eraser' && tool !== 'hand' && tool !== 'laser') {
    return true;
  }
  return hasSelection;
}

export function PropertiesPanelToggle({ api }: { api: ExcalidrawImperativeAPI | null }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);
  const [applicable, setApplicable] = useState(false);
  const [panelRight, setPanelRight] = useState<number | null>(null);
  const [strokeColor, setStrokeColor] = useState<string | null>(null);
  const hiddenRef = useRef(false);

  // Restore the saved choice after mount (localStorage is not available during SSR)
  useEffect(() => {
    const saved = readHidden();
    hiddenRef.current = saved;
    setHidden(saved);
  }, []);

  // Board element = sibling `.easylesson-board` inside the same relative wrapper
  // (Excalidraw loads dynamically, so it may appear after this component mounts)
  const getBoard = useCallback(
    () => rootRef.current?.parentElement?.querySelector<HTMLElement>('.easylesson-board') ?? null,
    []
  );

  const isMobileEditor = useCallback(
    () => !!getBoard()?.querySelector('.excalidraw--mobile'),
    [getBoard]
  );

  // Desktop: data attribute + CSS. Mobile: Excalidraw's own openMenu state.
  const syncPanel = useCallback(() => {
    const board = getBoard();
    if (board) {
      if (hiddenRef.current) board.setAttribute('data-props-hidden', '');
      else board.removeAttribute('data-props-hidden');
    }
    if (!api || !isMobileEditor()) return;
    const appState = api.getAppState();
    const wantOpen = !hiddenRef.current && wantsShapeActions(appState);
    if (wantOpen && appState.openMenu !== 'shape') {
      api.updateScene({ appState: { openMenu: 'shape' } });
    } else if (!wantOpen && appState.openMenu === 'shape') {
      api.updateScene({ appState: { openMenu: null } });
    }
  }, [api, getBoard, isMobileEditor]);

  // Follow tool / selection changes: is the panel relevant, current stroke colour, mobile menu
  useEffect(() => {
    if (!api) return;
    const update = () => {
      const appState = api.getAppState();
      const next = wantsShapeActions(appState);
      setApplicable((prev) => (prev === next ? prev : next));
      const color = appState.currentItemStrokeColor;
      setStrokeColor((prev) => (prev === color ? prev : color));
      syncPanel();
    };
    update();
    return api.onChange(update);
  }, [api, syncPanel]);

  useEffect(syncPanel, [hidden, syncPanel]);

  // Right edge of the visible panel (for the "Schowaj" button), relative to our wrapper
  useEffect(() => {
    const wrapper = rootRef.current?.parentElement;
    if (!wrapper) return;

    let resizeObserver: ResizeObserver | null = null;
    let observedPanel: Element | null = null;

    const measure = () => {
      const board = getBoard();
      const panel = board?.querySelector(isMobileEditor() ? MOBILE_PANEL : DESKTOP_PANEL) ?? null;
      const rect = panel?.getBoundingClientRect();
      const next =
        rect && rect.width > 0
          ? Math.round(rect.right - wrapper.getBoundingClientRect().left)
          : null;
      setPanelRight((prev) => (prev === next ? prev : next));
      if (panel !== observedPanel && typeof ResizeObserver !== 'undefined') {
        resizeObserver?.disconnect();
        observedPanel = panel;
        if (panel) {
          resizeObserver = new ResizeObserver(measure);
          resizeObserver.observe(panel);
        }
      }
    };

    measure();
    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(wrapper, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    window.addEventListener('resize', measure);
    return () => {
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [getBoard, isMobileEditor]);

  const toggle = useCallback(() => {
    const next = !hiddenRef.current;
    hiddenRef.current = next;
    writeHidden(next);
    setHidden(next);
  }, []);

  if (!applicable) return <div ref={rootRef} className="contents" />;

  return (
    <div ref={rootRef} className="contents">
      {!hidden && panelRight !== null && (
        <div className="absolute z-40" style={{ top: PANEL_TOP + 6, left: panelRight - 30 }}>
          <Tooltip content="Schowaj właściwości" position="right">
            <button
              type="button"
              onClick={toggle}
              aria-label="Schowaj właściwości"
              data-testid="properties-hide"
              className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
            >
              <ChevronsLeft size={14} />
            </button>
          </Tooltip>
        </div>
      )}
      {hidden && (
        <div className="absolute z-40" style={{ top: PANEL_TOP, left: PANEL_LEFT }}>
          <Tooltip content="Pokaż właściwości (kolor, grubość)" position="right">
            <button
              type="button"
              onClick={toggle}
              aria-label="Pokaż właściwości"
              data-testid="properties-show"
              className="flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 shadow-[0_1px_4px_rgba(0,0,0,0.12)] transition-colors hover:bg-gray-50"
            >
              <Palette size={14} className="text-gray-500" />
              <span>Właściwości</span>
              {strokeColor && (
                <span
                  aria-hidden
                  className="h-3 w-3 rounded-full ring-1 ring-black/10"
                  style={{ backgroundColor: strokeColor }}
                />
              )}
            </button>
          </Tooltip>
        </div>
      )}
    </div>
  );
}
