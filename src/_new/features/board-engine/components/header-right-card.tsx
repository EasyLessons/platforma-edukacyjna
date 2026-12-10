'use client';

/**
 * Prawa karta nagłówka tablicy Excalidraw: historia, osoby na tablicy (stos awatarów),
 * własny awatar, „Rozmowa” (CallButton) i czarny „Udostępnij”.
 *
 * Osoby na tablicy czytamy z `appState.collaborators` Excalidraw (zasila je awareness przez
 * `yjs/awareness-collaborators.ts`), bez własnej subskrypcji Yjs.
 */

import { useEffect, useState } from 'react';
import { History, UserPlus, Check } from 'lucide-react';
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { Button } from '@/_new/shared/ui/button';
import { Tooltip } from '@/_new/shared/ui/tooltip';
import { getUserInitials } from '@/_new/shared/hooks/use-user-avatar';
import { CallButton } from '@/_new/features/voice-call';

/** Ile awatarów innych osób widać w stosie, zanim reszta trafi do „+N”. */
export const MAX_PRESENCE_AVATARS = 4;

export interface PresenceUser {
  id: string;
  name: string;
  background: string;
  stroke: string;
}

const FALLBACK_COLOR = { background: '#e5e7eb', stroke: '#374151' };

function presenceFrom(collaborators: AppState['collaborators']): PresenceUser[] {
  const out: PresenceUser[] = [];
  for (const [socketId, c] of collaborators) {
    if (c.isCurrentUser) continue;
    const color = c.color ?? FALLBACK_COLOR;
    out.push({
      id: String(c.id ?? socketId),
      name: c.username?.trim() || 'Gość',
      background: color.background,
      stroke: color.stroke,
    });
  }
  return out;
}

const presenceKey = (list: PresenceUser[]) =>
  list.map((u) => `${u.id}:${u.name}:${u.background}`).join('|');

/**
 * Inne osoby na tablicy. `onChange` Excalidraw odpala się przy każdym ruchu kursora,
 * więc stan zmienia się tylko, gdy zmieni się lista osób (id, nazwa, kolor).
 */
export function useBoardPresence(api: ExcalidrawImperativeAPI | null | undefined): PresenceUser[] {
  const [others, setOthers] = useState<PresenceUser[]>([]);
  useEffect(() => {
    if (!api) return;
    let key = '';
    const read = (appState: AppState) => {
      const next = presenceFrom(appState.collaborators);
      const nextKey = presenceKey(next);
      if (nextKey === key) return;
      key = nextKey;
      setOthers(next);
    };
    read(api.getAppState());
    return api.onChange((_elements, appState) => read(appState));
  }, [api]);
  return api ? others : [];
}

interface HeaderRightCardProps {
  isPhone: boolean;
  /** Wąski nagłówek: przyciski same ikony, zamiast stosu awatarów samo „+N”. */
  isCompact: boolean;
  others: PresenceUser[];
  displayName: string;
  userRole: string;
  avatarBg: string;
  initials: string;
  linkCopied: boolean;
  onShare: () => void;
  onToggleHistory?: () => void;
}

export function HeaderRightCard({
  isPhone,
  isCompact,
  others,
  displayName,
  userRole,
  avatarBg,
  initials,
  linkCopied,
  onShare,
  onToggleHistory,
}: HeaderRightCardProps) {
  const shown = isCompact ? [] : others.slice(0, MAX_PRESENCE_AVATARS);
  const hidden = others.slice(shown.length);

  return (
    <div
      className={`flex items-center border border-[#e0e0e0] bg-white shadow-md ${
        isPhone
          ? 'h-11 gap-1.5 rounded-xl px-2'
          : 'h-14 gap-2.5 rounded-2xl border-2 shadow-[0_4px_12px_rgba(0,0,0,0.1)] px-3'
      }`}
    >
      {/* Historia */}
      {onToggleHistory && (
        <Tooltip content="Historia zmian" position="bottom">
          <button
            type="button"
            onClick={onToggleHistory}
            aria-label="Historia zmian"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100"
          >
            <History size={18} />
          </button>
        </Tooltip>
      )}

      {/* Inne osoby na tablicy: stos max 4 awatarów + „+N” */}
      {others.length > 0 && (
        <div className="flex items-center" data-testid="header-presence">
          {shown.length > 0 && (
            <div className="flex -space-x-1.5">
              {shown.map((user) => (
                <Tooltip key={user.id} content={user.name} position="bottom">
                  <div
                    data-testid="presence-avatar"
                    aria-label={user.name}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-bold ring-2 ring-white select-none"
                    style={{ backgroundColor: user.background, color: user.stroke }}
                  >
                    {getUserInitials(user.name)}
                  </div>
                </Tooltip>
              ))}
            </div>
          )}
          {hidden.length > 0 && (
            <Tooltip content={hidden.map((user) => user.name).join(', ')} position="bottom">
              <span
                data-testid="presence-more"
                aria-label={
                  shown.length > 0
                    ? `Jeszcze ${hidden.length} os. na tablicy`
                    : `Na tablicy: ${hidden.length} os.`
                }
                className="ml-1.5 select-none text-xs font-semibold text-gray-500"
              >
                +{hidden.length}
              </span>
            </Tooltip>
          )}
          <div className="ml-2.5 h-6 w-px bg-gray-200" />
        </div>
      )}

      {/* Awatar zalogowanego / gościa */}
      <Tooltip content={`${displayName} (${userRole})`} position="bottom">
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm ring-2 ring-white select-none ${avatarBg}`}
        >
          {initials}
        </div>
      </Tooltip>

      {/* Wyraźny przycisk Rozmowa (Daily) */}
      <CallButton compact={isCompact} />

      {/* Czarny przycisk Udostępnij - ikona przez leftIcon, żeby stała obok napisu */}
      <Tooltip content={linkCopied ? 'Skopiowano link!' : 'Udostępnij tablicę'} position="bottom">
        <Button
          variant="dark"
          size="sm"
          onClick={onShare}
          aria-label="Udostępnij tablicę"
          leftIcon={
            linkCopied ? <Check size={16} className="text-green-400" /> : <UserPlus size={16} />
          }
          className={`font-semibold h-10 rounded-lg text-white bg-gray-900 hover:bg-black transition-colors shrink-0 ${
            isCompact ? 'w-10 min-w-10 px-0' : 'px-3.5'
          }`}
        >
          {isCompact ? null : linkCopied ? 'Skopiowano' : 'Udostępnij'}
        </Button>
      </Tooltip>
    </div>
  );
}
