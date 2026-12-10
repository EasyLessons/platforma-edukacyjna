'use client';

/**
 * ============================================================================
 * PLIK: src/_new/features/board-engine/components/excalidraw-vertical-toolbar.tsx
 * ============================================================================
 *
 * Własny pionowy pasek narzędzi sterujący Excalidraw przez API (excalidrawAPI.setActiveTool).
 * Kolejność 1:1 jak na starym silniku:
 *   kursor, rączka, pisak, tekst, kształty (prostokąt/elipsa/romb/strzałka/linia w jednym
 *   rozwijanym przycisku), f(x), obraz, gumka | notatka, tabela, PDF, kalkulator
 *   (przy oknie < 815 px w menu „Więcej”) | cofnij, ponów | kosz.
 *
 * Skróty klawiszowe Excalidraw działają i synchronizują podświetlenie na pasku przez api.onChange.
 * Desktop: szyna wyśrodkowana między nagłówkiem a zoomem; telefon: pod kartami nagłówka,
 * przewijana. Szerokość zewnętrzna 46 px (px-1.5 w obu gęstościach), prawa krawędź na 62 px:
 * panel f(x) (excalidraw-board.tsx) stoi najbliżej 78 px od lewej, panel właściwości na 74 px.
 * Klocki, hook cofnij/ponów i pozycja: excalidraw-toolbar-parts.tsx.
 * ============================================================================
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import {
  MousePointer2,
  Hand,
  Pen,
  Type,
  TrendingUp,
  Image as ImageIcon,
  Eraser,
  StickyNote,
  Table as TableIcon,
  FileText,
  Calculator,
  Undo,
  Redo,
  Trash2,
  MoreVertical,
} from 'lucide-react';
import { useWhiteboardUiMetrics } from '@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics';
import {
  type ExcalidrawShapeType,
  type GroupAction,
  RAIL_SURFACE,
  ToolbarButton,
  MoreMenuItem,
  Divider,
  RailPopup,
  ShapeMenuItems,
  ShapeTriggerButton,
  isShapeTool,
  railDensity,
  railPositionStyle,
  useNativeHistory,
  useDismissPopup,
} from './excalidraw-toolbar-parts';

type RailMenu = 'shapes' | 'more';

// Scrollable list with a hidden scrollbar (globals .no-scrollbar forces overflow: hidden)
const RAIL_SCROLL =
  'overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

interface ExcalidrawVerticalToolbarProps {
  api: ExcalidrawImperativeAPI | null;
  readOnly?: boolean;
  // Panele i elementy
  isFunctionPanelOpen?: boolean;
  onToggleFunctionPanel?: () => void;
  onInsertNote?: () => void;
  onInsertTable?: () => void;
  onInsertPdf?: () => void;
  isCalculatorOpen?: boolean;
  onToggleCalculator?: () => void;
  onClearCanvas?: () => void;
}

export function ExcalidrawVerticalToolbar({
  api,
  readOnly = false,
  isFunctionPanelOpen = false,
  onToggleFunctionPanel,
  onInsertNote,
  onInsertTable,
  onInsertPdf,
  isCalculatorOpen = false,
  onToggleCalculator,
  onClearCanvas,
}: ExcalidrawVerticalToolbarProps) {
  const [activeTool, setActiveTool] = useState<string>('selection');
  const [selectedShape, setSelectedShape] = useState<ExcalidrawShapeType>('rectangle');
  const [openMenu, setOpenMenu] = useState<RailMenu | null>(null);
  const [menuTop, setMenuTop] = useState(0);
  const asideRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const shapeTriggerRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLDivElement>(null);

  const { windowHeight, isPhoneLayout, isPhonePortrait } = useWhiteboardUiMetrics();
  const { isCompactHeight, needsScroll } = railDensity(windowHeight, isPhoneLayout);

  // Undo/redo state and actions come from Excalidraw's own (hidden) buttons
  const history = useNativeHistory(api, asideRef, readOnly);

  // Active tool (incl. shortcuts R, P, E, H...) follows Excalidraw via onChange
  useEffect(() => {
    if (!api) return;
    const update = () => {
      try {
        const toolType = api.getAppState().activeTool.type;
        setActiveTool(toolType);
        if (isShapeTool(toolType)) setSelectedShape(toolType);
      } catch {
        // api mogło być w trakcie inicjalizacji
      }
    };
    update();
    return api.onChange(update);
  }, [api]);

  // Close the open popup on outside click, window resize or rail scroll
  const closeMenu = useCallback(() => setOpenMenu(null), []);
  useDismissPopup(
    openMenu !== null,
    popupRef,
    openMenu === 'shapes' ? shapeTriggerRef : moreTriggerRef,
    scrollRef,
    closeMenu
  );

  const toggleMenu = useCallback((menu: RailMenu, trigger: HTMLElement | null) => {
    const aside = asideRef.current;
    if (aside && trigger) {
      // Popup top relative to the <aside> padding box, aligned with its trigger
      setMenuTop(
        trigger.getBoundingClientRect().top - aside.getBoundingClientRect().top - aside.clientTop
      );
    }
    setOpenMenu((prev) => (prev === menu ? null : menu));
  }, []);

  const selectTool = useCallback(
    (type: string) => {
      if (!api) return;
      api.setActiveTool({ type: type as any });
      setActiveTool(type);
    },
    [api]
  );

  const selectShape = useCallback(
    (shape: ExcalidrawShapeType) => {
      setSelectedShape(shape);
      selectTool(shape);
      setOpenMenu(null);
    },
    [selectTool]
  );

  // Group 2: on the rail when the window is tall enough, otherwise in the "Więcej" popup
  const groupActions: GroupAction[] = [
    {
      icon: StickyNote,
      title: 'Wstaw notatkę',
      label: 'Notatka',
      testId: 'element-insert-note',
      editOnly: true,
      run: onInsertNote,
    },
    {
      icon: TableIcon,
      title: 'Wstaw tabelę',
      label: 'Tabela',
      testId: 'element-insert-table',
      editOnly: true,
      run: onInsertTable,
    },
    {
      icon: FileText,
      title: 'Wstaw PDF',
      label: 'Wstaw PDF',
      testId: 'element-insert-pdf',
      editOnly: true,
      run: onInsertPdf,
    },
    {
      icon: Calculator,
      title: 'Kalkulator',
      label: 'Kalkulator',
      testId: 'panel-toggle-calculator',
      active: isCalculatorOpen,
      run: onToggleCalculator,
    },
  ].filter((action) => !readOnly || !action.editOnly);

  const isShapeActive = isShapeTool(activeTool);

  return (
    <aside
      ref={asideRef}
      aria-label="Pasek narzędzi tablicy"
      className={`absolute z-40 pointer-events-auto flex flex-col select-none ${RAIL_SURFACE}`}
      style={railPositionStyle(isPhoneLayout, isPhonePortrait)}
      data-testid="excalidraw-vertical-toolbar"
      data-compact={isCompactHeight ? 'true' : 'false'}
    >
      <div
        ref={scrollRef}
        className={`flex min-h-0 flex-col items-center ${
          isCompactHeight ? 'p-1.5 gap-1' : 'px-1.5 py-2 gap-1.5'
        } ${needsScroll ? RAIL_SCROLL : ''}`}
        data-testid="vertical-toolbar-scroll"
      >
        {/* 1. Kursor (Selection) */}
        <ToolbarButton
          icon={MousePointer2}
          title="Kursor (V lub 1)"
          active={activeTool === 'selection'}
          onClick={() => selectTool('selection')}
        />

        {/* 2. Rączka (Hand) */}
        <ToolbarButton
          icon={Hand}
          title="Przesuwanie płótna (H lub Spacja)"
          active={activeTool === 'hand'}
          onClick={() => selectTool('hand')}
        />

        {/*
          Narzędzia edycji tylko z prawem zapisu. Viewer ich NIE dostaje (zamiast wyszarzenia),
          tak jak w trybie podglądu Excalidraw i jak sprawdzają testy e2e (brak f(x), notatki,
          tabeli i PDF u viewera).
        */}
        {!readOnly && (
          <>
            {/* 3. Pisak (Freedraw) */}
            <ToolbarButton
              icon={Pen}
              title="Pisak (P lub 7)"
              active={activeTool === 'freedraw'}
              onClick={() => selectTool('freedraw')}
            />

            {/* 4. Tekst (Text) */}
            <ToolbarButton
              icon={Type}
              title="Tekst (T lub 8)"
              active={activeTool === 'text'}
              onClick={() => selectTool('text')}
            />

            {/* 5. Kształty – rozwijany przycisk (popup renderowany przy <aside>, niżej) */}
            <div className="shrink-0" ref={shapeTriggerRef}>
              <ShapeTriggerButton
                shape={selectedShape}
                active={isShapeActive}
                expanded={openMenu === 'shapes'}
                onClick={() =>
                  isShapeActive
                    ? toggleMenu('shapes', shapeTriggerRef.current)
                    : selectTool(selectedShape)
                }
                onToggleMenu={() => toggleMenu('shapes', shapeTriggerRef.current)}
              />
            </div>

            {/* 6. f(x) – wykres funkcji */}
            <ToolbarButton
              icon={TrendingUp}
              title="Wykres funkcji f(x)"
              active={isFunctionPanelOpen}
              onClick={() => onToggleFunctionPanel?.()}
              testId="function-panel-toggle"
            />

            {/* 7. Obraz (Image) */}
            <ToolbarButton
              icon={ImageIcon}
              title="Wstaw obraz (9)"
              active={activeTool === 'image'}
              onClick={() => selectTool('image')}
            />

            {/* 8. Gumka (Eraser) */}
            <ToolbarButton
              icon={Eraser}
              title="Gumka (E lub 0)"
              active={activeTool === 'eraser'}
              onClick={() => selectTool('eraser')}
            />
          </>
        )}

        <Divider />

        {/* Grupa 2: Nasze elementy (w trybie kompaktowym chowane do menu Więcej) */}
        {!isCompactHeight ? (
          groupActions.map((action) => (
            <ToolbarButton
              key={action.testId}
              icon={action.icon}
              title={action.title}
              active={action.active}
              onClick={() => action.run?.()}
              testId={action.testId}
            />
          ))
        ) : (
          <div className="shrink-0" ref={moreTriggerRef}>
            <ToolbarButton
              icon={MoreVertical}
              title="Więcej narzędzi"
              active={openMenu === 'more'}
              onClick={() => toggleMenu('more', moreTriggerRef.current)}
              testId="vertical-toolbar-more"
            />
          </div>
        )}

        {!readOnly && (
          <>
            <Divider />

            {/* 14. Cofnij (Undo) – wyszarzone, gdy Excalidraw nie ma czego cofać */}
            <ToolbarButton
              icon={Undo}
              title="Cofnij (Ctrl+Z)"
              active={false}
              disabled={!history.canUndo}
              onClick={history.undo}
              testId="vertical-toolbar-undo"
            />

            {/* 15. Ponów (Redo) */}
            <ToolbarButton
              icon={Redo}
              title="Ponów (Ctrl+Y)"
              active={false}
              disabled={!history.canRedo}
              onClick={history.redo}
              testId="vertical-toolbar-redo"
            />

            <Divider />

            {/* 16. Kosz (Clear Canvas) */}
            <ToolbarButton
              icon={Trash2}
              title="Wyczyść tablicę"
              active={false}
              onClick={() => onClearCanvas?.()}
            />
          </>
        )}
      </div>

      {/* Popupy obok szyny: pozycja względem <aside>, więc przewijana lista ich nie przycina */}
      {openMenu === 'shapes' && !readOnly && (
        <RailPopup ref={popupRef} top={menuTop} className="min-w-[150px]">
          <ShapeMenuItems
            activeTool={activeTool}
            selectedShape={selectedShape}
            onSelect={selectShape}
          />
        </RailPopup>
      )}

      {openMenu === 'more' && isCompactHeight && (
        <RailPopup
          ref={popupRef}
          top={menuTop}
          className="min-w-[160px]"
          testId="vertical-toolbar-more-menu"
        >
          {groupActions.map((action) => (
            <MoreMenuItem
              key={action.testId}
              icon={action.icon}
              label={action.label}
              testId={action.testId}
              onClick={() => {
                setOpenMenu(null);
                action.run?.();
              }}
            />
          ))}
        </RailPopup>
      )}
    </aside>
  );
}
