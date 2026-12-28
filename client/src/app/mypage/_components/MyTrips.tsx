import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";

import { TripPhoto } from "@/app/itineraries/_components/TripPhoto";
import { RetryNote } from "@/components/RetryNote";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { useItineraries } from "@/hooks/useItineraries";
import { useToday } from "@/hooks/useToday";
import { formatDuration } from "@/lib/itinerary";
import { formatTripLine, splitTrips, tripBadge } from "@/lib/savedTrips";
import { cn } from "@/lib/utils";
import type { ItinerarySummary } from "@/types/itinerary";
import { REGION_LABELS } from "@/types/region";

const HEADING_ID = "my-saved-trips";
const RAIL_COUNT = 8;

// 좁은 화면은 화면 끝까지 가로로 넘기고, 넓은 화면은 한 줄에 들어가는 만큼만 보인다.
// 위아래 여백은 넘치는 것을 자를 때 초점 테두리까지 잘리지 않게 한다.
const RAIL_CLASS =
  "-mx-4 -my-1 flex scroll-px-4 gap-2.5 overflow-x-auto px-4 py-1 [scrollbar-width:thin] max-md:[scrollbar-width:none] md:-mx-8 md:scroll-px-8 md:gap-4 md:px-8 lg:m-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:p-0 xl:grid-cols-4";
const CARD_WIDTH =
  "w-[152px] min-w-0 flex-none lg:w-auto lg:max-xl:nth-[n+4]:hidden xl:nth-[n+5]:hidden";
const CARD_PHOTO = "h-28 rounded-xl lg:h-[124px]";

/** "영주 · 1월 16일 · 1박 2일". 작은 카드에는 돌아오는 날과 요일까지 들어가지 않는다. */
function shortLine({ region, travelDate, duration }: ItinerarySummary) {
  const [, month, day] = travelDate?.split("-").map(Number) ?? [];
  return [
    REGION_LABELS[region],
    travelDate && `${month}월 ${day}일`,
    formatDuration(duration),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 내 정보의 다가오는 여행과 저장한 일정. */
export function MyTrips() {
  const { items, status, isFetching, refetch } = useItineraries();
  const today = useToday();
  const { upcoming, past } = splitTrips(items, today);
  const next = upcoming.find((trip) => trip.travelDate);

  return (
    <>
      {next && <UpcomingTrip trip={next} today={today} />}
      <section aria-labelledby={HEADING_ID}>
        <div className="mb-1 flex min-h-11 items-center gap-1.5">
          <h2
            id={HEADING_ID}
            tabIndex={-1}
            className={cn(
              FOCUS_CLASS,
              "rounded-sm text-[17px] leading-6 font-semibold",
            )}
          >
            저장한 일정
          </h2>
          {items.length > 0 && (
            <>
              <span className="text-[17px] leading-6 text-muted-foreground tabular-nums">
                {items.length}
              </span>
              <Link
                href="/itineraries"
                className={cn(
                  FOCUS_CLASS,
                  "ml-auto inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium text-sidebar-foreground hover:text-foreground",
                )}
              >
                <span className="sr-only">저장한 일정 </span>
                전체 보기
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  size={14}
                  strokeWidth={2}
                />
              </Link>
            </>
          )}
        </div>

        {status === "error" ? (
          <RetryNote
            text="저장한 일정을 불러오지 못했어요"
            onRetry={refetch}
            isBusy={isFetching}
            headingId={HEADING_ID}
            buttonClassName={SMALL_BUTTON_CLASS}
          />
        ) : status !== "ready" ? (
          <div role="status" className={cn(RAIL_CLASS, "overflow-x-hidden")}>
            <span className="sr-only">저장한 일정을 불러오고 있어요</span>
            {["first", "second", "third", "fourth"].map((key) => (
              <div
                key={key}
                className="w-[152px] flex-none animate-pulse motion-reduce:animate-none lg:w-auto lg:max-xl:last:hidden"
              >
                <div className={cn(CARD_PHOTO, "bg-muted")} />
                <div className="mt-2.5 h-4 w-3/4 rounded bg-muted" />
                <div className="mt-2 h-3.5 w-full rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[14px] border border-border px-4 py-4">
            <p className="mr-auto text-[15px] text-muted-foreground">
              아직 저장한 일정이 없어요
            </p>
            <Link href="/explore" className={SMALL_BUTTON_CLASS}>
              장소 둘러보기
            </Link>
          </div>
        ) : (
          <ul className={RAIL_CLASS}>
            {[...upcoming, ...past].slice(0, RAIL_COUNT).map((trip) => (
              <li key={trip.itineraryId} className={CARD_WIDTH}>
                <Link
                  href={`/itineraries/${trip.itineraryId}`}
                  className={cn(FOCUS_CLASS, "group block rounded-xl")}
                >
                  <TripPhoto
                    summary={trip}
                    today={today}
                    sizes="(min-width: 1024px) 240px, 152px"
                    className={CARD_PHOTO}
                  />
                  <p className="mt-2 truncate text-[15px] leading-5 font-semibold">
                    {trip.title}
                  </p>
                  <p className="truncate text-[13px] leading-5 text-muted-foreground">
                    {shortLine(trip)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function UpcomingTrip({
  trip,
  today,
}: {
  trip: ItinerarySummary;
  today: string;
}) {
  return (
    <section aria-label="다가오는 여행" className="@container">
      <Link
        href={`/itineraries/${trip.itineraryId}`}
        className={cn(
          FOCUS_CLASS,
          "group grid min-h-[148px] grid-cols-[minmax(0,1fr)_116px] overflow-hidden rounded-[14px] border border-border bg-card transition-colors hover:border-ring @lg:min-h-[168px] @lg:grid-cols-[minmax(0,1fr)_240px]",
        )}
      >
        <div className="flex min-w-0 flex-col gap-1.5 p-4 @lg:px-6 @lg:py-[22px]">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-medium whitespace-nowrap">
              다가오는 여행
            </h2>
            <span className="inline-flex h-[22px] flex-none items-center rounded-full bg-primary px-2 text-xs font-medium whitespace-nowrap text-primary-foreground">
              {tripBadge(trip, today)?.label}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-[22px] leading-[30px] font-semibold tracking-tight break-words">
            {trip.title}
          </p>
          <p className="text-sm leading-5 text-muted-foreground">
            {formatTripLine(trip)}
          </p>
          <p className="mt-auto flex items-center gap-1 pt-2.5 text-sm leading-5 font-medium">
            일정 보기
            <HugeiconsIcon icon={ArrowRight01Icon} size={14} strokeWidth={2} />
          </p>
        </div>
        <TripPhoto
          summary={trip}
          today={today}
          sizes="(min-width: 640px) 240px, 116px"
          hasBadge={false}
        />
      </Link>
    </section>
  );
}
