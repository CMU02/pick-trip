import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useRoutePathname } from "./useRoutePathname";

const mockUsePathname = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

describe("useRoutePathname", () => {
  it.each([
    ["/index", "/"],
    ["/", "/"],
    ["/explore", "/explore"],
    ["/contents/index", "/contents/index"],
  ])("%s는 %s로 읽는다", (pathname, expected) => {
    mockUsePathname.mockReturnValue(pathname);

    const { result } = renderHook(() => useRoutePathname());

    expect(result.current).toBe(expected);
  });
});
