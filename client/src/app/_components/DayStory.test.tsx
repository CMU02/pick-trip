import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DayStory } from "./DayStory";

describe("DayStory", () => {
  it("세 곳의 시각과 이름이 순서대로 목록에 읽힌다", () => {
    render(<DayStory />);

    const items = within(screen.getByRole("list")).getAllByRole("listitem");

    expect(items.map((item) => item.textContent)).toEqual([
      "09:00가탄마을",
      "10:50악양면 [슬로시티]",
      "13:00고하버거 하동본점, 점심",
    ]);
  });

  it("지도 데이터 출처인 OpenStreetMap 링크가 있다", () => {
    render(<DayStory />);

    expect(
      screen.getByRole("link", { name: "© OpenStreetMap contributors" }),
    ).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  });

  it("하동 둘러보기 링크가 있다", () => {
    render(<DayStory />);

    expect(
      screen.getByRole("link", { name: "하동에서 골라 보기" }),
    ).toHaveAttribute("href", "/explore?region=HADONG");
  });
});
