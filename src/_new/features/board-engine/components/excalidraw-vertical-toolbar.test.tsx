/**
 * ExcalidrawVerticalToolbar - szyna narzędzi: podświetlenie aktywnego narzędzia z api.onChange,
 * cofnij/ponów przez natywne (ukryte) przyciski Excalidraw tej tablicy, tryb kompaktowy
 * z menu "Więcej", popupy poza przewijaną listą i pozycja na telefonie.
 * Excalidraw jest zastąpiony atrapą api; metryki UI liczone z prawdziwego okna jsdom.
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { ExcalidrawVerticalToolbar } from './excalidraw-vertical-toolbar';

const ACTIVE_CLASS = 'bg-blue-500/20';

function makeApi(initialTool = 'selection') {
  let tool = initialTool;
  const listeners = new Set<() => void>();
  const api = {
    getAppState: () => ({ activeTool: { type: tool } }),
    onChange: (cb: () => void) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    setActiveTool: vi.fn(({ type }: { type: string }) => {
      tool = type;
    }),
  };
  const emit = (nextTool?: string) => {
    if (nextTool) tool = nextTool;
    act(() => listeners.forEach((cb) => cb()));
  };
  return { api: api as unknown as ExcalidrawImperativeAPI, raw: api, emit };
}

function setWindow(width: number, height: number, coarse = false) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
  Object.defineProperty(window, 'innerHeight', {
    value: height,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: coarse && query === '(pointer: coarse)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

/** Toolbar next to a fake board that holds Excalidraw's native undo/redo buttons. */
function renderWithBoard(
  api: ExcalidrawImperativeAPI,
  native: { undoDisabled: boolean; redoDisabled: boolean },
  props: Partial<React.ComponentProps<typeof ExcalidrawVerticalToolbar>> = {}
) {
  const onNativeUndo = vi.fn();
  const onNativeRedo = vi.fn();
  render(
    <div>
      <div className="easylesson-board">
        <button type="button" data-testid="button-undo" disabled={native.undoDisabled} />
        <button type="button" data-testid="button-redo" disabled={native.redoDisabled} />
      </div>
      <ExcalidrawVerticalToolbar api={api} {...props} />
    </div>
  );
  // Native DOM listeners: the test flips `disabled` directly, like Excalidraw's re-render does
  screen.getByTestId('button-undo').addEventListener('click', onNativeUndo);
  screen.getByTestId('button-redo').addEventListener('click', onNativeRedo);
  return { onNativeUndo, onNativeRedo };
}

const rail = () => screen.getByTestId('excalidraw-vertical-toolbar');

describe('ExcalidrawVerticalToolbar', () => {
  afterEach(() => setWindow(1024, 900));

  it('podświetla narzędzie zmienione skrótem (api.onChange), także kształt w rozwijanym przycisku', () => {
    setWindow(1440, 900);
    const { api, emit } = makeApi();
    render(<ExcalidrawVerticalToolbar api={api} />);

    expect(screen.getByRole('button', { name: /^Kursor/ }).className).toContain(ACTIVE_CLASS);

    emit('freedraw');
    expect(screen.getByRole('button', { name: /^Pisak/ }).className).toContain(ACTIVE_CLASS);
    expect(screen.getByRole('button', { name: /^Kursor/ }).className).not.toContain(ACTIVE_CLASS);

    emit('ellipse');
    const shapes = screen.getByTestId('vertical-toolbar-shapes');
    expect(shapes).toHaveAccessibleName(/^Kształt: Elipsa/);
    expect(shapes.className).toContain(ACTIVE_CLASS);
  });

  it('cofnij/ponów: stan i kliknięcie z natywnych przycisków tej tablicy', async () => {
    setWindow(1440, 900);
    const user = userEvent.setup();
    const { api, emit } = makeApi();
    const { onNativeUndo, onNativeRedo } = renderWithBoard(api, {
      undoDisabled: true,
      redoDisabled: false,
    });

    const undo = screen.getByTestId('vertical-toolbar-undo');
    const redo = screen.getByTestId('vertical-toolbar-redo');
    expect(undo).toBeDisabled();
    expect(undo.className).toContain('opacity-30');
    expect(redo).toBeEnabled();

    await user.click(redo);
    expect(onNativeRedo).toHaveBeenCalledTimes(1);

    // Excalidraw enables its undo after a change -> the rail follows on the next onChange
    (screen.getByTestId('button-undo') as HTMLButtonElement).disabled = false;
    emit();
    expect(undo).toBeEnabled();
    await user.click(undo);
    expect(onNativeUndo).toHaveBeenCalledTimes(1);
  });

  it('bez natywnych przycisków cofnij/ponów są wyszarzone i nic nie wysyłają', () => {
    setWindow(1440, 900);
    const { api } = makeApi();
    const keydown = vi.fn();
    document.addEventListener('keydown', keydown);
    render(<ExcalidrawVerticalToolbar api={api} />);

    expect(screen.getByTestId('vertical-toolbar-undo')).toBeDisabled();
    expect(screen.getByTestId('vertical-toolbar-redo')).toBeDisabled();
    expect(keydown).not.toHaveBeenCalled();
    document.removeEventListener('keydown', keydown);
  });

  it('wysokie okno: notatka, tabela, PDF i kalkulator bezpośrednio na szynie', () => {
    setWindow(1440, 900);
    const { api } = makeApi();
    render(<ExcalidrawVerticalToolbar api={api} />);

    expect(rail()).toHaveAttribute('data-compact', 'false');
    expect(screen.getByTestId('element-insert-note')).toBeInTheDocument();
    expect(screen.getByTestId('panel-toggle-calculator')).toBeInTheDocument();
    expect(screen.queryByTestId('vertical-toolbar-more')).not.toBeInTheDocument();
    // Desktop with room: no scroll container, so right-side tooltips are not clipped
    expect(screen.getByTestId('vertical-toolbar-scroll').className).not.toContain(
      'overflow-y-auto'
    );
  });

  it('okno 700 px: tryb kompaktowy, elementy w menu "Więcej" poza przewijaną listą', async () => {
    setWindow(1280, 700);
    const user = userEvent.setup();
    const onInsertNote = vi.fn();
    const { api } = makeApi();
    render(<ExcalidrawVerticalToolbar api={api} onInsertNote={onInsertNote} />);

    expect(rail()).toHaveAttribute('data-compact', 'true');
    expect(screen.queryByTestId('element-insert-note')).not.toBeInTheDocument();

    await user.click(screen.getByTestId('vertical-toolbar-more'));
    const menu = screen.getByTestId('vertical-toolbar-more-menu');
    expect(menu.parentElement).toBe(rail());
    expect(screen.getByTestId('vertical-toolbar-scroll').contains(menu)).toBe(false);

    await user.click(within(menu).getByTestId('element-insert-note'));
    expect(onInsertNote).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('vertical-toolbar-more-menu')).not.toBeInTheDocument();
  });

  it('menu kształtów: wybór ustawia narzędzie, klik poza menu je zamyka', async () => {
    setWindow(1440, 900);
    const user = userEvent.setup();
    const { api, raw } = makeApi();
    render(<ExcalidrawVerticalToolbar api={api} />);

    await user.click(screen.getByTestId('vertical-toolbar-shapes-menu'));
    await user.click(within(rail()).getByRole('button', { name: /^Romb/ }));
    expect(raw.setActiveTool).toHaveBeenLastCalledWith({ type: 'diamond' });
    expect(screen.queryByRole('button', { name: /^Romb/ })).not.toBeInTheDocument();

    await user.click(screen.getByTestId('vertical-toolbar-shapes-menu'));
    expect(screen.getByRole('button', { name: /^Linia/ })).toBeInTheDocument();
    await user.click(document.body);
    expect(screen.queryByRole('button', { name: /^Linia/ })).not.toBeInTheDocument();
  });

  it('telefon w pionie: szyna pod kartami nagłówka i przewijana', () => {
    setWindow(390, 844, true);
    const { api } = makeApi();
    render(<ExcalidrawVerticalToolbar api={api} />);

    expect(rail().style.top).toContain('132px');
    expect(rail().style.transform).toBe('');
    const scroller = screen.getByTestId('vertical-toolbar-scroll');
    expect(scroller.className).toContain('overflow-y-auto');
    // globals .no-scrollbar has overflow: hidden !important and would block scrolling
    expect(scroller.className).not.toContain('no-scrollbar');
  });

  it('podgląd (readOnly): bez narzędzi edycji i bez cofnij/ponów', () => {
    setWindow(1440, 900);
    const { api } = makeApi();
    render(<ExcalidrawVerticalToolbar api={api} readOnly />);

    expect(screen.getByRole('button', { name: /^Kursor/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Pisak/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('element-insert-note')).not.toBeInTheDocument();
    expect(screen.queryByTestId('vertical-toolbar-undo')).not.toBeInTheDocument();
    expect(screen.getByTestId('panel-toggle-calculator')).toBeInTheDocument();
  });
});
