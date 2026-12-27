import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentProps, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/errors";
import { getContents, getNearbyContents } from "@/services/contentService";
import type { Content, NearbyContent } from "@/types/content";

import { PlacePicker } from "./PlacePicker";

vi.mock("@/services/contentService");
const mockContents = vi.mocked(getContents);
const mockNearby = vi.mocked(getNearbyContents);

const place = (id: string, over: Partial<Content> = {}): Content => ({
  id,
  name: `장소 ${id}`,
  region: "HADONG",
  category: "NATURE",
  imageUrl: null,
  address: "경남 하동군 화개면",
  ...over,
});
const nearby = (id: string, over: Partial<Content> = {}): NearbyContent => ({
  ...place(id, over),
  latitude: 35.1,
  longitude: 127.7,
  distanceKm: 3.2,
  distanceBasis: "ROAD",
});
const answerNearby = (contents: NearbyContent[]) =>
  mockNearby.mockResolvedValue({
    originContentId: "origin",
    radiusKm: 20,
    source: "LOCAL",
    contents,
  });
const answerRegion = (contents: Content[]) =>
  mockContents.mockResolvedValue({ contents, total: contents.length });

type Props = Partial<ComponentProps<typeof PlacePicker>>;

function setup(over: Props = {}) {
  const onSelect = vi.fn();
  const onClose = vi.fn();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <PlacePicker
        title="1일차에 장소 더하기"
        actionLabel="더하기"
        region="HADONG"
        near="origin"
        excludeIds={[]}
        onSelect={onSelect}
        onClose={onClose}
        {...over}
      />
    </QueryClientProvider>,
  );
  return { onSelect, onClose, ...view };
}
const names = () =>
  screen
    .queryAllByRole("listitem")
    .map((row) => within(row).getByText(/^장소 /).textContent);
const search = (text: string) =>
  userEvent.type(screen.getByRole("searchbox", { name: "장소 찾기" }), text);

function Host() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        열기
      </button>
      {isOpen && (
        <PlacePicker
          title="다른 곳으로 바꾸기"
          actionLabel="바꾸기"
          region="HADONG"
          near={null}
          excludeIds={[]}
          onSelect={() => setIsOpen(false)}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

describe("PlacePicker", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    answerNearby([]);
    answerRegion([]);
  });

  it("처음에는 주변 20km의 같은 지역 장소를 보이고, 이미 일정에 있는 곳은 뺀다", async () => {
    answerNearby([
      nearby("a"),
      nearby("b"),
      nearby("other", { region: "YEONGJU" }),
    ]);
    answerRegion([place("z")]);
    setup({ excludeIds: ["b"] });

    expect(await screen.findByText("장소 a")).toBeInTheDocument();
    expect(names()).toEqual(["장소 a"]);
    expect(mockNearby).toHaveBeenCalledWith("origin", {
      radiusKm: 20,
      size: 30,
    });
  });

  it("바꿀 때는 같은 분류를 먼저 놓는다", async () => {
    answerNearby([
      nearby("a"),
      nearby("b", { category: "FOOD" }),
      nearby("c"),
      nearby("d", { category: "FOOD" }),
    ]);
    setup({ category: "FOOD" });

    await screen.findByText("장소 a");
    expect(names()).toEqual(["장소 b", "장소 d", "장소 a", "장소 c"]);
  });

  it.each([
    ["기준이 되는 곳이 없으면", null, () => {}],
    ["주변에 남은 곳이 없으면", "origin", () => answerNearby([])],
    [
      "기준이 되는 곳의 위치를 모르면",
      "origin",
      () =>
        mockNearby.mockRejectedValue(
          new ApiError(404, "위치 없음", "CONTENT_LOCATION_UNKNOWN"),
        ),
    ],
  ])("%s 그 지역 목록을 보인다", async (_, near, arrange) => {
    arrange();
    answerRegion([place("z")]);
    setup({ near });

    expect(await screen.findByText("장소 z")).toBeInTheDocument();
    if (near === null) expect(mockNearby).not.toHaveBeenCalled();
  });

  it("검색하면 그 지역의 모든 장소에서 이름과 주소로 찾는다", async () => {
    answerNearby([nearby("a")]);
    answerRegion([
      place("a"),
      place("k", { name: "장소 화개장터" }),
      place("m", { address: "경남 하동군 악양면" }),
    ]);
    setup();
    await screen.findByText("장소 a");

    await search("화개 장터");
    expect(names()).toEqual(["장소 화개장터"]);

    await userEvent.clear(screen.getByRole("searchbox"));
    await search("악양");
    expect(names()).toEqual(["장소 m"]);

    await userEvent.clear(screen.getByRole("searchbox"));
    expect(names()).toEqual(["장소 a"]);
  });

  it("다 받기 전이면 찾은 것과 함께 더 찾는 중이라고 알린다", async () => {
    mockContents.mockImplementation(({ page }) =>
      page === 0
        ? Promise.resolve({ contents: [place("k")], total: 80 })
        : new Promise(() => {}),
    );
    setup();
    await search("장소");

    expect(await screen.findByText("장소 k")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("더 찾는 중이에요");

    await search(" 없는곳");
    expect(screen.getByRole("status")).toHaveTextContent("더 찾는 중이에요");
    expect(screen.queryByText(/맞는 장소가 없어요/)).not.toBeInTheDocument();
  });

  it("다 찾아봐도 없으면 없다고 알리고, 찾으면 몇 곳인지 읽어 준다", async () => {
    answerRegion([place("k"), place("k2")]);
    setup();
    await search("없는곳");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "‘없는곳’에 맞는 장소가 없어요",
      ),
    );

    await userEvent.clear(screen.getByRole("searchbox"));
    await search("k");
    expect(screen.getByRole("status")).toHaveTextContent("2곳을 찾았어요");
  });

  describe("분류", () => {
    const filter = (name: string) =>
      userEvent.click(
        within(screen.getByRole("group", { name: "종류" })).getByRole(
          "button",
          { name },
        ),
      );

    beforeEach(() => {
      answerNearby([nearby("a"), nearby("b", { category: "FOOD" })]);
      answerRegion([
        place("a"),
        place("b", { category: "FOOD" }),
        place("far", { category: "FOOD" }),
      ]);
    });

    it("고르면 주변의 것부터 그 지역의 모든 곳을 그 분류만 보인다", async () => {
      setup();
      await screen.findByText("장소 a");
      expect(names()).toEqual(["장소 a", "장소 b"]);
      expect(screen.getByText(/검색하거나 종류를 고르면/)).toBeInTheDocument();

      await filter("음식");
      expect(names()).toEqual(["장소 b", "장소 far"]);
      expect(screen.getByRole("status")).toHaveTextContent("2곳을 찾았어요");
      expect(
        screen.queryByText(/검색하거나 종류를 고르면/),
      ).not.toBeInTheDocument();

      await filter("전체");
      expect(names()).toEqual(["장소 a", "장소 b"]);
    });

    it("검색한 것도 고른 분류만 남기고, 없으면 없다고 알린다", async () => {
      setup();
      await screen.findByText("장소 a");
      await filter("음식");
      await search("far");
      expect(names()).toEqual(["장소 far"]);

      await filter("축제");
      expect(names()).toEqual([]);
      expect(screen.getByRole("status")).toHaveTextContent(
        "‘far’에 맞는 장소가 없어요",
      );
      await userEvent.clear(screen.getByRole("searchbox"));
      expect(screen.getByRole("status")).toHaveTextContent(
        "더할 수 있는 장소가 없어요",
      );
    });
  });

  it("더할 곳이 하나도 없으면 그렇게 적는다", async () => {
    answerRegion([place("k")]);
    setup({ excludeIds: ["k"] });

    expect(
      await screen.findByText("더할 수 있는 장소가 없어요"),
    ).toBeInTheDocument();
  });

  it("불러오는 중임을 알린다", () => {
    mockNearby.mockReturnValue(new Promise(() => {}));
    setup();

    expect(screen.getByRole("status")).toHaveTextContent("불러오는 중이에요");
  });

  it("불러오지 못하면 까닭 대신 다시 시도할 수 있게 한다", async () => {
    mockNearby.mockRejectedValue(new ApiError(0, "끊김"));
    mockContents.mockRejectedValueOnce(new ApiError(0, "끊김"));
    setup();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "장소를 불러오지 못했어요",
    );
    answerRegion([place("z")]);
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("장소 z")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("고르면 그 장소를 준다", async () => {
    answerNearby([nearby("a"), nearby("b")]);
    const { onSelect } = setup();

    await userEvent.click(
      await screen.findByRole("button", { name: "장소 b 더하기" }),
    );
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "b", name: "장소 b" }),
    );
  });

  it("버튼 글자가 아니라 줄 어디를 눌러도 고른다", async () => {
    answerNearby([nearby("a")]);
    const { onSelect } = setup();

    await userEvent.click(await screen.findByText("장소 a"));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("초점이 창 안에 갇히고, 닫으면 연 버튼으로 돌아온다", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Host />
      </QueryClientProvider>,
    );
    const opener = screen.getByRole("button", { name: "열기" });

    await userEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "다른 곳으로 바꾸기" });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    await userEvent.click(within(dialog).getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());

    await userEvent.click(opener);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("장소를 고르면 닫히고 연 버튼으로 초점이 돌아온다", async () => {
    answerRegion([place("a")]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Host />
      </QueryClientProvider>,
    );
    const opener = screen.getByRole("button", { name: "열기" });
    await userEvent.click(opener);
    await userEvent.click(await screen.findByText("장소 a"));

    await waitFor(() => expect(opener).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("같은 곳에서 다시 열면 받아 둔 목록을 쓴다", async () => {
    answerNearby([nearby("a")]);
    const client = new QueryClient();
    const open = () =>
      render(
        <QueryClientProvider client={client}>
          <PlacePicker
            title="다른 곳으로 바꾸기"
            actionLabel="바꾸기"
            region="HADONG"
            near="origin"
            excludeIds={[]}
            onSelect={vi.fn()}
            onClose={vi.fn()}
          />
        </QueryClientProvider>,
      );

    const { unmount } = open();
    await screen.findByText("장소 a");
    unmount();
    open();
    await screen.findByText("장소 a");

    expect(mockNearby).toHaveBeenCalledOnce();
  });
});
