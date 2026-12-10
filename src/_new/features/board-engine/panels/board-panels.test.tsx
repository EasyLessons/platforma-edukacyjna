import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { useEffect, useState } from 'react';
import {
  PanelLayer,
  availablePanels,
  useBoardPanels,
  type BoardPanelId,
  type BoardPanelsState,
} from './board-panels';
import type { SmartSearchFit } from '@/_new/features/whiteboard/components/smartsearch/smart-search-bar';

// jsdom nie ma ResizeObservera i nie liczy layoutu (clientWidth = 0)
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  // SmartSearchBar ładuje manifest przy otwarciu - w testach nigdy nie wraca
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {}))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Przyciski paneli jak w pasku narzędzi / przycisku Tutora (uprząż testowa). */
function TestToggles({
  panels,
  available,
}: {
  panels: BoardPanelsState;
  available: BoardPanelId[];
}) {
  return (
    <>
      {available
        .filter((id) => id !== 'search')
        .map((id) => (
          <button
            key={id}
            type="button"
            data-testid={`panel-toggle-${id}`}
            aria-pressed={panels.isOpen(id)}
            onClick={() => panels.toggle(id)}
          >
            {id}
          </button>
        ))}
    </>
  );
}

/** Slot nagłówka na wyszukiwarkę (w aplikacji rejestruje go ExcalidrawHeader). */
function TestSearchSlot({ panels, fit }: { panels: BoardPanelsState; fit: SmartSearchFit }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const store = panels.searchSlot;
  useEffect(() => {
    if (!el) return;
    store.set({ element: el, fit });
    return () => store.set(null);
  }, [el, store, fit]);
  return <div ref={setEl} data-testid="test-search-slot" />;
}

const WIDE: SmartSearchFit = { width: 500, compactSize: 56, expandedWidth: '520px' };
const NARROW: SmartSearchFit = { width: 150, compactSize: 56, expandedWidth: '520px' };

function Harness({
  available = ['calculator'],
  fit,
}: {
  available?: BoardPanelId[];
  fit?: SmartSearchFit;
}) {
  const panels = useBoardPanels();
  return (
    <>
      {fit && <TestSearchSlot panels={panels} fit={fit} />}
      <TestToggles panels={panels} available={available} />
      <PanelLayer panels={panels} available={available} api={null} />
    </>
  );
}

describe('availablePanels', () => {
  it('wzory: smartsearch_visible i prawo edycji; kalkulator zawsze; Tutor: ai_enabled (też viewer)', () => {
    const all = { readOnly: false, smartSearchVisible: true, aiEnabled: true };
    expect(availablePanels(all)).toEqual(['search', 'calculator', 'chat']);
    expect(availablePanels({ ...all, smartSearchVisible: false })).toEqual(['calculator', 'chat']);
    expect(availablePanels({ ...all, aiEnabled: false })).toEqual(['search', 'calculator']);
    expect(availablePanels({ ...all, readOnly: true })).toEqual(['calculator', 'chat']);
  });
});

describe('wyszukiwarka wzorów (slot nagłówka)', () => {
  it('renderuje się w slocie jako zamknięty pasek z "Wzory"; klik otwiera pole', () => {
    render(<Harness available={['search', 'calculator']} fit={WIDE} />);
    const slot = screen.getByTestId('test-search-slot');
    const search = within(slot).getByTestId('panel-search');
    expect(within(search).getByText('Szukaj wzorów matematycznych...')).toBeTruthy();
    expect(within(search).getByText('Wzory')).toBeTruthy();
    expect(search.querySelector('input')).toBeNull();

    fireEvent.click(within(search).getByRole('button', { name: 'Szukaj wzorów (Ctrl+K)' }));
    expect(search.querySelector('input')).not.toBeNull();
  });

  it('wąska kolumna: kółko bez napisu, otwarte pole ma własną szerokość', () => {
    render(<Harness available={['search', 'calculator']} fit={NARROW} />);
    const search = screen.getByTestId('panel-search');
    const pill = within(search).getByRole('button', { name: 'Szukaj wzorów (Ctrl+K)' });
    expect(pill.textContent).toBe('');
    expect(within(search).queryByText('Wzory')).toBeNull();
    const root = search.querySelector(':scope > div') as HTMLElement;
    expect(root.style.width).toBe('56px');

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(search.querySelector('input')).not.toBeNull();
    expect(root.style.width).toBe('520px');
  });

  it('bez slotu albo bez prawa do wzorów - nic się nie renderuje', () => {
    const { unmount } = render(<Harness available={['search', 'calculator']} />);
    expect(screen.queryByTestId('panel-search')).toBeNull();
    unmount();

    render(<Harness available={['calculator']} fit={WIDE} />);
    expect(screen.queryByTestId('panel-search')).toBeNull();
  });
});

describe('warstwa paneli', () => {
  it('okna paneli nad nagłówkiem, szyną i zoomem (z-[46] > z-[45] > z-40)', () => {
    render(<Harness />);
    expect(screen.getByTestId('board-panel-layer').className).toContain('z-[46]');
  });
});

describe('useBoardPanels', () => {
  it('toggle otwiera i zamyka panel, close zamyka tylko otwarty', () => {
    const { result } = renderHook(() => useBoardPanels());
    const panels = (): BoardPanelsState => result.current;

    expect(panels().isOpen('calculator')).toBe(false);
    act(() => panels().toggle('calculator'));
    expect(panels().isOpen('calculator')).toBe(true);
    act(() => panels().toggle('calculator'));
    expect(panels().isOpen('calculator')).toBe(false);

    act(() => panels().toggle('calculator'));
    act(() => panels().close('calculator'));
    act(() => panels().close('calculator'));
    expect(panels().isOpen('calculator')).toBe(false);
  });

  it('slot wyszukiwarki: ten sam store między renderami, subskrybent dostaje zmiany', () => {
    const { result, rerender } = renderHook(() => useBoardPanels());
    const store = result.current.searchSlot;
    rerender();
    expect(result.current.searchSlot).toBe(store);

    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const element = document.createElement('div');
    store.set({ element, fit: WIDE });
    expect(store.get()?.element).toBe(element);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.set(null);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('panel kalkulatora', () => {
  it('przycisk otwiera kalkulator, a jego X go zamyka', () => {
    render(<Harness />);
    expect(screen.queryByTestId('panel-calculator')).toBeNull();

    const toggle = screen.getByTestId('panel-toggle-calculator');
    fireEvent.click(toggle);
    expect(screen.getByTestId('panel-calculator')).toBeTruthy();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    // nagłówek kalkulatora: [fx] [X] - zamyka drugi przycisk (sama ikona)
    const panel = screen.getByTestId('panel-calculator');
    const closeButton = panel.querySelectorAll('button')[1];
    expect(closeButton).not.toBeNull();
    fireEvent.click(closeButton!);
    expect(screen.queryByTestId('panel-calculator')).toBeNull();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('kalkulator liczy', () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId('panel-toggle-calculator'));
    const panel = screen.getByTestId('panel-calculator');
    const button = (label: string) =>
      [...panel.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;

    fireEvent.click(button('7'));
    fireEvent.click(button('8'));
    expect(panel.textContent).toContain('78');
  });
});
