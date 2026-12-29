import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  installKakaoMock,
  type KakaoMockInstances,
  uninstallKakaoMock,
} from "@/test/kakaoMapMock";
import type { ItineraryMapDay } from "@/types/map";

const loadKakaoMaps = vi.fn(() => Promise.resolve());
vi.mock("@/lib/kakaoMapLoader", () => ({
  loadKakaoMaps: () => loadKakaoMaps(),
  onKakaoMapsLateReady: () => () => {},
}));

import { ItineraryMap } from "./ItineraryMap";

let instances: KakaoMockInstances;

const mapDay = (
  dayIndex: number,
  pointCount: number,
  route: ItineraryMapDay["route"] = null,
): ItineraryMapDay => ({
  dayIndex,
  points: Array.from({ length: pointCount }, (_, i) => ({
    lat: 35.1 + i * 0.01,
    lng: 127.7 + i * 0.01,
    contentId: `c-${dayIndex}-${i}`,
    title: `장소 ${dayIndex}-${i}`,
  })),
  route,
});

describe("ItineraryMap", () => {
  beforeEach(() => {
    loadKakaoMaps.mockReturnValue(Promise.resolve());
    instances = installKakaoMock();
  });

  afterEach(() => {
    uninstallKakaoMock();
  });

  it("overview: 일차마다 경로선 1개와 지점마다 마커를 그리고 bounds를 맞춘다", async () => {
    render(
      <ItineraryMap variant="overview" days={[mapDay(1, 2), mapDay(2, 3)]} />,
    );

    await waitFor(() => expect(instances.maps).toHaveLength(1));
    expect(instances.polylines).toHaveLength(2);
    expect(instances.overlays).toHaveLength(5);
    expect(instances.maps[0].setBounds).toHaveBeenCalled();
  });

  it("route가 없으면 경로선을 shortdash(직선)로 그린다", async () => {
    render(<ItineraryMap variant="day" days={[mapDay(1, 3)]} />);

    await waitFor(() => expect(instances.polylines).toHaveLength(1));
    expect(instances.polylines[0].options.strokeStyle).toBe("shortdash");
  });

  it("route가 있으면 경로선을 solid로 그리고 도로 경로 정점을 쓴다", async () => {
    const route = {
      totalDistanceMeters: 4200,
      totalDurationSeconds: 600,
      segments: [{ distanceMeters: 4200, durationSeconds: 600 }],
      path: [
        [127.7, 35.1],
        [127.72, 35.12],
        [127.74, 35.13],
      ] as [number, number][],
    };
    render(<ItineraryMap variant="overview" days={[mapDay(1, 2, route)]} />);

    await waitFor(() => expect(instances.polylines).toHaveLength(1));
    expect(instances.polylines[0].options.strokeStyle).toBe("solid");
    // overview 지도에는 이동 요약 캡션을 보여준다.
    expect(screen.getByText(/이동/)).toBeInTheDocument();
  });

  it("일차 지도에는 캡션을 넣지 않는다(DayCard 헤더 칩과 중복)", async () => {
    render(<ItineraryMap variant="day" days={[mapDay(1, 3)]} />);

    await waitFor(() => expect(instances.polylines).toHaveLength(1));
    expect(screen.queryByText(/직선거리|이동/)).not.toBeInTheDocument();
  });

  // 장소명 라벨 div 는 border-radius:7px 로 식별한다(title 속성은 항상 있으므로).
  const hasLabel = (content: unknown) =>
    String(content).includes("border-radius:7px");

  it("day 뷰: 마커에 장소명 라벨을 붙이고, overview 뷰는 번호만 쓴다", async () => {
    const { unmount } = render(
      <ItineraryMap variant="day" days={[mapDay(1, 2)]} />,
    );
    await waitFor(() => expect(instances.overlays).toHaveLength(2));
    expect(hasLabel(instances.overlays[0].options.content)).toBe(true);
    expect(String(instances.overlays[0].options.content)).toContain("장소 1-0");
    unmount();
    uninstallKakaoMock();
    instances = installKakaoMock();

    render(<ItineraryMap variant="overview" days={[mapDay(1, 2)]} />);
    await waitFor(() => expect(instances.overlays).toHaveLength(2));
    expect(hasLabel(instances.overlays[0].options.content)).toBe(false);
  });

  it.each([
    ["day", ["1", "3"]],
    ["overview", ["2-1", "2-3"]],
  ] as const)(
    "%s 뷰: 좌표가 없어 빠진 장소가 있으면 시간표의 번호를 그대로 쓴다",
    async (variant, numbers) => {
      const day = mapDay(2, 2);
      render(
        <ItineraryMap
          variant={variant}
          days={[
            {
              ...day,
              points: day.points.map((p, i) => ({ ...p, number: [1, 3][i] })),
            },
          ]}
        />,
      );

      await waitFor(() => expect(instances.overlays).toHaveLength(2));
      numbers.forEach((n, i) => {
        expect(String(instances.overlays[i].options.content)).toContain(
          `>${n}</div>`,
        );
      });
    },
  );

  it("day 뷰: 화면상 가까운 마커는 라벨을 숨긴다", async () => {
    const day: ItineraryMapDay = {
      dayIndex: 1,
      points: [
        { lat: 35.1, lng: 127.7, contentId: "a", title: "가까운앞" },
        { lat: 35.1001, lng: 127.7001, contentId: "b", title: "가까운뒤" },
      ],
      route: null,
    };
    render(<ItineraryMap variant="day" days={[day]} />);
    await waitFor(() => expect(instances.overlays).toHaveLength(2));
    expect(hasLabel(instances.overlays[0].options.content)).toBe(true);
    expect(hasLabel(instances.overlays[1].options.content)).toBe(false);
  });

  it("좌표가 있는 장소가 없으면 안내 문구를 보이고 마커를 그리지 않는다", async () => {
    render(<ItineraryMap variant="day" days={[mapDay(1, 0)]} />);

    await waitFor(() =>
      expect(
        screen.getByText("위치 정보가 있는 장소가 없어요"),
      ).toBeInTheDocument(),
    );
    expect(instances.overlays).toHaveLength(0);
  });

  it("안내는 기본 좌표의 타일이 비치지 않게 지도 위를 불투명하게 덮는다", async () => {
    const { rerender } = render(
      <ItineraryMap variant="day" days={[mapDay(1, 0)]} isResolving />,
    );
    await waitFor(() => expect(instances.maps).toHaveLength(1));
    expect(screen.getByText("지도를 불러오는 중…")).toHaveClass(
      "absolute",
      "inset-0",
      "z-[1]",
      "bg-muted",
    );

    rerender(<ItineraryMap variant="day" days={[mapDay(1, 2)]} />);
    expect(screen.queryByText("지도를 불러오는 중…")).not.toBeInTheDocument();
  });

  it("확대 상태에서 day를 바꾸고 축소하면 옛 day의 구도가 아니라 현재 day 기준으로 다시 맞춘다", async () => {
    const day1 = mapDay(1, 2);
    const day2 = mapDay(2, 3);

    const { rerender } = render(
      <ItineraryMap variant="day" days={[day1]} resetViewKey={false} />,
    );
    await waitFor(() => expect(instances.maps).toHaveLength(1));
    const map = instances.maps[0];

    // 확대: day1 그대로, resetViewKey만 켠다.
    rerender(<ItineraryMap variant="day" days={[day1]} resetViewKey={true} />);
    await waitFor(() => expect(map.relayout).toHaveBeenCalledTimes(1));

    // 확대 상태에서 다른 day로 전환 — 넓은 박스 기준으로 fit된다.
    rerender(<ItineraryMap variant="day" days={[day2]} resetViewKey={true} />);
    await waitFor(() => expect(map.setBounds).toHaveBeenCalled());
    map.setBounds.mockClear();

    // 축소: resetViewKey를 끈다. day1 시절 스냅샷이 아니라 지금 선택된
    // day2 기준으로 다시 맞춰야 한다.
    rerender(<ItineraryMap variant="day" days={[day2]} resetViewKey={false} />);
    await waitFor(() => expect(map.relayout).toHaveBeenCalledTimes(2));

    expect(map.setBounds).toHaveBeenCalledTimes(1);
    const bounds = map.setBounds.mock.calls[0][0] as { points: unknown[] };
    // day1은 점이 2개, day2는 3개 — day2 기준으로 다시 fit됐는지 구분한다.
    expect(bounds.points).toHaveLength(3);
  });

  describe("핀보다 멀리 돌아가는 길", () => {
    let box = { width: 400, height: 240 };
    let notifyResize = () => {};
    let notifyIdle = () => {};
    const roadOf = (lat: number): ItineraryMapDay["route"] => ({
      totalDistanceMeters: 4200,
      totalDurationSeconds: 600,
      segments: [{ distanceMeters: 4200, durationSeconds: 600 }],
      path: [
        [127.7, 35.1],
        [127.72, lat],
        [127.71, 35.11],
      ],
    });
    const far = mapDay(1, 2, roadOf(37));
    const near = mapDay(1, 2, roadOf(35.2));

    // 가운데를 기준으로 1도를 300px로 그린다.
    async function setup(day: ItineraryMapDay) {
      const view = render(
        <ItineraryMap variant="day" days={[day]} resetViewKey={false} />,
      );
      await waitFor(() => expect(instances.maps).toHaveLength(1));
      const map = instances.maps[0];
      const { center } = map;
      const at = (lat: number, lng: number) =>
        Object.assign(Object.create(Object.getPrototypeOf(center)), {
          lat,
          lng,
        }) as typeof center;
      map.center = at(35.105, 127.705);
      const lastPoints = () =>
        map.setBounds.mock.lastCall?.[0].points.map(
          (p: { lat: number }) => p.lat,
        );
      return {
        map,
        lastPoints,
        moveTo: (lat: number, lng: number) => {
          map.center = at(lat, lng);
        },
        show: (next: ItineraryMapDay, resetViewKey = false) =>
          view.rerender(
            <ItineraryMap
              variant="day"
              days={[next]}
              resetViewKey={resetViewKey}
            />,
          ),
      };
    }

    beforeEach(() => {
      box = { width: 400, height: 240 };
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
        () => box.width,
      );
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
        () => box.height,
      );
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(callback: () => void) {
            notifyResize = callback;
          }
          observe() {}
          disconnect() {}
        },
      );
      // biome-ignore lint/suspicious/noExplicitAny: 테스트에서만 SDK 표면을 바꿔 끼운다
      const maps = (window as any).kakao.maps;
      maps.event = {
        addListener: (_: unknown, _type: string, handler: () => void) => {
          notifyIdle = handler;
        },
        removeListener: () => {},
      };
      maps.Map = class extends maps.Map {
        constructor(container: HTMLElement, options: unknown) {
          super(container, options);
          this.setBounds.mockImplementation(() => {
            this.center = new maps.LatLng(35.105, 127.705);
            notifyIdle();
          });
        }
        getProjection = () => ({
          containerPointFromCoords: (p: { lat: number; lng: number }) =>
            new maps.Point(
              box.width / 2 + (p.lng - this.center.lng) * 300,
              box.height / 2 - (p.lat - this.center.lat) * 300,
            ),
        });
      };
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      notifyIdle = () => {};
    });

    it("맞출 때 핀과 길을 함께 본다", async () => {
      const { lastPoints } = await setup(far);
      expect(lastPoints()).toContain(37);
    });

    it("늦게 온 길이 화면 밖으로 나가면 한 번만 다시 맞춘다", async () => {
      const { map, show, lastPoints } = await setup(mapDay(1, 2));
      map.setBounds.mockClear();
      show(far);
      expect(map.setBounds).toHaveBeenCalledTimes(1);
      expect(lastPoints()).toContain(37);
      show({ ...far });
      expect(map.setBounds).toHaveBeenCalledTimes(1);
    });

    it("늦게 온 길이 화면 안이면 움직이지 않는다", async () => {
      const { map, show } = await setup(mapDay(1, 2));
      map.setBounds.mockClear();
      show(near);
      expect(map.setBounds).not.toHaveBeenCalled();
    });

    it("사용자가 옮겼으면 길이 와도 두고, 지도를 펼치면 길까지 맞춘다", async () => {
      const { map, show, moveTo, lastPoints } = await setup(mapDay(1, 2));
      moveTo(35.3, 127.9);
      notifyIdle();
      // 옮긴 뒤에 상자 크기가 바뀌어도 옮긴 것을 잊지 않는다.
      box = { width: 400, height: 300 };
      notifyResize();
      map.setBounds.mockClear();
      show(far);
      expect(map.setBounds).not.toHaveBeenCalled();

      show(far, true);
      expect(map.setBounds).toHaveBeenCalledTimes(1);
      expect(lastPoints()).toContain(37);
    });

    it("창 크기가 바뀌어 SDK가 중심을 민 것은 사용자가 옮긴 것으로 치지 않는다", async () => {
      const { map, show, moveTo } = await setup(mapDay(1, 2));
      box = { width: 400, height: 300 };
      moveTo(35.09, 127.705);
      notifyIdle();
      notifyResize();
      map.setBounds.mockClear();
      show(far);
      expect(map.setBounds).toHaveBeenCalledTimes(1);
    });
  });

  it("SDK 로드에 실패하면 에러 문구를 보인다", async () => {
    loadKakaoMaps.mockReturnValue(Promise.reject(new Error("fail")));
    render(<ItineraryMap variant="day" days={[mapDay(1, 2)]} />);

    await waitFor(() =>
      expect(screen.getByText("지도를 불러오지 못했어요")).toBeInTheDocument(),
    );
  });
});
