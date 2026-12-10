/**
 * Czyszczenie tablicy (kosz w pasku narzędzi): tombstony z podbitą wersją jednym krokiem historii,
 * które binding Y.Doc przenosi do innych osób (resetScene tego nie robił - po F5 wszystko wracało).
 */

import { describe, it, expect, vi } from 'vitest';
import * as Y from 'yjs';
import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  newElementWith,
} from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { ExcalidrawYjsBinding, type StoredElement } from '../yjs/excalidraw-binding';
import { clearBoard } from './excalidraw-whiteboard';

// Mock API: scene with two live elements and one already deleted
function scene() {
  const [a, b, c] = convertToExcalidrawElements([
    { type: 'rectangle', x: 0, y: 0, width: 40, height: 40 },
    { type: 'ellipse', x: 80, y: 0, width: 40, height: 40 },
    { type: 'rectangle', x: 160, y: 0, width: 40, height: 40 },
  ]);
  const deleted = newElementWith(c, { isDeleted: true });
  const elements: ExcalidrawElement[] = [a, b, deleted];
  const updateScene = vi.fn();
  const api = {
    getSceneElementsIncludingDeleted: () => elements,
    updateScene,
  } as unknown as ExcalidrawImperativeAPI;
  return { api, updateScene, elements, deleted };
}

type SceneUpdate = { elements: ExcalidrawElement[]; captureUpdate: unknown };

describe('clearBoard', () => {
  it('oznacza żywe elementy jako usunięte z podbitą wersją, jednym krokiem historii', async () => {
    const { api, updateScene, elements, deleted } = scene();

    await expect(clearBoard(api)).resolves.toBe(2);

    expect(updateScene).toHaveBeenCalledTimes(1);
    const update = updateScene.mock.calls[0][0] as SceneUpdate;
    expect(update.captureUpdate).toBe(CaptureUpdateAction.IMMEDIATELY);
    expect(update.elements).toHaveLength(3);
    expect(update.elements.every((el) => el.isDeleted)).toBe(true);
    // live elements: new version (tombstone wins in reconcile and in binding.pushLocal)
    for (const before of elements.slice(0, 2)) {
      const after = update.elements.find((el) => el.id === before.id)!;
      expect(after.version).toBeGreaterThan(before.version);
    }
    // already deleted element is passed through unchanged
    expect(update.elements.find((el) => el.id === deleted.id)).toBe(deleted);
  });

  it('pusta tablica - bez updateScene (brak pustego kroku historii)', async () => {
    const updateScene = vi.fn();
    const api = {
      getSceneElementsIncludingDeleted: () => [],
      updateScene,
    } as unknown as ExcalidrawImperativeAPI;

    await expect(clearBoard(api)).resolves.toBe(0);
    expect(updateScene).not.toHaveBeenCalled();
  });

  it('tombstony przechodzą przez binding Y.Doc do drugiej osoby', async () => {
    const { api, updateScene, elements } = scene();
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    docA.on('update', (u: Uint8Array) => Y.applyUpdate(docB, u));
    const bindingA = new ExcalidrawYjsBinding(docA, 'a');
    const bindingB = new ExcalidrawYjsBinding(docB, 'b');
    bindingA.pushLocal(elements as unknown as StoredElement[]);
    expect(bindingB.getElements().filter((el) => !el.isDeleted)).toHaveLength(2);

    await clearBoard(api);
    const update = updateScene.mock.calls[0][0] as SceneUpdate;
    // the same path as ExcalidrawBoard.onChange -> flushPending -> pushLocal
    expect(bindingA.pushLocal(update.elements as unknown as StoredElement[])).toBe(2);

    expect(bindingB.getElements()).toHaveLength(3);
    expect(bindingB.getElements().every((el) => el.isDeleted)).toBe(true);
  });
});
