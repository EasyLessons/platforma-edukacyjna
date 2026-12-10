/**
 * ExcalidrawHeader - logo i powrot, karta lewa (⋮ = ustawienia, ukryta przy panelu tablic),
 * jedna wyszukiwarka w srodkowej kolumnie (SmartSearchBar z PanelLayer, portal), Ctrl+K,
 * osoby na tablicy z appState.collaborators.
 * Plotno i rozmowa (CallButton bez providera renderuje null) sa poza tym testem.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn(), prefetch: vi.fn() }),
}));

const metricsState = vi.hoisted(() => ({ phone: false }));
vi.mock('@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics')
    >();
  return {
    ...actual,
    useWhiteboardUiMetrics: () =>
      metricsState.phone
        ? actual.getWhiteboardUiMetrics(390, 844, true)
        : actual.getWhiteboardUiMetrics(1600, 900, false),
    safeInset: (value: number) => `${value}px`,
  };
});

import { ExcalidrawHeader, type ExcalidrawHeaderProps } from './excalidraw-header';
import { PanelLayer, useBoardPanels, type BoardPanelId } from '../panels/board-panels';

// jsdom: no layout - ResizeObserver reports the width set by the test (0 = never)
let observedWidth = 0;
beforeEach(() => {
  pushMock.mockClear();
  metricsState.phone = false;
  observedWidth = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private cb: ResizeObserverCallback) {}
      observe() {
        if (observedWidth > 0) {
          this.cb(
            [{ contentRect: { width: observedWidth } } as ResizeObserverEntry],
            this as unknown as ResizeObserver
          );
        }
      }
      disconnect() {}
    }
  );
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

type HeaderTestProps = Omit<ExcalidrawHeaderProps, 'panels' | 'available'> & {
  available?: BoardPanelId[];
};

/** Nagłówek + warstwa paneli, jak w excalidraw-whiteboard.tsx (wspólny stan useBoardPanels). */
function Board({ available = ['calculator'], ...props }: HeaderTestProps) {
  const panels = useBoardPanels();
  return (
    <>
      <ExcalidrawHeader panels={panels} available={available} {...props} />
      <PanelLayer panels={panels} available={available} api={null} />
    </>
  );
}

describe('ExcalidrawHeader - logo', () => {
  it('demo (gosc): to samo logo co na tablicy, klikniecie prowadzi na strone glowna', async () => {
    const user = userEvent.setup();
    render(<Board boardId="demo-abc123" guest={{ id: -42, username: 'Gosc-7K2P' }} />);

    const logo = screen.getByAltText('EasyLesson Logo');
    expect(logo.getAttribute('src')).toContain('LogoEasyLesson.webp');

    await user.click(screen.getByRole('button', { name: /easylesson logo/i }));
    expect(pushMock).toHaveBeenCalledWith('/');
  });

  it('zwykla tablica: logo prowadzi do panelu przestrzeni', async () => {
    const user = userEvent.setup();
    render(
      <Board
        boardId="12"
        workspaceId={7}
        available={['calculator', 'search', 'chat']}
        currentUser={{ id: 1, username: 'patryk' }}
      />
    );

    await user.click(screen.getByRole('button', { name: /easylesson logo/i }));
    expect(pushMock).toHaveBeenCalledWith('/dashboard?workspace=7');
  });
});

describe('ExcalidrawHeader - lewa karta', () => {
  it('⋮ od razu otwiera ustawienia tablicy; bez "Zmień wersję" i "Kopiuj link"', async () => {
    const user = userEvent.setup();
    const onSettingsClick = vi.fn();
    render(<Board boardId="12" workspaceId={7} onSettingsClick={onSettingsClick} />);

    await user.click(screen.getByRole('button', { name: 'Ustawienia tablicy' }));
    expect(onSettingsClick).toHaveBeenCalledTimes(1);

    expect(screen.queryByText('Zmień wersję')).toBeNull();
    expect(screen.queryByRole('button', { name: /kopiuj link/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Więcej opcji' })).toBeNull();
  });

  it('demo bez ustawień: karta nie ma ⋮', () => {
    render(<Board boardId="demo-abc123" guest={{ id: -42, username: 'Gosc-7K2P' }} />);
    expect(screen.getByTestId('header-left-card')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ustawienia tablicy' })).toBeNull();
  });

  it('otwarty panel tablic (desktop): karty nie ma, panel ma własne logo i zamknięcie', () => {
    render(<Board boardId="12" workspaceId={7} isSidebarOpen onSidebarToggle={vi.fn()} />);
    expect(screen.queryByTestId('header-left-card')).toBeNull();
    expect(screen.queryByAltText('EasyLesson Logo')).toBeNull();
    // prawa karta zostaje
    expect(screen.getByRole('button', { name: 'Udostępnij tablicę' })).toBeTruthy();
  });

  it('telefon: przy otwartym panelu karta zostaje (panel nakrywa tablicę)', () => {
    metricsState.phone = true;
    render(<Board boardId="12" workspaceId={7} isSidebarOpen onSidebarToggle={vi.fn()} />);
    expect(screen.getByTestId('header-left-card')).toBeTruthy();
  });

  it('nazwa tablicy tylko przy szerokim nagłówku', () => {
    observedWidth = 1300;
    const { unmount } = render(<Board boardId="12" workspaceId={7} boardName="Funkcje" />);
    expect(screen.getByTestId('header-board-name').textContent).toBe('Funkcje');
    unmount();

    observedWidth = 1000;
    render(<Board boardId="12" workspaceId={7} boardName="Funkcje" />);
    expect(screen.queryByTestId('header-board-name')).toBeNull();
  });
});

describe('ExcalidrawHeader - wyszukiwarka wzorów', () => {
  it('jedna wyszukiwarka, w środkowej kolumnie nagłówka', () => {
    render(<Board boardId="12" workspaceId={7} available={['search', 'calculator']} />);

    expect(screen.getAllByTestId('panel-search')).toHaveLength(1);
    const pills = screen.getAllByRole('button', { name: 'Szukaj wzorów (Ctrl+K)' });
    expect(pills).toHaveLength(1);
    expect(screen.getByTestId('header-center-search').contains(pills[0])).toBe(true);
    expect(screen.queryByTestId('panel-toggle-search')).toBeNull();
    expect(screen.getAllByText('Wzory')).toHaveLength(1);
  });

  it('Ctrl+K otwiera pole - jeden nasłuch klawiatury', () => {
    const docSpy = vi.spyOn(document, 'addEventListener');
    const winSpy = vi.spyOn(window, 'addEventListener');
    render(<Board boardId="12" workspaceId={7} available={['search', 'calculator']} />);
    const keydown = [...docSpy.mock.calls, ...winSpy.mock.calls].filter(
      ([type]) => type === 'keydown'
    );
    expect(keydown).toHaveLength(1);

    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const input = within(screen.getByTestId('header-center-search')).getByRole('textbox');
    expect(input).toBeTruthy();
  });

  it('telefon: lupa w nagłówku, Ctrl+K też działa', () => {
    metricsState.phone = true;
    render(<Board boardId="12" workspaceId={7} available={['search', 'calculator']} />);
    const slot = screen.getByTestId('header-center-search');
    const pill = within(slot).getByRole('button', { name: 'Szukaj wzorów (Ctrl+K)' });
    expect(pill.textContent).not.toContain('Szukaj wzorów matematycznych');

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(within(slot).getByRole('textbox')).toBeTruthy();
  });

  it('bez prawa do wzorów (viewer / ustawienie) - brak wyszukiwarki', () => {
    render(<Board boardId="12" workspaceId={7} available={['calculator', 'chat']} />);
    expect(screen.queryByTestId('panel-search')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Szukaj wzorów (Ctrl+K)' })).toBeNull();
  });
});

describe('ExcalidrawHeader - osoby na tablicy', () => {
  const person = (id: string, name: string, extra: object = {}) =>
    [
      id,
      { id, username: name, color: { background: '#bfdbfe', stroke: '#1d4ed8' }, ...extra },
    ] as const;

  function mockApi(collaborators: AppState['collaborators']) {
    let listener: ((elements: [], appState: AppState) => void) | null = null;
    const api = {
      getAppState: () => ({ collaborators }) as unknown as AppState,
      onChange: vi.fn((cb) => {
        listener = cb;
        return () => {
          listener = null;
        };
      }),
    } as unknown as ExcalidrawImperativeAPI;
    const emit = (next: AppState['collaborators']) =>
      act(() => listener?.([], { collaborators: next } as unknown as AppState));
    return { api, emit };
  }

  it('stos max 4 awatarów innych osób + "+N", bez własnego wpisu', () => {
    const collaborators = new Map([
      person('a', 'Anna Nowak'),
      person('b', 'Bartek'),
      person('c', 'Celina'),
      person('d', 'Darek'),
      person('e', 'Ewa'),
      person('f', 'Filip'),
      person('me', 'Ja', { isCurrentUser: true }),
    ]) as unknown as AppState['collaborators'];
    const { api, emit } = mockApi(collaborators);
    render(<Board boardId="12" workspaceId={7} api={api} />);

    const avatars = screen.getAllByTestId('presence-avatar');
    expect(avatars).toHaveLength(4);
    expect(avatars[0].textContent).toBe('AN');
    expect(screen.getByTestId('presence-more').textContent).toBe('+2');

    // ktoś wyszedł - lista z onChange
    emit(new Map([person('b', 'Bartek')]) as unknown as AppState['collaborators']);
    expect(screen.getAllByTestId('presence-avatar')).toHaveLength(1);
    expect(screen.queryByTestId('presence-more')).toBeNull();

    emit(new Map() as unknown as AppState['collaborators']);
    expect(screen.queryByTestId('header-presence')).toBeNull();
  });

  it('wąski nagłówek: zamiast awatarów samo "+N"', () => {
    observedWidth = 800;
    const { api } = mockApi(
      new Map([person('a', 'Anna'), person('b', 'Bartek')]) as unknown as AppState['collaborators']
    );
    render(<Board boardId="12" workspaceId={7} api={api} />);
    expect(screen.queryByTestId('presence-avatar')).toBeNull();
    expect(screen.getByTestId('presence-more').textContent).toBe('+2');
  });
});

describe('ExcalidrawHeader - Udostępnij', () => {
  it('ikona stoi obok napisu (leftIcon), nie w span.truncate pod nim', () => {
    render(<Board boardId="12" workspaceId={7} currentUser={{ id: 1, username: 'patryk' }} />);

    const share = screen.getByRole('button', { name: 'Udostępnij tablicę' });
    expect(share.textContent).toContain('Udostępnij');
    const label = share.querySelector('span.truncate');
    expect(label?.querySelector('svg')).toBeNull();
    expect(share.querySelector('svg')).not.toBeNull();
  });
});
