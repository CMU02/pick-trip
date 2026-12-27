import { describe, expect, it } from "vitest";

import { mapRouteOf } from "./mapRoutes";

describe("mapRouteOf", () => {
  it("이어지는 지도를 쓰는 주소를 알아본다", () => {
    expect(mapRouteOf("/chat")).toBe("chat");
    expect(mapRouteOf("/chat/history")).toBe("history");
  });

  it.each(["/", "/chat/x", "/chat/history/x", "/chats", "/dashboard"])(
    "%s는 지도를 쓰지 않는다",
    (pathname) => {
      expect(mapRouteOf(pathname)).toBeNull();
    },
  );
});
