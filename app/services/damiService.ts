import type { CompanionType, StylePreference } from '../types/companion';
import type {
  DamiAction,
  DamiHistoryTurn,
  DamiMissing,
  DamiMood,
  DamiReply,
  DamiTripPayload,
} from '../types/dami';
import type { TravelMode } from '../types/itinerary';
import type { Priority } from '../types/priority';
import type { TripDate } from '../types/trip';
import { toDateString } from '../utils/tripDate';
import { apiClient } from './apiClient';
import { COMPANION_TO_API, PRIORITY_TO_API, STYLE_TO_API } from './basketService';
import { type ContentSummaryResponse, toContent } from './contentService';
import { getDeviceId } from './deviceId';

// 서버 DTO 상한. 긴 대화가 400으로 끊기지 않게 보내기 전에 자른다.
const MAX_HISTORY = 20;
const MAX_MESSAGE = 500;
const MAX_TURN_TEXT = 1000;
const MAX_TITLE = 100;
const MAX_CONTENT_ID = 40;
const MAX_REGION = 20;
const MAX_HISTORY_PLACES = 12;

interface DamiReplyResponse {
  text: string;
  mood: DamiMood;
  places: { content: ContentSummaryResponse; reason: string }[];
  actions: DamiAction[];
  suggestions: string[];
  missing: DamiMissing[];
  readyToPlan: boolean;
}

export interface DamiSendInput {
  message: string;
  history: DamiHistoryTurn[];
  trip: DamiTripPayload;
  today: string; // 'YYYY-MM-DD'
}

export async function sendDamiMessage(input: DamiSendInput): Promise<DamiReply> {
  const body: DamiSendInput = {
    ...input,
    message: input.message.slice(0, MAX_MESSAGE),
    history: input.history.slice(-MAX_HISTORY).map((turn) => ({
      user: turn.user.slice(0, MAX_TURN_TEXT),
      dami: turn.dami?.slice(0, MAX_TURN_TEXT) ?? null,
      places: turn.places.slice(0, MAX_HISTORY_PLACES).map((place) => ({
        contentId: place.contentId.slice(0, MAX_CONTENT_ID),
        title: place.title.slice(0, MAX_TITLE),
        region: place.region.slice(0, MAX_REGION),
      })),
    })),
  };
  const { data } = await apiClient.post<DamiReplyResponse>('/dami/messages', body, {
    // 서버 최악(한 턴 45초 + 마지막 모델 요청 20초)보다 길게 기다려 서버의 504를 받는다.
    timeout: 70000,
    headers: { 'X-Device-Id': await getDeviceId() },
  });
  return { ...data, places: data.places.map((p) => ({ ...p, content: toContent(p.content) })) };
}

export interface DamiTripState {
  selectedRegions: string[];
  tripDate: TripDate | null;
  companion: CompanionType | null;
  stylePrefs: StylePreference[];
  travelModes: TravelMode[];
  dayStartTimesByDay: Record<number, string>;
  basketItems: {
    contentId: string;
    title: string;
    priority: Priority;
    desiredStayMinutes: number | null;
  }[];
}

export function buildDamiTrip(state: DamiTripState): DamiTripPayload {
  return {
    region: state.selectedRegions[0]?.toUpperCase() ?? null,
    tripDate: state.tripDate
      ? { startDate: toDateString(state.tripDate.startDate), nights: state.tripDate.nights }
      : null,
    companion: state.companion ? COMPANION_TO_API[state.companion] : null,
    styles: state.stylePrefs.map((s) => STYLE_TO_API[s]),
    travelModes: state.travelModes,
    departTime: state.dayStartTimesByDay[1] ?? null,
    basket: state.basketItems.slice(0, 30).map((item) => ({
      contentId: item.contentId.slice(0, MAX_CONTENT_ID),
      title: item.title.slice(0, MAX_TITLE),
      priority: PRIORITY_TO_API[item.priority],
      stayMinutes: item.desiredStayMinutes,
    })),
  };
}
