'use client';

/**
 * ============================================================================
 * PLIK: src/_new/features/board-engine/components/excalidraw-zoom-controls.tsx
 * ============================================================================
 *
 * Kontrolki zoom i resetu widoku w lewym dolnym rogu tablicy Excalidraw.
 * Dom (powrót do widoku), zoom −, procent, zoom +.
 * Zoom z przycisków jest kotwiczony w środku widoku (jak natywne akcje
 * zoomIn/zoomOut Excalidraw), więc treść na środku ekranu zostaje na miejscu.
 * ============================================================================
 */

import React, { useState, useEffect, useCallback } from 'react';
import type {
  AppState,
  ExcalidrawImperativeAPI,
  NormalizedZoomValue,
} from '@excalidraw/excalidraw/types';
import { Home, ZoomIn, ZoomOut } from 'lucide-react';
import { Tooltip } from '@/_new/shared/ui/tooltip';
import {
  useWhiteboardUiMetrics,
  safeInset,
} from '@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics';

interface ExcalidrawZoomControlsProps {
  api: ExcalidrawImperativeAPI | null;
}

const ZOOM_STEP = 0.1;
// Same range as Excalidraw 0.18 (MIN_ZOOM/MAX_ZOOM in its constants, not exported)
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 30;
// Below this difference the displayed percentage does not change
const ZOOM_EPSILON = 0.005;

const BUTTON_CLASS =
  'flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 transition-colors';

// Centre-anchored zoom. Excalidraw maps screen = (scene + scroll) * zoom (+ offset),
// so keeping the scene point under (width/2, height/2) fixed gives
// scroll' = scroll + c / next - c / current (same as getStateForZoom in 0.18).
function getCenteredZoomState(
  state: Pick<AppState, 'width' | 'height' | 'scrollX' | 'scrollY' | 'zoom'>,
  nextZoom: number
) {
  const current = state.zoom.value;
  const cx = state.width / 2;
  const cy = state.height / 2;
  return {
    zoom: { value: nextZoom as NormalizedZoomValue },
    scrollX: state.scrollX + cx / nextZoom - cx / current,
    scrollY: state.scrollY + cy / nextZoom - cy / current,
  };
}

export function ExcalidrawZoomControls({ api }: ExcalidrawZoomControlsProps) {
  const [zoom, setZoom] = useState<number>(1);
  const metrics = useWhiteboardUiMetrics();
  const compact = metrics.isPhoneLayout;

  // Sync zoom from Excalidraw (wheel, pinch, keyboard) - one subscription per api
  useEffect(() => {
    if (!api) return;

    const syncZoom = (value: number | undefined) => {
      if (!value) return;
      setZoom((prev) => (Math.abs(prev - value) > ZOOM_EPSILON ? value : prev));
    };

    try {
      syncZoom(api.getAppState()?.zoom?.value);
    } catch {
      // api not ready yet - the subscriptions below will catch up
    }

    const unsubscribeScroll = api.onScrollChange((_x, _y, newZoom) => {
      syncZoom(newZoom?.value);
    });
    const unsubscribeChange = api.onChange((_el, appState) => {
      syncZoom(appState?.zoom?.value);
    });

    return () => {
      unsubscribeScroll?.();
      unsubscribeChange?.();
    };
  }, [api]);

  const handleResetView = useCallback(() => {
    if (!api) return;
    const elements = api.getSceneElements();
    if (elements.length > 0) {
      api.scrollToContent(elements, { fitToViewport: true });
    } else {
      api.updateScene({
        appState: {
          scrollX: 0,
          scrollY: 0,
          zoom: { value: 1 as NormalizedZoomValue },
        },
      });
      setZoom(1);
    }
  }, [api]);

  // Step zoom from the live app state (not the possibly stale local value)
  const applyZoomStep = useCallback(
    (delta: number) => {
      if (!api) return;
      const state = api.getAppState();
      const current = state.zoom.value;
      const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Math.round((current + delta) * 10) / 10)
      );
      // Never move against the step direction (e.g. at or past the range edge)
      if (delta > 0 ? nextZoom <= current : nextZoom >= current) return;
      api.updateScene({ appState: getCenteredZoomState(state, nextZoom) });
      setZoom(nextZoom);
    },
    [api]
  );

  const handleZoomIn = useCallback(() => applyZoomStep(ZOOM_STEP), [applyZoomStep]);
  const handleZoomOut = useCallback(() => applyZoomStep(-ZOOM_STEP), [applyZoomStep]);

  return (
    <div
      className="absolute z-40 pointer-events-auto select-none rounded-2xl border border-gray-200 bg-white/95 backdrop-blur-xl shadow-[0_4px_12px_rgba(0,0,0,0.08)]"
      style={{
        bottom: safeInset(16, 'bottom'),
        left: safeInset(16, 'left'),
      }}
      data-testid="excalidraw-zoom-controls"
    >
      <div className="flex items-center gap-1 p-1.5">
        <Tooltip content="Powrót na środek tablicy" position="top">
          <button
            type="button"
            onClick={handleResetView}
            aria-label="Powrót na środek tablicy"
            className={BUTTON_CLASS}
          >
            <Home className="w-4 h-4" />
          </button>
        </Tooltip>

        <span aria-hidden="true" className="h-5 w-px bg-gray-200" />

        {!compact && (
          <Tooltip content="Zmniejsz (Ctrl+-)" position="top">
            <button
              type="button"
              onClick={handleZoomOut}
              aria-label="Pomniejsz"
              className={BUTTON_CLASS}
            >
              <ZoomOut className="w-4 h-4" />
            </button>
          </Tooltip>
        )}

        <span className="min-w-[45px] px-1 text-center text-xs font-medium tabular-nums text-gray-700">
          {Math.round(zoom * 100)}%
        </span>

        {!compact && (
          <Tooltip content="Powiększ (Ctrl++)" position="top">
            <button
              type="button"
              onClick={handleZoomIn}
              aria-label="Powiększ"
              className={BUTTON_CLASS}
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </Tooltip>
        )}
      </div>
    </div>
  );
}
