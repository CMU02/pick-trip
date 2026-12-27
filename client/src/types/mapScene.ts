import type { Content } from "@/types/content";
import type { LatLng } from "@/types/map";

export interface ScenePin extends LatLng {
  content: Content;
  // null이면 번호 없는 작은 핀이다.
  number: number | null;
  isInBasket: boolean;
  reason?: string;
}

// 화면이 이어지는 지도에 그려 달라고 놓는 것.
export interface MapScene {
  owner: "chat" | "history";
  pins: ScenePin[];
  // key가 달라질 때만 지도를 새로 맞춘다. null이면 보던 곳을 지킨다.
  fit: { key: string; points: LatLng[] } | null;
}
