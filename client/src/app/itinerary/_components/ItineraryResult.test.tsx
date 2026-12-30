import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as baseRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as contentServiceModule from "@/services/contentService";
import { installKakaoMock, uninstallKakaoMock } from "@/test/kakaoMapMock";
import type { Day } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import { ItineraryResult } from "./ItineraryResult";

vi.mock("@/services/contentService");

// 지도 데이터 해석은 별도 훅 테스트에서 검증한다. 여기서는 비활성으로 둔다.
const useItineraryMapData = vi.fn(
  (_days: Day[]): ItineraryMapData => ({ status: "ready", days: [] }),
);
vi.mock("@/hooks/useItineraryMapData", () => ({
  useItineraryMapData: (days: Day[]) => useItineraryMapData(days),
}));

// hideMap=false(standalone)에서 route가 있는 mapData를 넘기면 DayMapPanel이
// 실제 ItineraryMap을 그리므로 카카오 SDK를 모킹해둔다.
vi.mock("@/lib/kakaoMapLoader", () => ({
  loadKakaoMaps: () => Promise.resolve(),
  onKakaoMapsLateReady: () => () => {},
}));

const makeDay = (overrides: Partial<Day> = {}): Day => ({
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
  ],
  ...overrides,
});

// 시간표의 사진(useItemPlaces)이 useQueries를 쓴다.
function render(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return baseRender(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

describe("ItineraryResult", () => {
  beforeEach(() => {
    installKakaoMock();
    vi.mocked(contentServiceModule.getContentById).mockReset();
    vi.mocked(contentServiceModule.getContentById).mockRejectedValue(
      new Error("offline"),
    );
  });
  afterEach(() => {
    uninstallKakaoMock();
  });

  it("선택한 일차 하나만 카드로 렌더하고, 지도(카드 내부)는 없다", () => {
    render(
      <ItineraryResult
        data={{
          days: [
            makeDay({ dayIndex: 1 }),
            makeDay({ dayId: "day-2", dayIndex: 2 }),
          ],
        }}
      />,
    );

    // 일차 카드 헤딩(h3)은 선택된 1개뿐 — "생성된 일정" h2도 사라졌다.
    const headings = screen.getAllByRole("heading");
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("1일차");
  });

  it("탭을 클릭하면 다른 일차 카드로 전환한다", async () => {
    render(
      <ItineraryResult
        data={{
          days: [
            makeDay({ dayIndex: 1 }),
            makeDay({ dayId: "day-2", dayIndex: 2 }),
          ],
        }}
      />,
    );

    expect(screen.getByRole("heading")).toHaveTextContent("1일차");

    await userEvent.click(screen.getAllByRole("tab")[1]);

    expect(screen.getByRole("heading")).toHaveTextContent("2일차");
  });

  it("일자가 없으면 빈 상태 메시지를 표시한다", () => {
    render(<ItineraryResult data={{ days: [] }} />);

    expect(screen.getByText("아직 만든 일정이 없어요")).toBeInTheDocument();
  });

  it("보기만 하는 화면이라 고치거나 저장하는 버튼이 없다", () => {
    render(<ItineraryResult data={{ days: [makeDay()] }} />);

    expect(
      screen.queryByRole("button", { name: /변경사항 저장/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /위로 옮기기$/ }),
    ).not.toBeInTheDocument();
  });

  it("장소 이름은 상세로 가는 링크다", () => {
    render(<ItineraryResult data={{ days: [makeDay()] }} />);

    expect(screen.getByRole("link", { name: "쌍계사" })).toHaveAttribute(
      "href",
      "/contents/content-1",
    );
  });

  it("adjustments가 있으면 조정 안내 배너를 렌더한다", () => {
    render(
      <ItineraryResult
        data={{
          days: [makeDay()],
          adjustments: ["'쌍계사'는 1일차(수)에 휴무여서 2일차로 옮겼습니다."],
        }}
      />,
    );

    expect(
      screen.getByText("AI가 일정을 이렇게 조정했어요"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("'쌍계사'는 1일차(수)에 휴무여서 2일차로 옮겼습니다."),
    ).toBeInTheDocument();
  });

  it("adjustments가 없거나 비면 배너를 렌더하지 않는다", () => {
    render(<ItineraryResult data={{ days: [makeDay()], adjustments: [] }} />);

    expect(
      screen.queryByText("AI가 일정을 이렇게 조정했어요"),
    ).not.toBeInTheDocument();
  });

  const mapDataWithRoute: ItineraryMapData = {
    status: "ready",
    days: [
      {
        dayIndex: 1,
        points: [
          {
            lat: 35.1,
            lng: 127.7,
            contentId: "content-1",
            title: "쌍계사",
          },
        ],
        route: {
          totalDistanceMeters: 5000,
          totalDurationSeconds: 600,
          segments: [],
          path: [],
        },
      },
    ],
  };

  it("실도로 경로가 잡힌 날이 있으면 이동값 기준 안내문을 보여준다", () => {
    render(
      <ItineraryResult
        data={{ days: [makeDay()] }}
        mapData={mapDataWithRoute}
      />,
    );

    expect(
      screen.getByText(/카카오 모빌리티 자동차 길찾기 실제 도로/),
    ).toBeInTheDocument();
  });

  it("경로 데이터가 없으면 이동값 안내문을 보여주지 않는다", () => {
    render(<ItineraryResult data={{ days: [makeDay()] }} />);

    expect(
      screen.queryByText(/카카오 모빌리티 자동차 길찾기 실제 도로/),
    ).not.toBeInTheDocument();
  });

  it("위치를 아는 장소가 하나도 없으면 지도를 두지 않는다", () => {
    render(<ItineraryResult data={{ days: [makeDay()] }} />);

    expect(
      screen.queryByRole("region", { name: "일정 지도" }),
    ).not.toBeInTheDocument();
  });

  it("장소 분류를 조회해 시간표에 넣고, 이미 받은 것이 있으면 조회하지 않는다", async () => {
    const getContentById = vi.mocked(contentServiceModule.getContentById);
    getContentById.mockResolvedValue({
      category: "CULTURE",
      imageUrl: null,
    } as Awaited<ReturnType<typeof contentServiceModule.getContentById>>);

    const { unmount } = render(
      <ItineraryResult data={{ days: [makeDay()] }} />,
    );
    expect(await screen.findByText("문화")).toBeInTheDocument();
    unmount();
    getContentById.mockClear();

    render(
      <ItineraryResult
        data={{ days: [makeDay()] }}
        places={{ "content-1": { imageUrl: null, category: "FOOD" } }}
      />,
    );
    expect(screen.getByText("음식")).toBeInTheDocument();
    expect(getContentById).not.toHaveBeenCalled();
  });

  describe("단독으로 쓸 때(저장한 일정, 공유)", () => {
    const days = [
      makeDay(),
      makeDay({
        dayId: "day-2",
        dayIndex: 2,
        items: [
          { ...makeDay().items[0], itemId: "item-2", contentId: "content-2" },
        ],
      }),
    ];
    const mapData: ItineraryMapData = {
      status: "ready",
      days: days.map(({ dayIndex, items }) => ({
        dayIndex,
        points: [
          {
            lat: 35 + dayIndex / 10,
            lng: 127.7,
            contentId: items[0].contentId,
            title: items[0].title,
          },
        ],
        route: null,
      })),
    };

    it("일차 탭, 시간표, 지도 순으로 읽히고 지도는 하나만 둔다", () => {
      render(<ItineraryResult data={{ days }} mapData={mapData} />);

      const [map, ...others] = screen.getAllByRole("region", {
        name: "일정 지도",
      });
      expect(others).toHaveLength(0);
      const heading = screen.getByRole("heading", { name: "1일차" });
      const isAfter = (a: Element, b: Element) =>
        Boolean(
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
      expect(isAfter(screen.getByRole("tablist"), heading)).toBe(true);
      expect(isAfter(heading, map)).toBe(true);
    });

    it("일차 탭을 누르면 지도도 같은 일차를 보여준다", async () => {
      render(<ItineraryResult data={{ days }} mapData={mapData} />);
      const map = () => screen.getByRole("region", { name: "일정 지도" });

      expect(map()).toHaveTextContent("1일차");
      await userEvent.click(screen.getAllByRole("tab")[1]);
      await waitFor(() => expect(map()).toHaveTextContent("2일차"));
    });

    it("mapData(스냅샷)를 주면 다시 풀지 않고, 없으면 실제 days로 푼다", () => {
      useItineraryMapData.mockClear();
      const { unmount } = render(
        <ItineraryResult data={{ days }} mapData={mapData} />,
      );
      expect(useItineraryMapData).toHaveBeenCalledWith([]);
      unmount();

      useItineraryMapData.mockClear();
      render(<ItineraryResult data={{ days }} />);
      expect(useItineraryMapData).toHaveBeenCalledWith(days);
    });

    it("지도 확대 버튼을 누르면 축소 버튼으로 바뀐다", async () => {
      render(<ItineraryResult data={{ days }} mapData={mapData} />);

      await userEvent.click(screen.getByRole("button", { name: "지도 확대" }));

      expect(
        screen.getByRole("button", { name: "지도 축소" }),
      ).toBeInTheDocument();
    });
  });

  describe("이동 시간 없이 저장된 날", () => {
    const TRAVEL_MISSING = "이동 시간을 모르는 구간은 빼고 이은 시각이에요";
    const [place] = makeDay().items;
    const day = makeDay({
      totalTravelMinutes: null,
      items: [
        { ...place, startTime: "09:00", endTime: "11:00" },
        {
          ...place,
          itemId: "item-2",
          contentId: "content-2",
          title: "구재봉",
          startTime: "11:00",
          endTime: "13:00",
        },
      ],
    });
    const mapData = (isRouteKnown: boolean): ItineraryMapData => ({
      status: "ready",
      days: [
        {
          dayIndex: 1,
          points: day.items.map(({ contentId, title }, i) => ({
            contentId,
            title,
            number: i + 1,
            lat: 35.1 + i / 10,
            lng: 127.7,
          })),
          route: isRouteKnown
            ? {
                totalDistanceMeters: 30_000,
                totalDurationSeconds: 49 * 60,
                segments: [
                  { distanceMeters: 30_000, durationSeconds: 49 * 60 },
                ],
                path: [],
              }
            : null,
        },
      ],
    });

    it("길을 알면 이동 시간을 넣어 보인다", () => {
      render(
        <ItineraryResult data={{ days: [day] }} mapData={mapData(true)} />,
      );
      expect(screen.getByText("11:49")).toBeInTheDocument();
      expect(screen.getByText("13:49")).toBeInTheDocument();
      expect(screen.queryByText(TRAVEL_MISSING)).not.toBeInTheDocument();
    });

    it("길을 모르면 이동 시간이 빠진 시각이라고 적는다", () => {
      render(
        <ItineraryResult data={{ days: [day] }} mapData={mapData(false)} />,
      );
      expect(screen.getByText(TRAVEL_MISSING)).toBeInTheDocument();
    });
  });

  describe("서버와 길찾기의 이동 시간이 다를 때", () => {
    const [place] = makeDay().items;
    const day = (over: Partial<Day> = {}) =>
      makeDay({
        totalTravelMinutes: 50,
        totalTravelKm: 31,
        items: [
          { ...place, startTime: "10:00", endTime: "11:00" },
          {
            ...place,
            itemId: "item-2",
            contentId: "content-2",
            title: "구재봉",
            startTime: "11:50",
            endTime: "13:00",
          },
        ],
        ...over,
      });
    const mapData: ItineraryMapData = {
      status: "ready",
      days: [
        {
          dayIndex: 1,
          points: day().items.map(({ contentId, title }, i) => ({
            contentId,
            title,
            number: i + 1,
            lat: 35.1 + i / 10,
            lng: 127.7,
          })),
          route: {
            totalDistanceMeters: 30_000,
            totalDurationSeconds: 55 * 60,
            segments: [{ distanceMeters: 30_000, durationSeconds: 55 * 60 }],
            path: [],
          },
        },
      ],
    };

    it.each([
      ["서버 합계가 있는 날", day()],
      [
        "합계 없이 저장된 날",
        day({ totalTravelMinutes: null, totalTravelKm: null }),
      ],
    ])("%s: 구간, 하루 합계, 지도 요약이 모두 시각표와 같다", (_, shown) => {
      const { container } = render(
        <ItineraryResult data={{ days: [shown] }} mapData={mapData} />,
      );

      expect(screen.getByText("11:50")).toBeInTheDocument();
      expect(screen.getByText("차로 50분 · 30km")).toBeInTheDocument();
      expect(screen.getByText("50분 · 30km")).toBeInTheDocument();
      expect(screen.getByText("2곳 · 50분 · 30km")).toBeInTheDocument();
      expect(container).not.toHaveTextContent("55분");
    });

    it("대중교통으로 저장한 날은 그 시간을 차로 걸린다고 적지 않는다", () => {
      const [first, second] = day().items;
      const { container } = render(
        <ItineraryResult
          data={{
            days: [
              day({
                totalTravelMinutes: 150,
                items: [first, { ...second, startTime: "13:30" }],
              }),
            ],
          }}
          mapData={mapData}
        />,
      );

      expect(screen.getByText("차로 55분 · 30km")).toBeInTheDocument();
      expect(screen.getByText("55분 · 30km")).toBeInTheDocument();
      expect(screen.getByText("2곳 · 55분 · 30km")).toBeInTheDocument();
      expect(container).not.toHaveTextContent("2시간 30분");
    });

    it("이동 수단을 알면 대중교통 시간으로 적는다", () => {
      render(
        <ItineraryResult
          data={{ travelMode: "TRANSIT", days: [day()] }}
          mapData={mapData}
        />,
      );

      expect(screen.getByText("대중교통 이동").nextSibling).toHaveTextContent(
        "50분 · 31km",
      );
      expect(screen.getByText("도로 30km · 차로 약 55분")).toBeInTheDocument();
      expect(screen.getByText("2곳 · 50분 · 31km")).toBeInTheDocument();
      expect(
        screen.getByText(/도보·대중교통 소요시간 근사치예요/),
      ).toBeInTheDocument();
    });

    it.each([
      ["고쳐 저장해 자동차 시간으로 이어진 날", "11:50", true],
      ["앱에서 합계 없이 저장한 날", "13:30", false],
    ])(
      "대중교통 일정, %s: 자동차 시각이라고 알리는지 %s %s",
      (_, startTime, isNoted) => {
        const [first, second] = day().items;
        render(
          <ItineraryResult
            data={{
              travelMode: "TRANSIT",
              days: [
                day({
                  totalTravelMinutes: null,
                  totalTravelKm: null,
                  items: [first, { ...second, startTime }],
                }),
              ],
            }}
            mapData={mapData}
          />,
        );

        const note = screen.queryByText(
          "바꾼 곳부터는 자동차로 갈 때의 시각이에요",
        );
        expect(note !== null).toBe(isNoted);
      },
    );
  });
});
