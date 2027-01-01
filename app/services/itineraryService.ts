import type { ApiErrorResponse } from '../types/apiError';
import type {
  DayTravel,
  GenerateMode,
  ItineraryStop,
  ItinerarySuggestion,
  ItineraryVariant,
  ServerSchedule,
  TravelMode,
  UnplacedPlace,
} from '../types/itinerary';
import { countUnchanged, isDayUnchanged } from '../utils/itineraryTravel';
import { apiDurationToNights, nightsToApiDuration } from '../utils/tripDate';
import { aiConsent } from './aiConsent';
import { apiClient } from './apiClient';
import type { SavedItinerarySummary } from './itineraryHistoryStorage';

// 앞 장소에서 오는 길의 값이라 첫 장소는 0이다. 구버전 서버는 안 보낸다.
interface ApiIncline {
  elevationGainMeters?: number;
  inclinePenaltyMinutes?: number;
}

interface ApiItem extends ApiIncline {
  contentId: string;
  title: string | null;
  pinned?: boolean;
  order: number;
  reason: string;
  // "HH:mm". 예전에 저장한 일정처럼 시각이 없으면 null이다.
  startTime?: string | null;
  endTime?: string | null;
}

// 예전에 앱에서 저장했거나 순서를 고친 날에는 합계가 없다.
interface ApiDayTravel {
  totalTravelMinutes?: number | null;
  totalTravelKm?: number | null;
}

interface ApiDay extends ApiDayTravel {
  dayIndex: number;
  items: ApiItem[];
}

interface SavedResponse {
  itineraryId: string;
  title: string;
  region: string;
  travelDate: string | null;
  duration: number | null; // 백엔드 값(일수, 1=당일치기). toPlan()에서 박 수로 변환한다.
  travelMode?: TravelMode | null; // 옛 일정은 null이고, 구버전 서버는 안 보낸다.
  days: ApiDay[];
}

export interface ItineraryPlan {
  itineraryId: string | null;
  title: string;
  region: string;
  travelDate: string | null;
  duration: number | null; // 박 수(0=당일치기) — 앱 내부 공용 표현
  travelMode: TravelMode | null; // 모르면 null
  stops: ItineraryStop[];
  travelByDay: Record<number, DayTravel>;
}

function toTravelByDay(days: (ApiDayTravel & { dayIndex: number })[]): Record<number, DayTravel> {
  return Object.fromEntries(
    days.map((day) => [
      day.dayIndex,
      {
        totalTravelMinutes: day.totalTravelMinutes ?? null,
        totalTravelKm: day.totalTravelKm ?? null,
      },
    ]),
  );
}

function daysToStops(days: ApiDay[]): ItineraryStop[] {
  const stops: ItineraryStop[] = [];
  for (const day of days) {
    const sorted = [...day.items].sort((a, b) => a.order - b.order);
    for (const item of sorted) {
      stops.push({
        contentId: item.contentId,
        day: day.dayIndex,
        startTime: item.startTime ?? '',
        endTime: item.endTime ?? '',
        reason: item.reason,
        // 저장된 일정 조회(SavedResponse)엔 이 필드가 없다 — 항상 false로 채운다.
        addedByAi: false,
        addedForRest: false,
        title: item.title,
        pinned: item.pinned,
        elevationGainMeters: item.elevationGainMeters,
        inclinePenaltyMinutes: item.inclinePenaltyMinutes,
      });
    }
  }
  return stops;
}

function stopsToDays(
  stops: ItineraryStop[],
  titleByContentId: Record<string, string>,
  source: ServerSchedule | undefined,
) {
  const dayIndexes = Array.from(new Set(stops.map((s) => s.day))).sort((a, b) => a - b);
  return dayIndexes.map((dayIndex) => {
    const dayStops = stops.filter((s) => s.day === dayIndex);
    const sourceStops = source?.stops.filter((s) => s.day === dayIndex) ?? [];
    const unchanged = countUnchanged(dayStops, sourceStops);
    const travel = isDayUnchanged(dayStops, sourceStops)
      ? source?.travelByDay[dayIndex]
      : undefined;
    return {
      dayIndex,
      items: dayStops.map((s, order) => ({
        contentId: s.contentId,
        // ''는 nullish가 아니라 그대로 나가던 값 — 이름을 아직 못 불러온 장소는 저장된 이름을 쓰고,
        // 그것도 없으면(AI 추가) null로 보낸다.
        title: titleByContentId[s.contentId] || s.title || null,
        order,
        reason: s.reason,
        pinned: s.pinned ?? false,
        // ''는 서버가 시각으로 읽지 못한다. undefined로 바꿔 요청에서 뺀다.
        startTime: s.startTime || undefined,
        endTime: s.endTime || undefined,
        // 앞 장소에서 오는 길의 값이라, 고친 곳부터는 맞지 않아 뺀다.
        elevationGainMeters: order < unchanged ? s.elevationGainMeters : undefined,
        inclinePenaltyMinutes: order < unchanged ? s.inclinePenaltyMinutes : undefined,
      })),
      // 모르는 합계는 undefined로 바꿔 요청에서 뺀다.
      totalTravelMinutes: travel?.totalTravelMinutes ?? undefined,
      totalTravelKm: travel?.totalTravelKm ?? undefined,
    };
  });
}

function toPlan(data: SavedResponse): ItineraryPlan {
  return {
    itineraryId: data.itineraryId,
    title: data.title,
    region: data.region.toLowerCase(),
    travelDate: data.travelDate,
    duration: apiDurationToNights(data.duration),
    travelMode: data.travelMode ?? null,
    stops: daysToStops(data.days),
    travelByDay: toTravelByDay(data.days),
  };
}

interface SavePlanInput {
  title: string;
  region: string;
  travelDate: string | null;
  duration: number | null; // 박 수(0=당일치기)
  stops: ItineraryStop[];
  titleByContentId: Record<string, string>;
  travelMode?: TravelMode; // 모르면 비운다. 수정 요청에 없으면 서버가 저장된 값을 유지한다.
  // 고치지 않은 날의 이동 합계와 오르막 값을 가려낼 기준이다. 수정 요청은 일정 전체를 바꾸므로
  // 빠뜨리면 저장된 값이 지워진다. 서버가 만들지 않은 일정(비로그인 예시)이면 비운다.
  source?: ServerSchedule;
}

// 서버 SaveItineraryRequest 계약: title(1자 이상)·region(enum)·duration(필수)·days(1개 이상).
// 날짜를 안 고르고 만든 일정은 박 수가 null이라, 일정에 실제로 있는 마지막 일차를 일수로 쓴다.
export function toSaveBody(input: SavePlanInput) {
  const lastDay = Math.max(1, ...input.stops.map((s) => s.day));
  return {
    title: input.title.trim(),
    region: input.region.toUpperCase(),
    travelDate: input.travelDate,
    duration: nightsToApiDuration(input.duration) ?? lastDay,
    days: stopsToDays(input.stops, input.titleByContentId, input.source),
    ...(input.travelMode && { travelMode: input.travelMode }),
  };
}

export async function saveItineraryPlan(input: SavePlanInput): Promise<ItineraryPlan> {
  const { data } = await apiClient.post<SavedResponse>('/itineraries', toSaveBody(input));
  return toPlan(data);
}

export async function updateItineraryPlan(
  itineraryId: string,
  input: SavePlanInput,
): Promise<ItineraryPlan> {
  const { data } = await apiClient.patch<SavedResponse>(
    `/itineraries/${itineraryId}`,
    toSaveBody(input),
  );
  return toPlan(data);
}

export async function getItineraryPlan(itineraryId: string): Promise<ItineraryPlan> {
  const { data } = await apiClient.get<SavedResponse>(`/itineraries/${itineraryId}`);
  return toPlan(data);
}

// 활성 공유 링크도 서버가 함께 닫는다. 서버에 이미 없으면(404) 지운 것으로 본다.
export async function deleteItineraryPlan(itineraryId: string): Promise<void> {
  try {
    await apiClient.delete(`/itineraries/${itineraryId}`);
  } catch (error) {
    if ((error as Partial<ApiErrorResponse>).code !== 'ITINERARY_NOT_FOUND') throw error;
  }
}

interface ListItineraryItem {
  itineraryId: string;
  title: string;
  region: string;
  travelDate: string | null;
  duration: number | null; // 백엔드 값(일수, 1=당일치기)
  lastModifiedAt: string;
}

// 로그인 사용자가 저장한 일정 전체 목록. 예전에 이 기기에서 숨긴 일정도 들어 있어 호출부가
// 걸러 낸다(services/itineraryHistoryStorage.ts 참고).
export async function listItineraryPlans(): Promise<SavedItinerarySummary[]> {
  const { data } = await apiClient.get<ListItineraryItem[]>('/itineraries');
  return data.map((item) => ({
    itineraryId: item.itineraryId,
    title: item.title,
    region: item.region.toLowerCase(),
    travelDate: item.travelDate,
    duration: apiDurationToNights(item.duration),
    savedAt: item.lastModifiedAt,
  }));
}

// /itineraries/generate 전용 응답 모양이다. 저장된 일정(SavedResponse)과 달리 이동수단별
// variants가 있고, AI 추가 여부도 온다 — 그래서 SavedResponse/daysToStops를 재사용하지 않고
// 이 응답 전용 매핑을 따로 둔다.
interface GenerateApiItem extends ApiIncline {
  contentId: string;
  title: string | null;
  order: number;
  reason: string;
  // "HH:mm". 서버가 시간표를 짜지 못한 안이면 null이다(isUntimed 참고).
  startTime: string | null;
  endTime: string | null;
  addedByAi: boolean;
  addedForRest: boolean;
  notes?: string[]; // 구버전 서버는 안 보낸다.
}

interface GenerateApiDay extends ApiDayTravel {
  dayIndex: number;
  items: GenerateApiItem[];
}

interface GenerateApiVariant {
  label: string;
  travelMode: TravelMode;
  title: string;
  days: GenerateApiDay[];
  adjustments: string[];
  unplaced?: UnplacedPlace[]; // 구버전 서버는 안 보낸다.
  metrics: {
    totalTravelMinutes: number | null;
    totalWalkingMinutes: number | null;
    totalTransitCost: number | null;
    placeCount: number | null;
    unavailableReasons: Record<string, string>;
  };
}

interface GenerateApiSuggestion {
  type: 'CONGESTION_REORDER';
  message: string;
  dayIndex: number;
  contentId: string;
  swapWithContentId: string | null;
}

interface GenerateApiResponse {
  region: string;
  travelDate: string | null;
  duration: number | null; // 백엔드 값(일수, 1=당일치기)
  variants: GenerateApiVariant[];
  suggestions: GenerateApiSuggestion[];
}

export interface ItineraryPreview {
  region: string;
  travelDate: string | null;
  duration: number | null; // 박 수(0=당일치기)
  variants: ItineraryVariant[];
  suggestions: ItinerarySuggestion[];
}

// 서버는 시간표를 짜지 못하면 AI가 정한 순서만 주고 모든 시각을 비운다. 이때 이동 합계와 거리는
// 0으로 오는데, 이동이 없다는 뜻이 아니라 모른다는 뜻이다.
function isUntimed(days: GenerateApiDay[]): boolean {
  return days.every((day) => day.items.every((item) => !item.startTime));
}

// 서버가 계산한 방문 시각을 그대로 쓰고, 없으면 비운다.
function generateDaysToStops(days: GenerateApiDay[]): ItineraryStop[] {
  const stops: ItineraryStop[] = [];
  for (const day of days) {
    const sorted = [...day.items].sort((a, b) => a.order - b.order);
    for (const item of sorted) {
      stops.push({
        contentId: item.contentId,
        day: day.dayIndex,
        startTime: item.startTime ?? '',
        endTime: item.endTime ?? '',
        reason: item.reason,
        addedByAi: item.addedByAi,
        addedForRest: item.addedForRest,
        notes: item.notes,
        title: item.title,
        elevationGainMeters: item.elevationGainMeters,
        inclinePenaltyMinutes: item.inclinePenaltyMinutes,
      });
    }
  }
  return stops;
}

function toVariant(variant: GenerateApiVariant): ItineraryVariant {
  const { label, travelMode, title, days, adjustments, unplaced, metrics } = variant;
  const untimed = isUntimed(days);
  return {
    label,
    travelMode,
    title,
    stops: generateDaysToStops(days),
    travelByDay: untimed ? {} : toTravelByDay(days),
    adjustments,
    unplaced: unplaced ?? [],
    metrics: untimed
      ? {
          ...metrics,
          totalTravelMinutes: null,
          // 자동차 교통비는 이동 거리로 낸 값이라 함께 0이 된다. 대중교통은 승차 횟수로 내서 맞다.
          totalTransitCost: travelMode === 'CAR' ? null : metrics.totalTransitCost,
        }
      : metrics,
  };
}

function toPreview(data: GenerateApiResponse): ItineraryPreview {
  return {
    region: data.region.toLowerCase(),
    travelDate: data.travelDate,
    duration: apiDurationToNights(data.duration),
    variants: data.variants.map(toVariant),
    suggestions: data.suggestions.map((suggestion) => ({
      type: suggestion.type,
      message: suggestion.message,
      dayIndex: suggestion.dayIndex,
      contentId: suggestion.contentId,
      swapWithContentId: suggestion.swapWithContentId,
    })),
  };
}

export interface GenerateItineraryInput {
  mode?: GenerateMode; // 미지정 시 서버 기본값 STRICT
  startContentId?: string;
  travelModes?: TravelMode[]; // 미지정 시 서버 기본값 ["CAR"]
  // 일차별 하루 시작 시각("HH:mm"). 인덱스가 일차 순서(1일차 = [0])다. 원소가 null이거나
  // 배열이 일차 수보다 짧으면 그 일차는 서버 기본값(09:00)으로 시작한다.
  dayStartTimes?: (string | null)[];
}

function toGenerateBody(input: GenerateItineraryInput) {
  const body: {
    mode?: GenerateMode;
    startContentId?: string;
    travelModes?: TravelMode[];
    dayStartTimes?: (string | null)[];
  } = {};
  if (input.mode) body.mode = input.mode;
  if (input.startContentId) body.startContentId = input.startContentId;
  if (input.travelModes && input.travelModes.length > 0) body.travelModes = input.travelModes;
  if (input.dayStartTimes && input.dayStartTimes.length > 0) {
    body.dayStartTimes = input.dayStartTimes;
  }
  return body;
}

// AI 일정 생성은 로그인한 사용자만 호출 가능하다(백엔드가 비로그인 요청을 401로 거부함).
// 게스트는 services/generateItinerary.ts의 프론트 규칙 기반 생성기를 대신 사용한다.
// 백엔드가 장소마다 TourAPI 상세 정보를 순차 호출해 생성이 1~2분 걸릴 수 있으므로,
// apiClient의 기본 10초 타임아웃과 별도로 이 호출만 넉넉하게 잡는다.
const GENERATE_TIMEOUT_MS = 120_000;

// 백엔드는 이 요청의 region/travelDate/duration/구성 콘텐츠를 body로 받지 않고, 서버에 저장된
// 바구니(Basket)를 그대로 읽는다 — 그래서 호출 전에 반드시 syncBasketToServer로 바구니를
// 먼저 최신화해둬야 한다(호출부인 ItineraryResultScreen 참고).
export async function generateItineraryPreview(
  input: GenerateItineraryInput = {},
): Promise<ItineraryPreview> {
  await aiConsent.require();
  const { data } = await apiClient.post<GenerateApiResponse>(
    '/itineraries/generate',
    toGenerateBody(input),
    { timeout: GENERATE_TIMEOUT_MS },
  );
  return toPreview(data);
}
