import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { PropertiesPanelToggle } from './properties-panel-toggle';

const STORAGE_KEY = 'easylesson.board.propertiesHidden';

// Minimal api: pen tool active, nothing selected
function fakeApi() {
  const appState = {
    viewModeEnabled: false,
    openDialog: null,
    selectedElementIds: {},
    activeTool: { type: 'freedraw' },
    editingTextElement: null,
    openMenu: null,
  };
  return {
    getAppState: () => appState,
    onChange: vi.fn(() => () => {}),
    updateScene: vi.fn(),
  } as unknown as ExcalidrawImperativeAPI;
}

function renderInBoard(api: ExcalidrawImperativeAPI) {
  return render(
    <div>
      <div className="easylesson-board" data-testid="board" />
      <aside data-testid="excalidraw-vertical-toolbar">
        <button type="button" aria-pressed="true" aria-label="Pisak" />
      </aside>
      <PropertiesPanelToggle api={api} />
    </div>
  );
}

describe('PropertiesPanelToggle', () => {
  beforeEach(() => window.localStorage.clear());

  it('schowany panel: strzałka przy szynie pokazuje go z powrotem i zapisuje wybór', () => {
    window.localStorage.setItem(STORAGE_KEY, '1');
    renderInBoard(fakeApi());

    expect(screen.getByTestId('board').hasAttribute('data-props-hidden')).toBe(true);
    // no "Właściwości" label any more - only the arrow tab
    expect(screen.queryByText('Właściwości')).toBeNull();

    fireEvent.click(screen.getByTestId('properties-show'));

    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('0');
    expect(screen.getByTestId('board').hasAttribute('data-props-hidden')).toBe(false);
    expect(screen.queryByTestId('properties-show')).toBeNull();
  });

  it('bez narzędzia z panelem (kursor, nic nie zaznaczone) nic nie renderuje', () => {
    window.localStorage.setItem(STORAGE_KEY, '1');
    const api = fakeApi();
    (api.getAppState() as { activeTool: { type: string } }).activeTool.type = 'selection';
    renderInBoard(api);

    expect(screen.queryByTestId('properties-show')).toBeNull();
    expect(screen.queryByTestId('properties-hide')).toBeNull();
  });
});
