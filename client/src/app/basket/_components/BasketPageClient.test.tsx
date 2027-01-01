import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/basket",
}));
const auth = vi.hoisted(() => ({ status: "authenticated" }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...auth }) }));
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => ({
    items: [],
    add: vi.fn(),
    remove: vi.fn(),
    isFavoritePending: () => false,
  }),
}));
const getContentSummaries = vi.fn();
vi.mock("@/services/contentService", () => ({
  getContentSummaries: (ids: string[]) => getContentSummaries(ids),
  getContentById: () => Promise.reject(new Error("상세 없음")),
}));
const getRecommendations = vi.fn();
vi.mock("@/services/recommendationService", () => ({
  getRecommendations: (input: unknown) => getRecommendations(input),
}));

import { AiConsentHost } from "@/components/layout/AiConsentHost";
import { NoticeHost } from "@/components/layout/NoticeHost";
import { RegionConfirmHost } from "@/components/layout/RegionConfirmHost";
import { grantAiConsent, revokeAiConsent } from "@/lib/aiConsent";
import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import { saveTrips } from "@/lib/dami/tripStorage";
import { hasPendingGenerate, takePendingGenerate } from "@/lib/pendingGenerate";
import { useAiConsentStore } from "@/stores/aiConsentStore";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { tripKeyOf, useDayStartStore } from "@/stores/dayStartStore";
import {
  type DraftPhase,
  useItineraryDraftStore,
} from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { useNoticeStore } from "@/stores/noticeStore";
import { passDoubleTap } from "@/test/promptDialog";
import { BASKET_BUSY, BASKET_WAITING, type BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { DamiTrip } from "@/types/dami";
import type { ItineraryGenerateResponse } from "@/types/itinerary";

import { BasketPageClient } from "./BasketPageClient";

const content = (id: string, over: Partial<Content> = {}): Content => ({
  id,
  name: `장소${id}`,
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "경남 하동군",
  latitude: 35.1 + Number(id) / 100,
  longitude: 127.7,
  defaultStayMinutes: 60,
  ...over,
});
const item = (
  id: string,
  over: Partial<BasketItem> = {},
  contentOver: Partial<Content> = {},
): BasketItem => ({
  content: content(id, contentOver),
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
  ...over,
});
const TRIP: DamiTrip = {
  ...EMPTY_TRIP,
  region: "HADONG",
  tripDate: { startDate: "2027-01-09", nights: 1 },
};

function setup(items: BasketItem[], trip: Partial<DamiTrip> = TRIP) {
  const basketTrip = { ...EMPTY_TRIP, ...trip };
  saveTrips({ trip: basketTrip, basketTrip }, null);
  useDamiStore.setState({ trip: basketTrip, basketTrip });
  useBasketStore.getState().save(items);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <BasketPageClient />
      <RegionConfirmHost />
      <NoticeHost />
      <AiConsentHost />
    </QueryClientProvider>,
  );
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const planButton = () => button(/^일정 만들기/);
const rowOf = (id: string) =>
  screen.getByRole("button", { name: new RegExp(`장소${id} .*머물기`) });
const open = (id: string) => userEvent.click(rowOf(id));
const time = (day: number) =>
  screen.getByRole("combobox", { name: `${day}일차 출발 시각` });
const ids = () => useBasketStore.getState().items.map((i) => i.content.id);
const notice = () => useNoticeStore.getState().notice;
const undo = () => userEvent.click(button("되돌리기"));
const trip = () => useDamiStore.getState().basketTrip;
const scene = () => useMapStageStore.getState().scene;

const originalHydrate = useBasketStore.getState().hydrate;

describe("BasketPageClient", () => {
  beforeEach(() => {
    auth.status = "authenticated";
    useAiConsentStore.setState({ request: null });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-04T09:00:00"));
    mockPush.mockClear();
    getContentSummaries.mockReset().mockResolvedValue([]);
    getRecommendations.mockReset();
    localStorage.clear();
    grantAiConsent();
    sessionStorage.clear();
    takePendingGenerate();
    useBasketStore.setState({
      items: [],
      hydrated: true,
      hydrate: originalHydrate,
    });
    useDamiStore.getState().reset();
    useDamiStore.setState({
      hydrated: true,
      pending: false,
      awaitingReply: false,
    });
    useDayStartStore.getState().reset();
    useItineraryDraftStore.getState().reset();
    useMapStageStore.setState({ scene: null, hotId: null, selectedId: null });
    useNoticeStore.setState({ notice: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("불러오기와 빈 바구니", () => {
    it.each([
      [
        "바구니",
        () => useBasketStore.setState({ hydrated: false, hydrate() {} }),
      ],
      ["여행 조건", () => useDamiStore.setState({ hydrated: false })],
    ])("%s: 읽기 전에는 빈 안내를 보이지 않는다", (_, forget) => {
      forget();
      render(<BasketPageClient />);

      expect(screen.getByRole("status")).toHaveTextContent("불러오는 중");
      expect(screen.queryByText("바구니가 비어 있어요")).toBeNull();
    });

    it("비어 있어도 여행 조건을 정할 수 있고, 담으러 갈 두 길이 있다", async () => {
      setup([]);

      expect(screen.getByText("바구니가 비어 있어요")).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "담이에게 묻기" }),
      ).toHaveAttribute("href", "/chat");
      expect(
        screen.getByRole("link", { name: "탐색에서 고르기" }),
      ).toHaveAttribute("href", "/explore");
      expect(screen.queryByRole("button", { name: /^일정 만들기/ })).toBeNull();

      await userEvent.click(button("아이와 함께"));
      expect(trip().companion).toBe("WITH_KIDS");
    });
  });

  describe("여행 조건", () => {
    it("담이와 정한 조건이 그대로 보인다", () => {
      setup([item("1"), item("2")], {
        ...TRIP,
        companionNote: "친구들과",
        styles: ["FOOD_FOCUSED"],
        travelModes: ["CAR", "TRANSIT"],
        departTime: "10:30",
      });

      expect(
        screen.getByRole("heading", { level: 1, name: "하동 바구니 2곳" }),
      ).toBeInTheDocument();
      expect(button("1월 9–10일 · 1박 2일")).toBeInTheDocument();
      for (const name of ["친구들과", "음식 위주", "자동차", "대중교통"]) {
        expect(button(name)).toHaveAttribute("aria-pressed", "true");
      }
      expect(time(1)).toHaveValue("10:30");
    });

    it("새 대화를 시작한 뒤에도 앞서 정한 날짜가 보이고 그 날짜로 만든다", async () => {
      setup([item("1"), item("2")]);
      act(() => {
        useDamiStore.getState().newTalk();
      });
      expect(useDamiStore.getState().trip.tripDate).toBeNull();

      expect(button("1월 9–10일 · 1박 2일")).toBeInTheDocument();
      await userEvent.click(planButton());
      expect(mockPush.mock.lastCall?.[0]).toContain("startDate=2027-01-09");
    });

    it("이동수단의 마지막 하나는 꺼지지 않는다", async () => {
      setup([item("1"), item("2")]);

      await userEvent.click(button("자동차"));
      expect(button("자동차")).toHaveAttribute("aria-pressed", "true");
      expect(notice()?.text).toBe("이동 수단은 하나 이상 골라야 해요");

      await userEvent.click(button("대중교통"));
      await userEvent.click(button("자동차"));
      expect(trip().travelModes).toEqual(["TRANSIT"]);
    });

    it("날짜를 바꾸면 모든 날의 출발 시각이 비워진다", async () => {
      setup([item("1"), item("2")]);
      await userEvent.selectOptions(time(1), "10:00");
      await userEvent.click(button("2일차 출발 시각 30분 늦추기"));
      expect(time(1)).toHaveValue("10:00");
      expect(time(2)).toHaveValue("09:30");

      await userEvent.click(button("1월 9–10일 · 1박 2일"));
      await userEvent.click(button(/1월 12일/));
      await userEvent.click(button(/1월 13일/));

      expect(button("1월 12–13일 · 1박 2일")).toHaveFocus();
      expect(time(1)).toHaveValue("09:00");
      expect(time(2)).toHaveValue("09:00");
    });

    it("날짜를 비우면 출발 시각도 비워지고 나머지 조건은 그대로다", async () => {
      setup([item("1"), item("2")]);
      await userEvent.selectOptions(time(1), "10:00");
      await userEvent.click(button("2일차 출발 시각 30분 늦추기"));

      await userEvent.click(button("1월 9–10일 · 1박 2일"));
      await userEvent.click(button("날짜 비우기"));

      expect(button("날짜를 골라 주세요")).toHaveFocus();
      expect(trip()).toEqual({ ...EMPTY_TRIP, ...TRIP, tripDate: null });
      expect(time(1)).toHaveValue("09:00");
      expect(screen.getByText("날짜를 고르면 보여요")).toBeInTheDocument();
      expect(useBasketStore.getState().items).toHaveLength(2);
    });

    it("다른 여행에서 정한 둘째 날 출발 시각은 쓰지 않는다", () => {
      useDayStartStore.getState().set("YEONGJU|2027-01-09|1", ["11:00"]);
      setup([item("1"), item("2")]);

      expect(time(2)).toHaveValue("09:00");
    });

    it.each([
      [true, BASKET_WAITING],
      [false, BASKET_BUSY],
    ])(
      "막힌 동안 누르면 바꾸지 않고 까닭을 알린다(답 기다림 %s)",
      async (awaitingReply, text) => {
        setup([item("1"), item("2")]);
        act(() => useDamiStore.setState({ pending: true, awaitingReply }));

        expect(button("아이와 함께")).toHaveAttribute("aria-disabled", "true");
        await userEvent.click(button("아이와 함께"));
        expect(notice()?.text).toBe(text);
        act(() => useNoticeStore.setState({ notice: null }));
        await userEvent.selectOptions(time(1), "10:00");
        expect(notice()?.text).toBe(text);
        act(() => useNoticeStore.setState({ notice: null }));
        await userEvent.click(button("대중교통"));
        expect(notice()?.text).toBe(text);
        act(() => useNoticeStore.setState({ notice: null }));
        await userEvent.click(button("1월 9–10일 · 1박 2일"));
        expect(notice()?.text).toBe(text);
        expect(
          screen.queryByRole("region", { name: "여행 날짜 고르기" }),
        ).toBeNull();

        expect(trip()).toEqual({ ...EMPTY_TRIP, ...TRIP });
        expect(time(1)).toHaveValue("09:00");
      },
    );

    it("열어 둔 사이 날이 바뀌면 지난 날짜로 정하지 않고 알린다", async () => {
      setup([item("1"), item("2")], { ...TRIP, tripDate: null });
      await userEvent.click(button("날짜를 골라 주세요"));
      vi.setSystemTime(new Date("2027-01-05T00:10:00"));

      await userEvent.click(button(/1월 4일/));
      await userEvent.click(button(/1월 5일/));

      expect(trip().tripDate).toBeNull();
      expect(notice()?.text).toMatch(/지난 날/);
      expect(button(/1월 4일/)).toBeDisabled();
    });

    it.each([
      [
        "달력을 다시 열면",
        async () => {
          await userEvent.click(button("날짜를 골라 주세요"));
          await userEvent.click(button("날짜를 골라 주세요"));
        },
      ],
      [
        "화면으로 돌아오면",
        async () => {
          act(() => void document.dispatchEvent(new Event("visibilitychange")));
        },
      ],
    ])("%s 지난 날이 막힌다", async (_, comeBack) => {
      setup([item("1"), item("2")], { ...TRIP, tripDate: null });
      await userEvent.click(button("날짜를 골라 주세요"));
      expect(button(/1월 4일/)).toBeEnabled();
      vi.setSystemTime(new Date("2027-01-05T00:10:00"));

      await comeBack();

      expect(button(/1월 4일/)).toBeDisabled();
    });

    it("막힌 동안에도 빼기와 우선순위, 머무는 시간은 바꾼다", async () => {
      setup([item("1"), item("2"), item("3")]);
      act(() => useDamiStore.setState({ pending: true, awaitingReply: true }));

      await open("1");
      await userEvent.click(button("꼭 가기"));
      await userEvent.click(button("장소1 머무는 시간 10분 늘리기"));
      await userEvent.click(button("장소2 바구니에서 빼기"));

      expect(useBasketStore.getState().items).toMatchObject([
        { priority: "MUST", desiredStayMinutes: 70 },
        { content: { id: "3" } },
      ]);
    });
  });

  describe("예상 시간표", () => {
    it("머무는 시간만 이은 시각과 직선거리, 끝나는 시각을 보인다", async () => {
      setup([item("1", { desiredStayMinutes: 90 }), item("2")], {
        ...TRIP,
        departTime: "10:00",
      });

      const list = within(screen.getByRole("list", { name: "예상 시간표" }));
      expect(list.getByText("10:00")).toBeInTheDocument();
      expect(list.getByText("11:30")).toBeInTheDocument();
      expect(list.getByText("직선 약 1.1km")).toBeInTheDocument();
      expect(
        screen.getByText("모두 돌면 끝나는 시간").parentElement,
      ).toHaveTextContent("12:30");
      expect(
        screen.getByText(/이동·식사 시간은 빠져 있어요/),
      ).toBeInTheDocument();
    });

    it("하루를 넘기면 시각 대신 넘긴다고 적는다", () => {
      setup([
        item("1", { desiredStayMinutes: 480 }),
        item("2", { desiredStayMinutes: 480 }),
      ]);

      expect(
        screen.getByText("머무는 시간만 더해도 하루를 넘겨요"),
      ).toBeInTheDocument();
      expect(
        screen.getByText("머무는 시간 16시간 · 이동·식사 시간은 빠져 있어요"),
      ).toBeInTheDocument();
      expect(screen.queryByText("모두 돌면 끝나는 시간")).toBeNull();
    });

    it("상세에서 담아 기본 시간을 모르는 곳은 물어서 보이고, 거기서 10분을 더한다", async () => {
      getContentSummaries.mockResolvedValue([
        content("1", { defaultStayMinutes: 120 }),
      ]);
      setup([item("1", {}, { defaultStayMinutes: undefined }), item("2")]);
      expect(rowOf("1")).toHaveTextContent("1시간 머물기");

      await waitFor(() => expect(rowOf("1")).toHaveTextContent("2시간 머물기"));
      await open("1");
      expect(screen.getByText("장소 기본값이에요")).toBeInTheDocument();
      await userEvent.click(button("장소1 머무는 시간 10분 늘리기"));

      expect(useBasketStore.getState().items[0].desiredStayMinutes).toBe(130);
      expect(screen.queryByText("장소 기본값이에요")).toBeNull();
    });

    it("기본 시간을 받기 전에는 임시 시간에서 바꾸지 못하고, 실패하면 다시 묻는다", async () => {
      let fail: (error: Error) => void = () => {};
      getContentSummaries.mockReturnValueOnce(
        new Promise((_, reject) => {
          fail = reject;
        }),
      );
      setup([item("1", {}, { defaultStayMinutes: undefined }), item("2")]);
      const stay = () => useBasketStore.getState().items[0].desiredStayMinutes;
      const longer = () => button("장소1 머무는 시간 10분 늘리기");
      await open("1");

      await userEvent.click(longer());
      expect(stay()).toBeNull();
      expect(screen.queryByText("장소 기본값이에요")).toBeNull();

      await act(async () => fail(new Error("실패")));
      await screen.findByText("장소 기본값을 불러오지 못했어요");
      await userEvent.click(longer());
      expect(stay()).toBeNull();

      getContentSummaries.mockResolvedValue([
        content("1", { defaultStayMinutes: 120 }),
      ]);
      await userEvent.click(button("장소1 장소 기본값 다시 시도"));
      await screen.findByText("장소 기본값이에요");
      await userEvent.click(longer());
      expect(stay()).toBe(130);
    });

    it("한 번에 한 곳만 펼친다", async () => {
      setup([item("1"), item("2")]);

      await open("1");
      await open("2");
      expect(rowOf("1")).toHaveAttribute("aria-expanded", "false");
      expect(rowOf("2")).toHaveAttribute("aria-expanded", "true");
      await open("2");
      expect(rowOf("2")).toHaveAttribute("aria-expanded", "false");
    });

    it("여기서 출발은 순서를 바꾸지 않고 한 곳에만 표시한다", async () => {
      setup([item("1"), item("2"), item("3")]);

      await open("3");
      await userEvent.click(button("장소3 여기서 출발"));
      await open("2");
      await userEvent.click(button("장소2 여기서 출발"));

      expect(ids()).toEqual(["1", "2", "3"]);
      expect(
        useBasketStore.getState().items.map((i) => i.isStart ?? false),
      ).toEqual([false, true, false]);
      await userEvent.click(button("장소2 출발 장소 해제"));
      expect(useBasketStore.getState().items.some((i) => i.isStart)).toBe(
        false,
      );
    });
  });

  describe("빼기와 비우기", () => {
    it("뺀 곳을 있던 자리에 되돌리고, 포커스를 잃지 않는다", async () => {
      setup([item("1"), item("2", { priority: "MUST" }), item("3")]);

      await userEvent.click(button("장소2 바구니에서 빼기"));
      expect(ids()).toEqual(["1", "3"]);
      expect(notice()?.text).toBe("장소2를 뺐어요");
      await waitFor(() => expect(rowOf("3")).toHaveFocus());

      await undo();
      expect(ids()).toEqual(["1", "2", "3"]);
      expect(useBasketStore.getState().items[1].priority).toBe("MUST");
      expect(rowOf("2")).toHaveFocus();
      expect(notice()?.text).toBe("되돌렸어요");
    });

    it("이어서 뺀 곳은 한 번에 되돌린다", async () => {
      setup([item("1", { priority: "MUST" }), item("2"), item("3")]);

      await userEvent.click(button("장소1 바구니에서 빼기"));
      await userEvent.click(button("장소2 바구니에서 빼기"));
      expect(notice()?.text).toBe("2곳을 뺐어요");
      await undo();

      expect(ids()).toEqual(["1", "2", "3"]);
      expect(useBasketStore.getState().items[0].priority).toBe("MUST");
    });

    it("알림이 사라진 뒤에 뺀 곳은 앞서 뺀 곳과 묶지 않는다", async () => {
      setup([item("1"), item("2"), item("3")]);

      await userEvent.click(button("장소1 바구니에서 빼기"));
      act(() => useNoticeStore.setState({ notice: null }));
      await userEvent.click(button("장소2 바구니에서 빼기"));
      expect(notice()?.text).toBe("장소2를 뺐어요");
      await undo();

      expect(ids()).toEqual(["2", "3"]);
    });

    it("여러 지역이 섞여 있으면 그 지역의 마지막 곳도 되돌린다", async () => {
      setup([
        item("1"),
        item("3", { priority: "MUST" }, { region: "YEONGJU" }),
        item("2"),
      ]);

      await userEvent.click(button("장소3 바구니에서 빼기"));
      await undo();

      expect(ids()).toEqual(["1", "3", "2"]);
      expect(useBasketStore.getState().items[1].priority).toBe("MUST");
    });

    it("되돌리는 사이 다른 곳을 출발지로 정했으면 그쪽을 따른다", async () => {
      setup([item("1", { isStart: true }), item("2"), item("3")]);

      await userEvent.click(button("장소1 바구니에서 빼기"));
      await open("2");
      await userEvent.click(button("장소2 여기서 출발"));
      await undo();

      expect(ids()).toEqual(["1", "2", "3"]);
      expect(
        useBasketStore.getState().items.map((i) => i.isStart ?? false),
      ).toEqual([false, true, false]);
    });

    it.each(["장소2 바구니에서 빼기", "전체 비우기"])(
      "%s 뒤에 로그아웃했으면 되살리지 않는다",
      async (name) => {
        useDamiStore.setState({ owner: "member-a" });
        setup([item("1"), item("2")]);
        await userEvent.click(button(name));
        act(() => {
          useDamiStore.getState().release();
          useBasketStore.getState().release();
        });

        await undo();

        expect(ids()).toEqual([]);
        expect(localStorage.getItem("pick-trip-basket")).toBeNull();
      },
    );

    it("저장하지 못하면 그대로 두고 알린다", async () => {
      setup([item("1"), item("2")]);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("용량 초과");
      });

      await userEvent.click(button("장소2 바구니에서 빼기"));

      expect(ids()).toEqual(["1", "2"]);
      expect(notice()?.text).toMatch(/바꾸지 못했어요/);
    });

    it("다른 탭에서 담은 곳을 덮지 않는다", async () => {
      setup([item("1"), item("2")]);
      localStorage.setItem(
        "pick-trip-basket",
        JSON.stringify([item("1"), item("2"), item("3")]),
      );

      await userEvent.click(button("장소2 바구니에서 빼기"));

      expect(ids()).toEqual(["1", "3"]);
    });

    it("마지막 곳을 뺀 뒤 다른 지역으로 바꿨으면 되돌리지 않는다", async () => {
      setup([item("1")]);
      await userEvent.click(button("장소1 바구니에서 빼기"));
      await act(async () => {
        await useDamiStore.getState().prepareRegion("YEONGJU");
      });

      await undo();

      expect(ids()).toEqual([]);
      expect(notice()?.text).toBe("그사이 바구니가 바뀌어 되돌리지 않았어요");
    });

    it("모두 비우고, 되돌리면 섞여 있던 지역까지 그대로 돌아온다", async () => {
      setup([item("1"), item("2", {}, { region: "YEONGJU" })]);

      await userEvent.click(button("전체 비우기"));
      expect(screen.getByText("바구니가 비어 있어요")).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole("heading", { level: 1 })).toHaveFocus(),
      );
      await undo();

      expect(ids()).toEqual(["1", "2"]);
      expect(rowOf("1")).toHaveFocus();
    });

    it("비운 뒤 새로 담았으면 되돌려도 새로 담은 곳을 지킨다", async () => {
      setup([item("1"), item("2")]);
      await userEvent.click(button("전체 비우기"));
      act(() => useBasketStore.getState().save([item("5")]));

      await undo();

      expect(ids()).toEqual(["1", "2", "5"]);
    });
  });

  describe("비슷한 곳으로 바꾸기", () => {
    const replace = async (id: string) => {
      await open(id);
      await userEvent.click(button(`장소${id} 비슷한 곳으로 바꾸기`));
    };
    const answerLater = () => {
      let resolve: (contents: Content[]) => void = () => {};
      getRecommendations.mockReturnValue(
        new Promise((done) => {
          resolve = done;
        }),
      );
      return (contents: Content[]) => act(async () => resolve(contents));
    };

    it("같은 조건으로 묻고 바꾼 뒤 되돌릴 수 있다", async () => {
      getRecommendations.mockResolvedValue([content("9")]);
      setup([item("1"), item("2", { isStart: true })], {
        ...TRIP,
        companion: "WITH_KIDS",
      });

      await replace("2");

      expect(getRecommendations).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          region: "HADONG",
          nights: 1,
          travelDate: "2027-01-09",
          conditions: ["WITH_KIDS"],
          category: "CULTURE",
          excludeContentIds: ["1", "2"],
        }),
      );
      await waitFor(() => expect(ids()).toEqual(["1", "9"]));
      expect(notice()?.text).toBe("비슷한 곳으로 바꿨어요");
      await waitFor(() => expect(rowOf("9")).toHaveFocus());
      expect(rowOf("9")).toHaveAttribute("aria-expanded", "false");

      await undo();
      expect(ids()).toEqual(["1", "2"]);
      expect(useBasketStore.getState().items[1].isStart).toBe(true);
      expect(rowOf("2")).toHaveFocus();
    });

    it("기다리는 동안 다른 곳을 보고 있었으면 포커스를 끌고 가지 않는다", async () => {
      const finish = answerLater();
      setup([item("1"), item("2")]);
      await replace("2");
      await userEvent.click(document.body);
      expect(document.body).toHaveFocus();

      await finish([content("9")]);

      expect(ids()).toEqual(["1", "9"]);
      expect(document.body).toHaveFocus();
    });

    it("찾는 중에 다른 화면에 다녀와도 막혀 있고 한 번만 묻는다", async () => {
      const finish = answerLater();
      const { unmount } = setup([item("1"), item("2")]);
      await replace("2");
      unmount();
      setup([item("1"), item("2")]);
      await open("2");

      const searching = button("장소2 비슷한 곳 찾는 중");
      expect(searching).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(searching);
      expect(getRecommendations).toHaveBeenCalledOnce();

      await finish([content("9")]);
      expect(ids()).toEqual(["1", "9"]);
    });

    it("찜에서 담아 분류가 없으면 알아낸 분류로 묻는다", async () => {
      getContentSummaries.mockResolvedValue([
        content("2", { category: "FOOD" }),
      ]);
      getRecommendations.mockResolvedValue([]);
      setup([
        item("1"),
        item("2", {}, { category: undefined, defaultStayMinutes: undefined }),
      ]);
      await open("2");
      await screen.findByRole("button", { name: "장소2 비슷한 곳으로 바꾸기" });
      await userEvent.click(button("장소2 비슷한 곳으로 바꾸기"));

      expect(getRecommendations).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ category: "FOOD" }),
      );
    });

    it.each([
      ["없으면", () => Promise.resolve([]), "바꿀 만한 장소가 없어요"],
      [
        "실패하면",
        () => Promise.reject(new Error("실패")),
        "잠시 후 다시 시도해 주세요",
      ],
    ])("%s 알리고 그대로 둔다", async (_, answer, text) => {
      getRecommendations.mockImplementation(answer);
      setup([item("1"), item("2")]);

      await replace("2");

      await waitFor(() => expect(notice()?.text).toBe(text));
      expect(ids()).toEqual(["1", "2"]);
    });

    it("찾는 동안 다른 줄도 바꿀 수 없고, 그사이 비우면 아무것도 담기지 않는다", async () => {
      const finish = answerLater();
      setup([item("1"), item("2")]);
      await replace("2");
      await replace("1");
      expect(getRecommendations).toHaveBeenCalledOnce();

      await userEvent.click(button("전체 비우기"));
      await finish([content("9")]);

      expect(ids()).toEqual([]);
      expect(notice()?.text).toBe("바구니를 비웠어요");
    });
  });

  describe("여러 지역", () => {
    const mixed = () => [
      item("1"),
      item("2"),
      item("3", {}, { region: "YEONGJU" }),
    ];

    it("하나를 고르기 전에는 만들 수 없고, 고르면 나머지만 빠진다", async () => {
      setup(mixed());

      expect(planButton()).toBeDisabled();
      expect(
        screen.getByText("어느 지역으로 갈지 먼저 골라 주세요"),
      ).toBeInTheDocument();
      await userEvent.click(button("하동 2곳"));
      await userEvent.click(button("하동만 남기기"));

      await waitFor(() => expect(ids()).toEqual(["1", "2"]));
      expect(planButton()).toBeEnabled();
      expect(screen.queryByRole("button", { name: "하동 2곳" })).toBeNull();
      expect(notice()?.text).toBe("하동만 남기고 1곳을 뺐어요");
      await waitFor(() =>
        expect(screen.getByRole("heading", { level: 1 })).toHaveFocus(),
      );
    });

    it.each([
      [true, BASKET_WAITING],
      [false, BASKET_BUSY],
    ])(
      "막힌 동안에는 고르지 못하고 까닭을 알린다(답 기다림 %s)",
      async (awaitingReply, text) => {
        setup(mixed());
        act(() => useDamiStore.setState({ pending: true, awaitingReply }));

        expect(button("하동 2곳")).toHaveAttribute("aria-disabled", "true");
        await userEvent.click(button("하동 2곳"));

        expect(notice()?.text).toBe(text);
        expect(screen.queryByRole("alertdialog")).toBeNull();
        expect(ids()).toEqual(["1", "2", "3"]);
      },
    );

    it("그만두면 그대로 둔다", async () => {
      setup(mixed());

      await userEvent.click(button("영주 1곳"));
      await userEvent.click(button("그대로 두기"));

      expect(ids()).toEqual(["1", "2", "3"]);
      expect(trip().region).toBe("HADONG");
    });
  });

  describe("일정 만들기", () => {
    it("두 곳이 안 되면 꺼지고 까닭을 적는다", () => {
      setup([item("1")]);

      expect(planButton()).toBeDisabled();
      expect(planButton()).toHaveTextContent("1곳 · 꼭 가기 0");
      expect(
        screen.getByText("2곳 이상 담으면 일정을 만들 수 있어요"),
      ).toBeInTheDocument();
    });

    it.each([
      ["없으면", null],
      ["지났으면", { startDate: "2027-01-05", nights: 1 }],
    ])("날짜가 %s 창을 거쳐 달력으로 데려간다", async (_, tripDate) => {
      setup([item("1"), item("2")], { ...TRIP, tripDate });
      vi.setSystemTime(new Date("2027-01-06T09:00:00"));

      await userEvent.click(planButton());
      const dialog = within(screen.getByRole("alertdialog"));
      expect(dialog.getByText("날짜를 선택해 주세요")).toBeInTheDocument();
      await userEvent.click(
        dialog.getByRole("button", { name: "날짜 선택하기" }),
      );

      expect(mockPush).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(
          screen.getByRole("region", { name: "여행 날짜 고르기" }),
        ).toHaveFocus(),
      );
    });

    it("날짜 안내를 닫으면 누른 버튼으로 돌아간다", async () => {
      setup([item("1"), item("2")], { ...TRIP, tripDate: null });

      await userEvent.click(planButton());
      await userEvent.click(button("닫기"));

      await waitFor(() => expect(planButton()).toHaveFocus());
    });

    it("정한 조건을 모두 넘긴다", async () => {
      setup([item("1", { priority: "MUST" }), item("2", { isStart: true })], {
        ...TRIP,
        companion: "WITH_KIDS",
        styles: ["FOOD_FOCUSED"],
        travelModes: ["CAR", "TRANSIT"],
        departTime: "08:00",
      });
      const { turn } = useItineraryDraftStore.getState();
      await userEvent.selectOptions(time(2), "10:00");
      expect(planButton()).toHaveTextContent("2곳 · 꼭 가기 1");

      await userEvent.click(planButton());

      const url = new URL(mockPush.mock.lastCall?.[0], "http://localhost");
      expect(url.pathname).toBe("/itinerary");
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        regions: "HADONG",
        startDate: "2027-01-09",
        nights: "1",
        companions: "WITH_KIDS,FOOD_FOCUSED",
      });
      expect(takePendingGenerate()).toEqual({
        mode: "STRICT",
        travelModes: ["CAR", "TRANSIT"],
        startContentId: "2",
        dayStartTimes: ["08:00", "10:00"],
      });
      expect(useItineraryDraftStore.getState().turn).toBe(turn + 1);
    });

    it("동의하기 전에는 바구니에 그대로 있고, 동의하면 이어서 만들러 간다", async () => {
      revokeAiConsent();
      setup([item("1"), item("2")]);
      const { turn } = useItineraryDraftStore.getState();

      await userEvent.click(planButton());
      expect(
        screen.getByRole("dialog", { name: "AI로 일정을 만들기 전에" }),
      ).toBeInTheDocument();
      await passDoubleTap();
      await userEvent.click(button("나중에"));

      expect(mockPush).not.toHaveBeenCalled();
      expect(hasPendingGenerate()).toBe(false);
      expect(useItineraryDraftStore.getState().turn).toBe(turn);

      await userEvent.click(planButton());
      await passDoubleTap();
      await userEvent.click(button("동의하고 시작"));
      expect(mockPush).toHaveBeenCalledOnce();
      expect(hasPendingGenerate()).toBe(true);
    });

    it("날짜가 없으면 동의보다 날짜를 먼저 묻는다", async () => {
      revokeAiConsent();
      setup([item("1"), item("2")], { ...TRIP, tripDate: null });
      await userEvent.click(planButton());
      expect(screen.getByText("날짜를 선택해 주세요")).toBeInTheDocument();
      expect(useAiConsentStore.getState().request).toBeNull();
    });

    it("비로그인 예시는 AI를 쓰지 않으므로 묻지 않는다", async () => {
      revokeAiConsent();
      auth.status = "unauthenticated";
      setup([item("1"), item("2")]);
      await userEvent.click(planButton());
      expect(mockPush).toHaveBeenCalledOnce();
    });

    it("여행 지역이 바구니와 다르게 남아 있으면 담은 곳의 지역으로 만든다", async () => {
      setup([item("1"), item("2")], { ...TRIP, region: "YEONGJU" });

      await userEvent.click(planButton());

      expect(mockPush.mock.lastCall?.[0]).toContain("regions=HADONG");
    });

    describe("다른 탭에서 바꾸면", () => {
      const changeElsewhere = () => {
        const basketTrip: DamiTrip = {
          ...EMPTY_TRIP,
          region: "HADONG",
          tripDate: { startDate: "2027-02-01", nights: 2 },
          styles: ["FOOD_FOCUSED"],
        };
        localStorage.setItem(
          "pick-trip-trip",
          JSON.stringify({ ...basketTrip, basketTrip }),
        );
        localStorage.setItem(
          "pick-trip-basket",
          JSON.stringify([item("5"), item("6"), item("7")]),
        );
      };

      it("바로 만들지 않고, 화면을 맞춰 보인 뒤 그것으로 만든다", async () => {
        setup([item("1"), item("2")]);
        changeElsewhere();

        await userEvent.click(planButton());
        expect(mockPush).not.toHaveBeenCalled();
        expect(notice()?.text).toMatch(/다른 탭에서 바꾼/);
        expect(rowOf("5")).toBeInTheDocument();
        expect(button("2월 1–3일 · 2박 3일")).toBeInTheDocument();

        await userEvent.click(planButton());
        const url = new URL(mockPush.mock.lastCall?.[0], "http://localhost");
        expect(Object.fromEntries(url.searchParams)).toMatchObject({
          startDate: "2027-02-01",
          nights: "2",
          companions: "FOOD_FOCUSED",
        });
      });

      it.each([
        ["화면으로 돌아올 때", document, "visibilitychange"],
        ["저장된 값이 바뀔 때", window, "storage"],
      ])("%s 맞춘다", (_, target, type) => {
        setup([item("1"), item("2")]);
        changeElsewhere();

        act(() => void target.dispatchEvent(new Event(type)));

        expect(rowOf("7")).toBeInTheDocument();
        expect(button("2월 1–3일 · 2박 3일")).toBeInTheDocument();
      });
    });

    it("답을 기다리는 중에도 만들 수 있다", async () => {
      setup([item("1"), item("2")]);
      act(() => useDamiStore.setState({ pending: true, awaitingReply: true }));

      await userEvent.click(planButton());

      expect(mockPush).toHaveBeenCalledOnce();
    });
  });

  describe("저장하지 않은 일정", () => {
    const data: ItineraryGenerateResponse = {
      title: "하동 여행",
      region: "HADONG",
      travelDate: "2027-01-09",
      duration: 2,
      days: [],
      adjustments: [],
      variants: [],
      suggestions: [],
    };
    const draft = (phase: DraftPhase) =>
      useItineraryDraftStore.setState({ phase });

    it("있으면 이어 볼 수 있다", () => {
      draft({ status: "preview", data });
      setup([item("1"), item("2")]);

      expect(
        screen.getByText("저장하지 않은 일정이 있어요"),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "이어 보기" })).toHaveAttribute(
        "href",
        "/itinerary",
      );
    });

    it("없으면 보이지 않는다", () => {
      setup([item("1"), item("2")]);

      expect(screen.queryByRole("link", { name: "이어 보기" })).toBeNull();
    });

    it("누구인지 확인하기 전에는 만들어 둔 일정을 비우지 않는다", async () => {
      // 회원이면 일정 화면에서 동의를 묻는다. 거절하면 보던 일정으로 돌아가야 한다.
      revokeAiConsent();
      auth.status = "loading";
      draft({ status: "preview", data });
      setup([item("1"), item("2")]);

      await userEvent.click(planButton());

      expect(mockPush).toHaveBeenCalledOnce();
      expect(hasPendingGenerate()).toBe(true);
      expect(useItineraryDraftStore.getState().phase.status).toBe("preview");
    });

    it("비회원의 예시는 확인하기 전에도 비운다. 남기면 새로 만들지 않고 옛 예시를 보인다", async () => {
      auth.status = "loading";
      draft({ status: "loginPreview", data });
      setup([item("1"), item("2")]);

      await userEvent.click(planButton());

      expect(useItineraryDraftStore.getState().phase.status).toBe("idle");
    });

    it("저장하는 중에는 새로 만들지 않는다", async () => {
      draft({ status: "saving", data });
      setup([item("1"), item("2")]);

      await userEvent.click(planButton());

      expect(mockPush).not.toHaveBeenCalled();
      expect(useItineraryDraftStore.getState().phase.status).toBe("saving");
      expect(notice()?.text).toMatch(/저장하는 중/);
    });
  });

  describe("지도", () => {
    it("담은 순서의 번호 핀을 놓고, 우선순위를 바꿔도 다시 맞추지 않는다", async () => {
      const { unmount } = setup([item("1"), item("2")]);
      expect(scene()).toMatchObject({
        owner: "basket",
        pins: [{ number: 1 }, { number: 2 }],
      });
      const key = scene()?.fit?.key;
      expect(key).toBeTruthy();

      await open("1");
      await userEvent.click(button("꼭 가기"));
      expect(scene()?.fit?.key).toBe(key);

      unmount();
      expect(scene()).toBeNull();
    });

    it("고른 핀의 줄을 보이는 곳으로 옮긴다", () => {
      const scrolled: Element[] = [];
      Element.prototype.scrollIntoView = function scroll() {
        scrolled.push(this);
      };
      setup([item("1"), item("2")]);

      act(() => useMapStageStore.getState().select("2"));

      expect(scrolled).toHaveLength(1);
      expect(scrolled[0]).toHaveAttribute("data-pin-card", "2");
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    });

    it("지도 보기 버튼이 있다", async () => {
      setup([item("1"), item("2")]);

      await userEvent.click(button("지도 보기"));
      await userEvent.click(button("지도 접기"));
      expect(button("지도 보기")).toBeInTheDocument();
    });
  });

  it("둘째 날 출발 시각은 지금 여행의 것으로 적는다", async () => {
    setup([item("1"), item("2")]);

    await userEvent.selectOptions(time(2), "11:00");

    expect(useDayStartStore.getState()).toMatchObject({
      tripKey: tripKeyOf(trip()),
      times: ["11:00"],
    });
  });
});
