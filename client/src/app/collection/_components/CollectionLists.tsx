import Link from "next/link";

import { ContentImage } from "@/components/ContentImage";
import { formatDuration } from "@/lib/itinerary";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import type { SavedItinerarySummary } from "@/types/itinerary";
import { REGION_LABELS } from "@/types/region";

const FOCUS =
  "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function placeMeta({ region, category }: Content) {
  return [REGION_LABELS[region], category && CATEGORY_LABELS[category]]
    .filter(Boolean)
    .join(" · ");
}

// "YYYY-MM-DD"를 Date에 그대로 넘기면 UTC로 읽혀 요일이 밀릴 수 있다.
function formatTravelDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return { main: value, sub: null };
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
  return { main: `${month}월 ${day}일`, sub: `${year}년 ${weekday}요일` };
}

export function PlaceGrid({ contents }: { contents: Content[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 @[21rem]:grid-cols-2 @2xl:grid-cols-3 @2xl:gap-4">
      {contents.map((content) => (
        <li key={content.id} className="min-w-0">
          <Link
            href={`/contents/${content.id}`}
            className={`group flex h-full items-center overflow-hidden rounded-[14px] border border-border bg-card @[21rem]:flex-col @[21rem]:items-stretch ${FOCUS}`}
          >
            <div className="relative h-24 w-28 shrink-0 overflow-hidden bg-muted @[21rem]:h-auto @[21rem]:w-full @[21rem]:aspect-[4/3]">
              <div className="absolute inset-0 motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105">
                <ContentImage
                  src={content.imageUrl}
                  alt=""
                  category={content.category}
                  size="md"
                  sizes="(min-width: 1024px) 340px, 50vw"
                />
              </div>
            </div>
            <div className="min-w-0 px-4 py-3">
              <p className="line-clamp-2 break-words text-[15px] font-bold">
                {content.name}
              </p>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {placeMeta(content)}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function RecentList({ contents }: { contents: Content[] }) {
  return (
    <ul className="grid grid-cols-1 gap-x-6 gap-y-1 @2xl:grid-cols-2">
      {contents.map((content) => (
        <li key={content.id} className="min-w-0">
          <Link
            href={`/contents/${content.id}`}
            className={`group flex items-center gap-3 rounded-[14px] p-2 hover:bg-muted ${FOCUS}`}
          >
            <div className="relative size-14 shrink-0 overflow-hidden rounded-[10px] bg-muted">
              <div className="absolute inset-0 motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105">
                <ContentImage
                  src={content.imageUrl}
                  alt=""
                  category={content.category}
                  size="sm"
                  sizes="56px"
                />
              </div>
            </div>
            <div className="min-w-0">
              <p className="line-clamp-2 break-words text-[15px] font-bold">
                {content.name}
              </p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                {placeMeta(content)}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function SavedList({ items }: { items: SavedItinerarySummary[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border">
      {items.map((item) => {
        const date = formatTravelDate(item.travelDate);
        return (
          <li key={item.itineraryId}>
            {/* 저장한 일정 화면에 특정 일정을 펼치는 주소가 없어 목록으로 보낸다. */}
            <Link
              href="/itineraries"
              className={`flex items-center gap-4 px-4 py-4 hover:bg-muted focus-visible:ring-inset ${FOCUS}`}
            >
              <div className="w-24 shrink-0">
                <p className="text-[17px] font-extrabold tracking-tight">
                  {date.main}
                </p>
                {date.sub && (
                  <p className="text-xs text-muted-foreground">{date.sub}</p>
                )}
              </div>
              <div className="min-w-0">
                <p className="line-clamp-2 break-words text-[15px] font-bold">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">
                  {REGION_LABELS[item.region]} · {formatDuration(item.duration)}
                </p>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
