import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/services/contentService", () => ({
  getContents: vi.fn(),
  getFestivals: vi.fn(),
}));

import { getContents, getFestivals } from "@/services/contentService";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { Content } from "@/types/content";

import { ExploreClient } from "./ExploreClient";
import type { ExploreSeed } from "./useExploreList";

const mockGetContents = vi.mocked(getContents);

const place = (id: string, over: Partial<Content> = {}): Content => ({
  id,
  name: `장소${id}`,
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "경남 하동군 화개면",
  latitude: 35.1,
  longitude: 127.7,
  ...over,
});
const placesOf = (count: number, over: Partial<Content> = {}, from = 0) =>
  Array.from({ length: count }, (_, i) => place(`${from + i}`, over));

const ALL = ["HADONG", "YEONGJU", "YECHEON"];

// 펼친 수는 조건별로 모듈에 남는다. 그 수를 보는 시험은 저마다 다른 조건을 쓴다. 같은
// QueryClient를 넘기면 상세에 다녀온 것과 같다.
function setup(
  seed: ExploreSeed | Content[] | null,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const view = render(
    <QueryClientProvider client={client}>
      <ExploreClient
        seed={
          Array.isArray(seed) ? { contents: seed, total: seed.length } : seed
        }
        startDate="2026-06-20"
      />
    </QueryClientProvider>,
  );
  return { ...view, client };
}

// 목록 끝을 살피는 관찰자. 링크의 미리 받기도 IntersectionObserver를 쓴다.
const END_MARGIN = "1200px 0px 600px 0px";
let observers: IntersectionObserverCallback[] = [];
/** 목록의 끝이 가까워졌다고 알린다. */
const reachEnd = () =>
  act(async () => {
    for (const callback of [...observers]) {
      callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    }
  });

const cards = () =>
  screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const heading = () => screen.getByRole("heading", { level: 1 });
const listTitle = (name: string | RegExp) =>
  screen.findByRole("heading", { level: 2, name });
const status = () => screen.getByRole("status");
const skeletons = () =>
  document.querySelectorAll('[data-slot="place-skeleton"]').length;
const pick = (group: "지역" | "종류", name: string) =>
  userEvent.click(
    within(screen.getByRole("group", { name: group })).getByRole("button", {
      name,
    }),
  );
const scene = () => useMapStageStore.getState().scene;
const pinIds = () => scene()?.pins.map((pin) => pin.content.id);

describe("ExploreClient", () => {
  beforeEach(() => {
    mockGetContents.mockReset();
    mockGetContents.mockResolvedValue({ contents: [], total: 0 });
    vi.mocked(getFestivals).mockResolvedValue([]);
    window.history.replaceState(null, "", "/explore");
    localStorage.clear();
    delete document.documentElement.dataset.exploreMap;
    useBasketStore.setState({ items: [], hydrated: true });
    useDamiStore.setState({ hydrated: true });
    useMapStageStore.setState({ scene: null, selectedId: null, hotId: null });
    observers = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        callback: IntersectionObserverCallback;
        isEnd: boolean;
        constructor(
          callback: IntersectionObserverCallback,
          options?: IntersectionObserverInit,
        ) {
          this.callback = callback;
          this.isEnd = options?.rootMargin === END_MARGIN;
        }
        observe() {
          if (this.isEnd) observers.push(this.callback);
        }
        unobserve() {}
        disconnect() {
          observers = observers.filter((value) => value !== this.callback);
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe("조건", () => {
    it("지역을 고르면 제목이 바뀌고 그 지역만 다시 받는다", async () => {
      mockGetContents.mockResolvedValue({
        contents: [place("b", { region: "YEONGJU" })],
        total: 1,
      });
      setup([place("a")]);
      expect(heading()).toHaveTextContent(/^가 볼 곳$/);

      await pick("지역", "영주");

      expect(heading()).toHaveTextContent(/^영주에서 가 볼 곳$/);
      await waitFor(() => expect(cards()).toEqual(["장소b"]));
      expect(mockGetContents).toHaveBeenCalledWith({
        regions: ["YEONGJU"],
        startDate: "2026-06-20",
        nights: 0,
        page: 0,
        size: 20,
      });
    });

    it("지역을 바꿔도 바구니가 그대로다", async () => {
      setup([place("a")]);
      await userEvent.click(screen.getByRole("button", { name: "장소a 담기" }));
      const before = useBasketStore.getState().items;
      expect(before).toHaveLength(1);

      await pick("지역", "예천");

      expect(useBasketStore.getState().items).toBe(before);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("종류를 고르면 주소에 남기고 찾은 수를 알린다", async () => {
      setup([place("a"), place("b", { category: "FOOD" })]);
      expect(await listTitle("장소")).toBeInTheDocument();

      await pick("종류", "음식");

      expect(cards()).toEqual(["장소b"]);
      expect(window.location.search).toBe("?cat=FOOD");
      expect(await listTitle("1곳을 찾았어요")).toBeInTheDocument();
    });

    it("종류를 여럿 고르면 정한 순서대로 묶는다", async () => {
      window.history.replaceState(null, "", "/explore?cat=CULTURE,FOOD");
      setup([
        place("c1"),
        place("f1", { category: "FOOD" }),
        place("c2"),
        place("n", { category: "NATURE" }),
        place("f2", { category: "FOOD" }),
      ]);

      expect(cards()).toEqual(["장소f1", "장소f2", "장소c1", "장소c2"]);
    });

    it("이름이나 주소로 찾고, 없으면 조건을 지울 수 있게 한다", async () => {
      window.history.replaceState(null, "", "/explore?region=HADONG");
      mockGetContents.mockResolvedValue({
        contents: [place("a"), place("b", { address: "경남 하동군 악양면" })],
        total: 2,
      });
      setup([]);
      await waitFor(() => expect(cards()).toHaveLength(2));
      const box = screen.getByRole("searchbox");

      await userEvent.type(box, "악양");
      expect(cards()).toEqual(["장소b"]);

      await userEvent.type(box, "스키장");
      expect(cards()).toEqual([]);
      expect(await listTitle("조건에 맞는 곳이 없어요")).toBeInTheDocument();
      // 아무것도 없을 때 볼 지도도 없다.
      expect(
        screen.queryByRole("button", { name: "지도 보기" }),
      ).not.toBeInTheDocument();

      await userEvent.click(
        screen.getByRole("button", { name: "조건 지우기" }),
      );
      expect(cards()).toHaveLength(2);
      expect(box).toHaveValue("");
      // 지역은 남기고, 사라진 버튼의 초점은 제목으로 간다.
      expect(window.location.search).toBe("?region=HADONG");
      expect(heading()).toHaveFocus();
    });

    it("테마로 고른 곳은 넘겨받은 순서대로 보이고, 칩을 누르면 푼다", async () => {
      // 없어진 장소(9)가 섞여 있어도 끝까지 찾은 것으로 본다.
      window.history.replaceState(null, "", "/explore?ids=3,9,1");
      setup([place("1"), place("2"), place("3")]);
      expect(cards()).toEqual(["장소3", "장소1"]);
      expect(await listTitle("2곳을 찾았어요")).toBeInTheDocument();

      await userEvent.click(
        screen.getByRole("button", { name: "테마로 고른 곳 해제" }),
      );

      expect(cards()).toHaveLength(3);
      expect(window.location.search).toBe("");
      expect(heading()).toHaveFocus();
    });

    it("보여 줄 곳이 하나도 없는 지역이면 조건 탓으로 돌리지 않는다", () => {
      setup([]);

      expect(
        screen.getByText("아직 보여 드릴 곳이 없어요"),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "조건 지우기" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("축제", () => {
    const festival = place("f", { name: "벚꽃축제", category: "FESTIVAL" });

    it("지역 하나만 골랐을 때만 그 지역의 축제를 먼저 보인다", async () => {
      vi.mocked(getFestivals).mockResolvedValue([festival]);
      setup([place("a")]);
      expect(getFestivals).not.toHaveBeenCalled();

      await pick("지역", "하동");
      expect(await listTitle("하동 축제")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /벚꽃축제/ })).toHaveAttribute(
        "href",
        "/contents/f",
      );

      await pick("종류", "자연");
      expect(
        screen.queryByRole("heading", { name: "하동 축제" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("더 받기", () => {
    it("끝이 가까워지면 저절로 다음을 받고, 다 받으면 알린다", async () => {
      let finish = () => {};
      mockGetContents.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = () => resolve({ contents: [place("20")], total: 21 });
        }),
      );
      setup({ contents: placesOf(20), total: 21 });
      expect(observers).toHaveLength(1);
      expect(status()).toBeEmptyDOMElement();

      await reachEnd();
      expect(status()).toHaveTextContent("더 불러오고 있어요");
      expect(skeletons()).toBeGreaterThan(0);
      // 받는 동안에는 살피지 않는다.
      expect(observers).toHaveLength(0);

      await act(async () => finish());
      await waitFor(() => expect(cards()).toHaveLength(21));
      expect(mockGetContents).toHaveBeenCalledTimes(1);
      expect(mockGetContents).toHaveBeenCalledWith(
        expect.objectContaining({ regions: ALL, page: 1, size: 20 }),
      );
      expect(status()).toHaveTextContent("21곳을 모두 봤어요");
      expect(skeletons()).toBe(0);
    });

    it("더 받다 실패해도 카드가 남는다", async () => {
      mockGetContents.mockRejectedValueOnce(new Error("offline"));
      setup({ contents: placesOf(20), total: 21 });

      await reachEnd();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("더 불러오지 못했어요");
      expect(cards()).toHaveLength(20);
      expect(screen.queryByText(/모두 봤어요/)).not.toBeInTheDocument();
      // 저절로 되풀이하지 않는다.
      expect(observers).toHaveLength(0);

      mockGetContents.mockResolvedValueOnce({
        contents: [place("20")],
        total: 21,
      });
      await userEvent.click(within(alert).getByRole("button"));

      await waitFor(() => expect(cards()).toHaveLength(21));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "장소" })).toHaveFocus();
    });

    it("첫 요청이 실패하면 다시 시도한다", async () => {
      mockGetContents.mockRejectedValueOnce(new Error("offline"));
      setup(null);
      expect(status()).toHaveTextContent("장소를 불러오고 있어요");
      expect(skeletons()).toBe(6);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("장소를 불러오지 못했어요");
      expect(skeletons()).toBe(0);
      expect(scene()?.pins).toEqual([]);

      mockGetContents.mockResolvedValueOnce({
        contents: [place("a")],
        total: 1,
      });
      await userEvent.click(within(alert).getByRole("button"));

      await waitFor(() => expect(cards()).toEqual(["장소a"]));
      expect(heading()).toHaveFocus();
    });

    it("조건이 있으면 끝까지 받고, 그 전에는 수를 적지 않는다", async () => {
      const finish: (() => void)[] = [];
      mockGetContents.mockImplementation(
        ({ page }) =>
          new Promise((resolve) => {
            finish.push(() =>
              resolve({
                contents: [place(`p${page}`, { category: "NATURE" })],
                total: 3,
              }),
            );
          }),
      );
      setup({ contents: [place("a")], total: 3 });

      await pick("종류", "자연");
      expect(await listTitle("찾고 있어요")).toBeInTheDocument();
      expect(
        screen.queryByText("조건에 맞는 곳이 없어요"),
      ).not.toBeInTheDocument();

      await act(async () => finish[0]());
      await waitFor(() => expect(cards()).toEqual(["장소p1"]));
      expect(await listTitle("찾고 있어요")).toBeInTheDocument();

      await waitFor(() => expect(finish).toHaveLength(2));
      await act(async () => finish[1]());
      expect(await listTitle("2곳을 찾았어요")).toBeInTheDocument();
    });

    it("찾다가 실패하면 지금까지 찾은 수만 알리고 모두 봤다고 하지 않는다", async () => {
      mockGetContents.mockRejectedValue(new Error("offline"));
      setup({ contents: [place("a")], total: 3 });

      await pick("종류", "문화");

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(await listTitle("지금까지 1곳을 찾았어요")).toBeInTheDocument();
      expect(status()).toBeEmptyDOMElement();
    });

    it("거른 곳이 많으면 조금씩 펼치고, 다녀와도 펼친 만큼 바로 그린다", async () => {
      window.history.replaceState(null, "", "/explore?cat=EXPERIENCE");
      const seed = placesOf(50, { category: "EXPERIENCE" });
      const { client } = setup(seed);
      expect(cards()).toHaveLength(20);

      await reachEnd();
      expect(cards()).toHaveLength(40);
      expect(mockGetContents).not.toHaveBeenCalled();

      cleanup();
      setup(seed, client);
      expect(cards()).toHaveLength(40);

      // 다른 조건은 처음부터다.
      await pick("종류", "축제");
      expect(cards()).toHaveLength(20);
    });
  });

  describe("지도", () => {
    it("받은 곳을 모두 놓고, 담은 곳을 표시하고, 떠나면 치운다", async () => {
      const { unmount } = setup(placesOf(30, {}, 100));
      expect(scene()).toMatchObject({
        owner: "explore",
        fit: { key: "ALL||" },
      });
      expect(pinIds()).toHaveLength(30);

      await userEvent.click(
        screen.getByRole("button", { name: "장소100 담기" }),
      );
      expect(scene()?.pins[0].isInBasket).toBe(true);
      expect(scene()?.pins[1].isInBasket).toBe(false);

      unmount();
      expect(scene()).toBeNull();
    });

    it("종류를 바꿔도 fit.key가 그대로다", async () => {
      setup([place("a"), place("b", { category: "FOOD", latitude: 35.3 })]);
      const before = scene()?.fit;
      expect(before?.points).toHaveLength(2);

      await pick("종류", "음식");

      expect(pinIds()).toEqual(["b"]);
      expect(scene()?.fit).toEqual(before);
    });

    it("검색은 입력이 멈추고 끝까지 받은 뒤에 맞춘다", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      let finish = () => {};
      mockGetContents.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = () => resolve({ contents: [place("녹차밭")], total: 2 });
        }),
      );
      setup({ contents: [place("a")], total: 2 });

      await user.type(screen.getByRole("searchbox"), "녹차");
      expect(scene()?.fit?.key).toBe("ALL||");

      await act(async () => vi.advanceTimersByTime(400));
      expect(scene()?.fit).toEqual({ key: "ALL||녹차", points: [] });

      await act(async () => finish());
      await waitFor(() => expect(scene()?.fit?.points).toHaveLength(1));
      expect(pinIds()).toEqual(["녹차밭"]);
    });

    it("핀을 고르면 접힌 카드까지 펼친다", () => {
      window.history.replaceState(null, "", "/explore?cat=ATTRACTION");
      setup(placesOf(50, { category: "ATTRACTION" }));
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      expect(screen.queryByText("장소33")).not.toBeInTheDocument();

      act(() => useMapStageStore.getState().select("33"));

      const card = screen.getByText("장소33").closest("article");
      expect(card).toHaveAttribute("data-lit");
      expect(cards()).toHaveLength(34);
      expect(scrollIntoView.mock.contexts).toEqual([card]);

      // 닫아도 다시 접지 않는다.
      act(() => useMapStageStore.getState().select(null));
      expect(cards()).toHaveLength(34);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    });

    it("위에 붙은 제목과 조건의 높이를 재서 고른 카드가 그 밑에 멈추게 한다", () => {
      const measures = new Map<Element, () => void>();
      vi.stubGlobal(
        "ResizeObserver",
        class {
          callback: () => void;
          constructor(callback: () => void) {
            this.callback = callback;
          }
          observe(target: Element) {
            measures.set(target, this.callback);
          }
          disconnect() {}
        },
      );
      setup([place("a")]);
      const bar = heading().closest("header")?.parentElement as HTMLElement;
      const card = screen.getByRole("article");
      const barHeight = () =>
        card
          .closest<HTMLElement>("[style]")
          ?.style.getPropertyValue("--explore-bar-h");

      for (const height of [173, 302]) {
        Object.defineProperty(bar, "offsetHeight", {
          configurable: true,
          value: height,
        });
        act(() => measures.get(bar)?.());
        expect(barHeight()).toBe(`${height}px`);
      }
      expect(card.className).toContain("var(--explore-bar-h");
    });

    it("지도를 접고 펼친다", async () => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: /min-width: (768|1024)px/.test(query),
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      setup([place("a")]);

      const button = screen.getByRole("button", { name: "지도 접기" });
      await userEvent.click(button);

      expect(button).toHaveAccessibleName("지도 펼치기");
      expect(document.documentElement.dataset.exploreMap).toBe("folded");
    });

    it("휴대폰에서는 떠 있는 버튼으로 지도를 연다", async () => {
      setup([place("a")]);
      const button = screen.getByRole("button", { name: "지도 보기" });
      expect(button).toHaveAttribute("data-slot", "map-fab");

      await userEvent.click(button);

      expect(document.documentElement.dataset.exploreMap).toBe("open");
    });
  });
});
