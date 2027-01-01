import type { BasketItem, BasketPriority } from "@/types/basket";
import type { Content } from "@/types/content";
import type { TravelMode } from "@/types/itinerary";
import type { Region } from "@/types/region";
import type { CompanionCondition } from "@/types/travel-condition";

// 서버가 보내는 표정. sad는 웹에 그림이 없어 화면에서 thinking으로 바꿔 그린다.
export type DamiReplyMood =
  | "neutral"
  | "happy"
  | "thinking"
  | "surprised"
  | "sad"
  | "cheer";

// 담이가 장소를 고를 때 쓴 조건.
export type DamiCondition =
  | "MAP_AREA"
  | "REGION"
  | "TRIP_DATE"
  | "COMPANION"
  | "TRAVEL_MODES"
  | "STYLES";

// 지도에 보이는 범위.
export interface DamiMapView {
  south: number;
  west: number;
  north: number;
  east: number;
}

export type DamiMissing = "REGION" | "TRIP_DATE" | "PLACES";

// 웹은 동행과 스타일을 CompanionCondition 하나로 다루지만 담이는 둘을 나눠 다룬다.
export type DamiCompanion = Extract<
  CompanionCondition,
  "WITH_KIDS" | "WITH_PARENTS" | "WHOLE_FAMILY"
>;
export type DamiStyle = Exclude<CompanionCondition, DamiCompanion>;

export type DamiActionType =
  | "SET_REGION"
  | "SET_TRIP_DATE"
  | "SET_COMPANION"
  | "SET_STYLES"
  | "SET_TRAVEL_MODES"
  | "SET_DEPART_TIME"
  | "ADD_PLACES"
  | "REMOVE_PLACE"
  | "SET_PRIORITY"
  | "SET_STAY_MINUTES";

// 서버 JSON 그대로다. 타입별로 쓰는 필드만 채워지고 나머지는 null이다.
export interface DamiAction {
  type: DamiActionType;
  region: string | null;
  startDate: string | null;
  nights: number | null;
  companion: string | null;
  styles: string[] | null;
  travelModes: string[] | null;
  contentIds: string[] | null;
  priority: string | null;
  stayMinutes: number | null;
  departTime: string | null;
  // 서버가 적어 준 바꾼 이유.
  reason?: string | null;
}

// 담이가 알려 준 장소. 지도에 핀을 찍을 좌표를 함께 들고 있다.
export interface DamiContent extends Content {
  latitude: number;
  longitude: number;
}

export interface DamiPlace {
  content: DamiContent;
  reason: string;
}

// ── 담이가 고른 화면 부품(A2UI). 서버 원본은 parseDamiSurface에서 버린다. ──

export type DamiPart =
  | { kind: "PlaceCard"; id: string; placeIds: string[] }
  | { kind: "DatePicker"; id: string }
  | { kind: "CompanionPicker"; id: string; options: DamiCompanion[] }
  | {
      kind: "PlaceCompare";
      id: string;
      placeIds: [string, string];
      recommendId: string | null;
      reason: string | null;
    }
  | { kind: "PlanPreview"; id: string }
  | { kind: "AskDami"; id: string; question: string; userMessage: string }
  | { kind: "PrimaryButton"; id: string };

export type DamiPartKind = DamiPart["kind"];
export type DamiPartOf<K extends DamiPartKind> = Extract<DamiPart, { kind: K }>;

export interface DamiSurface {
  surfaceId: string;
  parts: DamiPart[];
  places: Record<string, DamiPlace>;
  // contentId → 비교 줄(최대 3)
  compareFacts: Record<string, string[]>;
}

export interface DamiReply {
  text: string;
  mood: DamiReplyMood;
  places: DamiPlace[];
  actions: DamiAction[];
  suggestions: string[];
  missing: DamiMissing[];
  readyToPlan: boolean;
  // null은 이 필드를 보내지 않는 예전 서버다. []는 보여 줄 조건이 없다는 뜻이다.
  conditions: DamiCondition[] | null;
  // 고를 말에 없는 동행("친구들과").
  companionNote: string | null;
  // 부품이 없거나 해석에 실패하면 null이고, 그때는 고정 화면을 그린다.
  surface: DamiSurface | null;
}

// ── 여행 조건과 변경 ──

export interface TripDate {
  startDate: string; // 'YYYY-MM-DD'
  nights: number; // 0 = 당일치기
}

export interface DamiTrip {
  region: Region | null;
  tripDate: TripDate | null;
  companion: DamiCompanion | null;
  // 고를 말에 없는 동행. companion과 함께 있지 않는다.
  companionNote: string | null;
  styles: DamiStyle[];
  travelModes: TravelMode[];
  departTime: string | null; // 'HH:mm', 첫째 날 출발
}

// 담이가 바꿀 수 있는 것 전부. 한 답의 변경 앞뒤를 비교하고 되돌리는 단위다.
export interface DamiSnapshot {
  trip: DamiTrip;
  basket: BasketItem[];
}

export type DamiStep =
  | { kind: "region"; region: Region }
  | { kind: "clearRegion" }
  | { kind: "tripDate"; tripDate: TripDate }
  | { kind: "clearTripDate" }
  | { kind: "companion"; companion: DamiCompanion | null }
  | { kind: "companionNote"; note: string | null }
  | { kind: "styles"; styles: DamiStyle[] }
  | { kind: "travelModes"; modes: TravelMode[] }
  | { kind: "departTime"; time: string }
  | { kind: "addPlaces"; contentIds: string[] }
  | { kind: "removePlaces"; contentIds: string[] }
  | { kind: "priority"; contentIds: string[]; priority: BasketPriority }
  | { kind: "stayMinutes"; contentIds: string[]; minutes: number };

export interface DamiChangeRow {
  label: string;
  before: string;
  after: string;
  reason?: string;
}

// undo: available 되돌릴 수 있음, undone 되돌림, changed 그 뒤로 상태가 바뀌어 거절,
// expired 되돌릴 때가 지남(카드에 아무 말도 나오지 않는다).
export interface DamiChange {
  rows: DamiChangeRow[];
  before: DamiSnapshot;
  after: DamiSnapshot;
  // 바구니가 보는 여행의 앞뒤. 이 값을 남기지 않던 때의 기록에는 없다.
  basketTripBefore?: DamiTrip;
  basketTripAfter?: DamiTrip;
  undo: "available" | "undone" | "changed" | "expired";
}

// ── 대화 ──

export type DamiLocalAction =
  | { kind: "explore" }
  | { kind: "retry"; text: string }
  | { kind: "login"; next: string };

// frozen: 다음 말을 보낸 순간의 여행 상태. 지난 답의 부품은 이 값으로 그린다.
export type DamiMessage =
  | {
      id: string;
      role: "user";
      text: string;
      // 지도 범위를 함께 보냈을 때만 있다. 다시 보낼 때도 처음 보낸 범위를 쓴다.
      sentFrom?: { mapView: DamiMapView; region: Region | null };
    }
  | {
      id: string;
      role: "dami";
      reply: DamiReply;
      changes: DamiChange[];
      frozen: DamiSnapshot | null;
      // 답을 적용한 뒤의 여행 지역.
      tripRegion?: Region | null;
      // 지역을 바꾸지 않기로 한 답.
      declined?: true;
      // 이 답을 신고했다.
      reported?: true;
    }
  | {
      id: string;
      role: "local";
      text: string;
      mood: DamiReplyMood;
      actions: DamiLocalAction[];
    };

export type DamiReplyMessage = Extract<DamiMessage, { role: "dami" }>;
export type DamiLocalMessage = Extract<DamiMessage, { role: "local" }>;

export interface DamiHistoryTurn {
  user: string;
  dami: string | null;
  places: { contentId: string; title: string; region: string }[];
}
