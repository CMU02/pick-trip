import { COMPANIONS } from '../../../constants/companions';
import { COMPANION_TO_API } from '../../../services/basketService';
import { damiAction } from '../../../services/damiActions';
import type { CompanionType } from '../../../types/companion';
import type { DamiAction, DamiReply } from '../../../types/dami';
import type {
  DamiPart,
  DamiSurface,
  DamiSurfaceTrip,
  DamiSurfaceValues,
} from '../../../types/damiSurface';
import type { TravelMode } from '../../../types/itinerary';
import { addDays, formatMinutesDuration, fromDateString } from '../../../utils/tripDate';

// 담이 surface를 그릴 때 화면이 정하는 판단만 모았다. 컴포넌트는 이 결과를 그리기만 한다.

const MAX_NIGHTS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

type PlaceCardPart = Extract<DamiPart, { kind: 'PlaceCard' }>;

export interface ReplyLayout {
  fixedPlaces: DamiReply['places'];
  // PlaceCard 부품 안 장소 블록의 일정 만들기 버튼.
  showBlockPlanButton: boolean;
  // 말풍선 고정 장소 블록의 일정 만들기 버튼. 장소를 그린 PlaceCard가 있으면 거기에만 둬서 한 번만 보이게 한다.
  showFixedPlanButton: boolean;
  showSuggestions: boolean;
}

// 일정 만들기는 일정 단계에서만 권한다. 단계를 보내지 않는 예전 서버의 답은 막지 않는다.
export const canPlanAt = ({ step }: Pick<DamiReply, 'step'>) => !step || step === 'PLAN';

// 고정 화면에서 surface 부품과 겹치는 요소만 숨긴다.
// 장소는 PlaceCard 부품이 실제로 그린 곳과 비교 부품에 나온 두 곳만 고정 목록에서 뺀다
// (한 장소를 두 번 그리지 않되, 부품이 덮지 못한 장소는 고정 블록에 남긴다).
export function replyLayout(reply: DamiReply): ReplyLayout {
  const { surface } = reply;
  const atPlan = canPlanAt(reply);
  if (!surface) {
    return {
      fixedPlaces: reply.places,
      showBlockPlanButton: atPlan,
      showFixedPlanButton: atPlan,
      showSuggestions: true,
    };
  }
  const has = (kind: DamiPart['kind']) => surface.parts.some((part) => part.kind === kind);
  const cardRendersPlace = surface.parts.some(
    (part) => part.kind === 'PlaceCard' && placeCardPlaces(surface, part).length > 0,
  );
  const shown = new Set(
    surface.parts.flatMap((part) => {
      if (part.kind === 'PlaceCompare') return part.placeIds;
      if (part.kind === 'PlaceCard') {
        return placeCardPlaces(surface, part).map((place) => place.content.id);
      }
      return [];
    }),
  );
  return {
    fixedPlaces: reply.places.filter((place) => !shown.has(place.content.id)),
    showBlockPlanButton: atPlan && !has('PrimaryButton'),
    showFixedPlanButton: atPlan && !has('PrimaryButton') && !cardRendersPlace,
    showSuggestions: !has('AskDami'),
  };
}

// PlaceCard 부품이 가리키는 장소를 그 순서대로 꺼낸다. surface에 없는 id는 건너뛴다.
export function placeCardPlaces(surface: DamiSurface, part: PlaceCardPart): DamiReply['places'] {
  return part.placeIds.flatMap((id) => {
    const place = surface.places[id];
    return place ? [place] : [];
  });
}

function daysBetween(from: string, to: string): number {
  return Math.round((fromDateString(to).getTime() - fromDateString(from).getTime()) / DAY_MS);
}

// 달력 탭 한 번의 결과. 첫 탭은 시작일만 잡고, 두 번째 탭에서 범위를 한 번 적용한다.
// 지난 날은 무시하고, 시작일보다 앞 날은 새 시작일로 본다. 30박을 넘는 날은 시작일을 지키고
// tooLong으로 알려 끝나는 날만 다시 고르게 한다.
// 날이 바뀌어 지난 날이 된 시작일은 없는 것으로 보고 탭한 날을 새 시작일로 잡는다.
// 박 수(askedNights)를 알면 누른 날을 떠나는 날로 보고 바로 적용한다.
export function nextDateSelection(
  pendingStart: string | null,
  tapped: string,
  today: string,
  askedNights: number | null = null,
): {
  pendingStart: string | null;
  apply: { startDate: string; nights: number } | null;
  tooLong: boolean;
} {
  const start = pendingStart !== null && pendingStart >= today ? pendingStart : null;
  if (tapped < today) return { pendingStart: start, apply: null, tooLong: false };
  if (askedNights !== null) {
    return {
      pendingStart: null,
      apply: { startDate: tapped, nights: askedNights },
      tooLong: false,
    };
  }
  if (start === null) return { pendingStart: tapped, apply: null, tooLong: false };
  const nights = daysBetween(start, tapped);
  if (nights < 0) return { pendingStart: tapped, apply: null, tooLong: false };
  if (nights > MAX_NIGHTS) return { pendingStart: start, apply: null, tooLong: true };
  return { pendingStart: null, apply: { startDate: start, nights }, tooLong: false };
}

type TripDays = DamiSurfaceValues['tripDate'];

export const sameTripDate = (tripDate: TripDays, startDate: string, nights: number): boolean =>
  tripDate?.startDate === startDate && tripDate.nights === nights;

// 달력에 골라 둘 박 수. null이면 박 수 칩 없이 두 번 눌러 고른다.
// 단계를 보내지 않는 예전 서버의 답은 지금 달력 그대로 둔다.
export const askedNightsOf = ({
  step,
  surface,
}: Pick<DamiReply, 'step' | 'surface'>): number | null =>
  step ? (surface?.trip.nights ?? null) : null;

export const chosenNightsOf = (askedNights: number | null, tripDate: TripDays): number | null =>
  askedNights === null ? null : (tripDate?.nights ?? askedNights);

// 달력 안의 박 수 칩. 받은 박 수와 지금 여행의 박 수는 고른 것을 보여 줄 수 있게 늘 넣는다.
export function nightOptions(askedNights: number | null, tripDate: TripDays): number[] {
  if (askedNights === null) return [];
  const options = new Set([0, 1, 2, askedNights, tripDate?.nights ?? askedNights]);
  return [...options].sort((a, b) => a - b);
}

// 박 수 칩 탭 한 번의 결과. 고른 칩을 다시 누르면 풀린다.
// 떠나는 날을 먼저 눌러 두었으면 그날부터로 바로 적용한다.
export function nextNightsSelection(
  chosen: number | null,
  tapped: number,
  pendingStart: string | null,
  today: string,
): { nights: number | null; apply: { startDate: string; nights: number } | null } {
  if (chosen === tapped) return { nights: null, apply: null };
  const apply = pendingStart && nextDateSelection(null, pendingStart, today, tapped).apply;
  return { nights: tapped, apply: apply || null };
}

// 부품이 그릴 여행 값. 활성이면 앱 상태, 지난 답이면 동결 스냅숏,
// 스냅숏도 없으면 서버가 준 초기값(바구니는 서버가 보내지 않으므로 빈 목록)을 쓴다.
export function surfaceValues(input: {
  active: boolean;
  live: DamiSurfaceValues;
  frozen?: DamiSurfaceValues;
  initial: DamiSurfaceTrip;
}): DamiSurfaceValues {
  if (input.active) return input.live;
  if (input.frozen) return input.frozen;
  const { startDate, nights, companion, travelModes } = input.initial;
  return {
    tripDate: startDate !== null && nights !== null ? { startDate, nights } : null,
    companion,
    travelModes: [...travelModes],
    basket: [],
  };
}

// 달력 부품의 범위 선택을 담이 답과 같은 적용 경로로 보낼 액션으로 바꾼다.
export function surfaceDateAction(startDate: string, nights: number): DamiAction {
  return damiAction('SET_TRIP_DATE', { startDate, nights });
}

// 동행 칩 탭을 액션으로 바꾼다. 이미 고른 칩을 다시 누르면 해제하지 않고 아무것도 하지 않는다.
export function companionTapAction(
  current: CompanionType | null,
  tapped: CompanionType,
): DamiAction | null {
  if (current === tapped) return null;
  return damiAction('SET_COMPANION', { companion: COMPANION_TO_API[tapped] });
}

function formatDay(date: Date, withMonth = true): string {
  const month = withMonth ? `${date.getMonth() + 1}월 ` : '';
  return `${month}${date.getDate()}일(${WEEKDAYS[date.getDay()]})`;
}

// "5월 1일(토) → 2일(일) · 1박 2일", 당일치기는 "5월 1일(토) · 당일치기".
export function formatDamiTripRange(startDate: string, nights: number): string {
  const start = fromDateString(startDate);
  if (nights <= 0) return `${formatDay(start)} · 당일치기`;
  const end = addDays(start, nights);
  const sameMonth =
    start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  return `${formatDay(start)} → ${formatDay(end, !sameMonth)} · ${nights}박 ${nights + 1}일`;
}

function travelModeLabel(mode: TravelMode): string {
  switch (mode) {
    case 'CAR':
      return '자동차';
    case 'TRANSIT':
      return '대중교통';
  }
}

// 일정미리보기 요약: 날짜(없으면 "날짜 미정")와 동행 · 이동수단. 정하지 않은 값은 뺀다.
export function planPreviewLines(values: DamiSurfaceValues): { date: string; conditions: string } {
  const date = values.tripDate
    ? formatDamiTripRange(values.tripDate.startDate, values.tripDate.nights)
    : '날짜 미정';
  const companion = COMPANIONS.find((option) => option.id === values.companion)?.label;
  const modes = values.travelModes.map(travelModeLabel).join('·');
  return { date, conditions: [companion, modes].filter(Boolean).join(' · ') };
}

// 일정미리보기의 머무는 시간 문구. 정하지 않았으면 null.
export function stayLabel(minutes: number | null): string | null {
  return minutes === null ? null : formatMinutesDuration(minutes);
}
