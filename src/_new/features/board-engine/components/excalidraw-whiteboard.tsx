'use client';

/**
 * Tablica Excalidraw gotowa do wstawienia na stronę (/whiteboard, /demo).
 *
 * Spina: tożsamość (zalogowany user albo gość demo) + połączenie (use-board-connection)
 * + `ExcalidrawBoard` ładowany przez `next/dynamic` z `ssr: false`. Nagłówek, sidebar
 * i ustawienia tablicy zostają na stronie, dookoła tego komponentu.
 */

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { useAuth } from '@/_new/lib/auth';
import {
  ACCESS_DENIED,
  DEMO_EXPIRED,
  SESSION_EXPIRED,
  useBoardConnection,
} from '../yjs/use-board-connection';
import type { BoardUser } from './excalidraw-board';
import { PanelLayer, availablePanels, useBoardPanels } from '../panels/board-panels';
import { useNoteElements, insertNote, NEW_NOTE_CONTENT } from '../elements/note';
import { PdfImport } from '../elements/pdf-import';
import { insertTable } from '../elements/table';
import {
  TABLE_TOOLBAR_SIDE_CLEARANCE,
  TableToolbar,
  tableToolbarPlacement,
  useBoardWidth,
  useSelectedTable,
} from '../elements/table-toolbar';
import { useSheetInsert } from '../templates/use-sheet-insert';
import { useElementLimit } from '../yjs/use-element-limit';
import { ExcalidrawHeader } from './excalidraw-header';
import { ExcalidrawVerticalToolbar } from './excalidraw-vertical-toolbar';
import { ExcalidrawZoomControls } from './excalidraw-zoom-controls';
import { PropertiesPanelToggle } from './properties-panel-toggle';
import {
  useWhiteboardUiMetrics,
  safeInset,
} from '@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics';
import { Eye, GraduationCap } from 'lucide-react';
import { ConfirmationModal } from '@/_new/shared/ui/confirmation-modal';
import { createLogger } from '@/_new/lib/logger';

const log = createLogger('board-engine/excalidraw-whiteboard');

/** Narzedzia dostepne, gdy tablica osiagnela limit elementow (nic nie dodaja). */
const TOOLS_ALLOWED_AT_LIMIT = new Set(['selection', 'lasso', 'eraser', 'hand', 'laser']);

/** Wspólny wygląd banerów statusu (limit, arkusz, połączenie). */
const STATUS_BANNER = 'rounded-lg bg-gray-900/85 px-4 py-2 text-center text-sm text-white shadow';

/**
 * Fonty Excalidraw z naszego serwera, nie z CDN (esm.sh) - szkoły bywają offline.
 * Pliki kopiuje scripts/copy-excalidraw-assets.mjs (predev/prebuild). Excalidraw liczy
 * adresy fontów przy pierwszym użyciu, więc wystarczy ustawić to przed jego załadowaniem.
 */
export const EXCALIDRAW_ASSET_PATH = '/excalidraw-assets/';
declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}
if (typeof window !== 'undefined') window.EXCALIDRAW_ASSET_PATH = EXCALIDRAW_ASSET_PATH;

const ExcalidrawBoard = dynamic(() => import('./excalidraw-board').then((m) => m.ExcalidrawBoard), {
  ssr: false,
  loading: () => <BoardLoading label="Ładowanie tablicy..." />,
});

export type BoardRole = 'owner' | 'editor' | 'viewer';

/**
 * Czyści tablicę tak, żeby zobaczyli to wszyscy: każdy żywy element dostaje `isDeleted`
 * z podbitą wersją (newElementWith), więc binding.pushLocal zapisuje tombstony do Y.Doc.
 * `resetScene` tylko zerował scenę lokalnie - Y.Doc zostawał pełny i po F5 wszystko wracało.
 * Jeden krok historii (IMMEDIATELY): Ctrl+Z przywraca elementy, też u innych.
 * Zwraca liczbę usuniętych elementów.
 */
export async function clearBoard(api: ExcalidrawImperativeAPI): Promise<number> {
  // Runtime Excalidraw only via dynamic import - this module is rendered with SSR
  const { newElementWith, CaptureUpdateAction } = await import('@excalidraw/excalidraw');
  const elements = api.getSceneElementsIncludingDeleted();
  const liveCount = elements.filter((el) => !el.isDeleted).length;
  if (liveCount === 0) return 0;
  api.updateScene({
    elements: elements.map((el) => (el.isDeleted ? el : newElementWith(el, { isDeleted: true }))),
    appState: { selectedElementIds: {}, selectedGroupIds: {}, editingGroupId: null },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return liveCount;
}

export interface ExcalidrawWhiteboardProps {
  boardId: string;
  userRole: BoardRole;
  boardName?: string;
  workspaceId?: number | null;
  /** Tożsamość gościa (demo). Bez niej używany jest zalogowany użytkownik. */
  guest?: { id: number; username: string };
  gridVisible?: boolean;
  /** Panel "Wzory" (SmartSearch) - ustawienie tablicy `smartsearch_visible`. */
  smartSearchVisible?: boolean;
  /** Panel "Tutor AI" - ustawienie tablicy `ai_enabled`. */
  aiEnabled?: boolean;
  /** Własny pionowy pasek narzędzi - ustawienie tablicy `toolbar_visible`. */
  toolbarVisible?: boolean;
  /** Arkusz CKE do wstawienia raz po otwarciu (id z templates/catalog.ts; z `?arkusz=` dashboardu). */
  sheetTemplateId?: string | null;
  /** Arkusz jest na tablicy - strona usuwa `?arkusz=` z adresu. */
  onSheetInserted?: () => void;
  /** Limit zywych elementow wg planu wlasciciela przestrzeni (null/brak = bez limitu); w demo stala z serwera demo. */
  elementLimit?: number | null;
  // Nawigacja / akcje nagłówka:
  isSidebarOpen?: boolean;
  onSidebarToggle?: () => void;
  onSettingsClick?: () => void;
  onShareClick?: () => void;
}

export function ExcalidrawWhiteboard(props: ExcalidrawWhiteboardProps) {
  // Nowa tablica = nowy dokument i nowe połączenie.
  return <BoardSession key={props.boardId} {...props} />;
}

function BoardSession({
  boardId,
  userRole,
  boardName,
  workspaceId,
  guest,
  gridVisible,
  smartSearchVisible = true,
  aiEnabled = true,
  toolbarVisible = true,
  sheetTemplateId,
  onSheetInserted,
  elementLimit,
  isSidebarOpen,
  onSidebarToggle,
  onSettingsClick,
  onShareClick,
}: ExcalidrawWhiteboardProps) {
  const { user, loading: authLoading } = useAuth();
  const metrics = useWhiteboardUiMetrics();
  const panels = useBoardPanels();
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [isFunctionPanelOpen, setIsFunctionPanelOpen] = useState(false);
  const readOnly = userRole === 'viewer';
  const available = useMemo(
    () => availablePanels({ readOnly, smartSearchVisible, aiEnabled }),
    [readOnly, smartSearchVisible, aiEnabled]
  );
  const notes = useNoteElements({ api, readOnly });
  const [sceneSynced, setSceneSynced] = useState(false);
  const markSceneSynced = useCallback(() => setSceneSynced(true), []);
  const tableSelection = useSelectedTable(api, readOnly);
  const [boardEl, setBoardEl] = useState<HTMLDivElement | null>(null);
  const boardWidth = useBoardWidth(boardEl);
  const tableToolbarAtBottom = tableToolbarPlacement(boardWidth) === 'bottom';
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const { startEditing } = notes;

  // Akcje paska narzędzi
  const handleInsertNote = useCallback(() => {
    if (!api || readOnly) return;
    void insertNote(api, NEW_NOTE_CONTENT).then(startEditing);
  }, [api, readOnly, startEditing]);

  const handleInsertTable = useCallback(() => {
    if (!api || readOnly) return;
    void insertTable(api);
  }, [api, readOnly]);

  const handleInsertPdf = useCallback(() => {
    if (readOnly) return;
    pdfInputRef.current?.click();
  }, [readOnly]);

  const handleToggleFunctionPanel = useCallback(() => {
    setIsFunctionPanelOpen((prev) => !prev);
  }, []);

  const handleToggleCalculator = useCallback(() => {
    panels.toggle('calculator');
  }, [panels]);

  // Clear board: confirmation modal, then tombstones synced through Y.Doc
  const [isClearOpen, setIsClearOpen] = useState(false);
  const handleClearCanvas = useCallback(() => {
    if (!api || readOnly) return;
    setIsClearOpen(true);
  }, [api, readOnly]);
  const closeClearModal = useCallback(() => setIsClearOpen(false), []);
  const confirmClearCanvas = useCallback(async () => {
    setIsClearOpen(false);
    if (!api || readOnly) return;
    try {
      await clearBoard(api);
    } catch (error) {
      log.error('Czyszczenie tablicy nie powiodło się', error);
    }
  }, [api, readOnly]);

  const connection = useBoardConnection({ boardId, userId: guest ? null : (user?.id ?? null) });
  const { authError, clearLocalCache } = connection;
  const limit = useElementLimit(connection.doc, elementLimit);
  const atLimit = limit.level === 'full' && !readOnly;

  // Pelna tablica: narzedzia rysujace wracaja do zaznaczania (gumka, przesuwanie, edycja dzialaja).
  useEffect(() => {
    if (!api || !atLimit) return;
    const guard = () => {
      const state = api.getAppState();
      if (state.newElement) return; // nie przerywamy trwajacego rysowania
      if (!TOOLS_ALLOWED_AT_LIMIT.has(state.activeTool.type)) {
        api.setActiveTool({ type: 'selection' });
      }
    };
    guard();
    return api.onChange(guard);
  }, [api, atLimit]);

  const sheetState = useSheetInsert({
    api,
    templateId: sheetTemplateId,
    // stan z serwera w scenie (tablica bez serwera - od razu)
    ready: sceneSynced && (!connection.isRemote || connection.hasSynced),
    readOnly,
    onDone: onSheetInserted,
  });

  useEffect(() => {
    if (authError === ACCESS_DENIED) clearLocalCache();
  }, [authError, clearLocalCache]);

  const me: BoardUser | null = guest
    ? { id: guest.id, name: guest.username }
    : user
      ? { id: user.id, name: user.username }
      : null;

  if (!me) {
    return (
      <BoardLoading
        label={authLoading ? 'Ładowanie tablicy...' : 'Zaloguj się, aby otworzyć tablicę.'}
      />
    );
  }

  // Nakładka do pierwszej synchronizacji, chyba że jest co pokazać z kopii lokalnej.
  // Demo (gość) nie czeka na serwer: tablica jest pusta albo dochodzi do niej synchronizacja w tle.
  const isWaitingForServer =
    connection.isRemote &&
    !guest &&
    !connection.hasSynced &&
    !connection.hasLocalContent &&
    !authError;
  const isOffline =
    connection.isRemote && !connection.isConnected && !isWaitingForServer && !authError;

  return (
    <div
      ref={setBoardEl}
      className="relative h-full w-full overflow-hidden"
      onDoubleClickCapture={notes.handleDoubleClickCapture}
    >
      {/* 1. Nagłówek 1:1 jak na starym silniku (karta lewa, centralny search, karta prawa) */}
      <ExcalidrawHeader
        boardId={boardId}
        boardName={boardName}
        workspaceId={workspaceId}
        userRole={userRole}
        isSidebarOpen={isSidebarOpen}
        onSidebarToggle={onSidebarToggle}
        onSettingsClick={onSettingsClick}
        onShareClick={onShareClick}
        panels={panels}
        available={available}
        guest={guest}
        currentUser={user}
      />

      {/* 1a. Viewer: informacja o trybie tylko do odczytu (środek u góry jest wolny - viewer
          nie ma wyszukiwarki; na telefonie w pionie pod kartami nagłówka) */}
      {readOnly && (
        <div
          role="status"
          data-testid="board-readonly-pill"
          className="pointer-events-none absolute left-1/2 z-40 flex h-10 -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-gray-200 bg-white/95 px-4 text-sm text-gray-600 shadow-[0_4px_12px_rgba(0,0,0,0.08)] backdrop-blur-xl"
          style={{ top: safeInset(metrics.isPhonePortrait ? 76 : 16, 'top') }}
        >
          <Eye className="h-4 w-4" aria-hidden />
          Tryb tylko do odczytu
        </div>
      )}

      {/* 2. Płótno Excalidraw */}
      <ExcalidrawBoard
        doc={connection.doc}
        awareness={connection.awareness}
        user={me}
        viewMode={readOnly}
        gridVisible={gridVisible}
        // Pliki w Storage tylko dla prawdziwych tablic; w demo obrazy zostaja w dokumencie.
        storageBoardId={connection.isRemote && !guest ? boardId : null}
        onApiReady={setApi}
        onSceneSynced={markSceneSynced}
        validateEmbeddable={notes.validateEmbeddable}
        renderEmbeddable={notes.renderEmbeddable}
        isFunctionPanelOpen={isFunctionPanelOpen}
        onFunctionPanelClose={() => setIsFunctionPanelOpen(false)}
      />

      {/* 2a. Chowanie panelu właściwości Excalidraw (kolor, grubość) */}
      {!readOnly && <PropertiesPanelToggle api={api} />}

      {/* 3. Własny pionowy pasek narzędzi (lewa strona); ustawienie tablicy "Toolbar" go chowa */}
      {toolbarVisible && (
        <ExcalidrawVerticalToolbar
          api={api}
          readOnly={readOnly}
          isFunctionPanelOpen={isFunctionPanelOpen}
          onToggleFunctionPanel={handleToggleFunctionPanel}
          onInsertNote={handleInsertNote}
          onInsertTable={handleInsertTable}
          onInsertPdf={handleInsertPdf}
          isCalculatorOpen={panels.isOpen('calculator')}
          onToggleCalculator={handleToggleCalculator}
          onClearCanvas={handleClearCanvas}
        />
      )}

      {/* 4. Kontrolki zoom i reset widoku (lewy dolny róg) */}
      <ExcalidrawZoomControls api={api} />

      {/* 5. Pływający przycisk Tutor AI (prawy dolny róg tablicy, nie okna - sidebar go nie przesuwa) */}
      {available.includes('chat') && !panels.isOpen('chat') && (
        <div
          className="absolute z-50 pointer-events-auto"
          style={{ right: safeInset(16, 'right'), bottom: safeInset(16, 'bottom') }}
        >
          <button
            type="button"
            onClick={() => panels.toggle('chat')}
            data-testid="panel-toggle-chat"
            aria-label="Tutor AI"
            title="Tutor AI"
            className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-gray-200 bg-white/95 text-sm font-semibold text-gray-800 shadow-[0_4px_12px_rgba(0,0,0,0.08)] backdrop-blur-xl transition-all hover:bg-gray-50 hover:text-blue-600 active:scale-95 ${
              metrics.isPhoneLayout ? 'w-11 px-0' : 'px-4'
            }`}
          >
            <GraduationCap className="h-5 w-5 text-blue-600" />
            {!metrics.isPhoneLayout && <span>Tutor AI</span>}
          </button>
        </div>
      )}

      {/* 6. Panele EasyLesson: SmartSearch, CardViewer, Calculator, Tutor AI (MathChatbot) */}
      <PanelLayer
        panels={panels}
        available={available}
        api={api}
        readOnly={readOnly}
        demo={!!guest}
      />

      {/* 8. Pasek narzędzi tabeli (na wąskiej tablicy - na dole, w stosie statusów) */}
      {!tableToolbarAtBottom && <TableToolbar api={api} selection={tableSelection} />}

      {/* 9. Ukryty input dla PDF */}
      {!readOnly && <PdfImport api={api} inputRef={pdfInputRef} />}

      {/* 9a. Potwierdzenie czyszczenia tablicy (kosz w pasku narzędzi) */}
      <ConfirmationModal
        isOpen={isClearOpen}
        onClose={closeClearModal}
        onConfirm={confirmClearCanvas}
        title="Wyczyścić tablicę?"
        message="Wszystkie elementy znikną u wszystkich osób na tej tablicy. Możesz to cofnąć przez Ctrl+Z."
        confirmText="Wyczyść"
        confirmVariant="destructive"
      />

      {isWaitingForServer && (
        <div className="absolute inset-0 z-10 bg-white/80">
          <BoardLoading label="Synchronizacja tablicy..." />
        </div>
      )}

      {/* 10. Statusy limitu, arkusza i połączenia - jeden stos na środku nad dolną krawędzią,
          kolejne banery stają jeden nad drugim zamiast na sztywnych bottom-* */}
      <div
        className="pointer-events-none absolute left-1/2 z-30 flex w-max max-w-[calc(100%-32px)] -translate-x-1/2 flex-col items-center gap-2"
        style={{ bottom: safeInset(72, 'bottom') }}
        data-testid="board-status-stack"
      >
        {!readOnly && limit.level !== 'none' && (
          <div role="status" data-testid="board-element-limit" className={STATUS_BANNER}>
            {limit.level === 'full'
              ? `Tablica osiągnęła limit ${limit.limit} elementów. Usuń coś (gumka działa), aby dodać nowe, albo przejdź na Premium.`
              : `Tablica się zapełnia: ${limit.count}/${limit.limit} elementów.`}
          </div>
        )}
        {(sheetState === 'loading' || sheetState === 'error') && (
          <div role="status" data-testid="sheet-status" className={STATUS_BANNER}>
            {sheetState === 'loading' ? 'Wczytywanie arkusza...' : 'Nie udało się wczytać arkusza.'}
          </div>
        )}
        {(authError || isOffline) && (
          <div role="status" data-testid="board-connection-banner" className={STATUS_BANNER}>
            {authError === ACCESS_DENIED
              ? 'Nie masz już dostępu do tej tablicy.'
              : authError === SESSION_EXPIRED
                ? 'Sesja wygasła. Zaloguj się ponownie - zmiany są zapisywane na tym urządzeniu.'
                : authError === DEMO_EXPIRED
                  ? 'Sesja demo wygasła. Zacznij nową z strony głównej.'
                  : guest
                    ? 'Brak połączenia z serwerem - tablica działa tylko u Ciebie.'
                    : 'Brak połączenia - zmiany zapiszą się po powrocie sieci.'}
          </div>
        )}
        {tableToolbarAtBottom && (
          <TableToolbar
            api={api}
            selection={tableSelection}
            placement="bottom"
            maxWidth={boardWidth - 2 * TABLE_TOOLBAR_SIDE_CLEARANCE}
          />
        )}
      </div>
    </div>
  );
}

function BoardLoading({ label }: { label: string }) {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="text-center">
        <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-blue-500" />
        <p className="text-gray-600">{label}</p>
      </div>
    </div>
  );
}
