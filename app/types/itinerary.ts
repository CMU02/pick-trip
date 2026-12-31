export interface ItineraryStop {
  contentId: string;
  day: number;
  // "HH:mm". 자정을 넘긴 시각이나 모르는 시각은 ''다.
  startTime: string;
  endTime: string;
  // 머무는 시간(분). 앱이 시각을 계산한 스톱에만 있다 — 시각이 비어도 순서를 바꿀 때 쓴다.
  stayMinutes?: number;
  // 앱에서 순서를 고쳐 시각을 다시 매겼고, 아직 이동 시간을 넣지 않은 스톱이면 true.
  // 보여 주거나 저장할 때 withTravelTimes가 이동 시간을 넣는다.
  excludesTravel?: boolean;
  reason: string;
  // AUGMENT 모드에서 AI가 바구니 밖 장소를 추가 제안한 경우 true. 저장된 일정(SavedResponse)
  // 응답엔 없는 필드라 daysToStops에서는 항상 false로 채운다.
  addedByAi: boolean;
  // 도보 부담으로 서버가 자동 삽입한 휴식 스톱인 경우 true. addedByAi와 동시에 true인 경우는 없다.
  addedForRest: boolean;
  // 장소별 안내(휴무·개장 전 대기 등). 생성(미리보기) 응답에만 있고 구버전 응답·저장된 일정엔 없다.
  notes?: string[];
  // 아래는 서버가 준 값이다. 앱 화면에는 쓰지 않지만, 저장 요청은 일정 전체를 바꾸므로 되돌려 보낸다.
  title?: string | null;
  // 웹에서 고정한 장소인지.
  pinned?: boolean;
  // 앞 장소에서 오는 길의 상승 고도(m)와 오르막으로 늘어난 시간(분).
  elevationGainMeters?: number;
  inclinePenaltyMinutes?: number;
}

// 서버가 계산한 하루 이동 합계. 모르면 null이다.
export interface DayTravel {
  totalTravelMinutes: number | null;
  totalTravelKm: number | null;
}

// 고치기 전, 서버가 준 일정(만든 안이나 저장된 일정)과 그 하루 이동 합계.
export interface ServerSchedule {
  stops: ItineraryStop[];
  travelByDay: Record<number, DayTravel>;
}

export interface Itinerary {
  totalDays: number;
  stops: ItineraryStop[];
}

// AI 일정 생성(POST /itineraries/generate)이 만들 수 있는 이동수단. 서버 enum과 이름을 맞춘다.
export type TravelMode = 'CAR' | 'TRANSIT';

// STRICT: 바구니에 담은 장소만으로 구성. AUGMENT: AI가 같은 지역의 다른 콘텐츠를 추가 제안할 수 있음.
export type GenerateMode = 'STRICT' | 'AUGMENT';

// 일정안(variant) 하나의 비교 지표. 산출 못 한 지표는 값이 null이고, unavailableReasons에
// 같은 키로 사유 코드가 담긴다(예: { totalTransitCost: "UNKNOWN_TRAVEL_DISTANCE" }).
export interface VariantMetrics {
  totalTravelMinutes: number | null;
  totalWalkingMinutes: number | null;
  totalTransitCost: number | null;
  placeCount: number | null;
  unavailableReasons: Record<string, string>;
}

// 고른 장소 중 일정에 끝내 넣지 못한 것. reasonCode("CLOSED" | "OUT_OF_HOURS" | "CONFLICT" | "NO_TIME")는
// 값이 늘 수 있어 분기하지 않고 message를 그대로 보여준다.
export interface UnplacedPlace {
  contentId: string;
  title: string;
  reasonCode: string;
  message: string;
}

// 이동수단 하나로 만든 일정안 전체.
export interface ItineraryVariant {
  // 서버가 주는 한국어 표시 이름(예: "자동차 힐링 루트"). 그대로 쓴다.
  label: string;
  travelMode: TravelMode;
  title: string;
  stops: ItineraryStop[];
  travelByDay: Record<number, DayTravel>;
  adjustments: string[];
  unplaced: UnplacedPlace[];
  metrics: VariantMetrics;
}

// 혼잡 기반 순서변경 제안. 서버는 순서를 직접 바꾸지 않고 제안만 준다 — 반영은 항상
// 클라이언트 책임(수락하면 로컬 stops 순서만 바꾼다, 서버 PATCH는 호출하지 않는다).
export interface ItinerarySuggestion {
  type: 'CONGESTION_REORDER';
  message: string;
  dayIndex: number;
  contentId: string;
  // 대신 갈만한 곳이 마땅치 않으면 null — 이 경우 문구만 보여주고 액션 버튼은 숨긴다.
  swapWithContentId: string | null;
}
