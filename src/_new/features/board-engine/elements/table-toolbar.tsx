'use client';

/**
 * Mini-pasek tabeli (etap B2): widoczny, gdy zaznaczona jest tabela (cała grupa albo komórka po wejściu
 * w grupę). Dodaje / usuwa wiersz i kolumnę - przy zaznaczonej komórce obok niej, inaczej na końcu.
 * Tekst komórki edytuje się natywnie (podwójne kliknięcie w komórkę). Viewer paska nie dostaje.
 */

import { useEffect, useState } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { createLogger } from '@/_new/lib/logger';
import { safeInset } from '@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics';
import { editTable, selectedTable, type TableEdit } from './table';

const log = createLogger('board-engine/table-toolbar');

// Layout: same band as the Excalidraw properties panel (top 84 / left 74 / ~220 px wide,
// see properties-panel-toggle.tsx and excalidraw-theme.css), so the bar keeps clear of it.
const TOOLBAR_TOP = 84;
const PROPS_PANEL_RIGHT_EDGE = 74 + 220 + 12;
/** Upper bound of the bar width (label with a cell, e.g. "TABELA · 10:10", plus 4 buttons). */
const TOOLBAR_MAX_WIDTH = 480;
/** Narrowest board on which the bar fits on top, right of the properties panel. */
export const TABLE_TOOLBAR_TOP_MIN_WIDTH = PROPS_PANEL_RIGHT_EDGE + TOOLBAR_MAX_WIDTH + 16;
/** Bottom placement keeps this far from both side edges (left tool rail: 16 + ~46 px + gap). */
export const TABLE_TOOLBAR_SIDE_CLEARANCE = 72;
/** Floor for the bottom max width on absurdly narrow boards (label + one button per row). */
const MIN_BOTTOM_WIDTH = 160;

export type TableToolbarPlacement = 'top' | 'bottom';

/**
 * Narrower boards (phone, laptop with the boards sidebar open) have no room on top: the bar
 * would cover the properties panel and the phone search button, so it goes to the bottom
 * status stack. Width 0 = not measured yet (SSR, jsdom) -> top.
 */
export function tableToolbarPlacement(boardWidth: number): TableToolbarPlacement {
  return boardWidth > 0 && boardWidth < TABLE_TOOLBAR_TOP_MIN_WIDTH ? 'bottom' : 'top';
}

/** Board width (clientWidth), updated by ResizeObserver; 0 until measured. */
export function useBoardWidth(board: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!board) return;
    const update = () => setWidth(board.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(board);
    return () => observer.disconnect();
  }, [board]);
  return width;
}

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
  /** 'top' = own row under the header; 'bottom' = bare bar for the board status stack. */
  placement?: TableToolbarPlacement;
  /** Bottom placement: max bar width in px (board width minus side clearance). */
  maxWidth?: number;
}

export function TableToolbar({ api, selection, placement = 'top', maxWidth }: TableToolbarProps) {
  if (!api || !selection) return null;
  const { tableId, cell } = selection;
  const bar = (
    <div
      role="toolbar"
      aria-label="Tabela"
      data-testid="table-toolbar"
      data-placement={placement}
      className="pointer-events-auto flex min-w-0 flex-wrap items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white/95 p-1 text-sm shadow-[0_4px_12px_rgba(0,0,0,0.08)] backdrop-blur-xl"
      style={
        placement === 'bottom' && maxWidth
          ? { maxWidth: Math.max(maxWidth, MIN_BOTTOM_WIDTH) }
          : undefined
      }
    >
      <span className="whitespace-nowrap px-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
        Tabela{cell ? ` · ${cell.row + 1}:${cell.col + 1}` : ''}
      </span>
      {BUTTONS.map(({ edit, label, title }) => (
        <button
          key={edit}
          type="button"
          title={title}
          data-testid={`table-${edit}`}
          onClick={() =>
            editTable(api, tableId, edit, cell).catch((error) =>
              log.error('Zmiana tabeli nie powiodła się', error)
            )
          }
          className="whitespace-nowrap rounded-md px-2 py-1 text-gray-800 hover:bg-gray-100"
        >
          {label}
        </button>
      ))}
    </div>
  );
  if (placement === 'bottom') return bar;
  // Top: centred row with two equal flex spacers; the left one is at least as wide as the
  // properties panel, so the bar moves right only when it would cover the panel. Used only on
  // boards >= TABLE_TOOLBAR_TOP_MIN_WIDTH, where the bar fits beside the panel.
  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-30 flex"
      style={{ top: safeInset(TOOLBAR_TOP, 'top') }}
    >
      <div aria-hidden className="grow basis-0" style={{ minWidth: PROPS_PANEL_RIGHT_EDGE }} />
      {bar}
      <div aria-hidden className="min-w-4 grow basis-0" />
    </div>
  );
}
