'use client';

/**
 * Panele EasyLesson przy płótnie Excalidraw (etap B1, ADR silnika tablicy - "Decyzja 01.10.2026" pkt 4).
 *
 * `PanelLayer` - warstwa nad płótnem (`pointer-events: none`, klikalne są tylko panele):
 *   - wyszukiwarka wzorów (SmartSearch) - jedna, renderowana portalem w slot środkowej kolumny
 *     nagłówka (`ExcalidrawHeader` rejestruje slot w `panels.searchSlot`); stan wyszukiwania,
 *     wstawianie wzorów i karta CKE zostają tutaj;
 *   - okna kalkulatora i Tutora AI, karta wzorów, komunikat po wstawieniu.
 * Przyciski otwierające kalkulator i Tutora są w pasku narzędzi i w prawym dolnym rogu tablicy.
 * Stan otwarcia trzyma `useBoardPanels` u wspólnego rodzica (`excalidraw-whiteboard.tsx`).
 *
 * Panele reużywają komponentów starego silnika (`features/whiteboard`) - logika jest tam jedna.
 * Które panele są dostępne, decyduje rodzic (`availablePanels`: ustawienia tablicy + rola).
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { CalculatorTool } from '@/_new/features/whiteboard/components/toolbar/calculator-tool';
import {
  SmartSearchBar,
  type SmartSearchFit,
} from '@/_new/features/whiteboard/components/smartsearch/smart-search-bar';
import { CardViewer } from '@/_new/features/whiteboard/components/smartsearch/card-viewer';
import {
  MathChatbot,
  type ChatMessage,
} from '@/_new/features/whiteboard/components/toolbar/math-chatbot';
import type {
  CardResource,
  FormulaResource,
} from '@/_new/features/whiteboard/components/smartsearch/types';
import {
  useWhiteboardUiMetrics,
  safeInset,
} from '@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics';
import { useDailyCall } from '@/_new/features/voice-call';
import { createLogger } from '@/_new/lib/logger';
import { insertResources } from './insert-resources';
import { insertNote } from '../elements/note';

const log = createLogger('board-engine/board-panels');

export type BoardPanelId = 'calculator' | 'search' | 'chat';

/**
 * Panele dostępne na tablicy. Kalkulator - zawsze (nie zmienia tablicy, także viewer).
 * Wzory (SmartSearch) - ustawienie `smartsearch_visible` i rola z prawem edycji (jak w starym silniku).
 * Tutor AI - ustawienie `ai_enabled`; viewer rozmawia, ale nie wstawia odpowiedzi na tablicę.
 */
export function availablePanels(opts: {
  readOnly: boolean;
  smartSearchVisible: boolean;
  aiEnabled: boolean;
}): BoardPanelId[] {
  const panels: BoardPanelId[] = [];
  if (opts.smartSearchVisible && !opts.readOnly) panels.push('search');
  panels.push('calculator');
  if (opts.aiEnabled) panels.push('chat');
  return panels;
}

/** Miejsce w nagłówku, do którego trafia wyszukiwarka, i jej wymiary liczone od tego miejsca. */
export interface BoardSearchSlot {
  element: HTMLElement;
  fit: SmartSearchFit;
}

/**
 * Mały store na slot wyszukiwarki: nagłówek zapisuje, `PanelLayer` subskrybuje.
 * Zmiana rozmiaru kolumny odświeża tylko warstwę paneli, nie całą tablicę.
 */
export interface BoardSearchSlotStore {
  get: () => BoardSearchSlot | null;
  set: (slot: BoardSearchSlot | null) => void;
  subscribe: (listener: () => void) => () => void;
}

function createSearchSlotStore(): BoardSearchSlotStore {
  let value: BoardSearchSlot | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (slot) => {
      value = slot;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export interface BoardPanelsState {
  isOpen: (id: BoardPanelId) => boolean;
  toggle: (id: BoardPanelId) => void;
  close: (id: BoardPanelId) => void;
  searchSlot: BoardSearchSlotStore;
}

export function useBoardPanels(): BoardPanelsState {
  const [open, setOpen] = useState<ReadonlySet<BoardPanelId>>(() => new Set());
  const [searchSlot] = useState(createSearchSlotStore);

  const toggle = useCallback((id: BoardPanelId) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const close = useCallback((id: BoardPanelId) => {
    setOpen((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const isOpen = useCallback((id: BoardPanelId) => open.has(id), [open]);

  return { isOpen, toggle, close, searchSlot };
}

/** Rozmiar kontenera - panele przeciągalne pilnują, żeby nie wyjechać poza tablicę. */
function useContainerSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

const noSlot = () => null;

/**
 * Ctrl+K przy jednym zaznaczonym elemencie należy do edytora linku Excalidraw (akcja `hyperlink`).
 * Excalidraw robi stopPropagation na `document` (tam React podpina zdarzenia w Next App Router),
 * co nie zatrzymuje listenera wyszukiwarki na tym samym węźle - dlatego oddajemy skrót sami.
 */
export function isExcalidrawLinkShortcut(
  event: KeyboardEvent,
  api: ExcalidrawImperativeAPI | null
): boolean {
  const target = event.target;
  if (!api || !(target instanceof Element) || !target.closest('.excalidraw')) return false;
  // Excalidraw ignores shortcuts typed into its own inputs (text editing, link field)
  if (target.closest('input, textarea, [contenteditable="true"]')) return false;
  const { selectedElementIds } = api.getAppState();
  const selected = api
    .getSceneElements()
    .filter((el) => selectedElementIds[el.id] && !(el.type === 'text' && el.containerId));
  return selected.length === 1;
}

// Daily call panel (voice-call/components/call-panel.tsx): docked right-4 top-[84px], 360 px wide,
// from 640 px viewport (below that it is a bottom sheet)
const CALL_PANEL_DOCK_MIN_VIEWPORT = 640;
const CALL_PANEL_WIDTH = 360;
const NOTICE_EDGE = 16;
const NOTICE_GAP = 12;

/** Odstęp komunikatu od prawej krawędzi: przy rozmowie na komputerze - na lewo od okna rozmowy. */
export function noticeRightOffset(opts: { callActive: boolean; windowWidth: number }): number {
  return opts.callActive && opts.windowWidth >= CALL_PANEL_DOCK_MIN_VIEWPORT
    ? NOTICE_EDGE + CALL_PANEL_WIDTH + NOTICE_GAP
    : NOTICE_EDGE;
}

interface PanelLayerProps {
  panels: BoardPanelsState;
  available: readonly BoardPanelId[];
  /** API Excalidraw do wstawiania elementów; null, dopóki płótno się nie załadowało. */
  api: ExcalidrawImperativeAPI | null;
  /** Viewer: panele nie wstawiają niczego na tablicę. */
  readOnly?: boolean;
  /** Tablica demo (gość bez konta) - Tutor AI prosi o zalogowanie zamiast pytać `/api/chat`. */
  demo?: boolean;
}

export function PanelLayer({
  panels,
  available,
  api,
  readOnly = false,
  demo = false,
}: PanelLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const { width, height } = useContainerSize(layerRef);
  const metrics = useWhiteboardUiMetrics();
  const call = useDailyCall();
  const noticeRight = noticeRightOffset({
    callActive: call?.status === 'active',
    windowWidth: metrics.windowWidth,
  });
  const searchSlot = useSyncExternalStore(
    panels.searchSlot.subscribe,
    panels.searchSlot.get,
    noSlot
  );
  const [activeCard, setActiveCard] = useState<CardResource | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Rozmowa z Tutorem przeżywa zamknięcie panelu (jak w starym silniku)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  // MathChatbot jest memo i nie odświeża propsów-funkcji - wstawianie czyta API z refa
  const apiRef = useRef(api);
  apiRef.current = api;
  const shows = (id: BoardPanelId) => available.includes(id) && panels.isOpen(id);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const addFormulas = useCallback(
    async (formulas: FormulaResource[]) => {
      if (!api || formulas.length === 0) return;
      try {
        const added = await insertResources(api, formulas);
        setNotice(
          added === 0
            ? 'Nie udało się dodać wzoru'
            : added === 1
              ? `Dodano: ${formulas[0].title}`
              : `Dodano wzory: ${added}`
        );
      } catch (error) {
        log.error('Wstawianie wzoru nie powiodło się', error);
        setNotice('Nie udało się dodać wzoru');
      }
    },
    [api]
  );

  const addNote = useCallback((content: string) => {
    const current = apiRef.current;
    if (!current) return;
    const text = content.trim();
    if (!text) return;
    insertNote(current, text)
      .then(() => setNotice('Dodano odpowiedź na tablicę'))
      .catch((error) => {
        log.error('Wstawianie odpowiedzi Tutora nie powiodło się', error);
        setNotice('Nie udało się dodać odpowiedzi');
      });
  }, []);

  // Wybór karty zamyka wyszukiwarkę - karta żyje tu, nie w wyszukiwarce.
  const canAddFormulas = available.includes('search');

  return (
    // z-[46]: okna paneli (kalkulator, Tutor AI, karta CKE) nad nagłówkiem (z-[45]),
    // szyną narzędzi i zoomem (z-40), także po przeciągnięciu w ich miejsce
    <div
      ref={layerRef}
      className="pointer-events-none absolute inset-0 z-[46] overflow-hidden"
      data-testid="board-panel-layer"
    >
      {canAddFormulas &&
        searchSlot &&
        createPortal(
          // display: contents - wymiary bierze z kolumny nagłówka, klikalny jest sam pasek
          <div className="pointer-events-auto contents" data-testid="panel-search">
            <SmartSearchBar
              fit={searchSlot.fit}
              onFormulaSelect={(formula) => void addFormulas([formula])}
              onCardSelect={setActiveCard}
              shouldHandleShortcut={(event) => !isExcalidrawLinkShortcut(event, apiRef.current)}
            />
          </div>,
          searchSlot.element
        )}

      {activeCard && canAddFormulas && (
        <div className="pointer-events-auto" data-testid="panel-card-viewer">
          <CardViewer
            card={activeCard}
            onClose={() => setActiveCard(null)}
            onAddFormulas={(formulas) => void addFormulas(formulas)}
          />
        </div>
      )}

      {shows('calculator') && width > 0 && (
        <div className="absolute inset-0" data-testid="panel-calculator">
          <CalculatorTool
            canvasWidth={width}
            canvasHeight={height}
            onClose={() => panels.close('calculator')}
          />
        </div>
      )}

      {shows('chat') && width > 0 && (
        <div className="pointer-events-auto" data-testid="panel-chat">
          <MathChatbot
            defaultExpanded
            onCollapse={() => panels.close('chat')}
            canvasWidth={width}
            canvasHeight={height}
            onAddToBoard={readOnly ? undefined : addNote}
            messages={chatMessages}
            setMessages={setChatMessages}
            userRole={readOnly ? 'viewer' : 'editor'}
            isDemo={demo}
          />
        </div>
      )}

      {/* Komunikat pod prawą kartą nagłówka: pas na dole środka zostaje dla banerów statusu
          i przycisku powrotu; z-[110] - widoczny także nad kartą wzorów CKE (z-[100]).
          Przy rozmowie (okno Daily w tym samym rogu, z-[1100]) przesuwa się na lewo od niej. */}
      {notice && (
        <div
          role="status"
          data-testid="panel-notice"
          className="absolute z-[110] truncate rounded-lg bg-gray-900/85 px-4 py-2 text-sm text-white shadow"
          style={{
            top: safeInset(metrics.isPhoneLayout ? 72 : 84, 'top'),
            right: safeInset(noticeRight, 'right'),
            maxWidth: `min(360px, calc(100% - ${noticeRight + NOTICE_EDGE}px))`,
          }}
        >
          {notice}
        </div>
      )}
    </div>
  );
}
