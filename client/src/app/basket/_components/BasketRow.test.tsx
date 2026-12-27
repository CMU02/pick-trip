import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const favorite = { active: false, pending: false, toggle: vi.fn() };
vi.mock("@/hooks/useFavoriteHeart", () => ({
  useFavoriteHeart: () => favorite,
}));

import { useMapStageStore } from "@/stores/mapStageStore";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";

import { BasketRow } from "./BasketRow";

type Props = Parameters<typeof BasketRow>[0];

const item = (
  over: Partial<BasketItem> = {},
  content: Partial<Content> = {},
): BasketItem => ({
  content: {
    id: "1",
    name: "쌍계사",
    region: "HADONG",
    category: "CULTURE",
    imageUrl: null,
    address: "",
    ...content,
  },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
  ...over,
});

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    number: 2,
    item: item(),
    time: "10:00",
    kmFromPrevious: 3.24,
    stayMinutes: 90,
    staySource: "picked",
    isExpanded: true,
    replacing: null,
    onToggle: vi.fn(),
    onRemove: vi.fn(),
    onPriority: vi.fn(),
    onStayStep: vi.fn(),
    onStayRetry: vi.fn(),
    onReplace: vi.fn(),
    onToggleStart: vi.fn(),
    ...over,
  };
  return { props, ...render(<BasketRow {...props} />) };
}
const button = (name: string) => screen.getByRole("button", { name });
const priorities = () =>
  within(screen.getByRole("group", { name: "쌍계사 우선순위" }));

describe("BasketRow", () => {
  beforeEach(() => {
    favorite.active = false;
    useMapStageStore.setState({ hotId: null, selectedId: null });
  });

  it("앞 장소와의 직선거리, 예상 시각, 번호, 머무는 시간을 보인다", () => {
    setup({ isExpanded: false });

    expect(screen.getByText("직선 약 3.2km")).toBeInTheDocument();
    expect(screen.getByText("10:00")).toBeInTheDocument();
    const toggle = screen.getByRole("button", { expanded: false });
    expect(toggle).toHaveTextContent(/^2.*쌍계사.*1시간 30분 머물기/);
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("거리는 늘 소수 한 자리로 적고, 아주 가까워도 0km로 적지 않는다", () => {
    const { unmount } = setup({ kmFromPrevious: 12.02 });
    expect(screen.getByText("직선 약 12.0km")).toBeInTheDocument();
    unmount();

    setup({ kmFromPrevious: 0.01 });
    expect(screen.getByText("직선 약 0.1km")).toBeInTheDocument();
  });

  it("두 번 누르기의 두 번째는 빼기로 받지 않는다", () => {
    const { props } = setup();

    fireEvent.click(button("쌍계사 바구니에서 빼기"), { detail: 1 });
    fireEvent.click(button("쌍계사 바구니에서 빼기"), { detail: 2 });

    expect(props.onRemove).toHaveBeenCalledOnce();
  });

  it("출발 장소와 꼭 가기를 접힌 줄에도 적는다", () => {
    setup({
      isExpanded: false,
      item: item({ priority: "MUST", isStart: true }),
    });

    const toggle = screen.getByRole("button", { expanded: false });
    expect(toggle).toHaveTextContent("출발");
    expect(toggle).toHaveTextContent("꼭 가기");
  });

  it("정하지 않은 우선순위는 가면 좋음이고, 다시 눌러도 풀리지 않는다", async () => {
    const { props } = setup();

    const should = priorities().getByRole("button", { name: "가면 좋음" });
    expect(should).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(should);
    await userEvent.click(
      priorities().getByRole("button", { name: "꼭 가기" }),
    );

    expect(vi.mocked(props.onPriority).mock.calls).toEqual([
      ["SHOULD"],
      ["MUST"],
    ]);
  });

  it("상세로 가는 링크와 눌림으로 알리는 찜 버튼이 있다", async () => {
    favorite.active = true;
    setup();

    expect(screen.getByRole("link", { name: "쌍계사 자세히" })).toHaveAttribute(
      "href",
      "/contents/1",
    );
    expect(button("쌍계사 찜하기")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(button("쌍계사 찜하기"));
    expect(favorite.toggle).toHaveBeenCalledOnce();
  });

  it("축제와 분류를 모르는 곳에는 비슷한 곳으로 바꾸기가 없다", () => {
    const { unmount } = setup();
    expect(button("쌍계사 비슷한 곳으로 바꾸기")).toBeInTheDocument();
    unmount();

    for (const category of ["FESTIVAL", undefined] as const) {
      const row = setup({ item: item({}, { category }) });
      expect(screen.queryByRole("button", { name: /비슷한 곳/ })).toBeNull();
      row.unmount();
    }
  });

  it.each([
    ["self", "쌍계사 비슷한 곳 찾는 중"],
    ["other", "쌍계사 비슷한 곳으로 바꾸기"],
  ] as const)(
    "하나를 찾는 동안에는 바꾸기를 막는다(%s)",
    async (replacing, name) => {
      const { props } = setup({ replacing });

      expect(button(name)).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(button(name));
      expect(props.onReplace).not.toHaveBeenCalled();
    },
  );

  it("출발 장소는 다시 누르면 푼다고 적는다", async () => {
    const { props, unmount } = setup();
    await userEvent.click(button("쌍계사 여기서 출발"));
    expect(props.onToggleStart).toHaveBeenCalledOnce();
    unmount();

    setup({ item: item({ isStart: true }) });
    expect(button("쌍계사 출발 장소 해제")).toBeInTheDocument();
  });

  it("가리키면 핀을 강조하고, 핀을 가리키거나 고르면 줄이 강조된다", async () => {
    const { container, unmount } = setup();
    const row = container.querySelector("[data-pin-card='1']");
    expect(row).not.toHaveAttribute("data-lit");

    await userEvent.hover(button("쌍계사 바구니에서 빼기"));
    expect(useMapStageStore.getState().hotId).toBe("1");
    expect(row).toHaveAttribute("data-lit");
    await userEvent.unhover(button("쌍계사 바구니에서 빼기"));
    expect(useMapStageStore.getState().hotId).toBeNull();
    unmount();

    useMapStageStore.setState({ selectedId: "1" });
    const again = setup();
    expect(
      again.container.querySelector("[data-pin-card='1']"),
    ).toHaveAttribute("data-lit");
  });
});
