import type { CompanionType, StylePreference } from './companion';
import type { Content } from './content';
import type { DamiSurface } from './damiSurface';
import type { TravelMode } from './itinerary';
import type { Priority } from './priority';

export type DamiMood = 'neutral' | 'happy' | 'thinking' | 'surprised' | 'sad' | 'cheer';
export type DamiMissing = 'REGION' | 'TRIP_DATE' | 'PLACES';
// 서버가 정한 대화 단계. 이 값으로 보여 줄 버튼을 고른다.
export type DamiStepName = 'REGION' | 'PLACES' | 'DATE' | 'CLOSED' | 'PLAN';
export type DamiActionType =
  | 'SET_REGION'
  | 'SET_TRIP_DATE'
  | 'SET_COMPANION'
  | 'SET_STYLES'
  | 'SET_TRAVEL_MODES'
  | 'SET_DEPART_TIME'
  | 'ADD_PLACES'
  | 'REMOVE_PLACE'
  | 'SET_PRIORITY'
  | 'SET_STAY_MINUTES';

// 서버 JSON 그대로다. 타입별로 쓰는 필드만 채워지고 나머지는 null이다.
export interface DamiAction {
  type: DamiActionType;
  region: string | null;
  startDate: string | null;
  nights: number | null;
  companion: string | null;
  styles: string[] | null;
  travelModes: TravelMode[] | null;
  contentIds: string[] | null;
  priority: string | null;
  stayMinutes: number | null;
  departTime: string | null;
  // 바꾼 이유 한 줄. 예전 서버와 앱이 만드는 action에는 없다.
  reason?: string | null;
}

// 이번 답을 고를 때 쓴 조건. 화면에는 이 순서로 보여 준다.
export type DamiCondition =
  | 'MAP_AREA'
  | 'REGION'
  | 'TRIP_DATE'
  | 'COMPANION'
  | 'TRAVEL_MODES'
  | 'STYLES';

// 지금 지도에 보이는 범위
export interface DamiMapView {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface DamiTripPayload {
  region: string | null;
  tripDate: { startDate: string; nights: number } | null;
  companion: string | null;
  // 고를 말에 없는 동행("친구들과"). companion이 있으면 null로 보낸다.
  companionNote: string | null;
  styles: string[];
  travelModes: TravelMode[];
  departTime: string | null;
  basket: { contentId: string; title: string; priority: string; stayMinutes: number | null }[];
}

export interface DamiHistoryTurn {
  user: string;
  dami: string | null;
  places: { contentId: string; title: string; region: string }[];
}

export interface DamiReply {
  text: string;
  mood: DamiMood;
  places: { content: Content; reason: string }[];
  actions: DamiAction[];
  suggestions: string[];
  missing: DamiMissing[];
  readyToPlan: boolean;
  // null은 이 필드를 보내지 않는 예전 서버다. []는 보여 줄 조건이 없다는 뜻이다.
  conditions: DamiCondition[] | null;
  // null은 단계를 보내지 않는 예전 서버이거나 모르는 단계다.
  step: DamiStepName | null;
  companionNote: string | null;
  // 담이가 고른 A2UI 부품. 없거나 해석에 실패하면 null이고, 그때는 고정 화면을 그린다.
  surface: DamiSurface | null;
}

export type DamiStep =
  | { kind: 'region'; regionId: string }
  | { kind: 'tripDate'; startDate: Date; nights: number }
  | { kind: 'companion'; companion: CompanionType | null }
  | { kind: 'styles'; styles: StylePreference[] }
  | { kind: 'travelModes'; modes: TravelMode[] }
  | { kind: 'addPlaces'; contentIds: string[] }
  | { kind: 'removePlaces'; contentIds: string[] }
  | { kind: 'departTime'; time: string }
  | { kind: 'priority'; contentIds: string[]; priority: Priority }
  | { kind: 'stayMinutes'; contentIds: string[]; minutes: number };
