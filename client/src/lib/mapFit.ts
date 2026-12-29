import type { ItineraryMapDay, LatLng } from "@/types/map";

// 이어지는 지도와 공유 화면의 지도가 함께 쓰는, 길이 늦게 왔을 때 다시 맞추는 규칙.

export interface MapView {
  center: kakao.maps.LatLng;
  level: number;
}

export interface MapSize {
  width: number;
  height: number;
}

// 맞출 때 비워 두는 가장자리(px).
export interface MapInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const viewOf = (map: kakao.maps.Map): MapView => ({
  center: map.getCenter(),
  level: map.getLevel(),
});

export const sizeOf = (box: HTMLElement): MapSize => ({
  width: box.clientWidth,
  height: box.clientHeight,
});

export const isSameSize = (a: MapSize | null, b: MapSize): boolean =>
  a?.width === b.width && a.height === b.height;

/** 길찾기 결과를 지도 좌표로 바꾼다. 길찾기는 [경도, 위도] 순서로 준다. */
export const roadPath = (route: ItineraryMapDay["route"]): LatLng[] =>
  route?.path.map(([lng, lat]) => ({ lat, lng })) ?? [];

export function isSamePath(a: LatLng[], b: LatLng[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every(({ lat, lng }, i) => lat === b[i].lat && lng === b[i].lng);
}

export function isSameView(a: MapView, b: MapView): boolean {
  return (
    a.level === b.level &&
    a.center.getLat() === b.center.getLat() &&
    a.center.getLng() === b.center.getLng()
  );
}

/**
 * 기억한 구도와 달라진 것이 사용자가 끌거나 확대한 것인지. 창 크기가 바뀌면 SDK가 스스로
 * 다시 재며 중심을 밀므로, 상자 크기가 달라졌으면 확대만 사용자가 한 것으로 친다.
 */
export function isMovedByUser(
  before: MapView,
  now: MapView,
  isResized: boolean,
): boolean {
  return isResized ? before.level !== now.level : !isSameView(before, now);
}

/** 길이 가장자리를 뺀 자리 안에 다 보이는지. 잴 수 없으면 지도를 움직이지 않게 true다. */
export function isPathInside(
  { maps, map }: { maps: typeof kakao.maps; map: kakao.maps.Map },
  path: LatLng[],
  { width, height }: MapSize,
  { top, right, bottom, left }: MapInsets,
): boolean {
  try {
    const projection = map.getProjection();
    return path.every(({ lat, lng }) => {
      const { x, y } = projection.containerPointFromCoords(
        new maps.LatLng(lat, lng),
      );
      return (
        x >= left && x <= width - right && y >= top && y <= height - bottom
      );
    });
  } catch {
    return true;
  }
}
