import { parseDateKey } from "@/lib/dami/actions";
import { isRegion } from "@/lib/dami/guards";
import { dateToKey } from "@/lib/date";
import { latestBasketItems } from "@/stores/basketStore";
import type { DraftRequest } from "@/stores/itineraryDraftStore";
import type { ItineraryGenerateRequest } from "@/types/itinerary";
import { COMPANION_CONDITIONS } from "@/types/travel-condition";

const MIN_PLACES = 2;

/** 일정 화면의 주소에 실린 조건. */
export interface TripParams {
  regions: string;
  startDate: string;
  nights: string;
  companions: string;
}

/** 이미 지난 날인지. 로그인하고 오거나 화면을 열어 둔 사이 날이 바뀌었을 수 있다. */
export const isPastDate = (dateKey: string): boolean =>
  parseDateKey(dateKey) !== null && dateKey < dateToKey(new Date());

/**
 * 주소의 조건과 바구니로 만들 요청. 지역이나 날짜가 없거나, 날짜가 지났거나, 두 곳이 안
 * 되면 null이다.
 */
export function buildRequest(
  { regions, startDate, nights, companions }: TripParams,
  options: ItineraryGenerateRequest,
): DraftRequest | null {
  const [region] = regions.split(",");
  if (!isRegion(region) || !parseDateKey(startDate) || !/^\d+$/.test(nights)) {
    return null;
  }
  if (isPastDate(startDate)) return null;
  const items = latestBasketItems().filter(
    ({ content }) => content.region === region,
  );
  if (items.length < MIN_PLACES) return null;

  const picked = companions.split(",");
  // 로그인하고 오는 사이 바구니에서 뺀 출발지를 보내면 서버가 거절한다.
  const { startContentId, ...rest } = options;
  const hasStart = items.some(({ content }) => content.id === startContentId);
  return {
    region,
    startDate,
    nights: Number(nights),
    companions: COMPANION_CONDITIONS.map(({ value }) => value).filter((value) =>
      picked.includes(value),
    ),
    options: hasStart ? options : rest,
    items,
  };
}
