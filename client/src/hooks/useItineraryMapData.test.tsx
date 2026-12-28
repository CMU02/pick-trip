import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/contentService", () => ({
  getContentById: vi.fn(),
}));
vi.mock("@/services/directionsService", () => ({ getDirections: vi.fn() }));

import { getContentById } from "@/services/contentService";
import { getDirections } from "@/services/directionsService";
import type { ContentDetail } from "@/types/content";
import type { Day } from "@/types/itinerary";
import { useItineraryMapData } from "./useItineraryMapData";

const mockGetContentById = vi.mocked(getContentById);
const mockGetDirections = vi.mocked(getDirections);

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const detail = (over: Partial<ContentDetail>): ContentDetail => ({
  id: "c",
  name: "장소",
  region: "HADONG",
  imageUrl: null,
  address: "주소",
  imageUrls: [],
  operatingHours: null,
  closedDay: null,
  parking: null,
  eventPeriod: null,
  stayDuration: null,
  reservationRequired: null,
  dataSource: null,
  latitude: 0,
  longitude: 0,
  ...over,
});

const day = (dayIndex: number, contentIds: string[]): Day => ({
  dayId: `day-${dayIndex}`,
  dayIndex,
  items: contentIds.map((contentId, i) => ({
    itemId: `item-${dayIndex}-${i}`,
    contentId,
    title: `장소 ${contentId}`,
    // 서버는 order를 1부터 매긴다.
    order: i + 1,
    reason: "",
    pinned: false,
  })),
});

describe("useItineraryMapData", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGetDirections.mockResolvedValue(null);
  });

  it("contentId를 좌표로 해석해 일차별 points로 만든다", async () => {
    mockGetContentById.mockImplementation((id: string) =>
      Promise.resolve(
        detail({
          id,
          latitude: 35.1 + Number(id.slice(-1)) / 100,
          longitude: 127.7,
        }),
      ),
    );

    const { result } = renderHook(
      () => useItineraryMapData([day(1, ["a1", "a2"])]),
      { wrapper },
    );

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.days).toHaveLength(1);
    expect(result.current.days[0].points).toHaveLength(2);
    expect(result.current.days[0].points[0]).toMatchObject({
      contentId: "a1",
      title: "장소 a1",
    });
    expect(result.current.days[0].route).toBeNull();
  });

  it("좌표가 없어 빠지는 장소도 번호는 차지한다", async () => {
    mockGetContentById.mockImplementation((id: string) =>
      Promise.resolve(
        id === "bad"
          ? detail({ id, latitude: 0, longitude: 0 })
          : detail({ id, latitude: 36.8, longitude: 128.6 }),
      ),
    );

    const { result } = renderHook(
      () => useItineraryMapData([day(1, ["a", "bad", "b"])]),
      { wrapper },
    );

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(
      result.current.days[0].points.map((p) => [p.contentId, p.number]),
    ).toEqual([
      ["a", 1],
      ["b", 3],
    ]);
  });

  it("무효 좌표(0/0)인 장소는 points에서 제외한다", async () => {
    mockGetContentById.mockImplementation((id: string) =>
      Promise.resolve(
        id === "bad"
          ? detail({ id, latitude: 0, longitude: 0 })
          : detail({ id, latitude: 36.8, longitude: 128.6 }),
      ),
    );

    const { result } = renderHook(
      () => useItineraryMapData([day(1, ["ok", "bad"])]),
      { wrapper },
    );

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.days[0].points).toHaveLength(1);
    expect(result.current.days[0].points[0].contentId).toBe("ok");
  });

  it("좌표·경로 내용이 같으면 리렌더돼도 days 배열 참조가 안정적이다", async () => {
    mockGetContentById.mockImplementation((id: string) =>
      Promise.resolve(detail({ id, latitude: 35.1, longitude: 127.7 })),
    );

    const { result, rerender } = renderHook(
      ({ days }: { days: Day[] }) => useItineraryMapData(days),
      { wrapper, initialProps: { days: [day(1, ["a1"])] } },
    );

    await waitFor(() => expect(result.current.status).toBe("ready"));
    const firstDays = result.current.days;

    // useContentCoordinates/useItineraryRoutes는 매 렌더 새 Map을
    // 반환하므로, 내용이 같은 새 day 배열/객체로 리렌더해도(예:
    // SavedItineraryDetail의 지도 확대/축소 토글처럼 지도 내용과 무관한
    // 이유로 상위가 리렌더되며 배열 리터럴이 다시 만들어지는 상황)
    // 반환값 참조가 안정적이어야 한다 — 안 그러면 DayMapPanel의
    // useMemo([mapDay])가 매번 miss해 ItineraryMap이 마커·폴리라인을
    // 전부 다시 만든다.
    rerender({ days: [day(1, ["a1"])] });

    expect(result.current.days).toBe(firstDays);
  });

  it("좌표 내용이 실제로 달라지면 days 배열 참조도 새로 만든다", async () => {
    mockGetContentById.mockImplementation((id: string) =>
      Promise.resolve(
        detail({
          id,
          latitude: 35.1 + Number(id.slice(-1)) / 100,
          longitude: 127.7,
        }),
      ),
    );

    const { result, rerender } = renderHook(
      ({ days }: { days: Day[] }) => useItineraryMapData(days),
      { wrapper, initialProps: { days: [day(1, ["a1"])] } },
    );

    await waitFor(() => expect(result.current.status).toBe("ready"));
    const firstDays = result.current.days;

    rerender({ days: [day(1, ["a1", "a2"])] });
    await waitFor(() => expect(result.current.days[0].points).toHaveLength(2));

    expect(result.current.days).not.toBe(firstDays);
  });

  it("빈 days는 즉시 ready이고 조회하지 않는다", () => {
    const { result } = renderHook(() => useItineraryMapData([]), { wrapper });
    expect(result.current.status).toBe("ready");
    expect(result.current.days).toEqual([]);
    expect(mockGetContentById).not.toHaveBeenCalled();
  });

  describe("길찾기", () => {
    const EDIT_PAUSE = 600;
    const orders = () =>
      mockGetDirections.mock.calls.map(([points]) =>
        points.map(({ lat }) => Math.round(lat * 100) - 3500),
      );

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      // a1 → 35.01, a2 → 35.02
      mockGetContentById.mockImplementation(async (id: string) =>
        detail({
          id,
          latitude: 35 + Number(id.slice(-1)) / 100,
          longitude: 127.7,
        }),
      );
      mockGetDirections.mockImplementation(async (points) => ({
        totalDistanceMeters: points[0].lat,
        totalDurationSeconds: 60,
        segments: [],
        path: [],
      }));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    async function open(initial: Day[]) {
      const client = new QueryClient();
      const view = renderHook(
        ({ days }: { days: Day[] }) => useItineraryMapData(days),
        {
          initialProps: { days: initial },
          wrapper: ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={client}>
              {children}
            </QueryClientProvider>
          ),
        },
      );
      await waitFor(() =>
        expect(view.result.current.days.every((d) => d.route)).toBe(true),
      );
      return view;
    }
    const pass = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });

    it("처음 열 때는 기다리지 않는다", async () => {
      const startedAt = Date.now();
      await open([day(1, ["a1", "a2"]), day(2, ["a3", "a4"])]);

      expect(orders()).toEqual([
        [1, 2],
        [3, 4],
      ]);
      expect(Date.now() - startedAt).toBeLessThan(EDIT_PAUSE);
    });

    it("고치는 동안에는 그날의 길을 비워 두고, 멈춘 뒤 마지막 순서로 한 번만 찾는다", async () => {
      const second = day(2, ["a7", "a8"]);
      const { result, rerender } = await open([
        day(1, ["a1", "a2", "a3"]),
        second,
      ]);
      mockGetDirections.mockClear();
      const [, other] = result.current.days;

      rerender({ days: [day(1, ["a2", "a1", "a3"]), second] });
      expect(result.current.days[0].points.map((p) => p.contentId)).toEqual([
        "a2",
        "a1",
        "a3",
      ]);
      expect(result.current.days[0].route).toBeNull();
      expect(result.current.days[1]).toEqual(other);

      await pass(400);
      rerender({ days: [day(1, ["a2", "a3", "a1"]), second] });
      await pass(400);
      expect(mockGetDirections).not.toHaveBeenCalled();

      await pass(300);
      expect(orders()).toEqual([[2, 3, 1]]);
      await waitFor(() => expect(result.current.days[0].route).not.toBeNull());
    });

    it("곧바로 되돌리면 알던 길을 다시 보인다", async () => {
      const { result, rerender } = await open([day(1, ["a1", "a2"])]);
      const { route } = result.current.days[0];
      mockGetDirections.mockClear();

      rerender({ days: [day(1, ["a2", "a1"])] });
      expect(result.current.days[0].route).toBeNull();
      rerender({ days: [day(1, ["a1", "a2"])] });
      expect(result.current.days[0].route).toEqual(route);

      await pass(1000);
      expect(mockGetDirections).not.toHaveBeenCalled();
    });

    it("isSettled면 바뀐 날도 기다리지 않고, 꺼도 알던 길을 비우지 않는다", async () => {
      const client = new QueryClient();
      const { result, rerender } = renderHook(
        ({ days, isSettled }: { days: Day[]; isSettled: boolean }) =>
          useItineraryMapData(days, { isSettled }),
        {
          initialProps: { days: [day(1, ["a1", "a2"])], isSettled: true },
          wrapper: ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={client}>
              {children}
            </QueryClientProvider>
          ),
        },
      );
      await waitFor(() => expect(orders()).toEqual([[1, 2]]));

      const startedAt = Date.now();
      const next = [day(1, ["a2", "a1"])];
      rerender({ days: next, isSettled: true });
      await waitFor(() => expect(result.current.days[0].route).not.toBeNull());
      expect(orders()).toEqual([
        [1, 2],
        [2, 1],
      ]);
      expect(Date.now() - startedAt).toBeLessThan(EDIT_PAUSE);

      // 고치기를 시작한 순간이다.
      rerender({ days: next, isSettled: false });
      expect(result.current.days[0].route).not.toBeNull();
    });
  });
});
