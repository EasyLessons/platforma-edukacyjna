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
 *   - panel schowany  -> mała strzałka „›” przy pionowej szynie, na wysokości aktywnego
 *     narzędzia (przycisk z aria-pressed w excalidraw-vertical-toolbar.tsx).
 * Wybór zapamiętany w localStorage, osobno dla komputera i telefonu. Na telefonie panel jest
 * domyślnie schowany: otwarty zajmuje pół ekranu i zasłania środek płótna przy każdym wyborze
 * narzędzia (tak samo jak natywny Excalidraw, który pokazuje go dopiero na żądanie).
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
import { ChevronRight, ChevronsLeft } from 'lucide-react';
import { Tooltip } from '@/_new/shared/ui/tooltip';
import { useWhiteboardUiMetrics } from '@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics';

const STORAGE_KEY = 'easylesson.board.propertiesHidden';
const PHONE_STORAGE_KEY = 'easylesson.board.propertiesHidden.phone';
// Panel position relative to the board (FixedSideContainer 16px + offsets from excalidraw-theme.css)
const PANEL_TOP = 84;
const PANEL_LEFT = 74;
const DESKTOP_PANEL = '.App-menu_top .App-menu__left';
const MOBILE_PANEL = '.App-bottom-bar .App-mobile-menu';
const ACTIVE_TOOL = '[data-testid="excalidraw-vertical-toolbar"] [aria-pressed="true"]';
// Height of the "show" arrow tab
const TAB_HEIGHT = 32;

type Point = { top: number; left: number };

// Desktop: shown unless hidden ('1'). Phone: hidden unless shown ('0').
function readHidden(phone: boolean): boolean {
  try {
    const saved = window.localStorage.getItem(phone ? PHONE_STORAGE_KEY : STORAGE_KEY);
    return phone ? saved !== '0' : saved === '1';
  } catch {
    return phone;
  }
}

function writeHidden(phone: boolean, hidden: boolean) {
  try {
    window.localStorage.setItem(phone ? PHONE_STORAGE_KEY : STORAGE_KEY, hidden ? '1' : '0');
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
  const [tabPos, setTabPos] = useState<Point | null>(null);
  const hiddenRef = useRef(false);
  const { isPhoneLayout } = useWhiteboardUiMetrics();

  // Restore the saved choice after mount (localStorage is not available during SSR)
  // and again when the layout switches between desktop and phone
  useEffect(() => {
    const saved = readHidden(isPhoneLayout);
    hiddenRef.current = saved;
    setHidden(saved);
  }, [isPhoneLayout]);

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
      syncPanel();
    };
    update();
    return api.onChange(update);
  }, [api, syncPanel]);

  useEffect(syncPanel, [hidden, syncPanel]);

  // Positions relative to our wrapper: right edge of the visible panel ("Schowaj" button)
  // and the spot next to the active rail tool ("show" arrow)
  useEffect(() => {
    const wrapper = rootRef.current?.parentElement;
    if (!wrapper) return;

    let resizeObserver: ResizeObserver | null = null;
    let observedPanel: Element | null = null;

    const measure = () => {
      const board = getBoard();
      const panel = board?.querySelector(isMobileEditor() ? MOBILE_PANEL : DESKTOP_PANEL) ?? null;
      const origin = wrapper.getBoundingClientRect();
      const rect = panel?.getBoundingClientRect();
      const next = rect && rect.width > 0 ? Math.round(rect.right - origin.left) : null;
      setPanelRight((prev) => (prev === next ? prev : next));

      const tool = wrapper.querySelector(ACTIVE_TOOL)?.getBoundingClientRect();
      const rail = wrapper
        .querySelector('[data-testid="excalidraw-vertical-toolbar"]')
        ?.getBoundingClientRect();
      const tab: Point | null =
        tool && rail && tool.height > 0
          ? {
              top: Math.round(tool.top + tool.height / 2 - TAB_HEIGHT / 2 - origin.top),
              left: Math.round(rail.right - origin.left + 4),
            }
          : null;
      setTabPos((prev) => (prev?.top === tab?.top && prev?.left === tab?.left ? prev : tab));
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
      attributeFilter: ['class', 'aria-pressed'],
    });
    window.addEventListener('resize', measure);
    // the rail can scroll on short screens
    wrapper.addEventListener('scroll', measure, true);
    return () => {
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measure);
      wrapper.removeEventListener('scroll', measure, true);
    };
  }, [getBoard, isMobileEditor]);

  const toggle = useCallback(() => {
    const next = !hiddenRef.current;
    hiddenRef.current = next;
    writeHidden(isPhoneLayout, next);
    setHidden(next);
  }, [isPhoneLayout]);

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
        <div className="absolute z-40" style={tabPos ?? { top: PANEL_TOP, left: PANEL_LEFT - 8 }}>
          <Tooltip content="Pokaż właściwości (kolor, grubość)" position="right">
            <button
              type="button"
              onClick={toggle}
              aria-label="Pokaż właściwości"
              data-testid="properties-show"
              className="flex w-5 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-500 shadow-[0_1px_4px_rgba(0,0,0,0.12)] transition-colors hover:bg-gray-50 hover:text-gray-800"
              style={{ height: TAB_HEIGHT }}
            >
              <ChevronRight size={14} />
            </button>
          </Tooltip>
        </div>
      )}
    </div>
  );
}
