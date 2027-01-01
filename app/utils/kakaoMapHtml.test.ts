import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRoad } from '../types/route';
import {
  buildKakaoMapHtml,
  buildKakaoRouteMapHtml,
  buildRouteMapUpdateScript,
  type RouteMapDay,
  type RouteMapUpdatePayload,
} from './kakaoMapHtml';

const BASE = {
  appKey: 'test-key',
  days: [
    {
      dayIndex: 1,
      color: '#000000',
      points: [
        { latitude: 35.06, longitude: 127.75 },
        { latitude: 35.07, longitude: 127.76 },
      ],
    },
  ],
  initialSelectedDayIndex: 1,
};

const ZOOM_CONTROL =
  'map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);';

// 글꼴을 정하지 않으면 iOS 웹뷰가 명조체(Times)로 그린다.
describe('지도 글꼴', () => {
  const GOTHIC = /html, body, #map \{[^}]*font-family: -apple-system,[^}]*sans-serif;/;

  it('장소 지도의 이름표를 고딕으로 그린다', () => {
    expect(
      buildKakaoMapHtml({ appKey: 'k', latitude: 35, longitude: 127, label: '최참판댁' }),
    ).toMatch(GOTHIC);
  });

  it('일정 지도의 번호와 거리를 고딕으로 그린다', () => {
    expect(buildKakaoRouteMapHtml(BASE)).toMatch(GOTHIC);
  });
});

describe('buildKakaoRouteMapHtml', () => {
  it('옵션이 없으면 예전처럼 네 방향 24px 여백과 줌 컨트롤을 쓴다', () => {
    const html = buildKakaoRouteMapHtml(BASE);
    expect(html).toContain('map.setBounds(target, 24);');
    expect(html).toContain(ZOOM_CONTROL);
  });

  it('방향별 여백을 위·오른쪽·아래·왼쪽 순서로 넘기고, 빠진 방향은 24px로 채운다', () => {
    const html = buildKakaoRouteMapHtml({ ...BASE, fitPadding: { top: 139, bottom: 44 } });
    expect(html).toContain('map.setBounds(target, 139, 24, 44, 24);');
    expect(html).not.toContain('map.setBounds(target, 24);');
  });

  it('여백은 0 이상 정수로 맞춘다', () => {
    const html = buildKakaoRouteMapHtml({
      ...BASE,
      fitPadding: { top: 10.6, right: -5, bottom: 0, left: 24 },
    });
    expect(html).toContain('map.setBounds(target, 11, 0, 0, 24);');
  });

  it('숫자가 아니거나 유한하지 않은 여백은 HTML에 넣지 않고 기본값으로 바꾼다', () => {
    const html = buildKakaoRouteMapHtml({
      ...BASE,
      fitPadding: {
        top: Number.NaN,
        right: Number.POSITIVE_INFINITY,
        bottom: '0);alert(1)//' as unknown as number,
        left: 30,
      },
    });
    expect(html).toContain('map.setBounds(target, 24, 24, 24, 30);');
    expect(html).not.toContain('alert(1)');
  });

  it('showZoomControl이 false일 때만 줌 컨트롤을 뺀다', () => {
    expect(buildKakaoRouteMapHtml({ ...BASE, showZoomControl: false })).not.toContain(
      'ZoomControl',
    );
    expect(buildKakaoRouteMapHtml({ ...BASE, showZoomControl: true })).toContain(ZOOM_CONTROL);
  });
});

interface LatLng {
  lat: number;
  lng: number;
}

interface FakeElement {
  style: Record<string, string>;
  innerText: string;
}

const point = (latitude: number, longitude: number) => ({ latitude, longitude });
const latLng = (lat: number, lng: number): LatLng => ({ lat, lng });

const DAYS: RouteMapDay[] = [
  { dayIndex: 1, color: '#000000', points: [point(35, 127), point(35.2, 127), point(35.4, 127)] },
  { dayIndex: 2, color: '#000000', points: [point(36, 128), point(36.2, 128)] },
];
const STRAIGHT_DAY1 = [latLng(35, 127), latLng(35.2, 127), latLng(35.4, 127)];
const ROAD_DAY1: DayRoad = {
  path: [point(35.01, 127.01), point(35.1, 127.3), point(35.4, 127.01)],
  legMidpoints: [point(35.1, 127.2), point(35.3, 127.1)],
};
const ROAD_DAY2: DayRoad = {
  path: [point(36, 128.01), point(36.2, 128.5)],
  legMidpoints: [point(36.1, 128.3)],
};

// 가짜 카카오 SDK로 인라인 스크립트를 그대로 실행한다.
function runRouteMap(days: RouteMapDay[] = DAYS) {
  let level = 8;
  let onLoad = () => {};
  const listeners: Record<string, (() => void)[]> = {};
  const fits: LatLng[][] = [];
  const polylines: FakePolyline[] = [];
  const overlays: FakeOverlay[] = [];

  class FakePolyline {
    path: LatLng[];
    setPathCount = 0;
    constructor(options: { path: LatLng[] }) {
      this.path = options.path;
      polylines.push(this);
    }
    setMap() {}
    setOptions() {}
    setPath(path: LatLng[]) {
      this.path = path;
      this.setPathCount += 1;
    }
  }
  class FakeOverlay {
    position: LatLng;
    content: FakeElement;
    zIndex: number;
    constructor(options: { position: LatLng; content: FakeElement; zIndex: number }) {
      this.position = options.position;
      this.content = options.content;
      this.zIndex = options.zIndex;
      overlays.push(this);
    }
    setMap() {}
    setPosition(position: LatLng) {
      this.position = position;
    }
  }
  const map = {
    addControl: vi.fn(),
    relayout: vi.fn(),
    getLevel: () => level,
    setBounds: (bounds: { points: LatLng[] }) => {
      fits.push(bounds.points);
      level = 6;
    },
  };
  const kakao = {
    maps: {
      load: (ready: () => void) => {
        onLoad = ready;
      },
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      Map: function FakeMap() {
        return map;
      },
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      LatLng: function FakeLatLng(lat: number, lng: number) {
        return latLng(lat, lng);
      },
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      LatLngBounds: function FakeBounds() {
        const points: LatLng[] = [];
        return {
          points,
          extend: (position: LatLng) => points.push(position),
          isEmpty: () => points.length === 0,
        };
      },
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      Polyline: FakePolyline,
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      CustomOverlay: FakeOverlay,
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      ZoomControl: function FakeZoomControl() {},
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      ControlPosition: { RIGHT: 'RIGHT' },
      event: {
        addListener: (_target: unknown, type: string, listener: () => void) => {
          listeners[type] = [...(listeners[type] ?? []), listener];
        },
      },
    },
  };
  const window: Record<string, unknown> = {};
  const document = {
    getElementById: () => ({}),
    createElement: (): FakeElement => ({ style: {}, innerText: '' }),
  };
  const html = buildKakaoRouteMapHtml({ appKey: 'k', days, initialSelectedDayIndex: 1 });
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
  new Function('window', 'document', 'kakao', inline.join('\n'))(window, document, kakao);

  return {
    fits,
    lines: polylines,
    load: (beforeRelayout: () => void = () => {}) => {
      onLoad();
      beforeRelayout();
      vi.advanceTimersByTime(200);
    },
    update: (payload: Partial<RouteMapUpdatePayload>) =>
      new Function(
        'window',
        buildRouteMapUpdateScript({ selectedDayIndex: 1, distances: {}, roads: {}, ...payload }),
      )(window),
    drag: () => {
      for (const listener of listeners.dragstart ?? []) listener();
    },
    zoomTo: (next: number) => {
      level = next;
    },
    labels: () => overlays.filter((o) => o.zIndex === 10).map((o) => o.content),
    labelPositions: () => overlays.filter((o) => o.zIndex === 10).map((o) => o.position),
  };
}

describe('일정 지도의 도로', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('도로를 받기 전에는 장소를 직선으로 잇고 라벨을 두 장소 가운데에 둔다', () => {
    const map = runRouteMap();
    map.load();
    map.update({ distances: { '1-0': 3 } });
    expect(map.lines[0].path).toEqual(STRAIGHT_DAY1);
    expect(map.labelPositions()[0]).toEqual(latLng(35.1, 127));
  });

  it('아주 가까운 구간을 0.0km로 적지 않는다', () => {
    const map = runRouteMap();
    map.load();
    map.update({ distances: { '1-0': 3.24, '1-1': 0.02, '2-0': 0 } });
    expect(map.labels()).toMatchObject(
      ['3.2km', '0.1km', '바로 옆'].map((innerText) => ({ innerText })),
    );
  });

  it('도로가 오면 그날 선과 라벨만 옮기고 도로까지 들어오게 한 번 맞춘다', () => {
    const map = runRouteMap();
    map.load();
    const fitCount = map.fits.length;
    map.update({ roads: { 1: ROAD_DAY1 } });

    expect(map.lines[0].path).toEqual([
      latLng(35.01, 127.01),
      latLng(35.1, 127.3),
      latLng(35.4, 127.01),
    ]);
    expect(map.lines[1].setPathCount).toBe(0);
    expect(map.labelPositions()).toEqual([
      latLng(35.1, 127.2),
      latLng(35.3, 127.1),
      latLng(36.1, 128),
    ]);
    expect(map.fits).toHaveLength(fitCount + 1);
    expect(map.fits[fitCount]).toEqual([...STRAIGHT_DAY1, ...map.lines[0].path]);
  });

  it('뜨자마자 지도를 끌었으면 크기 보정 뒤에도 화면을 되돌리지 않는다', () => {
    const map = runRouteMap();
    map.load(() => map.drag());
    expect(map.fits).toHaveLength(1);
  });

  it('지도를 만지지 않았으면 크기 보정 뒤에 다시 맞춘다', () => {
    const map = runRouteMap();
    map.load();
    expect(map.fits).toHaveLength(2);
  });

  it('지도가 준비되기 전에 온 도로도 준비되면 그린다', () => {
    const map = runRouteMap();
    map.update({ roads: { 1: ROAD_DAY1 } });
    map.load();
    expect(map.lines[0].path).toHaveLength(3);
    expect(map.lines[0].path[1]).toEqual(latLng(35.1, 127.3));
    expect(map.fits[0]).toContainEqual(latLng(35.1, 127.3));
  });

  it.each([
    ['끌었으면', (map: ReturnType<typeof runRouteMap>) => map.drag()],
    ['확대했으면', (map: ReturnType<typeof runRouteMap>) => map.zoomTo(3)],
  ])(
    '사용자가 지도를 %s 늦게 온 도로는 그리기만 하고 화면은 두었다가, 일차를 바꾸면 다시 맞춘다',
    (_name, move) => {
      const map = runRouteMap();
      map.load();
      const fitCount = map.fits.length;
      move(map);
      map.update({ roads: { 1: ROAD_DAY1 } });
      expect(map.lines[0].setPathCount).toBe(1);
      expect(map.fits).toHaveLength(fitCount);

      map.update({ selectedDayIndex: 2, roads: { 1: ROAD_DAY1 } });
      expect(map.fits).toHaveLength(fitCount + 1);
      map.update({ selectedDayIndex: 2, roads: { 1: ROAD_DAY1, 2: ROAD_DAY2 } });
      expect(map.fits).toHaveLength(fitCount + 2);
    },
  );

  it('거리만 바뀌거나 다른 날 도로가 오면 화면을 다시 맞추지 않는다', () => {
    const map = runRouteMap();
    map.load();
    const fitCount = map.fits.length;
    map.update({ distances: { '1-0': 3 } });
    map.update({ distances: { '1-0': 3 }, roads: { 2: ROAD_DAY2 } });
    expect(map.fits).toHaveLength(fitCount);
    expect(map.lines[1].path).toEqual([latLng(36, 128.01), latLng(36.2, 128.5)]);
  });

  it('일차를 바꾸면 그날의 장소와 도로 전체로 맞춘다', () => {
    const map = runRouteMap();
    map.load();
    const roads = { 1: ROAD_DAY1, 2: ROAD_DAY2 };
    map.update({ roads });
    map.update({ selectedDayIndex: 2, roads });
    expect(map.fits[map.fits.length - 1]).toEqual([
      latLng(36, 128),
      latLng(36.2, 128),
      latLng(36, 128.01),
      latLng(36.2, 128.5),
    ]);
    // 같은 도로가 다시 와도 선을 새로 만들지 않는다.
    expect(map.lines[0].setPathCount).toBe(1);
  });

  it('도로가 없어지면 직선과 원래 라벨 자리로 돌아간다', () => {
    const map = runRouteMap();
    map.load();
    map.update({ roads: { 1: ROAD_DAY1 } });
    map.update({});
    expect(map.lines[0].path).toEqual(STRAIGHT_DAY1);
    expect(map.labelPositions()[0]).toEqual(latLng(35.1, 127));
  });
});
