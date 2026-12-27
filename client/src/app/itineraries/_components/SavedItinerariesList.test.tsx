import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render as baseRender, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/errors";
import * as itineraryServiceModule from "@/services/itineraryService";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import { useSavedItinerariesStore } from "@/stores/savedItinerariesStore";
import type {
  ItineraryResponse,
  SavedItinerarySummary,
} from "@/types/itinerary";
import type { ItineraryMapSnapshot } from "@/types/map";
import { SavedItinerariesHeading } from "./SavedItinerariesHeading";
import { SavedItinerariesList } from "./SavedItinerariesList";

vi.mock("@/services/itineraryService");
// 시간표의 사진과 분류. 여기서는 조회하지 못한 상태로 둔다.
vi.mock("@/services/contentService", () => ({
  getContentById: () => Promise.reject(new Error("offline")),
}));

// 저장된 일정 조회 시 ItineraryResult가 지도 데이터를 라이브 해석하지 않게 막는다.
vi.mock("@/hooks/useItineraryMapData", () => ({
  useItineraryMapData: () => ({ status: "ready", days: [] }),
}));

const auth = vi.hoisted(() => ({ status: "authenticated" }));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    status: auth.status,
    runAuthed: (fn: (token?: string) => Promise<unknown>) =>
      fn("access-token-1"),
  }),
}));

function render(ui: ReactElement) {
  return baseRender(
    <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>,
  );
}

const STORAGE_KEY = "pick-trip-saved-itineraries:user-1";

function seedSaved(items: SavedItinerarySummary[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  useSavedItinerariesStore.getState().claim("user-1");
}

const summary: SavedItinerarySummary = {
  itineraryId: "itinerary-1",
  title: "하동 1박 2일 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  savedAt: 1000,
};

const detailResponse: ItineraryResponse = {
  itineraryId: "itinerary-1",
  title: "하동 1박 2일 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  lastModifiedAt: "2026-08-01T00:00:00Z",
  days: [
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
  ],
};

describe("SavedItinerariesList", () => {
  const mockGetItinerary = vi.mocked(itineraryServiceModule.getItinerary);

  beforeEach(() => {
    localStorage.clear();
    // 전역 Zustand 스토어는 테스트 간 유지되므로, 매 테스트마다 초기화해
    // 앞 테스트의 회원이 남아 새 시드가 무시되는 것을 막는다.
    useSavedItinerariesStore.setState({
      items: [],
      hydrated: false,
      uid: null,
      releasedUid: null,
    });
    auth.status = "authenticated";
    useItineraryMapSnapshotStore.setState({ snapshots: {}, hydrated: true });
    vi.clearAllMocks();
  });

  it("저장한 일정이 없으면 빈 상태 문구를 표시한다", () => {
    render(<SavedItinerariesList />);

    expect(screen.getByText("아직 저장한 일정이 없어요")).toBeInTheDocument();
  });

  it("저장한 곳 설명은 회원에게만, 세션을 확인하는 동안에는 회원으로 짐작될 때만 보인다", () => {
    const note =
      "이 브라우저에서 저장한 일정이에요. 다른 기기에서는 보이지 않아요.";
    const { rerender } = render(<SavedItinerariesHeading />);
    expect(screen.getByText(note)).not.toHaveClass("member-only");

    auth.status = "loading";
    rerender(<SavedItinerariesHeading />);
    expect(screen.getByText(note)).toHaveClass("member-only");

    auth.status = "unauthenticated";
    rerender(<SavedItinerariesHeading />);
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "저장한 일정" }),
    ).toBeInTheDocument();
  });

  it("비로그인이면 로그인하면 보인다는 안내와 로그인 링크를 보여준다", () => {
    auth.status = "unauthenticated";
    render(<SavedItinerariesList />);

    expect(
      screen.getByText("로그인하면 이 브라우저에서 저장한 일정이 보여요"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인하기" })).toHaveAttribute(
      "href",
      "/login?next=/itineraries",
    );
  });

  it("세션을 확인하는 동안에는 비어 있다고 하지 않는다", () => {
    auth.status = "loading";
    render(<SavedItinerariesList />);

    expect(screen.getByText("불러오는 중이에요")).toBeInTheDocument();
    expect(
      screen.queryByText("아직 저장한 일정이 없어요"),
    ).not.toBeInTheDocument();
  });

  it("목록을 모를 때는 지도 스냅샷을 지우지 않는다", () => {
    useItineraryMapSnapshotStore.setState({
      snapshots: { "itinerary-1": { v: 1, savedAt: 1, days: [] } },
    });
    auth.status = "unauthenticated";
    render(<SavedItinerariesList />);

    expect(useItineraryMapSnapshotStore.getState().snapshots).toHaveProperty(
      "itinerary-1",
    );
  });

  it("다른 회원이 저장한 일정의 지도 스냅샷은 남긴다", () => {
    localStorage.setItem(
      "pick-trip-saved-itineraries:user-2",
      JSON.stringify([{ ...summary, itineraryId: "itinerary-2" }]),
    );
    localStorage.setItem(
      "pick-trip-itinerary-maps",
      JSON.stringify({
        "itinerary-2": { v: 1, savedAt: 1, days: [] },
        orphan: { v: 1, savedAt: 1, days: [] },
      }),
    );
    useItineraryMapSnapshotStore.setState({ hydrated: false });
    seedSaved([summary]);
    render(<SavedItinerariesList />);

    expect(
      Object.keys(useItineraryMapSnapshotStore.getState().snapshots),
    ).toEqual(["itinerary-2"]);
  });

  it("저장한 일정 요약을 목록으로 표시한다", async () => {
    seedSaved([summary]);
    render(<SavedItinerariesList />);

    expect(await screen.findByText("하동 1박 2일 여행")).toBeInTheDocument();
    expect(screen.getByText("2026년 8월 1일 (토)")).toBeInTheDocument();
    expect(screen.getAllByText("1박 2일").length).toBeGreaterThan(0);
  });

  it("'보기' 클릭 시 상세를 지연 조회해 펼친다", async () => {
    seedSaved([summary]);
    mockGetItinerary.mockResolvedValue(detailResponse);

    render(<SavedItinerariesList />);
    await userEvent.click(await screen.findByRole("button", { name: "보기" }));

    expect(mockGetItinerary).toHaveBeenCalledWith(
      "itinerary-1",
      "access-token-1",
    );
    expect(await screen.findByText("쌍계사")).toBeInTheDocument();
    // 일차 제목은 일정 제목보다 한 단계 아래다.
    expect(
      screen.getByRole("heading", { level: 2, name: "하동 1박 2일 여행" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: /일차/ }),
    ).toBeInTheDocument();
  });

  it("펼치지 않아도 '보기' 버튼 옆에 공유하기 버튼을 보여준다", async () => {
    seedSaved([summary]);

    render(<SavedItinerariesList />);
    await screen.findByRole("button", { name: "보기" });

    expect(
      screen.getByRole("button", { name: "공유하기" }),
    ).toBeInTheDocument();
    // 아직 상세를 조회하지 않았으므로 지연 조회는 트리거되지 않는다.
    expect(mockGetItinerary).not.toHaveBeenCalled();
  });

  it("같은 항목을 다시 '보기' 클릭해도 재조회하지 않는다", async () => {
    seedSaved([summary]);
    mockGetItinerary.mockResolvedValue(detailResponse);

    render(<SavedItinerariesList />);
    await userEvent.click(await screen.findByRole("button", { name: "보기" }));
    await screen.findByText("쌍계사");

    await userEvent.click(screen.getByRole("button", { name: "접기" }));
    await userEvent.click(screen.getByRole("button", { name: "보기" }));

    expect(mockGetItinerary).toHaveBeenCalledTimes(1);
  });

  it("상세 조회 실패 시 에러 메시지와 재시도 버튼을 표시한다", async () => {
    seedSaved([summary]);
    mockGetItinerary.mockRejectedValue(
      new ApiError(404, "일정을 찾을 수 없습니다.", "ITINERARY_NOT_FOUND"),
    );

    render(<SavedItinerariesList />);
    await userEvent.click(await screen.findByRole("button", { name: "보기" }));

    expect(
      await screen.findByText("일정을 찾을 수 없습니다."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "다시 시도" }),
    ).toBeInTheDocument();
  });

  it("펼친 행에 route가 있는 스냅샷이 있으면 전체 장소 수·이동 거리 메타를 보여준다", async () => {
    seedSaved([summary]);
    mockGetItinerary.mockResolvedValue(detailResponse);
    const snapshot: ItineraryMapSnapshot = {
      v: 1,
      savedAt: Date.now(),
      days: [
        {
          dayIndex: 0,
          points: [
            { lat: 35.1, lng: 127.7, contentId: "content-1", title: "쌍계사" },
          ],
          route: {
            totalDistanceMeters: 8300,
            totalDurationSeconds: 1200,
            segments: [],
            path: [],
          },
        },
      ],
    };

    render(<SavedItinerariesList />);
    await screen.findByText("하동 1박 2일 여행");
    act(() => {
      useItineraryMapSnapshotStore.setState({
        snapshots: { "itinerary-1": snapshot },
        hydrated: true,
      });
    });

    await userEvent.click(await screen.findByRole("button", { name: "보기" }));
    await screen.findByText("쌍계사");

    expect(screen.getByText("1곳 · 8.3km")).toBeInTheDocument();
  });

  it("순서가 저장된 일정과 다른 스냅샷은 쓰지 않는다", async () => {
    seedSaved([summary]);
    const [day] = detailResponse.days;
    mockGetItinerary.mockResolvedValue({
      ...detailResponse,
      days: [
        {
          ...day,
          items: [
            day.items[0],
            {
              ...day.items[0],
              itemId: "item-2",
              contentId: "content-2",
              title: "동정호",
              order: 1,
            },
          ],
        },
      ],
    });
    useItineraryMapSnapshotStore.setState({
      snapshots: {
        "itinerary-1": {
          v: 1,
          savedAt: Date.now(),
          days: [
            {
              dayIndex: 0,
              points: [
                { lat: 35, lng: 127, contentId: "content-2", title: "동정호" },
                {
                  lat: 35.1,
                  lng: 127.7,
                  contentId: "content-1",
                  title: "쌍계사",
                },
              ],
              route: {
                totalDistanceMeters: 8300,
                totalDurationSeconds: 1200,
                segments: [],
                path: [],
              },
            },
          ],
        },
      },
      hydrated: true,
    });

    render(<SavedItinerariesList />);
    await userEvent.click(await screen.findByRole("button", { name: "보기" }));
    await screen.findByText("쌍계사");

    expect(screen.queryByText(/곳 · .*km/)).not.toBeInTheDocument();
  });

  it("스냅샷이 없으면 전체 장소 수·이동 거리 메타를 보여주지 않는다", async () => {
    seedSaved([summary]);
    mockGetItinerary.mockResolvedValue(detailResponse);

    render(<SavedItinerariesList />);
    await userEvent.click(await screen.findByRole("button", { name: "보기" }));
    await screen.findByText("쌍계사");

    expect(screen.queryByText(/곳 · .*km/)).not.toBeInTheDocument();
  });

  it("'목록에서 지우기' 클릭 시 항목이 목록에서 사라진다", async () => {
    seedSaved([summary]);
    render(<SavedItinerariesList />);

    await screen.findByText("하동 1박 2일 여행");
    await userEvent.click(
      screen.getByRole("button", { name: "목록에서 지우기" }),
    );

    expect(screen.getByText("아직 저장한 일정이 없어요")).toBeInTheDocument();
  });
});
