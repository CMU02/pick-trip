import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/errors";
import * as basketServiceModule from "@/services/basketService";
import * as itineraryServiceModule from "@/services/itineraryService";
import * as shareServiceModule from "@/services/shareService";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import type {
  Day,
  ItineraryGenerateResponse,
  ItineraryResponse,
} from "@/types/itinerary";
import { ItineraryClient } from "./ItineraryClient";

// useSavedItineraries.add/useBasket.clear를 테스트에서 참조하기 위해
// hoisted mock으로 선언한다.
const {
  mockAddSavedItinerary,
  mockClearBasket,
  mockSaveBasket,
  mockUseItineraryMapData,
  mockBasketState,
} = vi.hoisted(() => ({
  mockAddSavedItinerary: vi.fn(),
  mockClearBasket: vi.fn(),
  mockSaveBasket: vi.fn(),
  mockUseItineraryMapData: vi.fn(),
  // 바구니가 비어 있는 상황(다른 탭에서 비움 등)을 흉내 내는 스위치.
  mockBasketState: { empty: false },
}));

vi.mock("@/services/basketService");
vi.mock("@/services/itineraryService");
vi.mock("@/services/shareService");
// 시간표의 사진과 분류. 여기서는 조회하지 못한 상태로 둔다.
vi.mock("@/services/contentService", () => ({
  getContentById: () => Promise.reject(new Error("offline")),
}));
// 지도 좌표/경로 해석은 별도 훅 테스트에서 검증한다. 기본은 비활성이고,
// 이동 거리 카드를 검증하는 테스트만 경로가 붙은 결과를 돌려준다.
vi.mock("@/hooks/useItineraryMapData", () => ({
  useItineraryMapData: (days: unknown) => mockUseItineraryMapData(days),
}));
// runAuthed는 fn을 그대로 실행(토큰 없음)해 재시도 없이 최종 결과/에러를 그대로 노출한다.
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    status: "authenticated",
    accessToken: null,
    runAuthed: (fn: (token?: string) => Promise<unknown>) => fn(undefined),
  }),
}));
// Zustand 스토어 하이드레이션 커플링을 제거하기 위해 바구니/저장 훅을 직접 mock한다.
vi.mock("@/hooks/useBasket", () => ({
  useBasket: () => ({
    hydrated: true,
    items: mockBasketState.empty
      ? []
      : [
          {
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
          },
          {
            content: {
              id: "content-2",
              name: "화개장터",
              region: "HADONG",
              imageUrl: null,
              address: "경남 하동군",
            },
            addedAt: 2,
            priority: null,
            desiredStayMinutes: null,
          },
        ],
    clear: mockClearBasket,
    save: mockSaveBasket,
  }),
}));
vi.mock("@/hooks/useSavedItineraries", () => ({
  useSavedItineraries: () => ({ add: mockAddSavedItinerary }),
}));

// ItineraryClient는 useMutation을 사용하므로 로컬 QueryClientProvider로 감싼다.
function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

const mockGenerateDays: ItineraryGenerateResponse["days"] = [
  {
    dayId: "day-1",
    dayIndex: 0,
    items: [
      {
        itemId: "item-1",
        contentId: "content-1",
        title: "쌍계사",
        order: 0,
        reason: "지역 대표 명소",
        pinned: false,
      },
    ],
  },
];

const mockGenerateResponse: ItineraryGenerateResponse = {
  title: "하동 1박 2일 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  adjustments: [],
  days: mockGenerateDays,
  // v2: travelModes를 지정하지 않은 실제 응답도 자동차 단일 variants를 채워
  // 보낸다. 최상위 필드와 같은 값을 참조한다.
  variants: [
    {
      label: "자동차 힐링 루트",
      travelMode: "CAR",
      title: "하동 1박 2일 여행",
      days: mockGenerateDays,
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

const mockSavedResponse: ItineraryResponse = {
  itineraryId: "itinerary-1",
  title: mockGenerateResponse.title,
  region: mockGenerateResponse.region,
  travelDate: mockGenerateResponse.travelDate,
  duration: mockGenerateResponse.duration,
  lastModifiedAt: "2026-08-01T00:00:00Z",
  days: mockGenerateResponse.days,
};

describe("ItineraryClient", () => {
  const mockUpdateBasketConditions = vi.mocked(
    basketServiceModule.updateBasketConditions,
  );
  const mockAddBasketItem = vi.mocked(basketServiceModule.addBasketItem);
  const mockGetBasket = vi.mocked(basketServiceModule.getBasket);
  const mockRemoveBasketItem = vi.mocked(basketServiceModule.removeBasketItem);
  const mockGenerateItinerary = vi.mocked(
    itineraryServiceModule.generateItinerary,
  );
  const mockSaveItinerary = vi.mocked(itineraryServiceModule.saveItinerary);

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockBasketState.empty = false;
    vi.clearAllMocks();
    mockUseItineraryMapData.mockReturnValue({ status: "ready", days: [] });
    // 대부분의 테스트는 reconcile 자체가 아니라 그 이후 흐름을 검증하므로,
    // 서버 바구니가 비어있다고 가정해 기존과 동일하게 로컬 항목이 전부
    // addBasketItem으로 추가되게 한다. reconcile 자체를 검증하는 테스트는
    // 이 기본값을 개별적으로 덮어쓴다.
    mockGetBasket.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
  });

  it("일정 만들기 클릭 시 바구니/조건을 서버에 동기화한 뒤 generate를 호출하고 미리보기를 표시한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    await waitFor(() => {
      expect(mockGenerateItinerary).toHaveBeenCalled();
    });

    expect(mockUpdateBasketConditions).toHaveBeenCalledWith(
      expect.objectContaining({
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
      }),
      undefined,
    );
    expect(mockAddBasketItem).toHaveBeenCalledTimes(2);
    // 희망 체류시간을 지정한 항목은 desiredStayMinutes를 함께 보낸다.
    expect(mockAddBasketItem).toHaveBeenCalledWith(
      expect.objectContaining({
        contentId: "content-1",
        priority: "MUST_VISIT",
        desiredStayMinutes: 90,
      }),
      undefined,
    );
    // 지정하지 않은 항목은 desiredStayMinutes 필드 자체를 보내지 않는다.
    expect(mockAddBasketItem).toHaveBeenCalledWith(
      expect.not.objectContaining({ desiredStayMinutes: expect.anything() }),
      undefined,
    );

    // save API는 아직 호출되지 않아야 한다 — generate 응답은 미리보기일 뿐이다
    expect(mockSaveItinerary).not.toHaveBeenCalled();
    // generate 성공 시 로컬 바구니(장바구니)는 비운다 — 담아둔 콘텐츠가
    // 생성 이후에도 그대로 남아있던 문제를 해결한다.
    expect(mockClearBasket).toHaveBeenCalledTimes(1);
    expect(screen.getByText("쌍계사")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "저장" })).toBeInTheDocument();
    // variants가 1개뿐이면 고를 필요가 없어 선택 화면 없이 곧바로 결과가 보인다.
    expect(
      screen.queryByText("어떤 루트로 일정을 만들까요?"),
    ).not.toBeInTheDocument();

    // 생성하면서 비운 바구니를 되돌려 놓아야 다시 만들 수 있다.
    await userEvent.click(screen.getByRole("button", { name: "다시 만들기" }));
    expect(mockSaveBasket).toHaveBeenLastCalledWith([
      expect.objectContaining({
        content: expect.objectContaining({ name: "쌍계사" }),
      }),
      expect.anything(),
    ]);
    expect(
      screen.getByRole("button", { name: "일정 만들기" }),
    ).toBeInTheDocument();
  });

  it("시작 장소를 지정해 생성하면 결과 화면에서 그 장소에 출발 배지를 보여준다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.selectOptions(
      await screen.findByLabelText("시작 장소"),
      "쌍계사",
    );
    await userEvent.click(screen.getByRole("button", { name: "일정 만들기" }));

    await waitFor(() => {
      expect(mockGenerateItinerary).toHaveBeenCalledWith(
        expect.objectContaining({ startContentId: "content-1" }),
        undefined,
      );
    });

    expect(await screen.findByText("출발")).toBeInTheDocument();
  });

  it("이동수단별 안(variants)이 여러 개면 먼저 카드 선택 화면이 뜨고, 고른 안의 일정을 결과 화면에서 보여준다", async () => {
    const emptyMetrics = {
      totalTravelMinutes: null,
      totalWalkingMinutes: null,
      totalTransitCost: null,
      placeCount: null,
      unavailableReasons: {},
    };
    const carDays: ItineraryGenerateResponse["days"] = [
      {
        dayId: "day-car-1",
        dayIndex: 0,
        items: [
          {
            itemId: "item-car-1",
            contentId: "content-1",
            title: "쌍계사",
            order: 0,
            reason: "",
            pinned: false,
          },
        ],
      },
    ];
    const transitDays: ItineraryGenerateResponse["days"] = [
      {
        dayId: "day-transit-1",
        dayIndex: 0,
        items: [
          {
            itemId: "item-transit-1",
            contentId: "content-2",
            title: "화개장터",
            order: 0,
            reason: "",
            pinned: false,
          },
        ],
      },
    ];
    const multiVariantResponse: ItineraryGenerateResponse = {
      title: "하동 1박 2일 여행",
      region: "HADONG",
      travelDate: "2026-08-01",
      duration: 1,
      adjustments: [],
      days: carDays,
      variants: [
        {
          label: "자동차 힐링 루트",
          travelMode: "CAR",
          title: "하동 1박 2일 여행",
          days: carDays,
          adjustments: [],
          metrics: emptyMetrics,
        },
        {
          label: "대중교통 힐링 루트",
          travelMode: "TRANSIT",
          title: "하동 1박 2일 여행",
          days: transitDays,
          adjustments: [],
          metrics: emptyMetrics,
        },
      ],
      suggestions: [],
    };

    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(multiVariantResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    // 안이 2개면 결과 화면 대신 먼저 카드 선택 화면이 뜬다 — 결과가 아직 안 보인다.
    expect(
      await screen.findByText("어떤 루트로 일정을 만들까요?"),
    ).toBeInTheDocument();
    expect(screen.queryByText("쌍계사")).not.toBeInTheDocument();
    expect(screen.queryByText("화개장터")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "대중교통 힐링 루트" }),
    );

    // 고른 안(대중교통)의 일정만 결과 화면에 보인다.
    expect(await screen.findByText("화개장터")).toBeInTheDocument();
    expect(screen.queryByText("쌍계사")).not.toBeInTheDocument();
  });

  it("AI가 추가 제안한(addedByAi) 항목에 배지를 보여주고, 클릭하면 저장 전에 지운다", async () => {
    const emptyMetrics = {
      totalTravelMinutes: null,
      totalWalkingMinutes: null,
      totalTransitCost: null,
      placeCount: null,
      unavailableReasons: {},
    };
    const daysWithAiSuggestion: ItineraryGenerateResponse["days"] = [
      {
        dayId: "day-1",
        dayIndex: 0,
        items: [
          {
            itemId: "item-1",
            contentId: "content-1",
            title: "쌍계사",
            order: 0,
            reason: "지역 대표 명소",
            pinned: false,
          },
          {
            itemId: "item-2",
            contentId: "content-2",
            title: "화개장터",
            order: 1,
            reason: "같은 지역의 인기 콘텐츠예요",
            pinned: false,
            addedByAi: true,
          },
        ],
      },
    ];
    const responseWithAiSuggestion: ItineraryGenerateResponse = {
      title: "하동 1박 2일 여행",
      region: "HADONG",
      travelDate: "2026-08-01",
      duration: 1,
      adjustments: [],
      days: daysWithAiSuggestion,
      variants: [
        {
          label: "자동차 힐링 루트",
          travelMode: "CAR",
          title: "하동 1박 2일 여행",
          days: daysWithAiSuggestion,
          adjustments: [],
          metrics: emptyMetrics,
        },
      ],
      suggestions: [],
    };

    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(responseWithAiSuggestion);
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    expect(await screen.findByText("화개장터")).toBeInTheDocument();
    expect(screen.getByText("AI 추천")).toBeInTheDocument();
    expect(screen.getByText("같은 지역의 인기 콘텐츠예요")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "AI 추천 삭제" }));

    // 확인 단계 없이 바로 지워진다.
    expect(screen.queryByText("화개장터")).not.toBeInTheDocument();
    expect(screen.getByText("쌍계사")).toBeInTheDocument();

    // 저장 요청에도 지운 항목이 빠져 있어야 한다.
    await userEvent.click(await screen.findByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );

    await waitFor(() => {
      expect(mockSaveItinerary).toHaveBeenCalledWith(
        expect.objectContaining({
          days: [
            expect.objectContaining({
              items: [expect.objectContaining({ contentId: "content-1" })],
            }),
          ],
        }),
        undefined,
      );
    });
  });

  it("혼잡 기반 순서변경 제안을 수락하면 순서를 바꾸고, 저장 요청에도 바뀐 순서가 실린다", async () => {
    const emptyMetrics = {
      totalTravelMinutes: null,
      totalWalkingMinutes: null,
      totalTransitCost: null,
      placeCount: null,
      unavailableReasons: {},
    };
    const daysWithSuggestion: ItineraryGenerateResponse["days"] = [
      {
        dayId: "day-1",
        dayIndex: 1,
        items: [
          {
            itemId: "item-1",
            contentId: "content-1",
            title: "쌍계사",
            order: 0,
            reason: "",
            pinned: false,
          },
          {
            itemId: "item-2",
            contentId: "content-2",
            title: "화개장터",
            order: 1,
            reason: "",
            pinned: false,
          },
        ],
      },
    ];
    const responseWithSuggestion: ItineraryGenerateResponse = {
      title: "하동 1박 2일 여행",
      region: "HADONG",
      travelDate: "2026-08-01",
      duration: 1,
      adjustments: [],
      days: daysWithSuggestion,
      variants: [
        {
          label: "자동차 힐링 루트",
          travelMode: "CAR",
          title: "하동 1박 2일 여행",
          days: daysWithSuggestion,
          adjustments: [],
          metrics: emptyMetrics,
        },
      ],
      suggestions: [
        {
          type: "CONGESTION_REORDER",
          message:
            "'화개장터'는 지금 시간대가 붐벼요. '쌍계사'를 먼저 가보세요.",
          dayIndex: 1,
          contentId: "content-2",
          swapWithContentId: "content-1",
        },
      ],
    };

    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(responseWithSuggestion);
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    expect(
      await screen.findByText(
        "'화개장터'는 지금 시간대가 붐벼요. '쌍계사'를 먼저 가보세요.",
      ),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "순서 바꾸기" }));

    // 수락한 제안은 배너에서 사라진다.
    expect(
      screen.queryByRole("button", { name: "순서 바꾸기" }),
    ).not.toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );

    await waitFor(() => {
      expect(mockSaveItinerary).toHaveBeenCalledWith(
        expect.objectContaining({
          days: [
            expect.objectContaining({
              items: [
                expect.objectContaining({ contentId: "content-2", order: 0 }),
                expect.objectContaining({ contentId: "content-1", order: 1 }),
              ],
            }),
          ],
        }),
        undefined,
      );
    });
  });

  it("제안이 없으면(suggestions 빈 배열) 혼잡 순서변경 배너를 보여주지 않는다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    await screen.findByText("쌍계사");
    expect(
      screen.queryByRole("button", { name: "순서 바꾸기" }),
    ).not.toBeInTheDocument();
  });

  it("미리보기 사이드바에 Kakao 길찾기 실도로 거리로 '이동 거리 합계' 카드를 표시한다", async () => {
    mockUseItineraryMapData.mockReturnValue({
      status: "ready",
      days: [
        {
          dayIndex: 0,
          points: [
            { lat: 35.1, lng: 127.7, contentId: "content-1", title: "쌍계사" },
            {
              lat: 35.2,
              lng: 127.8,
              contentId: "content-2",
              title: "화개장터",
            },
          ],
          route: {
            totalDistanceMeters: 18_000,
            totalDurationSeconds: 1200,
            segments: [{ distanceMeters: 18_000, durationSeconds: 1200 }],
            path: [
              [127.7, 35.1],
              [127.8, 35.2],
            ],
          },
        },
      ],
    });
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    expect(await screen.findByText("이동 거리 합계")).toBeInTheDocument();
    expect(screen.getByText("18km")).toBeInTheDocument();
    // 산출 기준이 다른 거리를 요약에 나란히 두지 않는다.
    expect(screen.queryByText("총 이동 거리")).not.toBeInTheDocument();
  });

  it("서버 바구니를 로컬 바구니에 맞춰 정리한다: 로컬에 없는 서버 항목은 지우고, 이미 서버에 있는 항목은 다시 추가하지 않는다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    // 서버엔 로컬에도 있는 content-1(이미 있으니 재추가 불필요)과,
    // 로컬 바구니엔 없는 과거 세션 잔재 content-stale(지워져야 함)이 있다.
    mockGetBasket.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [
        {
          itemId: "server-item-1",
          contentId: "content-1",
          title: "쌍계사",
          priority: "MUST_VISIT",
        },
        {
          itemId: "server-item-stale",
          contentId: "content-stale",
          title: "예전에 담았던 콘텐츠",
          priority: "OPTIONAL",
        },
      ],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-2",
      contentId: "content-2",
      title: "화개장터",
      priority: "OPTIONAL",
    });
    mockRemoveBasketItem.mockResolvedValue(undefined);
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    await waitFor(() => {
      expect(mockGenerateItinerary).toHaveBeenCalled();
    });

    // 로컬에 없는 서버 잔재(content-stale)만 지운다.
    expect(mockRemoveBasketItem).toHaveBeenCalledTimes(1);
    expect(mockRemoveBasketItem).toHaveBeenCalledWith(
      "server-item-stale",
      undefined,
    );

    // 이미 서버에 있는 content-1은 다시 추가하지 않고, 서버에 없는
    // content-2만 추가한다.
    expect(mockAddBasketItem).toHaveBeenCalledTimes(1);
    expect(mockAddBasketItem).toHaveBeenCalledWith(
      expect.objectContaining({ contentId: "content-2" }),
      undefined,
    );
  });

  it("이미 담긴 콘텐츠(BASKET_ITEM_DUPLICATE) 오류는 무시하고 generate를 계속 진행한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockRejectedValue(
      new ApiError(
        409,
        "이미 바구니에 담은 콘텐츠입니다.",
        "BASKET_ITEM_DUPLICATE",
        "t-1",
      ),
    );
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    await waitFor(() => {
      expect(mockGenerateItinerary).toHaveBeenCalled();
    });

    expect(screen.getByText("쌍계사")).toBeInTheDocument();
  });

  it("결과 화면 여행 요약의 '담은 콘텐츠' 수는 생성된 일정의 장소 수로 표시한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    // 생성된 일정에는 장소가 1곳뿐 — 바구니(mock 2개)가 아니라 이 값이 나와야 한다.
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await screen.findByRole("button", { name: "저장" });

    const summary = screen.getByText("여행 요약").closest("section");
    expect(summary).not.toBeNull();
    expect(within(summary as HTMLElement).getByText("1개")).toBeInTheDocument();
  });

  it("generate 응답에 adjustments가 있으면 결과 화면에 조정 안내를 노출한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    const adjustments = ["'쌍계사'는 1일차 휴무여서 2일차로 옮겼습니다."];
    mockGenerateItinerary.mockResolvedValue({
      ...mockGenerateResponse,
      adjustments,
      // ItineraryClient는 variants[0]의 adjustments를 그린다 — 최상위만
      // 바꾸면 화면에 반영되지 않는다.
      variants: [{ ...mockGenerateResponse.variants[0], adjustments }],
    });

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    expect(
      await screen.findByText("AI가 일정을 이렇게 조정했어요"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("'쌍계사'는 1일차 휴무여서 2일차로 옮겼습니다."),
    ).toBeInTheDocument();
  });

  it("넣지 못한 장소는 고른 안 기준으로 조정 안내 위에 한 번만 보여주고 저장한 뒤에는 보여주지 않는다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    const [base] = mockGenerateResponse.variants;
    const days: ItineraryGenerateResponse["days"] = [
      {
        dayId: "day-1",
        dayIndex: 1,
        items: [
          mockGenerateDays[0].items[0],
          {
            ...mockGenerateDays[0].items[0],
            itemId: "item-2",
            contentId: "content-2",
            title: "화개장터",
            order: 1,
          },
        ],
      },
    ];
    const unplacedOf = (title: string) => [
      {
        contentId: title,
        title,
        reasonCode: "NO_TIME",
        message: `${title} 사유`,
      },
    ];
    mockGenerateItinerary.mockResolvedValue({
      ...mockGenerateResponse,
      days,
      variants: [
        { ...base, days, unplaced: unplacedOf("자동차에서 빠진 곳") },
        {
          ...base,
          label: "대중교통 힐링 루트",
          travelMode: "TRANSIT",
          days,
          adjustments: ["점심 시간에 맞춰 옮겼습니다."],
          unplaced: unplacedOf("의신마을"),
        },
      ],
      suggestions: [
        {
          type: "CONGESTION_REORDER",
          message: "'화개장터'는 지금 붐벼요.",
          dayIndex: 1,
          contentId: "content-2",
          swapWithContentId: "content-1",
        },
      ],
    });
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "대중교통 힐링 루트" }),
    );

    const heading = await screen.findByRole("heading", {
      name: "일정에 넣지 못한 장소",
    });
    expect(screen.getAllByText("의신마을")).toHaveLength(1);
    expect(screen.getByText("의신마을 사유")).toBeInTheDocument();
    expect(screen.queryByText("자동차에서 빠진 곳")).not.toBeInTheDocument();
    expect(
      heading.compareDocumentPosition(
        screen.getByText("AI가 일정을 이렇게 조정했어요"),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(screen.getAllByText("의신마을")).toHaveLength(1);
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );

    expect(await screen.findByText(/일정을 저장했어요/)).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "일정에 넣지 못한 장소" }),
    ).not.toBeInTheDocument();
  });

  it("순서 변경 제안을 수락해도 넣지 못한 장소 안내가 남는다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    const days: ItineraryGenerateResponse["days"] = [
      {
        ...mockGenerateDays[0],
        items: [
          mockGenerateDays[0].items[0],
          {
            ...mockGenerateDays[0].items[0],
            itemId: "item-2",
            contentId: "content-2",
            title: "화개장터",
            order: 1,
          },
        ],
      },
    ];
    mockGenerateItinerary.mockResolvedValue({
      ...mockGenerateResponse,
      days,
      variants: [
        {
          ...mockGenerateResponse.variants[0],
          days,
          unplaced: [
            {
              contentId: "128503",
              title: "의신마을",
              reasonCode: "CLOSED",
              message: "여행 기간 동안 모두 휴무예요.",
            },
          ],
        },
      ],
      suggestions: [
        {
          type: "CONGESTION_REORDER",
          message: "지금 붐벼요.",
          dayIndex: 0,
          contentId: "content-2",
          swapWithContentId: "content-1",
        },
      ],
    });

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "순서 바꾸기" }),
    );

    expect(screen.getAllByText("의신마을")).toHaveLength(1);
  });

  it("저장 버튼 클릭 시 미리보기 데이터를 SaveItineraryRequest로 변환해 save API를 호출한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await screen.findByRole("button", { name: "저장" });

    await userEvent.click(screen.getByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );

    await waitFor(() => {
      expect(mockSaveItinerary).toHaveBeenCalledWith(
        expect.objectContaining({
          title: mockGenerateResponse.title,
          region: mockGenerateResponse.region,
          travelDate: mockGenerateResponse.travelDate,
          duration: mockGenerateResponse.duration,
          days: [
            expect.objectContaining({
              dayIndex: 0,
              items: [
                expect.objectContaining({
                  contentId: "content-1",
                  order: 0,
                }),
              ],
            }),
          ],
        }),
        undefined,
      );
    });

    expect(await screen.findByText(/일정을 저장했어요/)).toBeInTheDocument();
  });

  it("저장 버튼 클릭 시 일정명 입력 폼이 열리고, 입력을 마치기 전까지는 save API가 호출되지 않는다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "저장" }));

    const titleInput = await screen.findByLabelText("일정명");
    expect(titleInput).toHaveValue(mockGenerateResponse.title);
    expect(mockSaveItinerary).not.toHaveBeenCalled();

    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "나만의 하동 여행");
    await userEvent.click(screen.getByRole("button", { name: "저장하기" }));

    await waitFor(() => {
      expect(mockSaveItinerary).toHaveBeenCalledWith(
        expect.objectContaining({ title: "나만의 하동 여행" }),
        undefined,
      );
    });
  });

  it("생성된 항목의 pinned가 null/undefined여도 저장 요청에는 boolean으로 채워 보낸다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    const daysWithNullPinned: ItineraryGenerateResponse["days"] = [
      {
        ...mockGenerateResponse.days[0],
        items: [
          {
            ...mockGenerateResponse.days[0].items[0],
            // 백엔드가 실제로는 pinned를 null로 내려보내는 경우가 있어 이를 재현한다.
            pinned: null as unknown as boolean,
          },
        ],
      },
    ];
    mockGenerateItinerary.mockResolvedValue({
      ...mockGenerateResponse,
      days: daysWithNullPinned,
      // ItineraryClient는 저장 시 variants[0]의 days를 실어 보낸다 — 최상위만
      // 바꾸면 저장 요청에 반영되지 않는다.
      variants: [
        { ...mockGenerateResponse.variants[0], days: daysWithNullPinned },
      ],
    });
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await screen.findByRole("button", { name: "저장" });

    await userEvent.click(screen.getByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );

    await waitFor(() => {
      expect(mockSaveItinerary).toHaveBeenCalledWith(
        expect.objectContaining({
          days: [
            expect.objectContaining({
              items: [
                expect.objectContaining({
                  contentId: "content-1",
                  pinned: false,
                }),
              ],
            }),
          ],
        }),
        undefined,
      );
    });
  });

  it("generate가 AUTH_REQUIRED로 실패하면 오류 대신 로그인 안내 배너와 바구니 기반 미리보기를 표시한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockRejectedValue(
      new ApiError(401, "로그인이 필요합니다.", "AUTH_REQUIRED"),
    );

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    expect(
      await screen.findByText(/로그인하면 만들 수 있어요/),
    ).toBeInTheDocument();
    // 로그인 전 결과 화면도 preview와 동일한 여행 요약 카드를 보여준다.
    expect(screen.getByText("여행 요약")).toBeInTheDocument();
    // 1일차 탭에는 쌍계사, 2일차 탭으로 넘기면 화개장터가 보인다.
    expect(screen.getByText("쌍계사")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("tab")[1]);
    expect(screen.getByText("화개장터")).toBeInTheDocument();
    expect(screen.queryByText("로그인이 필요합니다.")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "저장" }),
    ).not.toBeInTheDocument();
    const loginLink = screen.getByRole("link", {
      name: "로그인하고 일정 만들기",
    });
    expect(loginLink).toHaveAttribute(
      "href",
      expect.stringContaining("/login?next="),
    );
    expect(decodeURIComponent(loginLink.getAttribute("href") ?? "")).toContain(
      "/itinerary?regions=HADONG",
    );
    expect(
      screen.getByRole("button", { name: "다시 만들기" }),
    ).toBeInTheDocument();
    // 예시일 뿐 일정을 만든 것이 아니므로 담은 곳은 그대로 남는다.
    expect(mockClearBasket).not.toHaveBeenCalled();
  });

  it("v3: 일차 시작 시각을 지정했는데 AUTH_REQUIRED로 실패해도, 로컬 미리보기에 그 시각이 가짜로 반영된다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockRejectedValue(
      new ApiError(401, "로그인이 필요합니다.", "AUTH_REQUIRED"),
    );

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.selectOptions(
      await screen.findByLabelText("1일차"),
      "10:30",
    );
    await userEvent.click(screen.getByRole("button", { name: "일정 만들기" }));

    await screen.findByText("쌍계사");
    // 실제 스케줄러 없이 지정한 시작 시각부터 가짜로 이어 붙인 값이다.
    // 일차 헤더(DayCard "출발")와 장소 카드(PlaceItem) 둘 다에 나온다.
    expect(screen.getAllByText("10:30").length).toBeGreaterThan(0);
  });

  it("v3: 시작 시각을 안 바꾸고 AUTH_REQUIRED로 실패하면, 로컬 미리보기에 방문 시각을 지어내지 않는다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockRejectedValue(
      new ApiError(401, "로그인이 필요합니다.", "AUTH_REQUIRED"),
    );

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "일정 만들기" }));

    // 이동·운영 시간을 모르는 근사치라, 사용자가 시작 시각을 건드리지 않았으면
    // 진짜 일정처럼 보이는 시각표를 만들지 않고 "·" 자리표시만 남긴다.
    await screen.findByText("쌍계사");
    expect(screen.queryByText("09:00")).not.toBeInTheDocument();
    expect(screen.queryByText("출발")).not.toBeInTheDocument();
  });

  it("시작 장소를 지정했는데 AUTH_REQUIRED로 실패하면, 로컬 목데이터 미리보기에는 출발 배지를 붙이지 않는다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockRejectedValue(
      new ApiError(401, "로그인이 필요합니다.", "AUTH_REQUIRED"),
    );

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.selectOptions(
      await screen.findByLabelText("시작 장소"),
      "쌍계사",
    );
    await userEvent.click(screen.getByRole("button", { name: "일정 만들기" }));

    // buildLoginPreviewItinerary(로컬 목데이터)는 startContentId를 반영하지
    // 않고 순번대로 날짜를 배분하므로, 배지를 표시하면 엉뚱한 장소가
    // "출발"로 보일 수 있다 — 이 경로에서는 아예 안 보여야 한다.
    await screen.findByText("쌍계사");
    expect(screen.queryByText("출발")).not.toBeInTheDocument();
  });

  it("로그인 미리보기의 '로그인하고 일정 만들기'은 돌아와 생성을 이어 가는 주소로 보낸다", async () => {
    mockUpdateBasketConditions.mockRejectedValue(
      new ApiError(401, "로그인이 필요합니다.", "AUTH_REQUIRED"),
    );

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    const loginLink = await screen.findByRole("link", {
      name: "로그인하고 일정 만들기",
    });
    // 로그인 복귀용 링크에 resume 표시가 붙는다.
    expect(decodeURIComponent(loginLink.getAttribute("href") ?? "")).toContain(
      "resume=1",
    );
  });

  it("autoResume이면 마운트 직후 자동으로 진짜 생성을 시도한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGetBasket.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockGenerateItinerary.mockResolvedValue({
      title: "하동 여행",
      region: "HADONG",
      travelDate: "2026-08-01",
      duration: 1,
      adjustments: [],
      days: [
        {
          dayId: "day-1",
          dayIndex: 1,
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
      ],
      // itineraryService는 항상 variants를 최소 1개 채워 보장한다 — 이 픽스처도
      // 그 계약을 따라야 ItineraryClient의 activeVariantOf가 정상 동작한다.
      variants: [
        {
          label: "자동차 힐링 루트",
          travelMode: "CAR",
          title: "하동 여행",
          days: [
            {
              dayId: "day-1",
              dayIndex: 1,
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
          ],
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
    });

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
        autoResume
      />,
    );

    // "일정 만들기" 버튼을 누르지 않아도 생성 결과가 나온다.
    expect(
      await screen.findByRole("button", { name: "저장" }),
    ).toBeInTheDocument();
    expect(screen.getByText("쌍계사")).toBeInTheDocument();
    expect(mockGenerateItinerary).toHaveBeenCalledTimes(1);
    // PreGenerateView를 거치지 않는 이 경로도 항상 전체 이동수단을 요청해야
    // 한다 — 빠뜨리면 서버가 CAR 단일 안으로 되돌아가 카드 선택 화면이 다른
    // 경로와 다르게 스킵된다(예전 버그).
    expect(mockGenerateItinerary).toHaveBeenCalledWith(
      { travelModes: ["CAR", "TRANSIT"] },
      undefined,
    );
  });

  it("autoResume인데 바구니가 비어 있으면 generate를 호출하지 않고 임시 옵션을 지운다", async () => {
    mockBasketState.empty = true;
    sessionStorage.setItem(
      "pick-trip:pending-generate-options",
      JSON.stringify({ travelModes: ["CAR"] }),
    );

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
        autoResume
      />,
    );

    await waitFor(() =>
      expect(
        sessionStorage.getItem("pick-trip:pending-generate-options"),
      ).toBeNull(),
    );
    expect(mockUpdateBasketConditions).not.toHaveBeenCalled();
    expect(mockGenerateItinerary).not.toHaveBeenCalled();
    expect(screen.queryByText(/오류|실패/)).not.toBeInTheDocument();
  });

  it("generate가 AUTH_REQUIRED가 아닌 오류로 실패하면 기존처럼 오류 메시지를 표시한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockRejectedValue(
      new ApiError(500, "일시적인 오류가 발생했습니다.", "INTERNAL_ERROR"),
    );

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    expect(
      await screen.findByText("일시적인 오류가 발생했습니다."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "다시 시도" }),
    ).toBeInTheDocument();
    expect(mockClearBasket).not.toHaveBeenCalled();
  });

  it("저장 성공 시 저장한 일정 목록에 요약이 기록된다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );
    await screen.findByText(/일정을 저장했어요/);

    expect(mockAddSavedItinerary).toHaveBeenCalledTimes(1);
    expect(mockAddSavedItinerary).toHaveBeenCalledWith(
      expect.objectContaining({
        itineraryId: mockSavedResponse.itineraryId,
        title: mockSavedResponse.title,
        region: mockSavedResponse.region,
      }),
    );
  });

  it("저장 완료 후 항목을 고정하고 '변경사항 저장'을 누르면 modifyItinerary를 호출한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);
    const mockModifyItinerary = vi.mocked(
      itineraryServiceModule.modifyItinerary,
    );
    mockModifyItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );
    await screen.findByText(/일정을 저장했어요/);

    await userEvent.click(screen.getByRole("button", { name: /고정/ }));

    const saveChangesButton = screen.getByRole("button", {
      name: "변경사항 저장",
    });
    expect(saveChangesButton).toBeEnabled();

    await userEvent.click(saveChangesButton);

    await waitFor(() => {
      expect(mockModifyItinerary).toHaveBeenCalledWith(
        mockSavedResponse.itineraryId,
        expect.objectContaining({
          title: mockSavedResponse.title,
          days: [
            expect.objectContaining({
              dayIndex: 0,
              items: [
                expect.objectContaining({
                  contentId: "content-1",
                  pinned: true,
                }),
              ],
            }),
          ],
        }),
        undefined,
      );
    });
  });

  it("저장 완료 후 공유하기 버튼을 클릭하면 공유 링크를 표시한다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);
    const mockCreateShare = vi.mocked(shareServiceModule.createShare);
    mockCreateShare.mockResolvedValue({
      token: "share-token-1",
      shareUrl: "https://pick-trip.example.com/share/share-token-1",
    });

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );
    await screen.findByText(/일정을 저장했어요/);

    await userEvent.click(screen.getByRole("button", { name: "공유하기" }));

    expect(mockCreateShare).toHaveBeenCalledWith("itinerary-1", undefined);
    expect(
      await screen.findByDisplayValue(
        `${window.location.origin}/share/share-token-1`,
      ),
    ).toBeInTheDocument();
  });

  it("생성 미리보기(저장 전) 화면에 홈으로 이동하는 링크가 있다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await screen.findByRole("button", { name: "저장" });

    const homeLink = screen.getByRole("link", { name: /홈으로 가기/ });
    expect(homeLink).toHaveAttribute("href", "/dashboard");
  });

  it("저장 완료 화면에 홈으로 이동하는 링크가 있다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockResolvedValue(mockGenerateResponse);
    mockSaveItinerary.mockResolvedValue(mockSavedResponse);

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );
    await screen.findByText(/일정을 저장했어요/);

    const homeLink = screen.getByRole("link", { name: /홈으로 가기/ });
    expect(homeLink).toHaveAttribute("href", "/dashboard");
  });

  it("로그인 전 미리보기 화면에는 홈으로 이동하는 링크가 없다", async () => {
    mockUpdateBasketConditions.mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    mockAddBasketItem.mockResolvedValue({
      itemId: "server-item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
    });
    mockGenerateItinerary.mockRejectedValue(
      new ApiError(401, "로그인이 필요합니다.", "AUTH_REQUIRED"),
    );

    renderWithClient(
      <ItineraryClient
        regions="HADONG"
        startDate="2026-08-01"
        nights="1"
        companions=""
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );

    await screen.findByRole("link", { name: "로그인하고 일정 만들기" });

    expect(
      screen.queryByRole("link", { name: /홈으로 가기/ }),
    ).not.toBeInTheDocument();
  });
});

describe("ItineraryClient 지도 스냅샷", () => {
  const mockSaveItinerary = vi.mocked(itineraryServiceModule.saveItinerary);
  const mockModifyItinerary = vi.mocked(itineraryServiceModule.modifyItinerary);

  const days: Day[] = [
    {
      dayId: "day-1",
      dayIndex: 0,
      items: ["content-1", "content-2"].map((contentId, order) => ({
        itemId: `item-${order + 1}`,
        contentId,
        title: contentId,
        order,
        reason: "",
        pinned: false,
      })),
    },
  ];
  const savedResponse: ItineraryResponse = { ...mockSavedResponse, days };
  const movedResponse: ItineraryResponse = {
    ...savedResponse,
    days: [{ ...days[0], items: [days[0].items[1], days[0].items[0]] }],
  };

  // 받은 days 를 그대로 해석해 주는 지도 훅. routed 가 false 면 길찾기가 아직이다.
  let routed = true;
  function resolveMapData(input: Day[]) {
    return {
      status: "ready",
      days: input.map((day) => ({
        dayIndex: day.dayIndex,
        points: day.items.map((item) => ({
          lat: 35.1,
          lng: 127.7,
          contentId: item.contentId,
          title: item.title,
        })),
        route: routed
          ? {
              totalDistanceMeters: 1000,
              totalDurationSeconds: 60,
              segments: [],
              path: [],
            }
          : null,
      })),
    };
  }

  function snapshotOrder() {
    return useItineraryMapSnapshotStore
      .getState()
      .snapshots["itinerary-1"]?.days[0].points.map((p) => p.contentId);
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    useItineraryMapSnapshotStore.setState({ snapshots: {}, hydrated: false });
    mockBasketState.empty = false;
    vi.clearAllMocks();
    routed = true;
    mockUseItineraryMapData.mockImplementation(resolveMapData);
    vi.mocked(basketServiceModule.getBasket).mockResolvedValue({
      basketId: "basket-1",
      conditions: {
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: [],
      },
      items: [],
    });
    vi.mocked(itineraryServiceModule.generateItinerary).mockResolvedValue({
      ...mockGenerateResponse,
      days,
      variants: [{ ...mockGenerateResponse.variants[0], days }],
    });
    mockSaveItinerary.mockResolvedValue(savedResponse);
    mockModifyItinerary.mockResolvedValue(movedResponse);
  });

  async function saveFirst() {
    const client = new QueryClient();
    const ui = () => (
      <QueryClientProvider client={client}>
        <ItineraryClient
          regions="HADONG"
          startDate="2026-08-01"
          nights="1"
          companions=""
        />
      </QueryClientProvider>
    );
    const view = render(ui());
    await userEvent.click(
      await screen.findByRole("button", { name: "일정 만들기" }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "저장" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "저장하기" }),
    );
    await screen.findByText(/일정을 저장했어요/);
    return { rerender: () => view.rerender(ui()) };
  }

  async function moveFirstDownAndSave() {
    await userEvent.click(
      screen.getAllByRole("button", { name: "아래로 이동" })[0],
    );
    await userEvent.click(
      screen.getByRole("button", { name: "변경사항 저장" }),
    );
  }

  it("처음 저장할 때 경로까지 해석돼 있으면 스냅샷을 남긴다", async () => {
    await saveFirst();

    expect(snapshotOrder()).toEqual(["content-1", "content-2"]);
  });

  it("처음 저장할 때 경로를 해석하는 중이면 스냅샷을 남기지 않는다", async () => {
    routed = false;

    await saveFirst();

    expect(snapshotOrder()).toBeUndefined();
  });

  it("순서를 바꿔 저장하면 스냅샷도 새 순서가 된다", async () => {
    await saveFirst();

    await moveFirstDownAndSave();

    await waitFor(() => {
      expect(snapshotOrder()).toEqual(["content-2", "content-1"]);
    });
  });

  it("새 순서의 경로를 아직 모르면 이전 스냅샷을 지운다", async () => {
    await saveFirst();
    routed = false;

    await moveFirstDownAndSave();

    await waitFor(() => {
      expect(snapshotOrder()).toBeUndefined();
    });
  });

  it("저장하는 동안 해석이 끝나면 그 결과로 스냅샷을 남긴다", async () => {
    let finish: (value: ItineraryResponse) => void = () => {};
    mockModifyItinerary.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { rerender } = await saveFirst();
    routed = false;
    await moveFirstDownAndSave();

    routed = true;
    rerender();
    finish(movedResponse);

    await waitFor(() => {
      expect(snapshotOrder()).toEqual(["content-2", "content-1"]);
    });
  });

  it("순서가 그대로면 해석이 덜 됐어도 기존 스냅샷을 지우지 않는다", async () => {
    mockModifyItinerary.mockResolvedValue(savedResponse);
    await saveFirst();
    routed = false;

    await userEvent.click(screen.getAllByRole("button", { name: "고정" })[0]);
    await userEvent.click(
      screen.getByRole("button", { name: "변경사항 저장" }),
    );

    await waitFor(() => {
      expect(mockModifyItinerary).toHaveBeenCalled();
    });
    expect(snapshotOrder()).toEqual(["content-1", "content-2"]);
  });

  it("수정 저장에 실패하면 스냅샷을 건드리지 않는다", async () => {
    mockModifyItinerary.mockRejectedValue(
      new ApiError(500, "저장에 실패했습니다.", "INTERNAL_ERROR"),
    );
    await saveFirst();

    await moveFirstDownAndSave();

    await screen.findByText("저장에 실패했습니다.");
    expect(snapshotOrder()).toEqual(["content-1", "content-2"]);
  });
});
