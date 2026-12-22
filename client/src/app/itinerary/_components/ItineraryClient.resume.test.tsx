import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import { AuthProvider } from "@/hooks/useAuth";
import { ApiError } from "@/lib/errors";
import { apiClient } from "@/services/apiClient";
import * as basketService from "@/services/basketService";
import * as itineraryService from "@/services/itineraryService";
import { useBasketStore } from "@/stores/basketStore";
import type { ItineraryGenerateResponse } from "@/types/itinerary";
import { ItineraryClient } from "./ItineraryClient";

// 로그인 왕복 뒤의 새 페이지 로드를 재현한다. 바구니 스토어와 AuthProvider는
// 실물을 쓰고, 서버 호출만 mock한다.
vi.mock("@/services/apiClient", () => ({ apiClient: { post: vi.fn() } }));
vi.mock("@/services/basketService");
vi.mock("@/services/itineraryService");
vi.mock("@/hooks/useItineraryMapData", () => ({
  useItineraryMapData: () => ({ days: [] }),
}));

const mockPost = apiClient.post as unknown as Mock;

const storedItem = {
  content: {
    id: "content-1",
    name: "쌍계사",
    region: "HADONG",
    imageUrl: null,
    address: "경남 하동군",
  },
  addedAt: 1,
  priority: "MUST",
  desiredStayMinutes: 90,
};

const days: ItineraryGenerateResponse["days"] = [
  {
    dayId: "day-1",
    dayIndex: 0,
    items: [
      {
        itemId: "i1",
        contentId: "content-1",
        title: "쌍계사",
        order: 0,
        reason: "대표 명소",
        pinned: false,
      },
    ],
  },
];

const generated: ItineraryGenerateResponse = {
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  adjustments: [],
  days,
  variants: [
    {
      label: "자동차 힐링 루트",
      travelMode: "CAR",
      title: "하동 여행",
      days,
      adjustments: [],
      metrics: {
        totalTravelMinutes: null,
        totalWalkingMinutes: null,
        totalTransitCost: null,
        placeCount: null,
        unavailableReasons: {},
      },
    },
  ],
  suggestions: [],
};

const serverBasket = {
  basketId: "basket-1",
  conditions: {
    region: "HADONG" as const,
    travelDate: "2026-08-01",
    duration: 1,
    companions: [],
  },
  items: [],
};

describe("ItineraryClient — 로그인하고 돌아온 경우", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useBasketStore.setState({ items: [], hydrated: false });
    localStorage.setItem(
      "pick-trip-basket",
      JSON.stringify([
        storedItem,
        {
          ...storedItem,
          content: { ...storedItem.content, id: "content-2", name: "화개장터" },
          priority: null,
          desiredStayMinutes: null,
        },
      ]),
    );
  });

  afterEach(() => {
    useBasketStore.getState().release();
    useBasketStore.setState({ hydrated: false });
  });

  it("비회원 때 담은 장소 그대로 일정 생성이 한 번 이어진다", async () => {
    // 바구니가 먼저 로드되고 세션은 나중에 확인되는 실제 순서를 재현한다.
    mockPost.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () => resolve({ data: { accessToken: "access-1", user: null } }),
            20,
          ),
        ),
    );
    vi.mocked(basketService.updateBasketConditions).mockImplementation(
      async (_request, token) => {
        if (!token) throw new ApiError(401, "인증 필요", "AUTH_REQUIRED");
        return serverBasket;
      },
    );
    vi.mocked(basketService.getBasket).mockResolvedValue(serverBasket);
    vi.mocked(itineraryService.generateItinerary).mockResolvedValue(generated);

    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ItineraryClient
            regions="HADONG"
            startDate="2026-08-01"
            nights="1"
            companions=""
            autoResume
          />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole("button", { name: "저장" }),
    ).toBeInTheDocument();
    expect(itineraryService.generateItinerary).toHaveBeenCalledTimes(1);
    expect(basketService.addBasketItem).toHaveBeenCalledTimes(2);
    expect(basketService.addBasketItem).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        contentId: "content-1",
        priority: "MUST_VISIT",
        desiredStayMinutes: 90,
      }),
      "access-1",
    );
    // 세션을 기다렸다가 시작하므로 토큰 없이 나가 거절되는 요청이 없다.
    expect(basketService.updateBasketConditions).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("로그인하지 않고 돌아오면 누르지 않은 생성이 시작되지 않는다", async () => {
    mockPost.mockResolvedValue({ data: { accessToken: null, user: null } });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ItineraryClient
            regions="HADONG"
            startDate="2026-08-01"
            nights="1"
            companions=""
            autoResume
          />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));

    expect(
      await screen.findByRole("button", { name: "일정 생성하기" }),
    ).toBeEnabled();
    expect(basketService.updateBasketConditions).not.toHaveBeenCalled();
  });

  it("비로그인으로 예시 일정을 본 뒤에도 담은 장소가 남아 있다", async () => {
    mockPost.mockResolvedValue({ data: { accessToken: null, user: null } });
    vi.mocked(basketService.updateBasketConditions).mockRejectedValue(
      new ApiError(401, "인증 필요", "AUTH_REQUIRED"),
    );

    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ItineraryClient
            regions="HADONG"
            startDate="2026-08-01"
            nights="1"
            companions=""
          />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "일정 생성하기" }),
    );

    expect(
      await screen.findByRole("link", { name: "로그인하고 계속하기" }),
    ).toBeInTheDocument();
    expect(
      useBasketStore.getState().items.map((item) => item.content.id),
    ).toEqual(["content-1", "content-2"]);
    expect(
      JSON.parse(localStorage.getItem("pick-trip-basket") ?? "[]"),
    ).toHaveLength(2);
  });
});
