import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ItineraryVariant } from "@/types/itinerary";
import { VariantSelector } from "./VariantSelector";

function variant(overrides: Partial<ItineraryVariant> = {}): ItineraryVariant {
  return {
    label: "자동차 힐링 루트",
    travelMode: "CAR",
    title: "하동 1박 2일 여행",
    days: [],
    adjustments: [],
    metrics: {
      totalTravelMinutes: 50,
      totalWalkingMinutes: 0,
      totalTransitCost: 3158,
      placeCount: 3,
      unavailableReasons: {},
    },
    ...overrides,
  };
}

describe("VariantSelector", () => {
  const carVariant = variant({
    label: "자동차 힐링 루트",
    travelMode: "CAR",
    metrics: {
      totalTravelMinutes: 50,
      totalWalkingMinutes: 0,
      totalTransitCost: 7100,
      placeCount: 3,
      unavailableReasons: {},
    },
  });
  const transitVariant = variant({
    label: "대중교통 힐링 루트",
    travelMode: "TRANSIT",
    metrics: {
      totalTravelMinutes: 95,
      totalWalkingMinutes: 40,
      totalTransitCost: 3000,
      placeCount: 3,
      unavailableReasons: {},
    },
  });

  it("안마다 카드를 렌더하고, 클릭하면 onSelect에 인덱스를 넘긴다", async () => {
    const onSelect = vi.fn();
    render(
      <VariantSelector
        variants={[carVariant, transitVariant]}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "자동차 힐링 루트" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "대중교통 힐링 루트" }),
    ).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("button", { name: "대중교통 힐링 루트" }),
    );
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("커서를 올리는 것만으로는 확정하지 않는다", async () => {
    const onSelect = vi.fn();
    render(
      <VariantSelector
        variants={[carVariant, transitVariant]}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );

    await userEvent.hover(
      screen.getByRole("button", { name: "자동차 힐링 루트" }),
    );
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("버튼 이름은 안 이름이고, 비교 지표는 설명으로 읽힌다", () => {
    render(
      <VariantSelector
        variants={[carVariant, transitVariant]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "자동차 힐링 루트" }),
    ).toHaveAccessibleDescription(/이동 시간 ?50분/);
  });

  it("안별 비교 지표(이동 시간·도보 시간·교통비·장소 수)를 표로 보여준다", () => {
    render(
      <VariantSelector
        variants={[carVariant, transitVariant]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    // CAR: 50분, 0분(도보 없음), 7,100원, 3곳
    expect(screen.getByText("50분")).toBeInTheDocument();
    expect(screen.getAllByText("0분").length).toBeGreaterThan(0);
    expect(screen.getByText("7,100원")).toBeInTheDocument();
    // TRANSIT: 1시간 35분, 40분, 3,000원
    expect(screen.getByText("1시간 35분")).toBeInTheDocument();
    expect(screen.getByText("40분")).toBeInTheDocument();
    expect(screen.getByText("3,000원")).toBeInTheDocument();
    expect(screen.getAllByText("3곳").length).toBe(2);
  });

  it("산출 불가(null)인 지표는 '산출 불가'로 표시하고 사유를 title에 담는다", () => {
    const unknownCost = variant({
      label: "대중교통 힐링 루트",
      travelMode: "TRANSIT",
      metrics: {
        totalTravelMinutes: null,
        totalWalkingMinutes: null,
        totalTransitCost: null,
        placeCount: 2,
        unavailableReasons: {
          totalTravelMinutes: "UNKNOWN_TRAVEL_DISTANCE",
          totalWalkingMinutes: "UNKNOWN_TRAVEL_DISTANCE",
          totalTransitCost: "UNKNOWN_TRAVEL_DISTANCE",
        },
      },
    });

    render(
      <VariantSelector
        variants={[carVariant, unknownCost]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const unavailableCells = screen.getAllByText("산출 불가");
    expect(unavailableCells).toHaveLength(3);
    for (const cell of unavailableCells) {
      expect(cell).toHaveAttribute(
        "title",
        "구간 좌표를 몰라 이동 거리를 잴 수 없었어요",
      );
    }
  });

  it("안이 1개뿐이면 아무것도 렌더하지 않는다(호출부 실수에 대비한 방어 가드)", () => {
    const { container } = render(
      <VariantSelector
        variants={[carVariant]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("닫기(X) 버튼 클릭 시 onClose를 호출한다", async () => {
    const onClose = vi.fn();
    render(
      <VariantSelector
        variants={[carVariant, transitVariant]}
        onSelect={vi.fn()}
        onClose={onClose}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("배경 클릭 시 onClose를 호출하고, 카드 클릭은 닫지 않는다", async () => {
    const onClose = vi.fn();
    const onSelect = vi.fn();
    render(
      <VariantSelector
        variants={[carVariant, transitVariant]}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "자동차 힐링 루트" }),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(0);

    await userEvent.click(screen.getByTestId("variant-selector-overlay"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape 키를 누르면 onClose를 호출한다", async () => {
    const onClose = vi.fn();
    render(
      <VariantSelector
        variants={[carVariant, transitVariant]}
        onSelect={vi.fn()}
        onClose={onClose}
      />,
    );

    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("초점은 창에서 시작해 창 밖으로 나가지 않는다", async () => {
    render(
      <>
        <button type="button">뒤쪽 버튼</button>
        <VariantSelector
          variants={[carVariant, transitVariant]}
          onSelect={vi.fn()}
          onClose={vi.fn()}
        />
      </>,
    );
    const dialog = screen.getByRole("dialog", {
      name: "어떤 루트로 일정을 만들까요?",
    });

    expect(dialog).toHaveFocus();
    for (let i = 0; i < 4; i++) {
      await userEvent.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });
});
