export type MapRoute = "chat" | "history";

/** 이어지는 지도를 쓰는 주소면 그 이름, 아니면 null. */
export function mapRouteOf(pathname: string): MapRoute | null {
  if (pathname === "/chat") return "chat";
  if (pathname === "/chat/history") return "history";
  return null;
}
