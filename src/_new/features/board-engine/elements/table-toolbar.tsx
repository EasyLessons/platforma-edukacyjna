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
/** Approximate bar width (label + 4 buttons); only used to fall back on narrow boards. */
const TOOLBAR_APPROX_WIDTH = 440;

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

export function TableToolbar({ api, selection }: TableToolbarProps) {
  if (!api || !selection) return null;
  const { tableId, cell } = selection;
  // Centred row with two equal flex spacers; the left one has a minimum width, so the bar
  // stays centred on wide boards and moves right only when it would cover the properties panel.
  // On narrow boards the minimum shrinks (clamp) instead of pushing the bar off-screen.
  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-30 flex"
      style={{ top: safeInset(TOOLBAR_TOP, 'top') }}
    >
      <div
        aria-hidden
        className="grow basis-0"
        style={{
          minWidth: `clamp(16px, calc(100% - ${TOOLBAR_APPROX_WIDTH + 16}px), ${PROPS_PANEL_RIGHT_EDGE}px)`,
        }}
      />
      <div
        role="toolbar"
        aria-label="Tabela"
        data-testid="table-toolbar"
        className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-1 rounded-xl border border-gray-200 bg-white/95 p-1 text-sm shadow-[0_4px_12px_rgba(0,0,0,0.08)] backdrop-blur-xl"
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
      <div aria-hidden className="min-w-4 grow basis-0" />
    </div>
  );
}
