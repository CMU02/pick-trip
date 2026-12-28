import { describe, expect, it } from "vitest";

import { formatEventPeriod } from "./eventPeriod";

describe("formatEventPeriod", () => {
  it.each([
    ["2027-04-03", "2027-04-05", "2027년 4월 3일 ~ 4월 5일"],
    ["2026-12-30", "2027-01-02", "2026년 12월 30일 ~ 2027년 1월 2일"],
    ["2027-04-03", "2027-04-03", "2027년 4월 3일"],
  ])("%s부터 %s까지면 %s", (start, end, text) => {
    expect(formatEventPeriod({ start, end })).toBe(text);
  });

  it("읽을 수 없거나 앞뒤가 바뀐 기간은 적지 않는다", () => {
    expect(
      formatEventPeriod({ start: "20270403", end: "20270405" }),
    ).toBeNull();
    expect(
      formatEventPeriod({ start: "2027-04-05", end: "2027-04-03" }),
    ).toBeNull();
  });
});
