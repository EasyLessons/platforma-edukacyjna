'use client';

/**
 * ============================================================================
 * PLIK: src/_new/features/board-engine/components/excalidraw-toolbar-parts.tsx
 * ============================================================================
 *
 * Klocki pionowej szyny narzędzi (excalidraw-vertical-toolbar.tsx): przycisk szyny, pozycja
 * menu "Więcej", separator, przycisk i lista kształtów, wyskakujące okienko obok szyny,
 * pozycja szyny oraz hooki cofnij/ponów i zamykania okienka.
 * Okienko jest pozycjonowane względem całej szyny (`<aside>`), nie przewijanej listy w środku,
 * więc overflow listy go nie przycina.
 * ============================================================================
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { Square, Circle, Diamond, MoveUpRight, Minus } from 'lucide-react';
import { Tooltip } from '@/_new/shared/ui/tooltip';
import { safeInset } from '@/_new/features/whiteboard/hooks/use-whiteboard-ui-metrics';
import { createLogger } from '@/_new/lib/logger';

const log = createLogger('board-engine/excalidraw-toolbar-parts');

export type ExcalidrawShapeType = 'rectangle' | 'ellipse' | 'diamond' | 'arrow' | 'line';

type IconType = React.ComponentType<{ className?: string }>;

export const SHAPE_CONFIG: Record<
  ExcalidrawShapeType,
  { label: string; icon: IconType; shortcut: string }
> = {
  rectangle: { label: 'Prostokąt (R lub 2)', icon: Square, shortcut: 'R' },
  diamond: { label: 'Romb (D lub 3)', icon: Diamond, shortcut: 'D' },
  ellipse: { label: 'Elipsa (O lub 4)', icon: Circle, shortcut: 'O' },
  arrow: { label: 'Strzałka (A lub 5)', icon: MoveUpRight, shortcut: 'A' },
  line: { label: 'Linia (L lub 6)', icon: Minus, shortcut: 'L' },
};

export const SHAPES_LIST: ExcalidrawShapeType[] = [
  'rectangle',
  'ellipse',
  'diamond',
  'arrow',
  'line',
];

export function isShapeTool(tool: string): tool is ExcalidrawShapeType {
  return (SHAPES_LIST as string[]).includes(tool);
}

/** Rail action shown as a button on a tall window or as an item of the "Więcej" popup. */
export interface GroupAction {
  icon: IconType;
  title: string;
  label: string;
  testId: string;
  editOnly?: boolean;
  active?: boolean;
  run?: () => void;
}

// Below this window height part of the tools goes to "Więcej" (full rail with py-2/gap-1.5 is
// ~630 px tall, plus 176 px for the header and zoom; same threshold as the legacy toolbar)
const COMPACT_HEIGHT = 815;
// Desktop: below this even the compact rail (~480 px + 176) does not fit, so the list scrolls
const DESKTOP_SCROLL_HEIGHT = 660;

/** Rail density for the window height. windowHeight 0 = not measured yet (treated as tall). */
export function railDensity(windowHeight: number, isPhoneLayout: boolean) {
  const measured = windowHeight > 0;
  return {
    isCompactHeight: measured && windowHeight < COMPACT_HEIGHT,
    // Scrolling clips the right-side tooltips, so on desktop it is only a last resort
    needsScroll: isPhoneLayout || (measured && windowHeight < DESKTOP_SCROLL_HEIGHT),
  };
}

// Desktop: header (16 + 56 + 16) and zoom (16 + 42 + 16) with the same gaps
const DESKTOP_RESERVED = 176;
// Phone: rail starts under the header cards (portrait: logo row + search button below it)
const PHONE_TOP_PORTRAIT = 132;
const PHONE_TOP_LANDSCAPE = 72;
// Phone: zoom control (16 + 42) plus a 12 px gap
const PHONE_BOTTOM_RESERVED = 70;

/** Rail position: desktop centred between header and zoom, phone pinned under the header. */
export function railPositionStyle(
  isPhoneLayout: boolean,
  isPhonePortrait: boolean
): React.CSSProperties {
  if (!isPhoneLayout) {
    return {
      left: safeInset(16, 'left'),
      top: '50%',
      transform: 'translateY(-50%)',
      maxHeight: `calc(100% - ${DESKTOP_RESERVED}px)`,
    };
  }
  const top = isPhonePortrait ? PHONE_TOP_PORTRAIT : PHONE_TOP_LANDSCAPE;
  return {
    left: safeInset(16, 'left'),
    top: safeInset(top, 'top'),
    maxHeight: `calc(100% - ${top + PHONE_BOTTOM_RESERVED}px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))`,
  };
}

// Surface tokens (same family as the header cards)
export const RAIL_SURFACE =
  'bg-white/95 backdrop-blur-xl rounded-2xl border border-gray-200 shadow-[0_4px_12px_rgba(0,0,0,0.08)]';
const POPUP_SURFACE =
  'bg-white/95 backdrop-blur-xl rounded-xl border border-gray-200 shadow-[0_4px_12px_rgba(0,0,0,0.08)]';

// Active state: blue accent (Patryk's decision 10.12, same family as the Excalidraw skin)
const ACTIVE_BUTTON = 'bg-blue-500/20 text-blue-600';
const IDLE_BUTTON = 'text-gray-700 hover:bg-gray-100';

export function railButtonClass(active: boolean, disabled = false): string {
  return `relative p-1.5 rounded-md transition-colors flex items-center justify-center ${
    active ? ACTIVE_BUTTON : IDLE_BUTTON
  } ${disabled ? 'opacity-30 cursor-not-allowed hover:bg-transparent' : 'cursor-pointer'}`;
}

export function ToolbarButton({
  icon: Icon,
  title,
  active = false,
  onClick,
  disabled = false,
  testId,
}: {
  icon: IconType;
  title: string;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <Tooltip content={title} position="right">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        data-testid={testId}
        aria-label={title}
        aria-pressed={active}
        className={railButtonClass(active, disabled)}
      >
        <Icon className="w-5 h-5" />
      </button>
    </Tooltip>
  );
}

export function MoreMenuItem({
  icon: Icon,
  label,
  onClick,
  testId,
}: {
  icon: IconType;
  label: string;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
    >
      <Icon className="w-4 h-4 text-gray-500" />
      <span>{label}</span>
    </button>
  );
}

export const Divider = () => <div className="h-px w-6 shrink-0 bg-gray-200 my-1" />;

// Gap kept between a popup and the bottom edge of the window
const POPUP_VIEWPORT_MARGIN = 8;

/**
 * Popup next to the rail. `top` is relative to the rail's `<aside>` (its containing block);
 * after render it is shifted up when it would run past the bottom of the window.
 */
export const RailPopup = React.forwardRef<
  HTMLDivElement,
  { top: number; className?: string; testId?: string; children: React.ReactNode }
>(function RailPopup({ top, className = '', testId, children }, ref) {
  const innerRef = useRef<HTMLDivElement | null>(null);

  // Clamp to the window bottom (phone landscape, rail scrolled down)
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.top = `${top}px`;
    const overflow =
      el.getBoundingClientRect().bottom - (window.innerHeight - POPUP_VIEWPORT_MARGIN);
    if (overflow > 0) el.style.top = `${top - Math.min(overflow, top)}px`;
  }, [top]);

  return (
    <div
      ref={(node) => {
        innerRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      }}
      data-testid={testId}
      className={`absolute left-[calc(100%+8px)] z-50 p-1 flex flex-col gap-1 animate-in fade-in duration-100 ${POPUP_SURFACE} ${className}`}
      style={{ top }}
    >
      {children}
    </div>
  );
});

export function ShapeMenuItems({
  activeTool,
  selectedShape,
  onSelect,
}: {
  activeTool: string;
  selectedShape: ExcalidrawShapeType;
  onSelect: (shape: ExcalidrawShapeType) => void;
}) {
  const isShapeActive = isShapeTool(activeTool);
  return (
    <>
      {SHAPES_LIST.map((shape) => {
        const conf = SHAPE_CONFIG[shape];
        const Icon = conf.icon;
        const isSelected = activeTool === shape || (isShapeActive && selectedShape === shape);
        return (
          <button
            key={shape}
            type="button"
            onClick={() => onSelect(shape)}
            className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              isSelected
                ? 'bg-blue-50 text-blue-700 font-semibold'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{conf.label}</span>
          </button>
        );
      })}
    </>
  );
}

export function ShapeTriggerButton({
  shape,
  active,
  expanded,
  onClick,
  onToggleMenu,
}: {
  shape: ExcalidrawShapeType;
  active: boolean;
  expanded: boolean;
  onClick: () => void;
  onToggleMenu: () => void;
}) {
  const conf = SHAPE_CONFIG[shape];
  const Icon = conf.icon;
  return (
    <Tooltip content={`Kształt: ${conf.label}`} position="right">
      <div className="relative group">
        <button
          type="button"
          data-testid="vertical-toolbar-shapes"
          onClick={onClick}
          aria-label={`Kształt: ${conf.label}`}
          aria-expanded={expanded}
          aria-pressed={active}
          className={railButtonClass(active)}
        >
          <Icon className="w-5 h-5" />
          {/* "▾" opens the menu regardless of the active tool (used by e2e selectTool) */}
          <span
            data-testid="vertical-toolbar-shapes-menu"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMenu();
            }}
            className="absolute bottom-0 right-0 w-2 h-2 flex items-center justify-center text-[8px] opacity-60 group-hover:opacity-100"
          >
            ▾
          </span>
        </button>
      </div>
    </Tooltip>
  );
}

type NativeHistoryButton = 'button-undo' | 'button-redo';

/**
 * Undo/redo through Excalidraw's own buttons (hidden by excalidraw-theme.css, still in the DOM).
 * 0.18 has no public undo API (api.history only has clear) and a synthetic Ctrl+Z on document
 * does not reach its listener. Buttons are looked up in the board next to the rail, not in the
 * whole document; their `disabled` gives the greyed-out state.
 */
export function useNativeHistory(
  api: ExcalidrawImperativeAPI | null,
  railRef: React.RefObject<HTMLElement | null>,
  readOnly: boolean
) {
  const [state, setState] = useState({ canUndo: false, canRedo: false });

  const findButton = useCallback(
    (testId: NativeHistoryButton) =>
      railRef.current?.parentElement?.querySelector<HTMLButtonElement>(
        `.easylesson-board [data-testid="${testId}"]`
      ) ?? null,
    [railRef]
  );

  const sync = useCallback(() => {
    const undo = findButton('button-undo');
    const redo = findButton('button-redo');
    const next = { canUndo: !!undo && !undo.disabled, canRedo: !!redo && !redo.disabled };
    setState((prev) =>
      prev.canUndo === next.canUndo && prev.canRedo === next.canRedo ? prev : next
    );
  }, [findButton]);

  // Re-read on every scene change; native buttons re-render after the history emitter,
  // so once more on the next frame
  useEffect(() => {
    if (!api) return;
    let frame: number | null = null;
    const update = () => {
      sync();
      if (frame === null) {
        frame = requestAnimationFrame(() => {
          frame = null;
          sync();
        });
      }
    };
    update();
    const unsubscribe = api.onChange(update);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, [api, sync]);

  const run = useCallback(
    (testId: NativeHistoryButton) => {
      if (readOnly) return;
      const button = findButton(testId);
      if (!button) {
        log.debug('native history button not found', testId);
        return;
      }
      if (!button.disabled) button.click();
      sync();
    },
    [readOnly, findButton, sync]
  );

  const undo = useCallback(() => run('button-undo'), [run]);
  const redo = useCallback(() => run('button-redo'), [run]);

  return { ...state, undo, redo };
}

/** Closes a rail popup on a click outside it and its trigger, on window resize and rail scroll. */
export function useDismissPopup(
  isOpen: boolean,
  popupRef: React.RefObject<HTMLElement | null>,
  triggerRef: React.RefObject<HTMLElement | null>,
  scrollRef: React.RefObject<HTMLElement | null>,
  onClose: () => void
) {
  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popupRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      onClose();
    };
    const scroller = scrollRef.current;
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('resize', onClose);
    scroller?.addEventListener('scroll', onClose, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('resize', onClose);
      scroller?.removeEventListener('scroll', onClose);
    };
  }, [isOpen, popupRef, triggerRef, scrollRef, onClose]);
}
