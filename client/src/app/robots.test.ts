import { describe, expect, it } from "vitest";

import robots from "./robots";

function disallowedPaths(): string[] {
  const { disallow } = robots().rules as { disallow: string[] };
  return disallow;
}

describe("robots", () => {
  it("화면이 없는 서버 경계만 막는다", () => {
    expect(disallowedPaths()).toEqual(["/auth", "/api"]);
  });

  it("사이트맵 절대 URL을 알린다", () => {
    expect(robots().sitemap).toBe("https://www.pick-trip.app/sitemap.xml");
  });
});
