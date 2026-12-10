import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { TableToolbar } from './table-toolbar';
import { placeTableBar, tableScreenRect, type PlaceOptions } from './table-anchor';

const cell = (row: number, col: number, x: number, y: number, isDeleted = false) =>
  ({
    id: `c${row}${col}`,
    type: 'rectangle',
    x,
    y,
    width: 100,
    height: 40,
    isDeleted,
    customData: { kind: 'table-cell', tableId: 't1', row, col },
  }) as unknown as ExcalidrawElement;

describe('tableScreenRect', () => {
  it('scena -> ekran: (x + scroll) * zoom, bez usuniętych komórek', () => {
    const elements = [cell(0, 0, 100, 200), cell(0, 1, 200, 200), cell(1, 0, 100, 240, true)];
    const rect = tableScreenRect(
      elements,
      { scrollX: 50, scrollY: -100, zoom: { value: 2 } } as never,
      't1'
    );
    expect(rect).toEqual({ left: 300, top: 200, width: 400, height: 80 });
  });

  it('brak tabeli -> null', () => {
    expect(
      tableScreenRect([], { scrollX: 0, scrollY: 0, zoom: { value: 1 } } as never, 't1')
    ).toBeNull();
  });
});

describe('placeTableBar', () => {
  const opts: PlaceOptions = {
    boardWidth: 1200,
    boardHeight: 800,
    barWidth: 400,
    barHeight: 40,
    minTop: 84,
    margin: 16,
    minLeft: 74,
    gap: 10,
    avoid: [],
  };

  it('na środku nad tabelą', () => {
    expect(placeTableBar({ left: 400, top: 300, width: 300, height: 120 }, opts)).toEqual({
      left: 350,
      top: 250,
    });
  });

  it('tabela tuż pod nagłówkiem -> pasek pod tabelą', () => {
    expect(placeTableBar({ left: 400, top: 100, width: 300, height: 120 }, opts)).toEqual({
      left: 350,
      top: 230,
    });
  });

  it('panel właściwości zasłania nad i pod tabelą -> pasek obok panelu', () => {
    const avoid = [{ left: 74, top: 84, width: 220, height: 350 }];
    expect(
      placeTableBar({ left: 100, top: 300, width: 300, height: 120 }, { ...opts, avoid })
    ).toEqual({ left: 302, top: 250 });
  });

  it('tabela przy lewej krawędzi -> pasek nie wchodzi na szynę (minLeft)', () => {
    expect(placeTableBar({ left: 0, top: 300, width: 100, height: 50 }, opts).left).toBe(74);
  });

  it('tabela poza ekranem -> pasek dociśnięty do widoku', () => {
    const pos = placeTableBar({ left: 2000, top: 2000, width: 300, height: 120 }, opts);
    expect(pos.left).toBe(1200 - 16 - 400);
    expect(pos.top).toBe(800 - 16 - 40);
  });
});

describe('TableToolbar', () => {
  const api = {
    getAppState: () => ({ scrollX: 0, scrollY: 0, zoom: { value: 1 } }),
    getSceneElements: () => [cell(1, 1, 100, 200)],
    onChange: vi.fn(() => () => {}),
  } as unknown as ExcalidrawImperativeAPI;

  it('pokazuje etykietę komórki i przyciski; do pomiaru (jsdom bez layoutu) jest ukryty', () => {
    render(<TableToolbar api={api} selection={{ tableId: 't1', cell: { row: 1, col: 1 } }} />);
    const bar = screen.getByTestId('table-toolbar');
    expect(bar).toHaveTextContent('Tabela · 2:2');
    expect(screen.getByTestId('table-add-row')).toBeInTheDocument();
    expect(bar).toHaveStyle({ visibility: 'hidden' });
    expect(api.onChange).toHaveBeenCalled();
  });

  it('bez zaznaczonej tabeli nic nie renderuje', () => {
    render(<TableToolbar api={api} selection={null} />);
    expect(screen.queryByTestId('table-toolbar')).toBeNull();
  });
});
