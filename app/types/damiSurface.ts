import type { CompanionType } from './companion';
import type { Content } from './content';
import type { TravelMode } from './itinerary';

// 담이 A2UI surface를 앱이 검증해 바꾼 모양이다. 서버 원본(A2UI v1.0 메시지)은 여기 오기 전에 버린다.

export type DamiPartKind =
  | 'PlaceCard'
  | 'DatePicker'
  | 'CompanionPicker'
  | 'PlaceCompare'
  | 'PlanPreview'
  | 'AskDami'
  | 'PrimaryButton';

export type DamiPart =
  | { kind: 'PlaceCard'; id: string; placeIds: string[] }
  | { kind: 'DatePicker'; id: string }
  | { kind: 'CompanionPicker'; id: string; options: CompanionType[] }
  | {
      kind: 'PlaceCompare';
      id: string;
      placeIds: [string, string];
      recommendId: string | null;
      reason: string | null;
    }
  | { kind: 'PlanPreview'; id: string }
  | { kind: 'AskDami'; id: string; question: string; userMessage: string }
  | { kind: 'PrimaryButton'; id: string };

export interface DamiSurfaceTrip {
  startDate: string | null; // 'YYYY-MM-DD'
  nights: number | null;
  companion: CompanionType | null;
  travelModes: TravelMode[];
}

export interface DamiSurface {
  surfaceId: string;
  // root Stack 바로 아래 자식 순서
  parts: DamiPart[];
  places: Record<string, { content: Content; reason: string }>;
  // contentId → 비교 줄(최대 3)
  compareFacts: Record<string, string[]>;
  // dataModel.trip을 앱 값으로 바꾼 초기값
  trip: DamiSurfaceTrip;
}

// 부품이 그리는 여행 값. 활성이면 앱 상태, 비활성이면 동결 스냅숏에서 온다.
export interface DamiSurfaceValues {
  tripDate: { startDate: string; nights: number } | null; // startDate 'YYYY-MM-DD'
  companion: CompanionType | null;
  travelModes: TravelMode[];
  basket: {
    contentId: string;
    title: string;
    thumbnailUrl: string | null;
    desiredStayMinutes: number | null;
  }[];
}
