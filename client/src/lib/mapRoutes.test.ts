import { describe, expect, it } from "vitest";

import { isPageScrolled, mapRouteOf } from "./mapRoutes";

describe("mapRouteOf", () => {
  it("이어지는 지도를 쓰는 주소를 알아본다", () => {
    expect(mapRouteOf("/chat")).toBe("chat");
    expect(mapRouteOf("/chat/history")).toBe("history");
    expect(mapRouteOf("/basket")).toBe("basket");
    expect(mapRouteOf("/itinerary")).toBe("itinerary");
  });

  it.each([
    "/",
    "/chat/x",
    "/chat/history/x",
    "/chats",
    "/dashboard",
    "/basket/x",
    "/itinerary/x",
    "/itineraries",
  ])("%s는 지도를 쓰지 않는다", (pathname) => {
    expect(mapRouteOf(pathname)).toBeNull();
  });
});

describe("isPageScrolled", () => {
  it("바구니와 일정은 문서 전체가 스크롤된다", () => {
    expect(isPageScrolled("basket")).toBe(true);
    expect(isPageScrolled("itinerary")).toBe(true);
    expect(isPageScrolled("chat")).toBe(false);
    expect(isPageScrolled("history")).toBe(false);
  });
});
