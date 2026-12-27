import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { DamiPlace } from "@/types/dami";
import type { Region } from "@/types/region";

import { PlaceList } from "./PlaceList";

const place = (
  id: string,
  name: string,
  { region = "HADONG" as Region, reason = "" } = {},
): DamiPlace => ({
  content: {
    id,
    name,
    region,
    category: "CULTURE",
    imageUrl: null,
    address: "하동 악양면",
    latitude: 35,
    longitude: 127,
  },
  reason,
});

const places = [
  place("1", "가탄마을", { reason: "걷기 좋은 마을" }),
  place("2", "악양면"),
];

function setup(props: Partial<Parameters<typeof PlaceList>[0]> = {}) {
  const handlers = { onToggle: vi.fn(), onAddAll: vi.fn(), onPlan: vi.fn() };
  render(
    <PlaceList
      places={places}
      numbers={new Map([["1", 1]])}
      basketIds={new Set(["2"])}
      disabled={false}
      showPlanButton
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("PlaceList", () => {
  it("번호는 numbers에 있는 곳에만 보이고, 설명은 이유가 없으면 분류와 주소다", () => {
    setup();
    const [first, second] = screen.getAllByRole("listitem");
    expect(within(first).getByText("1")).toBeInTheDocument();
    expect(within(first).getByText("걷기 좋은 마을")).toBeInTheDocument();
    expect(within(second).queryByText("2")).not.toBeInTheDocument();
    expect(within(second).getByText("문화 · 하동 악양면")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "가탄마을" })).toHaveAttribute(
      "href",
      "/contents/1",
    );
  });

  it("담은 곳은 눌린 상태로 보이고, 담기·모두 담기·일정 만들기를 알린다", async () => {
    const user = userEvent.setup();
    const { onToggle, onAddAll, onPlan } = setup();

    const added = screen.getByRole("button", { name: "악양면 담았어요" });
    expect(added).toHaveAttribute("aria-pressed", "true");
    await user.click(added);
    expect(onToggle).toHaveBeenCalledWith(places[1].content);

    await user.click(
      screen.getByRole("button", { name: "모두 바구니에 담기" }),
    );
    expect(onAddAll).toHaveBeenCalledWith(places.map((p) => p.content));

    await user.click(
      screen.getByRole("button", { name: "이대로 일정 만들기" }),
    );
    expect(onPlan).toHaveBeenCalledTimes(1);
  });

  it("이미 모두 담았으면 모두 담기를 누를 수 없다", () => {
    setup({ basketIds: new Set(["1", "2"]) });
    expect(
      screen.getByRole("button", { name: "모두 담았어요" }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "모두 바구니에 담기" }),
    ).not.toBeInTheDocument();
  });

  it("지역이 섞이면 모두 담기를 숨긴다", () => {
    setup({
      places: [places[0], place("3", "부석사", { region: "YEONGJU" })],
      showPlanButton: false,
    });
    expect(
      screen.queryByRole("button", { name: "모두 바구니에 담기" }),
    ).not.toBeInTheDocument();
  });

  it("지원하지 않는 지역의 장소는 담기 버튼이 없다", () => {
    setup({ places: [place("4", "남해", { region: "NAMHAE" as Region })] });
    expect(
      screen.queryByRole("button", { name: /남해|모두/ }),
    ).not.toBeInTheDocument();
  });

  it("막히면 조작 버튼만 막고 상세 링크는 남긴다", () => {
    setup({ disabled: true });
    for (const button of screen.getAllByRole("button")) {
      expect(button).toBeDisabled();
    }
    expect(screen.getByRole("link", { name: "가탄마을" })).toBeInTheDocument();
  });

  it("장소가 없으면 아무것도 그리지 않는다", () => {
    setup({ places: [] });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
