'use client';

/**
 * Mini-pasek tabeli (etap B2): widoczny, gdy zaznaczona jest tabela (cała grupa albo komórka po wejściu
 * w grupę). Dodaje / usuwa wiersz i kolumnę - przy zaznaczonej komórce obok niej, inaczej na końcu.
 * Tekst komórki edytuje się natywnie (podwójne kliknięcie w komórkę). Viewer paska nie dostaje.
 *
 * Pasek wisi przy tabeli (jak menu kontekstowe): na środku nad nią, a gdy tam jest nagłówek albo
 * panel właściwości - pod nią (table-anchor.ts). Jedzie razem z tabelą przy przewijaniu i zoomie,
 * chowa się na czas przeciągania i zmiany rozmiaru.
 */

import { useEffect, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { createLogger } from '@/_new/lib/logger';
import { editTable, selectedTable, type TableEdit } from './table';
import { placeTableBar, tableScreenRect, type Rect } from './table-anchor';

const log = createLogger('board-engine/table-toolbar');

// Layout (px)
const GAP = 10; // table <-> bar
const MARGIN = 16; // board edges
const HEADER_FALLBACK_BOTTOM = 72; // header cards: 16 + 56
const HEADER_CARDS =
  '[data-testid="header-left-card"], [data-testid="header-center-search"], [data-testid="header-right-card"]';
const RAIL = '[data-testid="excalidraw-vertical-toolbar"]';
// Excalidraw properties panel (desktop and mobile mode) - the bar must not cover it
const AVOID = '.App-menu_top .App-menu__left, .App-bottom-bar .App-mobile-menu';

type Selection = ReturnType<typeof selectedTable>;

/** Zaznaczona tabela (śledzi `api.onChange`; null bez API albo w trybie tylko do odczytu). */
export function useSelectedTable(
  api: ExcalidrawImperativeAPI | null,
  readOnly: boolean
): Selection {
  const [selection, setSelection] = useState<Selection>(null);
  useEffect(() => {
    if (!api || readOnly) {
      setSelection(null);
      return;
    }
    return api.onChange((elements, appState) => {
      const next = selectedTable(elements, appState);
      setSelection((prev) =>
        prev?.tableId === next?.tableId &&
        prev?.cell?.row === next?.cell?.row &&
        prev?.cell?.col === next?.cell?.col
          ? prev
          : next
      );
    });
  }, [api, readOnly]);
  return selection;
}

const BUTTONS: { edit: TableEdit; label: string; title: string }[] = [
  { edit: 'add-row', label: '+ wiersz', title: 'Dodaj wiersz' },
  { edit: 'remove-row', label: '− wiersz', title: 'Usuń wiersz' },
  { edit: 'add-col', label: '+ kolumna', title: 'Dodaj kolumnę' },
  { edit: 'remove-col', label: '− kolumna', title: 'Usuń kolumnę' },
];

interface TableToolbarProps {
  api: ExcalidrawImperativeAPI | null;
  selection: Selection;
}

type Point = { left: number; top: number };

/** Rect of `el` relative to `origin` (null when not rendered). */
function relRect(el: Element | null, origin: DOMRect): Rect | null {
  const r = el?.getBoundingClientRect();
  if (!r || r.width === 0) return null;
  return { left: r.left - origin.left, top: r.top - origin.top, width: r.width, height: r.height };
}

export function TableToolbar({ api, selection }: TableToolbarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Point | null>(null);
  const tableId = selection?.tableId ?? null;
  const cellKey = selection?.cell ? `${selection.cell.row}:${selection.cell.col}` : '';

  // Follow the table: recompute on every scene/scroll/zoom change
  useEffect(() => {
    if (!api || !tableId) return;
    const update = () => {
      const bar = barRef.current;
      const board = bar?.offsetParent;
      if (!bar || !(board instanceof HTMLElement)) return;
      const appState = api.getAppState();
      let next: Point | null = null;
      if (!appState.selectedElementsAreBeingDragged && !appState.isResizing) {
        const origin = board.getBoundingClientRect();
        const canvas = relRect(board.querySelector('.excalidraw'), origin);
        const table = tableScreenRect(api.getSceneElements(), appState, tableId);
        if (table) {
          if (canvas) {
            table.left += canvas.left;
            table.top += canvas.top;
          }
          const headerBottom = Math.max(
            HEADER_FALLBACK_BOTTOM,
            ...[...board.querySelectorAll(HEADER_CARDS)].map((el) => {
              const r = relRect(el, origin);
              return r ? r.top + r.height : 0;
            })
          );
          const rail = relRect(board.querySelector(RAIL), origin);
          const avoid = [...board.querySelectorAll(AVOID)]
            .map((el) => relRect(el, origin))
            .filter((r): r is Rect => r !== null);
          next = placeTableBar(table, {
            boardWidth: board.clientWidth,
            boardHeight: board.clientHeight,
            barWidth: bar.offsetWidth,
            barHeight: bar.offsetHeight,
            minTop: headerBottom + 12,
            margin: MARGIN,
            minLeft: rail ? rail.left + rail.width + 8 : MARGIN,
            gap: GAP,
            avoid,
          });
          next = { left: Math.round(next.left), top: Math.round(next.top) };
        }
      }
      setPos((prev) => (prev?.left === next?.left && prev?.top === next?.top ? prev : next));
    };
    update();
    return api.onChange(update);
  }, [api, tableId, cellKey]);

  if (!api || !selection) return null;
  const { cell } = selection;
  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label="Tabela"
      data-testid="table-toolbar"
      className="pointer-events-auto absolute z-30 flex items-center gap-1 whitespace-nowrap rounded-xl border border-gray-200 bg-white/95 p-1 text-sm shadow-[0_4px_12px_rgba(0,0,0,0.08)] backdrop-blur-xl"
      // measured first (hidden), then placed next to the table
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
    >
      <span className="px-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
        Tabela{cell ? ` · ${cell.row + 1}:${cell.col + 1}` : ''}
      </span>
      {BUTTONS.map(({ edit, label, title }) => (
        <button
          key={edit}
          type="button"
          title={title}
          data-testid={`table-${edit}`}
          onClick={() =>
            editTable(api, selection.tableId, edit, cell).catch((error) =>
              log.error('Zmiana tabeli nie powiodła się', error)
            )
          }
          className="rounded-md px-2 py-1 text-gray-800 hover:bg-gray-100"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
