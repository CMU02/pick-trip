import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useMapStageStore } from "@/stores/mapStageStore";
import { REGIONS } from "@/types/region";

import { ChatStart } from "./ChatStart";

type Props = Parameters<typeof ChatStart>[0];

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    tripRegion: "HADONG",
    visibleCount: null,
    isPlacesError: false,
    isBusy: false,
    hasPastTalks: false,
    onRetryPlaces: vi.fn(),
    onRegionChange: vi.fn(),
    onExample: vi.fn(),
    ...over,
  };
  render(<ChatStart {...props} />);
  return props;
}

const summary = () => screen.getByText("어디로, 며칠, 누구와 가세요?");
const examples = () => screen.getByText("하동 당일치기, 아이와 함께");

function matchScreen(width: number, height: number) {
  const original = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...original(query),
    matches: [...query.matchAll(/(min|max)-(width|height): (\d+)px/g)].every(
      ([, bound, side, px]) => {
        const size = side === "width" ? width : height;
        return bound === "min" ? size >= Number(px) : size <= Number(px);
      },
    ),
  }));
}

describe("ChatStart", () => {
  beforeEach(() => {
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
  });

  it("다 받으면 지금 지도에 보이는 곳의 수를 말한다", () => {
    setup({ visibleCount: 24 });
    expect(
      screen.getByText("지금 지도에 보이는 곳은 24곳이에요"),
    ).toBeInTheDocument();
  });

  it("수를 모르면 말하지 않는다", () => {
    setup();
    expect(screen.queryByText(/보이는 곳/)).not.toBeInTheDocument();
    expect(
      screen.getByText("어디로, 며칠, 누구와 가세요?"),
    ).toBeInTheDocument();
  });

  it("장소를 받지 못하면 알리고 다시 시도할 수 있다", async () => {
    const { onRetryPlaces } = setup({ isPlacesError: true });
    expect(screen.getByText("장소를 불러오지 못했어요")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(onRetryPlaces).toHaveBeenCalledTimes(1);
  });

  it("지원하는 지역에서 골라 여행 지역을 바꾼다", async () => {
    const { onRegionChange } = setup();
    const select = screen.getByRole("combobox", { name: "여행 지역" });
    expect(select).toHaveValue("HADONG");
    expect(screen.getAllByRole("option")).toHaveLength(REGIONS.length);
    await userEvent.selectOptions(select, "영주");
    expect(onRegionChange).toHaveBeenCalledExactlyOnceWith("YEONGJU");
  });

  it("여행 지역이 없으면 고른 것처럼 보이지 않고, 첫 지역도 바로 고를 수 있다", async () => {
    const { onRegionChange } = setup({ tripRegion: null });
    const select = screen.getByRole("combobox", { name: "여행 지역" });
    expect(select).toHaveDisplayValue("지역 고르기");
    expect(screen.getByRole("option", { name: "지역 고르기" })).toBeDisabled();
    await userEvent.selectOptions(select, REGIONS[0]);
    expect(onRegionChange).toHaveBeenCalledExactlyOnceWith(REGIONS[0]);
  });

  it("좁은 화면에서 핀을 고른 동안 요약을 감춘다", () => {
    matchScreen(390, 844);
    setup();
    expect(summary()).toBeVisible();
    act(() => useMapStageStore.getState().select("a"));
    expect(summary()).not.toBeVisible();
    expect(examples()).toBeVisible();
  });

  it("가로로 든 휴대폰에서 핀을 고른 동안 떠 있는 것을 감춘다", () => {
    matchScreen(844, 390);
    setup({ hasPastTalks: true });
    expect(summary()).toBeVisible();
    act(() => useMapStageStore.getState().select("a"));
    expect(summary()).not.toBeVisible();
    expect(examples()).not.toBeVisible();
    expect(screen.queryByRole("link", { name: "지난 대화" })).toBeNull();
  });

  it("넓은 화면에서는 핀을 골라도 요약이 남는다", () => {
    matchScreen(1280, 800);
    setup();
    act(() => useMapStageStore.getState().select("a"));
    expect(summary()).toBeVisible();
  });

  it("저장된 대화가 있으면 지난 대화로 가는 링크를 둔다", () => {
    setup({ hasPastTalks: true });
    expect(screen.getByRole("link", { name: "지난 대화" })).toHaveAttribute(
      "href",
      "/chat/history",
    );
  });
});
