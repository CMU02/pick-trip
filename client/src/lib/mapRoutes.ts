export type MapRoute =
  | "chat"
  | "history"
  | "basket"
  | "itinerary"
  | "saved"
  | "trip"
  | "explore"
  | "place";

/** 이어지는 지도를 쓰는 주소면 그 이름, 아니면 null. */
export function mapRouteOf(pathname: string): MapRoute | null {
  if (pathname === "/chat") return "chat";
  if (pathname === "/chat/history") return "history";
  if (pathname === "/basket") return "basket";
  if (pathname === "/itinerary") return "itinerary";
  if (pathname === "/itineraries") return "saved";
  if (/^\/itineraries\/[^/]+$/.test(pathname)) return "trip";
  if (pathname === "/explore") return "explore";
  if (/^\/contents\/[^/]+$/.test(pathname)) return "place";
  return null;
}

/** 지도 옆의 본문만이 아니라 문서 전체가 스크롤되는 화면인지. */
export function isPageScrolled(route: MapRoute): boolean {
  return route !== "chat" && route !== "history";
}
