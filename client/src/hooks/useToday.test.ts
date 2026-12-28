import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useToday } from "./useToday";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 23, 50) });
});
afterEach(() => vi.useRealTimers());

it.each([
  [
    "가렸다 보일 때",
    () => document.dispatchEvent(new Event("visibilitychange")),
  ],
  ["다른 창에서 돌아올 때", () => window.dispatchEvent(new Event("focus"))],
])("켜 둔 채 자정을 넘기면 %s 오늘로 맞춘다", (_, comeBack) => {
  const { result } = renderHook(useToday);
  expect(result.current).toBe("2026-12-28");

  vi.setSystemTime(new Date(2026, 11, 29, 0, 10));
  act(() => {
    comeBack();
  });

  expect(result.current).toBe("2026-12-29");
});
