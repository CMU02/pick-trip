import type { ParsedApiError } from "@/lib/errors";
import {
  formatDayDate,
  formatDistanceKm,
  formatTravelMinutes,
  sumDayTravel,
} from "@/lib/itinerary";
import {
  dayTravelKm,
  dayTravelMinutes,
  withTravel,
} from "@/lib/itineraryTravel";
import type {
  Day,
  ItineraryVariantMetrics,
  TravelMode,
} from "@/types/itinerary";
import type { ItineraryMapDay } from "@/types/map";

// 앱과 같다. 서버는 200자를 넘기면 까닭 없이 저장에 실패한다.
export const TITLE_MAX = 30;

export const NO_PLACES = "저장할 장소가 없어요";

export const hasAnyPlace = (days: Day[]): boolean =>
  days.some((day) => day.items.length > 0);

/** 서버가 준 뒤로 순서나 장소, 시각이 바뀐 날인지. 고정만 한 것은 아니다. */
export function isEditedDay(day: Day, original: Day[]): boolean {
  const before = original.find((d) => d.dayIndex === day.dayIndex)?.items ?? [];
  return (
    day.items.length !== before.length ||
    day.items.some(
      (item, index) =>
        item.contentId !== before[index].contentId ||
        item.startTime !== before[index].startTime ||
        item.endTime !== before[index].endTime,
    )
  );
}

/** "이동 1시간 35분 · 도보 25분 · 교통비 3,000원". 산출하지 못한 값은 뺀다. */
export function formatMetrics({
  totalTravelMinutes,
  totalWalkingMinutes,
  totalTransitCost,
}: ItineraryVariantMetrics): string {
  const travel = formatTravelMinutes(totalTravelMinutes);
  const walking = formatTravelMinutes(totalWalkingMinutes);
  return [
    travel && `이동 ${travel}`,
    walking && `도보 ${walking}`,
    totalTransitCost !== null &&
      `교통비 ${totalTransitCost.toLocaleString("ko-KR")}원`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 길이 있어야 할 날의 길을 모두 아는지. 일부만 더하면 전체보다 짧게 보인다. */
export const hasAllRoutes = (mapDays: ItineraryMapDay[]): boolean =>
  mapDays.every((day) => day.route || day.points.length < 2);

/**
 * 여행 전체의 이동 합계. 하루 합계(dayTravelLabel)와 같은 값을 날마다 더한다. days는
 * withTravel을 거친 날이다. 한 날이라도 모르면 나머지만 더한 값이 전체보다 짧아 null이다.
 */
export function tripTravel(
  days: Day[],
  mapDays: ItineraryMapDay[],
  travelMode: TravelMode | undefined,
): { totalMinutes: number | null; totalKm: number | null } {
  const shownDays = days.map((day) => {
    const mapDay = mapDays.find((d) => d.dayIndex === day.dayIndex);
    return {
      ...day,
      totalTravelMinutes: dayTravelMinutes(day, travelMode, mapDay),
      totalTravelKm: dayTravelKm(day, travelMode, mapDay),
    };
  });
  const isKnown = (key: "totalTravelMinutes" | "totalTravelKm") =>
    shownDays.every(
      (day) => day.items.length < 2 || typeof day[key] === "number",
    );
  const { totalMinutes, totalKm } = sumDayTravel(shownDays);
  return {
    totalMinutes: isKnown("totalTravelMinutes") ? totalMinutes : null,
    totalKm: isKnown("totalTravelKm") ? totalKm : null,
  };
}

/** 여행 전체의 이동 "차량 이동 1시간 5분 · 32km". */
export function formatTripTravel(
  days: Day[],
  mapDays: ItineraryMapDay[],
  travelMode: TravelMode,
): string | null {
  const timedDays = days.map((day) =>
    withTravel(
      day,
      mapDays.find((d) => d.dayIndex === day.dayIndex),
      travelMode,
    ),
  );
  const { totalMinutes, totalKm } = tripTravel(timedDays, mapDays, travelMode);
  const travel = [formatTravelMinutes(totalMinutes), formatDistanceKm(totalKm)]
    .filter(Boolean)
    .join(" · ");
  return (
    travel &&
    `${travelMode === "CAR" ? "차량 이동" : "대중교통 이동"} ${travel}`
  );
}

export function formatTripMeta(
  travelDate: string,
  days: Day[],
  travel: string | null,
): string {
  const date = formatDayDate(travelDate);
  const placeCount = days.reduce((sum, day) => sum + day.items.length, 0);
  return [
    date && `${date} 출발`,
    placeCount > 0 && `장소 ${placeCount}곳`,
    travel,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 주변을 찾을 때 기준이 될 곳. 그날의 마지막 곳, 없으면 앞날의 마지막, 뒷날의 첫 곳. */
export function lastPlaceNear(days: Day[], day: Day): string | null {
  const placesOf = (list: Day[]) => list.flatMap((d) => d.items);
  const upTo = placesOf(days.filter((d) => d.dayIndex <= day.dayIndex));
  const after = placesOf(days.filter((d) => d.dayIndex > day.dayIndex));
  return (upTo.at(-1) ?? after[0])?.contentId ?? null;
}

// 이 탭에서 로그인하면 페이지를 새로 연다. 만들던 일정은 저장소에서 되살아나지만, 저장소를
// 쓸 수 없는 브라우저에서는 잃으므로 어디서나 되는 방법을 알린다.
export const LOGIN_LOST =
  "로그인이 풀렸어요. 새 탭에서 로그인하고 돌아오면 이어서 저장할 수 있어요.";

const LOGIN_UNKNOWN = "로그인을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.";

/** 만들지 못했을 때는 이어서 저장할 일정이 없다. */
export function generateErrorText(error: ParsedApiError): string {
  return error.code === "AUTH_REQUIRED" ? LOGIN_UNKNOWN : errorText(error);
}

/** 로그인이 얽힌 오류는 서버 문구가 무엇을 해야 하는지 알려 주지 않는다. */
export function errorText({ code, message }: ParsedApiError): string {
  if (code === "AUTH_EXPIRED_TOKEN") return LOGIN_UNKNOWN;
  return code === "AUTH_REQUIRED" ? LOGIN_LOST : message;
}
