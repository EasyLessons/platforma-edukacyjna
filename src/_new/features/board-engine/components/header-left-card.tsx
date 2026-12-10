'use client';

/**
 * Lewa karta nagłówka tablicy Excalidraw: logo (powrót do panelu / na stronę główną w demo),
 * przycisk panelu tablic, ⋮ = ustawienia tablicy i - gdy jest miejsce - nazwa tablicy.
 * Udostępnianie jest tylko w prawej karcie („Udostępnij”).
 */

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { PanelLeftOpen, PanelLeftClose, MoreVertical } from 'lucide-react';
import { Tooltip } from '@/_new/shared/ui/tooltip';

interface HeaderLeftCardProps {
  isPhone: boolean;
  isDemo: boolean;
  homeHref: string;
  /** Nazwa tablicy; pokazywana tylko, gdy `showBoardName`. */
  boardName?: string;
  showBoardName: boolean;
  isSidebarOpen: boolean;
  onSidebarToggle?: () => void;
  /** Bez tego (demo) karta nie ma ⋮. */
  onSettingsClick?: () => void;
}

const Separator = () => <div className="mx-1 h-6 w-px bg-gray-200" />;

const ICON_BUTTON =
  'flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

export function HeaderLeftCard({
  isPhone,
  isDemo,
  homeHref,
  boardName,
  showBoardName,
  isSidebarOpen,
  onSidebarToggle,
  onSettingsClick,
}: HeaderLeftCardProps) {
  const router = useRouter();
  const homeLabel = isDemo ? 'Strona główna' : 'Wróć do panelu';
  const sidebarLabel = isSidebarOpen ? 'Zamknij panel' : 'Wysuń panel tablic';

  if (isPhone) {
    // Telefon: kompaktowe logo + przycisk sidebara
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => router.push(homeHref)}
          aria-label={homeLabel}
          data-testid="header-home-button"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 bg-white shadow-md hover:bg-gray-50 transition-colors"
        >
          <Image
            src="/resources/LogoEasyLesson.webp"
            alt="EasyLesson Logo"
            width={28}
            height={28}
            className="h-7 w-7 object-contain"
          />
        </button>
        {onSidebarToggle && (
          <button
            onClick={onSidebarToggle}
            aria-label={sidebarLabel}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 shadow-md hover:bg-gray-50 transition-colors"
          >
            {isSidebarOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
          </button>
        )}
      </div>
    );
  }

  // Desktop: karta z logo, togglem sidebaru, ⋮ i nazwą tablicy
  return (
    <div className="flex h-14 items-center gap-1.5 rounded-2xl border-2 border-[#e0e0e0] bg-white px-3 shadow-[0_4px_12px_rgba(0,0,0,0.1)]">
      <Tooltip content={homeLabel} position="bottom">
        <button
          onClick={() => router.push(homeHref)}
          className="flex items-center rounded-lg p-1 transition-colors hover:bg-gray-100"
        >
          <Image
            src="/resources/LogoEasyLesson.webp"
            alt="EasyLesson Logo"
            width={140}
            height={40}
            className="h-8 w-auto object-contain"
            priority
            unoptimized
          />
        </button>
      </Tooltip>

      {onSidebarToggle && (
        <>
          <Separator />
          <Tooltip content={sidebarLabel} position="bottom">
            <button
              onClick={onSidebarToggle}
              aria-label={sidebarLabel}
              className={`${ICON_BUTTON} text-gray-700`}
            >
              {isSidebarOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
            </button>
          </Tooltip>
        </>
      )}

      {/* ⋮ otwiera od razu ustawienia tablicy (jak w panelu bocznym) */}
      {onSettingsClick && (
        <>
          <Separator />
          <Tooltip content="Ustawienia tablicy" position="bottom">
            <button
              type="button"
              onClick={onSettingsClick}
              aria-label="Ustawienia tablicy"
              data-testid="header-settings-button"
              className={`${ICON_BUTTON} text-gray-600`}
            >
              <MoreVertical size={18} />
            </button>
          </Tooltip>
        </>
      )}

      {showBoardName && boardName && (
        <>
          <Separator />
          <span
            className="max-w-[160px] truncate px-1 text-[13px] font-semibold text-gray-800"
            title={boardName}
            data-testid="header-board-name"
          >
            {boardName}
          </span>
        </>
      )}
    </div>
  );
}
