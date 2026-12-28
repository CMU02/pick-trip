import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ItineraryResponse, ItinerarySummary } from "@/types/itinerary";
import { TripPhoto } from "./TripPhoto";

const { useItineraryDetail, useTripPhoto } = vi.hoisted(() => ({
  useItineraryDetail: vi.fn(),
  useTripPhoto: vi.fn(),
}));
vi.mock("@/hooks/useItineraries", () => ({ useItineraryDetail }));
vi.mock("@/hooks/useTripPhoto", () => ({ useTripPhoto }));

const TODAY = "2026-12-28";
const DETAIL = { itineraryId: "trip-1" } as ItineraryResponse;

const trip = (over: Partial<ItinerarySummary> = {}): ItinerarySummary => ({
  itineraryId: "trip-1",
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2027-01-09",
  duration: 0,
  lastModifiedAt: "2026-12-01T00:00:00Z",
  ...over,
});

let photo: string | null | undefined;
let observer: { options?: IntersectionObserverInit; enter: () => void } | null;

const isAsking = () => useItineraryDetail.mock.lastCall?.[1];
const open = (props: Partial<Parameters<typeof TripPhoto>[0]> = {}) =>
  render(<TripPhoto summary={trip()} today={TODAY} sizes="168px" {...props} />);

describe("TripPhoto", () => {
  beforeEach(() => {
    photo = "https://img/a.jpg";
    observer = null;
    useItineraryDetail.mockImplementation((_: unknown, isEnabled: boolean) =>
      isEnabled ? DETAIL : undefined,
    );
    useTripPhoto.mockImplementation((detail: unknown) =>
      detail ? photo : undefined,
    );
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(
          notify: (entries: { isIntersecting: boolean }[]) => void,
          options?: IntersectionObserverInit,
        ) {
          observer = {
            options,
            enter: () => notify([{ isIntersecting: true }]),
          };
        }
        observe() {}
        disconnect() {}
      },
    );
  });

  it("화면에 가까워져야 상세를 받아 사진을 보인다", () => {
    const { container } = open();
    expect(isAsking()).toBe(false);
    expect(container.querySelector("img, svg")).toBeNull();
    expect(observer?.options?.rootMargin).toBe("300px");

    act(() => observer?.enter());
    expect(isAsking()).toBe(true);
    const image = container.querySelector("img");
    expect(image).toHaveAttribute("alt", "");
    // next/image가 주소를 감싼다.
    expect(image?.src).toContain(encodeURIComponent("https://img/a.jpg"));
  });

  it("IntersectionObserver가 없으면 바로 받는다", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    open();
    expect(isAsking()).toBe(true);
  });

  it("사진이 없거나 열리지 않으면 지도 그림을 보인다", () => {
    photo = null;
    const { container, unmount } = open();
    act(() => observer?.enter());
    expect(container.querySelector("svg")).toBeInTheDocument();
    unmount();

    photo = "https://img/broken.jpg";
    const { container: broken } = open();
    act(() => observer?.enter());
    fireEvent.error(broken.querySelector("img") as HTMLImageElement);
    expect(broken.querySelector("img")).toBeNull();
    expect(broken.querySelector("svg")).toBeInTheDocument();
  });

  it("배지를 보이고, 날짜가 없거나 끄면 두지 않는다", () => {
    const { unmount } = open();
    expect(screen.getByText("D-12")).toHaveClass("bg-primary");
    unmount();

    const { container, rerender } = open({
      summary: trip({ travelDate: null }),
    });
    expect(container).toHaveTextContent(/^$/);
    rerender(
      <TripPhoto
        summary={trip()}
        today={TODAY}
        sizes="168px"
        hasBadge={false}
      />,
    );
    expect(container).toHaveTextContent(/^$/);
  });

  it("지난 여행의 배지는 흰 바탕이다", () => {
    open({ summary: trip({ travelDate: "2026-11-21" }) });
    expect(screen.getByText("지난 여행")).toHaveClass("bg-background");
  });
});
