import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/contentService", () => ({ getContentById: vi.fn() }));

import { getContentById } from "@/services/contentService";
import type { ContentDetail } from "@/types/content";
import type { Day, ItineraryResponse } from "@/types/itinerary";
import { useTripPhoto } from "./useTripPhoto";

const mockGetContentById = vi.mocked(getContentById);

// contentId → 사진. 없으면 받지 못한다.
let photos: Record<string, string | null>;

const day = (dayIndex: number, ids: string[]): Day => ({
  dayId: `day-${dayIndex}`,
  dayIndex,
  items: ids.map((contentId, index) => ({
    itemId: `item-${dayIndex}-${index}`,
    contentId,
    title: contentId,
    order: index + 1,
    reason: "",
    pinned: false,
  })),
});

const trip = (days: Day[]): ItineraryResponse => ({
  itineraryId: "trip-1",
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  lastModifiedAt: "2026-07-01T00:00:00Z",
  days,
});

function open(detail: ItineraryResponse | null | undefined) {
  const client = new QueryClient();
  return renderHook((props) => useTripPhoto(props), {
    initialProps: detail,
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

const askedIds = () => mockGetContentById.mock.calls.map(([id]) => id);

describe("useTripPhoto", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    photos = {};
    mockGetContentById.mockImplementation(async (id) => {
      if (!(id in photos)) throw new Error("받지 못함");
      return { id, imageUrl: photos[id] } as ContentDetail;
    });
  });

  it("첫 곳에 사진이 있으면 다음 곳은 묻지 않는다", async () => {
    photos = { a: "https://img/a.jpg", b: "https://img/b.jpg" };
    const { result } = open(trip([day(1, ["a", "b"])]));

    expect(result.current).toBeUndefined();
    await waitFor(() => expect(result.current).toBe("https://img/a.jpg"));
    expect(askedIds()).toEqual(["a"]);
  });

  it("첫 곳에 사진이 없으면 둘째 곳을 쓴다", async () => {
    photos = { a: null, b: "https://img/b.jpg" };
    const { result } = open(trip([day(1, ["a"]), day(2, ["b"])]));

    await waitFor(() => expect(result.current).toBe("https://img/b.jpg"));
  });

  it("첫 곳을 받지 못해도 둘째 곳을 쓴다", async () => {
    photos = { b: "https://img/b.jpg" };
    const { result } = open(trip([day(1, ["a", "b"])]));

    await waitFor(() => expect(result.current).toBe("https://img/b.jpg"), {
      timeout: 4000,
    });
  });

  it("앞 세 곳에 모두 없으면 null이고 넷째 곳은 묻지 않는다", async () => {
    photos = { a: null, b: null, c: null, d: "https://img/d.jpg" };
    const { result } = open(trip([day(1, ["a", "b"]), day(2, ["c", "d"])]));

    await waitFor(() => expect(result.current).toBeNull());
    expect(askedIds()).toEqual(["a", "b", "c"]);
  });

  it("받지 못해 비운 것은 다시 열 때 다시 묻는다", async () => {
    photos = { b: null };
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const detail = trip([day(1, ["a", "b"])]);
    const first = renderHook(() => useTripPhoto(detail), { wrapper });
    await waitFor(() => expect(first.result.current).toBeNull(), {
      timeout: 4000,
    });
    first.unmount();

    photos = { a: "https://img/a.jpg", b: null };
    const second = renderHook(() => useTripPhoto(detail), { wrapper });
    await waitFor(() =>
      expect(second.result.current).toBe("https://img/a.jpg"),
    );
  });

  it("상세를 받는 동안에는 받는 중이고, 받지 못했거나 장소가 없으면 null이다", async () => {
    const { result, rerender } = open(undefined);
    expect(result.current).toBeUndefined();

    rerender(null);
    expect(result.current).toBeNull();

    rerender(trip([]));
    await waitFor(() => expect(result.current).toBeNull());
    expect(mockGetContentById).not.toHaveBeenCalled();
  });
});
