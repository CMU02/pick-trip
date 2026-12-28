import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { Content } from "@/types/content";

import { PlaceCard } from "./PlaceCard";

const stub: Content = {
  id: "1",
  name: "쌍계사",
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "경남 하동군 화개면",
  summary: "천년 고찰, 봄이면 벚꽃이 만발한다",
  indoor: false,
};

describe("PlaceCard", () => {
  beforeEach(() => {
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: true });
    useDamiStore.setState({ hydrated: true });
    useMapStageStore.setState({ hotId: null, selectedId: null });
  });

  it("이름과 종류, 읍·면을 보여 준다", () => {
    render(<PlaceCard content={stub} hasRegion={false} />);

    expect(
      screen.getByRole("heading", { level: 3, name: "쌍계사" }),
    ).toBeInTheDocument();
    expect(screen.getByText("문화 · 화개면")).toBeInTheDocument();
  });

  it("여러 지역이 섞이면 지역 이름도 보여 준다", () => {
    render(<PlaceCard content={stub} hasRegion={true} />);

    expect(screen.getByText("문화 · 하동 화개면")).toBeInTheDocument();
  });

  it("카드가 쿼리 없는 상세 주소로 링크한다", () => {
    render(<PlaceCard content={stub} hasRegion={false} />);

    expect(screen.getByRole("link", { name: /쌍계사/ })).toHaveAttribute(
      "href",
      "/contents/1",
    );
  });

  it("담기를 누르면 바구니에 담기고, 다시 누르면 빠진다", async () => {
    render(<PlaceCard content={stub} hasRegion={false} />);

    await userEvent.click(screen.getByRole("button", { name: "쌍계사 담기" }));
    expect(useBasketStore.getState().items).toHaveLength(1);

    await userEvent.click(
      screen.getByRole("button", { name: "쌍계사 담았어요" }),
    );
    expect(useBasketStore.getState().items).toHaveLength(0);
  });

  it("실내면 함께 적고, 읍·면을 모르면 지역 이름을 적는다", () => {
    render(
      <PlaceCard
        content={{ ...stub, indoor: true, address: "" }}
        hasRegion={false}
      />,
    );

    expect(screen.getByText("문화 · 하동 · 실내")).toBeInTheDocument();
  });

  it("지원하지 않는 지역의 장소에는 담기를 두지 않는다", () => {
    render(
      <PlaceCard
        content={{ ...stub, region: "BUSAN" as Content["region"] }}
        hasRegion={false}
      />,
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("가리키거나 초점이 오면 지도에 알리고, 떠나면 거둔다", async () => {
    render(<PlaceCard content={stub} hasRegion={false} />);
    const hotId = () => useMapStageStore.getState().hotId;

    await userEvent.hover(screen.getByRole("article"));
    expect(hotId()).toBe("1");
    await userEvent.unhover(screen.getByRole("article"));
    expect(hotId()).toBeNull();

    await userEvent.tab();
    expect(hotId()).toBe("1");
    await userEvent.tab();
    expect(screen.getByRole("button")).toHaveFocus();
    expect(hotId()).toBe("1");
    await userEvent.tab();
    expect(hotId()).toBeNull();
  });

  it.each(["hotId", "selectedId"])(
    "지도에서 가리키거나 고른 곳이면(%s) 강조한다",
    (key) => {
      render(<PlaceCard content={stub} hasRegion={false} />);
      const card = screen.getByRole("article");
      expect(card).toHaveAttribute("data-pin-card", "1");
      expect(card).not.toHaveAttribute("data-lit");

      act(() => useMapStageStore.setState({ [key]: "1" }));

      expect(card).toHaveAttribute("data-lit");
    },
  );
});
