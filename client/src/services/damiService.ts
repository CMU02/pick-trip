import { assertAiConsent } from "@/lib/aiConsent";
import {
  DAMI_CATALOG_ID,
  parseDamiPlace,
  parseDamiSurface,
} from "@/lib/dami/parseSurface";
import { tripRegionOf } from "@/lib/dami/snapshot";
import { fillJosa } from "@/lib/dami/surfaceRules";
import { getDeviceId } from "@/lib/deviceId";
import { ApiError } from "@/lib/errors";
import { authHeaders } from "@/lib/http";
import { BASKET_PRIORITY_TO_SERVER, priorityOf } from "@/types/basket";
import type {
  DamiAction,
  DamiActionType,
  DamiCondition,
  DamiHistoryTurn,
  DamiMapView,
  DamiMissing,
  DamiReply,
  DamiReplyMood,
  DamiSnapshot,
} from "@/types/dami";
import { COMPANION_CONDITION_TO_SERVER } from "@/types/travel-condition";

import { apiClient } from "./apiClient";

// 서버 DTO 상한. 긴 대화가 400으로 끊기지 않게 보내기 전에 자른다.
const MAX_HISTORY = 20;
const MAX_MESSAGE = 500;
const MAX_TURN_TEXT = 1000;
const MAX_TITLE = 100;
const MAX_CONTENT_ID = 40;
const MAX_REGION = 20;
const MAX_HISTORY_PLACES = 12;
const MAX_BASKET = 30;
const MAX_STYLES = 5;
const MAX_COMPANION_NOTE = 20;
// 서버 최악(한 턴 45초 + 마지막 모델 요청 20초)보다 길게 기다려 서버의 504를 받는다.
const TIMEOUT_MS = 70000;

const MOODS: DamiReplyMood[] = [
  "neutral",
  "happy",
  "thinking",
  "surprised",
  "sad",
  "cheer",
];
const MISSING: DamiMissing[] = ["REGION", "TRIP_DATE", "PLACES"];
const CONDITIONS: DamiCondition[] = [
  "MAP_AREA",
  "REGION",
  "TRIP_DATE",
  "COMPANION",
  "TRAVEL_MODES",
  "STYLES",
];
const ACTION_TYPES: DamiActionType[] = [
  "SET_REGION",
  "SET_TRIP_DATE",
  "SET_COMPANION",
  "SET_STYLES",
  "SET_TRAVEL_MODES",
  "SET_DEPART_TIME",
  "ADD_PLACES",
  "REMOVE_PLACE",
  "SET_PRIORITY",
  "SET_STAY_MINUTES",
];

export interface DamiSendInput {
  message: string;
  history: DamiHistoryTurn[];
  snapshot: DamiSnapshot;
  today: string; // "YYYY-MM-DD"
  // 지도에서 물었을 때만 있다.
  mapView?: DamiMapView | null;
}

// 잘린 자리가 이모지 같은 두 칸짜리 글자의 가운데면 그 글자까지 뺀다.
function clipCompanionNote(note: unknown): string | null {
  if (typeof note !== "string") return null;
  const clipped = note
    .trim()
    .slice(0, MAX_COMPANION_NOTE)
    .replace(/[\uD800-\uDBFF]$/, "");
  return clipped || null;
}

function toTripPayload(snapshot: DamiSnapshot) {
  const { trip } = snapshot;
  const region = tripRegionOf(snapshot);
  // 다른 지역에서 담은 곳은 이 여행에 들어가지 않는다. 함께 보내면 서버가 두 곳을
  // 채운 것으로 보고 만들 수 없는 일정의 만들기 버튼을 보낸다.
  const basket = snapshot.basket.filter((i) => i.content.region === region);
  const companionNote = trip.companion
    ? null
    : clipCompanionNote(trip.companionNote);
  return {
    region,
    tripDate: trip.tripDate,
    companion: trip.companion
      ? COMPANION_CONDITION_TO_SERVER[trip.companion]
      : null,
    ...(companionNote && { companionNote }),
    styles: trip.styles
      .slice(0, MAX_STYLES)
      .map((style) => COMPANION_CONDITION_TO_SERVER[style]),
    travelModes: trip.travelModes,
    departTime: trip.departTime,
    basket: basket.slice(0, MAX_BASKET).map((item) => ({
      contentId: item.content.id.slice(0, MAX_CONTENT_ID),
      title: item.content.name.slice(0, MAX_TITLE),
      priority: BASKET_PRIORITY_TO_SERVER[priorityOf(item)],
      stayMinutes: item.desiredStayMinutes,
    })),
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const strings = (value: unknown): string[] =>
  toArray(value).filter((item): item is string => typeof item === "string");

const stringOrNull = (value: unknown) =>
  typeof value === "string" ? value : null;
const numberOrNull = (value: unknown) =>
  typeof value === "number" ? value : null;
const stringsOrNull = (value: unknown) =>
  Array.isArray(value) ? strings(value) : null;

function parseAction(value: unknown): DamiAction[] {
  if (!isObject(value)) return [];
  const type = ACTION_TYPES.find((t) => t === value.type);
  if (!type) return [];
  return [
    {
      type,
      region: stringOrNull(value.region),
      startDate: stringOrNull(value.startDate),
      nights: numberOrNull(value.nights),
      companion: stringOrNull(value.companion),
      styles: stringsOrNull(value.styles),
      travelModes: stringsOrNull(value.travelModes),
      contentIds: stringsOrNull(value.contentIds),
      priority: stringOrNull(value.priority),
      stayMinutes: numberOrNull(value.stayMinutes),
      departTime: stringOrNull(value.departTime),
      reason: typeof value.reason === "string" ? value.reason : undefined,
    },
  ];
}

function parseReply(data: unknown): DamiReply {
  if (!isObject(data) || typeof data.text !== "string") {
    throw new ApiError(502, "담이의 답을 읽지 못했어요. 다시 보내 주세요.");
  }
  return {
    text: fillJosa(data.text),
    mood: MOODS.find((mood) => mood === data.mood) ?? "neutral",
    places: toArray(data.places).flatMap(
      (place) => parseDamiPlace(place) ?? [],
    ),
    actions: toArray(data.actions).flatMap(parseAction),
    suggestions: strings(data.suggestions),
    missing: MISSING.filter((m) => toArray(data.missing).includes(m)),
    readyToPlan: data.readyToPlan === true,
    // 배열이 아니면 필드를 보내지 않는 예전 서버로 본다.
    conditions: Array.isArray(data.conditions)
      ? CONDITIONS.filter((c) => toArray(data.conditions).includes(c))
      : null,
    companionNote: clipCompanionNote(data.companionNote),
    // 해석에 실패하면 surface 없음으로 고정 화면을 그린다.
    surface: parseDamiSurface(data.a2ui),
  };
}

export async function sendDamiMessage(
  input: DamiSendInput,
  accessToken?: string,
): Promise<DamiReply> {
  assertAiConsent();
  const body = {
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
    trip: toTripPayload(input.snapshot),
    today: input.today,
    ...(input.mapView && { mapView: input.mapView }),
    // 그릴 수 있는 A2UI 카탈로그를 알린다. 없으면 서버는 부품을 만들지 않는다.
    supportedCatalogIds: [DAMI_CATALOG_ID],
  };
  const { data } = await apiClient.post<unknown>(
    "/api/v1/dami/messages",
    body,
    {
      timeout: TIMEOUT_MS,
      headers: { ...authHeaders(accessToken), "X-Device-Id": getDeviceId() },
    },
  );
  return parseReply(data);
}
