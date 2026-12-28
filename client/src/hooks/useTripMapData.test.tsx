import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/contentService", () => ({ getContentById: vi.fn() }));
vi.mock("@/services/directionsService", () => ({ getDirections: vi.fn() }));

import { getContentById } from "@/services/contentService";
import { getDirections } from "@/services/directionsService";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import type { ContentDetail } from "@/types/content";
import type { Day } from "@/types/itinerary";
import type { ItineraryMapData, ItineraryMapSnapshot } from "@/types/map";
import { useTripMapData } from "./useTripMapData";

const mockGetContentById = vi.mocked(getContentById);
const mockGetDirections = vi.mocked(getDirections);

const STORAGE_KEY = "pick-trip-itinerary-maps";

const route = {
  totalDistanceMeters: 1000,
  totalDurationSeconds: 60,
  segments: [],
  path: [],
};

const day = (dayIndex: number, ids: string[]): Day => ({
  dayId: `day-${dayIndex}`,
  dayIndex,
  items: ids.map((contentId, index) => ({
    itemId: `item-${contentId}`,
    contentId,
    title: contentId,
    order: index + 1,
    reason: "",
    pinned: false,
  })),
});

const snapshotOf = (days: Day[]): ItineraryMapSnapshot => ({
  v: 1,
  savedAt: 1,
  days: days.map(({ dayIndex, items }) => ({
    dayIndex,
    points: items.map(({ contentId, title }) => ({
      contentId,
      title,
      lat: 35,
      lng: 127,
    })),
    route: items.length > 1 ? route : null,
  })),
});

const store = (days: Day[]) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ "trip-1": snapshotOf(days) }),
  );

const kept = () =>
  useItineraryMapSnapshotStore
    .getState()
    .snapshots["trip-1"]?.days.map((d) => d.points.map((p) => p.contentId));

interface Props {
  id: string | null;
  days: Day[];
  canKeep: boolean;
}

function open(initialProps: Props) {
  const client = new QueryClient();
  const seen: ItineraryMapData[] = [];
  const view = renderHook(
    ({ id, days, canKeep }: Props) => {
      const data = useTripMapData(id, days, canKeep);
      seen.push(data);
      return data;
    },
    {
      initialProps,
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return { ...view, seen };
}

const hasRoutes = ({ days }: ItineraryMapData) =>
  days.length > 0 && days.every((d) => d.points.length < 2 || d.route !== null);

describe("useTripMapData", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    useItineraryMapSnapshotStore.setState({ snapshots: {}, hydrated: false });
    mockGetContentById.mockImplementation(
      async (id) =>
        ({
          id,
          latitude: 35 + id.charCodeAt(0) / 1000,
          longitude: 127.7,
        }) as ContentDetail,
    );
    mockGetDirections.mockResolvedValue(route);
  });

  it("맞는 기록이 있으면 콘텐츠와 길찾기를 부르지 않는다", () => {
    store([day(1, ["a", "b"])]);
    // 장소를 모두 뺀 날은 기록에 없다.
    const { result, seen } = open({
      id: "trip-1",
      days: [day(1, ["a", "b"]), day(2, [])],
      canKeep: true,
    });

    expect(seen[0]).toEqual({ status: "loading", days: [] });
    expect(result.current).toEqual({
      status: "ready",
      days: snapshotOf([day(1, ["a", "b"])]).days,
    });
    expect(mockGetContentById).not.toHaveBeenCalled();
    expect(mockGetDirections).not.toHaveBeenCalled();
  });

  it("순서가 다르면 새로 풀어 기록을 바꾼다", async () => {
    store([day(1, ["a", "b"])]);
    const { result } = open({
      id: "trip-1",
      days: [day(1, ["b", "a"])],
      canKeep: true,
    });

    await waitFor(() => expect(kept()).toEqual([["b", "a"]]));
    expect(mockGetDirections).toHaveBeenCalledTimes(1);
    expect(result.current.days[0].points.map((p) => p.contentId)).toEqual([
      "b",
      "a",
    ]);
  });

  it("고치는 중에는 남기지 않고, 저장하고 나면 다시 묻지 않고 남긴다", async () => {
    const days = [day(1, ["a", "b"])];
    const { result, rerender } = open({ id: "trip-1", days, canKeep: false });

    await waitFor(() => expect(hasRoutes(result.current)).toBe(true));
    expect(kept()).toBeUndefined();

    rerender({ id: "trip-1", days, canKeep: true });
    await waitFor(() => expect(kept()).toEqual([["a", "b"]]));
    expect(mockGetContentById).toHaveBeenCalledTimes(2);
    expect(mockGetDirections).toHaveBeenCalledTimes(1);
  });

  it("좌표나 길이 빠지면 남기지 않는다", async () => {
    mockGetDirections.mockResolvedValue(null);
    const { result } = open({
      id: "trip-1",
      days: [day(1, ["a", "b"])],
      canKeep: true,
    });

    await waitFor(() => expect(mockGetDirections).toHaveBeenCalled());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(kept()).toBeUndefined();
  });

  it("일정이 아직 없으면 아무것도 묻지 않고 남기지 않는다", () => {
    open({ id: null, days: [], canKeep: true });

    expect(mockGetContentById).not.toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
