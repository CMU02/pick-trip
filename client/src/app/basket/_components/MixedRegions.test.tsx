import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import type { BasketItem } from "@/types/basket";
import type { Region } from "@/types/region";

import { MixedRegions } from "./MixedRegions";

const item = (id: string, region: Region): BasketItem => ({
  content: { id, name: id, region, imageUrl: null, address: "" },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
});

it("담긴 지역마다 담은 수를 적은 버튼을 두고, 고른 지역을 알린다", async () => {
  const onPick = vi.fn();
  render(
    <MixedRegions
      items={[item("1", "YEONGJU"), item("2", "HADONG"), item("3", "YEONGJU")]}
      isBlocked={false}
      onPick={onPick}
    />,
  );

  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
    "하동 1곳",
    "영주 2곳",
  ]);
  await userEvent.click(screen.getByRole("button", { name: "영주 2곳" }));
  expect(onPick).toHaveBeenCalledExactlyOnceWith("YEONGJU");
});

it("막힌 동안에는 흐리게만 하고 누른 것은 알린다", async () => {
  const onPick = vi.fn();
  render(
    <MixedRegions items={[item("1", "YEONGJU")]} isBlocked onPick={onPick} />,
  );

  const button = screen.getByRole("button", { name: "영주 1곳" });
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toBeEnabled();
  await userEvent.click(button);
  expect(onPick).toHaveBeenCalledOnce();
});
