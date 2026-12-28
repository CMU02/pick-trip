import { describe, expect, it } from "vitest";

import { isPageScrolled, mapRouteOf } from "./mapRoutes";

describe("mapRouteOf", () => {
  it("이어지는 지도를 쓰는 주소를 알아본다", () => {
    expect(mapRouteOf("/chat")).toBe("chat");
    expect(mapRouteOf("/chat/history")).toBe("history");
    expect(mapRouteOf("/basket")).toBe("basket");
    expect(mapRouteOf("/itinerary")).toBe("itinerary");
    expect(mapRouteOf("/itineraries")).toBe("saved");
    expect(mapRouteOf("/itineraries/abc")).toBe("trip");
    expect(mapRouteOf("/explore")).toBe("explore");
    expect(mapRouteOf("/contents/126508")).toBe("place");
    expect(mapRouteOf("/contents/a%2F1")).toBe("place");
  });

  it.each([
    "/",
    "/chat/x",
    "/chat/history/x",
    "/chats",
    "/dashboard",
    "/basket/x",
    "/itinerary/x",
    "/itineraries/",
    "/itineraries/abc/x",
    "/explore/x",
    "/contents",
    "/contents/",
    "/contents/1/x",
  ])("%s는 지도를 쓰지 않는다", (pathname) => {
    expect(mapRouteOf(pathname)).toBeNull();
  });
});

describe("isPageScrolled", () => {
  it("대화 두 화면이 아니면 문서 전체가 스크롤된다", () => {
    expect(isPageScrolled("basket")).toBe(true);
    expect(isPageScrolled("itinerary")).toBe(true);
    expect(isPageScrolled("saved")).toBe(true);
    expect(isPageScrolled("trip")).toBe(true);
    expect(isPageScrolled("explore")).toBe(true);
    expect(isPageScrolled("place")).toBe(true);
    expect(isPageScrolled("chat")).toBe(false);
    expect(isPageScrolled("history")).toBe(false);
  });
});
