import { formatDuration } from "@/lib/itinerary";
import type { ItinerarySummary } from "@/types/itinerary";
import { REGION_LABELS } from "@/types/region";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export interface TripBadge {
  label: string;
  isPast: boolean;
}

// 시간대에 따라 하루가 밀리거나 서머타임으로 하루가 짧아지지 않게 UTC로 센다.
function toUtc(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** 앱의 getTripBadge와 같은 규칙. today는 "YYYY-MM-DD". 날짜가 없으면 null. */
export function tripBadge(
  { travelDate, duration }: Pick<ItinerarySummary, "travelDate" | "duration">,
  today: string,
): TripBadge | null {
  if (!travelDate) return null;
  const daysLeft = (toUtc(travelDate) - toUtc(today)) / DAY_MS;
  if (daysLeft > 0) return { label: `D-${daysLeft}`, isPast: false };
  if (daysLeft === 0) return { label: "D-DAY", isPast: false };
  if (daysLeft + duration >= 0) return { label: "여행 중", isPast: false };
  return { label: "지난 여행", isPast: true };
}

/** 다가오는 여행은 이른 차례로(날짜 없는 것은 맨 뒤), 지난 여행은 늦은 차례로 나눈다. */
export function splitTrips(
  trips: ItinerarySummary[],
  today: string,
): { upcoming: ItinerarySummary[]; past: ItinerarySummary[] } {
  const isPast = (trip: ItinerarySummary) =>
    tripBadge(trip, today)?.isPast ?? false;
  const startOf = ({ travelDate }: ItinerarySummary) =>
    travelDate ? toUtc(travelDate) : Number.MAX_SAFE_INTEGER;
  return {
    upcoming: trips
      .filter((trip) => !isPast(trip))
      .sort((a, b) => startOf(a) - startOf(b)),
    past: trips.filter(isPast).sort((a, b) => startOf(b) - startOf(a)),
  };
}

/** "1월 16일(토)~17일(일)". 달이 바뀌면 뒤에도 달을 적는다. 날짜가 없으면 null. */
export function formatTripDates(
  travelDate: string | null,
  nights: number,
): string | null {
  if (!travelDate) return null;
  const start = new Date(toUtc(travelDate));
  const end = new Date(start.getTime() + nights * DAY_MS);
  const month = (date: Date) => `${date.getUTCMonth() + 1}월 `;
  const day = (date: Date) =>
    `${date.getUTCDate()}일(${WEEKDAYS[date.getUTCDay()]})`;

  const from = `${month(start)}${day(start)}`;
  if (nights <= 0) return from;
  const isSameMonth = start.getUTCMonth() === end.getUTCMonth();
  return `${from}~${isSameMonth ? "" : month(end)}${day(end)}`;
}

/** "영주 · 1월 16일(토)~17일(일) · 1박 2일". 지난해 이전이면 날짜 앞에 연도를 붙인다. */
export function formatTripLine(trip: ItinerarySummary): string {
  const { region, travelDate, duration } = trip;
  const year = Number(travelDate?.slice(0, 4));
  const isOldYear = travelDate !== null && year < new Date().getFullYear();
  const dates = formatTripDates(travelDate, duration);
  return [
    REGION_LABELS[region],
    dates && isOldYear ? `${year}년 ${dates}` : dates,
    formatDuration(duration),
  ]
    .filter(Boolean)
    .join(" · ");
}
