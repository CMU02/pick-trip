import type { Content } from "@/types/content";
import type { LatLng } from "@/types/map";

export interface ScenePin extends LatLng {
  content: Content;
  // null이면 번호 없는 작은 핀이다.
  number: number | null;
  isInBasket: boolean;
  reason?: string;
  // 같은 장소가 두 번 나올 때의 구분. 없으면 content.id다.
  key?: string;
  // 낭독 문구("일정 3번째"). 없으면 담았는지를 읽는다.
  status?: string;
  // 간단 정보에 담기와 빼기를 두지 않는다.
  isViewOnly?: true;
  // 번호가 없어도 이름표를 보인다. 자리가 겹치면 숨긴다.
  hasName?: true;
  // 지금 상세를 보고 있는 곳. 크고 채운 핀이고 간단 정보에 상세 링크를 두지 않는다.
  isCurrent?: true;
  // 여행지로 보기 어려운 매장. 흐리게 그린다.
  isFaint?: true;
}

// mapStageStore의 selectedId와 hotId도 이 값이다.
export const pinKey = ({ key, content }: ScenePin): string => key ?? content.id;

// 길 한 갈래. isRoad가 false면 직선 점선이다.
export interface SceneLine {
  path: LatLng[];
  isRoad: boolean;
}

// 화면이 이어지는 지도에 그려 달라고 놓는 것.
export interface MapScene {
  owner:
    | "chat"
    | "history"
    | "basket"
    | "itinerary"
    | "saved"
    | "trip"
    | "explore"
    | "place";
  pins: ScenePin[];
  // key가 달라질 때만 지도를 새로 맞춘다. null이면 보던 곳을 지킨다.
  // path는 도로를 따라가는 길이다. 핀보다 늦게 오므로, 같은 key여도 새로 온 길이 잘리고
  // 사용자가 지도를 옮기지 않았으면 다시 맞춘다.
  fit: { key: string; points: LatLng[]; path?: LatLng[] } | null;
  lines?: SceneLine[];
}
