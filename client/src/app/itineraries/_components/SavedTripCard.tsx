import { Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";

import { LinkPendingSpinner } from "@/components/LinkPending";
import { CARD_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { formatTripLine } from "@/lib/savedTrips";
import { cn } from "@/lib/utils";
import type { ItinerarySummary } from "@/types/itinerary";

import { ShareTripButton } from "./ShareTripButton";
import { TripPhoto } from "./TripPhoto";

export const tripLinkId = (id: string) => `trip-link-${id}`;

const ENTER_CLASS =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-[560ms] motion-safe:ease-[cubic-bezier(.22,1,.36,1)] motion-safe:fill-mode-both";
const STAGGER_MS = 70;
// 일정이 많아도 아래쪽 카드가 늦게까지 비어 있지 않게 한다.
const MAX_STAGGER = 8;

interface SavedTripCardProps {
  trip: ItinerarySummary;
  // "YYYY-MM-DD"
  today: string;
  index: number;
  // 지금 지도에 보이는 일정인지.
  isShown: boolean;
  onPreview: () => void;
  onAskDelete: (button: HTMLElement) => void;
}

export function SavedTripCard({
  trip,
  today,
  index,
  isShown,
  onPreview,
  onAskDelete,
}: SavedTripCardProps) {
  const { itineraryId, title } = trip;
  const href = `/itineraries/${itineraryId}`;

  return (
    <li
      className={ENTER_CLASS}
      style={{
        animationDelay: `${Math.min(index, MAX_STAGGER) * STAGGER_MS}ms`,
      }}
      onMouseEnter={onPreview}
      onFocus={onPreview}
    >
      <article
        className={cn(
          CARD_CLASS,
          "group relative transition-[border-color,box-shadow]",
          isShown && "border-primary shadow-[0_0_0_1px_var(--primary)]",
        )}
      >
        {/* 카드 어디를 눌러도 열린다. 탭 키는 같은 곳으로 가는 `일정 보기`에서만 멈춘다. */}
        <Link
          href={href}
          tabIndex={-1}
          className="block outline-none md:grid md:grid-cols-[168px_minmax(0,1fr)]"
        >
          <div aria-hidden="true" className="flex">
            <TripPhoto
              summary={trip}
              today={today}
              sizes="(max-width: 767px) 100vw, 168px"
              className="h-[136px] w-full md:h-auto md:min-h-[138px]"
            />
          </div>
          {/* 넓은 화면의 아래 여백은 겹쳐 놓은 버튼 줄의 자리다. */}
          <div className="min-w-0 px-3.5 pt-3 md:flex md:flex-col md:justify-center md:pt-3.5 md:pb-14 md:pl-4 pointer-coarse:md:pb-[68px]">
            <h2 className="truncate text-base leading-[23px] font-semibold">
              {title}
            </h2>
            <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground tabular-nums">
              {formatTripLine(trip)}
            </p>
          </div>
        </Link>
        <div className="flex gap-2 px-3.5 pt-3 pb-3.5 md:absolute md:right-3.5 md:bottom-3 md:left-[184px] md:p-0">
          <Link
            id={tripLinkId(itineraryId)}
            href={href}
            aria-label={`${title} 일정 보기`}
            className={cn(SMALL_BUTTON_CLASS, "flex-1")}
          >
            일정 보기
            <LinkPendingSpinner />
          </Link>
          <ShareTripButton
            itineraryId={itineraryId}
            title={title}
            variant="icon"
          />
          <button
            type="button"
            aria-label={`${title} 지우기`}
            onClick={(event) => onAskDelete(event.currentTarget)}
            className={cn(SMALL_BUTTON_CLASS, "w-8 px-0")}
          >
            <HugeiconsIcon icon={Delete02Icon} size={16} strokeWidth={2} />
          </button>
        </div>
      </article>
    </li>
  );
}
