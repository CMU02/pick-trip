import { expect, it, vi } from "vitest";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (href: string) => redirect(href),
}));

import ConditionsPage from "./page";

it("여행 조건은 바구니에서 정하므로 그리로 보낸다", () => {
  ConditionsPage();

  expect(redirect).toHaveBeenCalledExactlyOnceWith("/basket");
});
