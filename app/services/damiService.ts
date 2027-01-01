import { parseDamiSurface } from '../components/dami/a2ui/parseSurface';
import { DAMI_CATALOG_ID } from '../constants/damiCatalog';
import type { CompanionType, StylePreference } from '../types/companion';
import type {
  DamiAction,
  DamiCondition,
  DamiHistoryTurn,
  DamiMapView,
  DamiMissing,
  DamiMood,
  DamiReply,
  DamiStepName,
  DamiTripPayload,
} from '../types/dami';
import type { TravelMode } from '../types/itinerary';
import type { Priority } from '../types/priority';
import type { TripDate } from '../types/trip';
import { fillJosa } from '../utils/josa';
import { toDateString } from '../utils/tripDate';
import { aiConsent } from './aiConsent';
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
const MAX_COMPANION_NOTE = 20;

const CONDITIONS: DamiCondition[] = [
  'MAP_AREA',
  'REGION',
  'TRIP_DATE',
  'COMPANION',
  'TRAVEL_MODES',
  'STYLES',
];

const STEPS: DamiStepName[] = ['REGION', 'PLACES', 'DATE', 'CLOSED', 'PLAN'];

// 쉬는 곳을 그대로 두기로 한 답의 첫 문장. 서버가 다음 턴부터 이 말을 보고 다시 묻지 않는다.
const KEEP_CLOSED_TEXT = '쉬는 곳은 그대로 둘게요.';

// 서버는 지난 답에서 이 첫 문장과, 답 끝에 붙인 휴무 안내를 찾는다. 자를 때 찾을 쪽을 남긴다.
const clipDamiText = (text: string) =>
  text.startsWith(KEEP_CLOSED_TEXT) ? text.slice(0, MAX_TURN_TEXT) : text.slice(-MAX_TURN_TEXT);

// 잘린 자리가 이모지 같은 두 칸짜리 글자의 가운데면 그 글자까지 뺀다.
function clipCompanionNote(note: unknown): string | null {
  if (typeof note !== 'string') return null;
  const clipped = note
    .trim()
    .slice(0, MAX_COMPANION_NOTE)
    .replace(/[\uD800-\uDBFF]$/, '');
  return clipped || null;
}

// 배열이 아니면 필드를 보내지 않는 예전 서버로 본다. 모르는 값은 버린다.
function toConditions(value: unknown): DamiCondition[] | null {
  return Array.isArray(value) ? CONDITIONS.filter((c) => value.includes(c)) : null;
}

const toStep = (value: unknown): DamiStepName | null =>
  STEPS.find((step) => step === value) ?? null;

interface DamiReplyResponse {
  text: string;
  mood: DamiMood;
  places: { content: ContentSummaryResponse; reason: string }[];
  actions: DamiAction[];
  suggestions: string[];
  missing: DamiMissing[];
  readyToPlan: boolean;
  // 아래 넷은 구 서버가 보내지 않는다. a2ui는 A2UI v1.0 메시지 배열이다.
  a2ui?: unknown;
  conditions?: unknown;
  companionNote?: unknown;
  step?: unknown;
}

export interface DamiSendInput {
  message: string;
  history: DamiHistoryTurn[];
  trip: DamiTripPayload;
  today: string; // 'YYYY-MM-DD'
  // 지도에서 물었을 때만 있다.
  mapView?: DamiMapView | null;
}

// 앱이 그릴 수 있는 A2UI 카탈로그를 알린다. 없으면 서버는 부품을 만들지 않는다.
type DamiSendBody = DamiSendInput & { supportedCatalogIds: string[] };

export async function sendDamiMessage(input: DamiSendInput): Promise<DamiReply> {
  await aiConsent.require();
  const { mapView, ...rest } = input;
  const body: DamiSendBody = {
    ...rest,
    ...(mapView ? { mapView } : null),
    supportedCatalogIds: [DAMI_CATALOG_ID],
    message: input.message.slice(0, MAX_MESSAGE),
    history: input.history.slice(-MAX_HISTORY).map((turn) => ({
      user: turn.user.slice(0, MAX_TURN_TEXT),
      dami: turn.dami === null ? null : clipDamiText(turn.dami),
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
  // a2ui 원본은 답에 싣지 않는다. 해석에 실패하면 surface 없음으로 고정 화면을 그린다.
  const { a2ui, conditions, companionNote, step, ...reply } = data;
  return {
    ...reply,
    text: fillJosa(reply.text),
    places: reply.places.map((p) => ({ ...p, content: toContent(p.content) })),
    conditions: toConditions(conditions),
    step: toStep(step),
    companionNote: clipCompanionNote(companionNote),
    surface: parseDamiSurface(a2ui),
  };
}

export interface DamiTripState {
  selectedRegions: string[];
  tripDate: TripDate | null;
  companion: CompanionType | null;
  companionNote?: string | null;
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
    companionNote: state.companion ? null : clipCompanionNote(state.companionNote),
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
