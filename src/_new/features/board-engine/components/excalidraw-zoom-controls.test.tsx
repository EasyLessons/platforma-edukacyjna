/**
 * ExcalidrawZoomControls - zoom z przyciskow kotwiczony w srodku widoku
 * i jedna subskrypcja zmian zoomu na instancje api.
 * Api Excalidraw jest podrobione: trzyma appState i zbiera callbacki.
 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';

vi.mock('@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics', () => ({
  useWhiteboardUiMetrics: () => ({ isPhoneLayout: false }),
  safeInset: (value: number) => `${value}px`,
}));

import { ExcalidrawZoomControls } from './excalidraw-zoom-controls';

type FakeState = {
  width: number;
  height: number;
  offsetLeft: number;
  offsetTop: number;
  scrollX: number;
  scrollY: number;
  zoom: { value: number };
};

type ZoomCb = (x: number, y: number, zoom: { value: number }) => void;
type ChangeCb = (elements: unknown[], appState: Partial<FakeState>) => void;

function createFakeApi(initial: Partial<FakeState> = {}) {
  const state: FakeState = {
    width: 1000,
    height: 600,
    offsetLeft: 40,
    offsetTop: 20,
    scrollX: -120,
    scrollY: 75,
    zoom: { value: 1 },
    ...initial,
  };
  const scrollCbs: ZoomCb[] = [];
  const changeCbs: ChangeCb[] = [];
  const unsubscribeScroll = vi.fn();
  const unsubscribeChange = vi.fn();

  const api = {
    getAppState: vi.fn(() => ({ ...state, zoom: { ...state.zoom } })),
    getSceneElements: vi.fn(() => []),
    scrollToContent: vi.fn(),
    updateScene: vi.fn(({ appState }: { appState?: Partial<FakeState> }) => {
      Object.assign(state, appState);
    }),
    onScrollChange: vi.fn((cb: ZoomCb) => {
      scrollCbs.push(cb);
      return unsubscribeScroll;
    }),
    onChange: vi.fn((cb: ChangeCb) => {
      changeCbs.push(cb);
      return unsubscribeChange;
    }),
  };

  return {
    api,
    state,
    scrollCbs,
    changeCbs,
    unsubscribeScroll,
    unsubscribeChange,
    asApi: api as unknown as ExcalidrawImperativeAPI,
  };
}

// Same mapping as Excalidraw's viewportCoordsToSceneCoords:
// scene = (client - offset) / zoom - scroll
function sceneAtViewportCentre(s: FakeState) {
  const clientX = s.offsetLeft + s.width / 2;
  const clientY = s.offsetTop + s.height / 2;
  return {
    x: (clientX - s.offsetLeft) / s.zoom.value - s.scrollX,
    y: (clientY - s.offsetTop) / s.zoom.value - s.scrollY,
  };
}

describe('ExcalidrawZoomControls - zoom w srodku widoku', () => {
  it('+ zwieksza zoom o krok i przelicza scroll tak, ze srodek sceny zostaje w miejscu', async () => {
    const user = userEvent.setup();
    const fake = createFakeApi();
    render(<ExcalidrawZoomControls api={fake.asApi} />);

    const before = sceneAtViewportCentre(fake.state);
    await user.click(screen.getByRole('button', { name: 'Powiększ' }));

    expect(fake.api.updateScene).toHaveBeenCalledTimes(1);
    expect(fake.state.zoom.value).toBe(1.1);
    const after = sceneAtViewportCentre(fake.state);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    expect(screen.getByText('110%')).toBeTruthy();
  });

  it('- zmniejsza zoom i tez trzyma srodek, takze przy kilku krokach z rzedu', async () => {
    const user = userEvent.setup();
    const fake = createFakeApi({ zoom: { value: 2 }, scrollX: 300, scrollY: -40 });
    render(<ExcalidrawZoomControls api={fake.asApi} />);

    const before = sceneAtViewportCentre(fake.state);
    const zoomOut = screen.getByRole('button', { name: 'Pomniejsz' });
    await user.click(zoomOut);
    await user.click(zoomOut);
    await user.click(zoomOut);

    expect(fake.state.zoom.value).toBe(1.7);
    const after = sceneAtViewportCentre(fake.state);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('krok liczy od biezacego zoomu w Excalidraw, nie od zapamietanej wartosci', async () => {
    const user = userEvent.setup();
    const fake = createFakeApi();
    render(<ExcalidrawZoomControls api={fake.asApi} />);

    // Wheel zoom changed the scene but no event reached the component yet
    fake.state.zoom = { value: 1.37 };
    await user.click(screen.getByRole('button', { name: 'Powiększ' }));

    expect(fake.state.zoom.value).toBe(1.5);
  });

  it('na granicy zakresu Excalidraw (30 i 0.1) nie wywoluje updateScene', async () => {
    const user = userEvent.setup();
    const fake = createFakeApi({ zoom: { value: 30 } });
    render(<ExcalidrawZoomControls api={fake.asApi} />);

    await user.click(screen.getByRole('button', { name: 'Powiększ' }));
    expect(fake.api.updateScene).not.toHaveBeenCalled();

    fake.state.zoom = { value: 0.1 };
    await user.click(screen.getByRole('button', { name: 'Pomniejsz' }));
    expect(fake.api.updateScene).not.toHaveBeenCalled();
  });

  it('powyzej 500% (kolko/pinch) krok dalej idzie o 10 pp, bez skoku w dol', async () => {
    const user = userEvent.setup();
    const fake = createFakeApi({ zoom: { value: 10 } });
    render(<ExcalidrawZoomControls api={fake.asApi} />);

    await user.click(screen.getByRole('button', { name: 'Powiększ' }));
    expect(fake.state.zoom.value).toBe(10.1);

    fake.state.zoom = { value: 10 };
    await user.click(screen.getByRole('button', { name: 'Pomniejsz' }));
    expect(fake.state.zoom.value).toBe(9.9);
  });
});

describe('ExcalidrawZoomControls - subskrypcja zmian zoomu', () => {
  it('procent sledzi kolko i pinch bez ponownej subskrypcji', () => {
    const fake = createFakeApi();
    const { unmount } = render(<ExcalidrawZoomControls api={fake.asApi} />);
    expect(screen.getByText('100%')).toBeTruthy();

    act(() => fake.scrollCbs[0](0, 0, { value: 1.5 }));
    expect(screen.getByText('150%')).toBeTruthy();

    act(() => fake.changeCbs[0]([], { zoom: { value: 0.75 } }));
    expect(screen.getByText('75%')).toBeTruthy();

    expect(fake.api.onScrollChange).toHaveBeenCalledTimes(1);
    expect(fake.api.onChange).toHaveBeenCalledTimes(1);
    expect(fake.unsubscribeScroll).not.toHaveBeenCalled();
    expect(fake.unsubscribeChange).not.toHaveBeenCalled();

    unmount();
    expect(fake.unsubscribeScroll).toHaveBeenCalledTimes(1);
    expect(fake.unsubscribeChange).toHaveBeenCalledTimes(1);
  });

  it('klikniecie + tez nie odnawia subskrypcji', async () => {
    const user = userEvent.setup();
    const fake = createFakeApi();
    render(<ExcalidrawZoomControls api={fake.asApi} />);

    await user.click(screen.getByRole('button', { name: 'Powiększ' }));
    await user.click(screen.getByRole('button', { name: 'Powiększ' }));

    expect(screen.getByText('120%')).toBeTruthy();
    expect(fake.api.onScrollChange).toHaveBeenCalledTimes(1);
    expect(fake.api.onChange).toHaveBeenCalledTimes(1);
  });
});
