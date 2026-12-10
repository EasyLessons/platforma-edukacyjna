/**
 * Gdzie stoi mini-pasek tabeli: prostokąt tabeli na ekranie i miejsce na pasek nad nią
 * (albo pod nią, gdy nad tabelą jest nagłówek lub panel właściwości). Czyste funkcje - testy obok.
 */

import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState } from '@excalidraw/excalidraw/types';
import { tableCellData } from './table';

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Screen rect (px, relative to the board) of a table's cells; null when the table is gone. */
export function tableScreenRect(
  elements: readonly ExcalidrawElement[],
  appState: Pick<AppState, 'scrollX' | 'scrollY' | 'zoom'>,
  tableId: string
): Rect | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    if (el.isDeleted || tableCellData(el)?.tableId !== tableId) continue;
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + el.width);
    maxY = Math.max(maxY, el.y + el.height);
  }
  if (minX === Infinity) return null;
  // Excalidraw: screen = (scene + scroll) * zoom
  const z = appState.zoom.value;
  return {
    left: (minX + appState.scrollX) * z,
    top: (minY + appState.scrollY) * z,
    width: (maxX - minX) * z,
    height: (maxY - minY) * z,
  };
}

const intersects = (a: Rect, b: Rect) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

export interface PlaceOptions {
  /** Board size */
  boardWidth: number;
  boardHeight: number;
  /** Toolbar size (measured) */
  barWidth: number;
  barHeight: number;
  /** Nothing may go above this line (header band) */
  minTop: number;
  /** Space kept from the board edges */
  margin: number;
  /** Leftmost x for the bar (e.g. right of the tool rail); defaults to margin */
  minLeft?: number;
  /** Gap between the table and the bar */
  gap: number;
  /** UI to keep clear of (e.g. properties panel) */
  avoid: Rect[];
}

/**
 * Where the table bar goes: centred above the table; below it when there is no room above
 * (header band) or the spot hits other UI; then the same two spots shifted right of that UI;
 * always clamped inside the board.
 */
export function placeTableBar(table: Rect, o: PlaceOptions): { left: number; top: number } {
  const minLeft = o.minLeft ?? o.margin;
  const maxLeft = Math.max(minLeft, o.boardWidth - o.margin - o.barWidth);
  const maxTop = Math.max(o.minTop, o.boardHeight - o.margin - o.barHeight);
  const clampLeft = (v: number) => Math.min(Math.max(v, minLeft), maxLeft);
  const clampTop = (v: number) => Math.min(Math.max(v, o.minTop), maxTop);

  const centred = clampLeft(table.left + table.width / 2 - o.barWidth / 2);
  const above = table.top - o.gap - o.barHeight;
  const below = table.top + table.height + o.gap;
  const box = (left: number, top: number): Rect => ({
    left,
    top,
    width: o.barWidth,
    height: o.barHeight,
  });
  const inView = (top: number) => top >= o.minTop && top <= maxTop;
  const free = (left: number, top: number) => !o.avoid.some((r) => intersects(box(left, top), r));
  // right of every obstacle the bar would hit at this height
  const shifted = (top: number) =>
    clampLeft(
      Math.max(
        centred,
        ...o.avoid.filter((r) => intersects(box(centred, top), r)).map((r) => r.left + r.width + 8)
      )
    );

  for (const top of [above, below]) {
    if (inView(top) && free(centred, top)) return { left: centred, top };
  }
  for (const top of [above, below]) {
    const left = shifted(top);
    if (inView(top) && free(left, top)) return { left, top };
  }
  // No clean spot (table off-screen or boxed in): stay as close as possible, inside the board
  return { left: centred, top: clampTop(inView(above) ? above : below) };
}
