import { expect, it, vi } from "vitest";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (href: string) => redirect(href),
}));

import SelectPage from "./page";

it("설명서에 적힌 주소로 들어와도 바구니로 보낸다", () => {
  SelectPage();

  expect(redirect).toHaveBeenCalledExactlyOnceWith("/basket");
});
