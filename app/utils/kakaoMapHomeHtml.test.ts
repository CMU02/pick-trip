import { describe, expect, it } from 'vitest';
import {
  type AnswerPin,
  buildKakaoMapHomeHtml,
  CLEAR_ANSWER_SCRIPT,
  dimPlacesScript,
  focusPlaceScript,
  holdViewScript,
  type MapFitPadding,
  type MapHomePlace,
  parseMapHomeMessage,
  selectAnswerScript,
  setPaddingScript,
  setPlacesScript,
  showAnswerScript,
} from './kakaoMapHomeHtml';

describe('buildKakaoMapHomeHtml', () => {
  it('장소 이름에 </script>가 있어도 스크립트를 끊지 않게 이스케이프한다', () => {
    const html = buildKakaoMapHomeHtml({
      appKey: 'test-key',
      places: [
        {
          id: '1',
          name: '</script><b>쌍계사',
          category: 'culture',
          latitude: 35.23,
          longitude: 127.65,
        },
      ],
    });
    expect(html).not.toContain('</script><b>');
    expect(html).toContain('\\u003c/script>');
    expect(html).toContain('appkey=test-key');
  });

  it('처음 올리는 장소도 스크립트로 보낼 때와 같이 이스케이프한다', () => {
    const named = { ...place('1'), name: '</script>\u2028\u2029' };
    const html = buildKakaoMapHomeHtml({ appKey: 'k', places: [named] });
    expect(html).not.toMatch(/[\u2028\u2029]/);
    expect(runMap([named]).shown()[0].content.attributes['aria-label']).toBe(named.name);
  });
});

describe('buildKakaoMapHomeHtml 색', () => {
  it('지도 타일에 색을 바꾸는 필터를 걸지 않아 카카오맵 기본 색으로 보인다', () => {
    expect(buildKakaoMapHomeHtml({ appKey: 'k', places: [] })).not.toMatch(/filter\s*:/);
  });
});

describe('parseMapHomeMessage', () => {
  it('핀 선택 메시지를 읽는다', () => {
    expect(parseMapHomeMessage('{"type":"select","id":"126"}')).toEqual({
      type: 'select',
      id: '126',
    });
  });

  it('지도 범위 메시지를 읽는다', () => {
    expect(
      parseMapHomeMessage('{"type":"bounds","south":35,"west":127,"north":36,"east":128}'),
    ).toEqual({ type: 'bounds', south: 35, west: 127, north: 36, east: 128 });
  });

  it('준비 신호와 답 핀 선택 메시지를 읽는다', () => {
    expect(parseMapHomeMessage('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parseMapHomeMessage('{"type":"answer","id":"126"}')).toEqual({
      type: 'answer',
      id: '126',
    });
    expect(parseMapHomeMessage('{"type":"answer"}')).toBeNull();
  });

  it('빈 곳을 누른 것과 불러오기 실패를 읽는다', () => {
    expect(parseMapHomeMessage('{"type":"tap","id":"x"}')).toEqual({ type: 'tap' });
    expect(parseMapHomeMessage('{"type":"error"}')).toEqual({ type: 'error' });
  });

  it('깨진 JSON이나 모르는 모양은 무시한다', () => {
    expect(parseMapHomeMessage('not json')).toBeNull();
    expect(parseMapHomeMessage('null')).toBeNull();
    expect(parseMapHomeMessage('{"type":"select","id":3}')).toBeNull();
    expect(parseMapHomeMessage('{"type":"bounds","south":"35"}')).toBeNull();
  });
});

const pin = (id: string, number: number, latitude = 35.2, longitude = 127.7): AnswerPin => ({
  id,
  name: `장소${id}`,
  number,
  latitude,
  longitude,
});

const place = (id: string, latitude = 35.2, longitude = 127.7): MapHomePlace => ({
  id,
  name: `장소${id}`,
  category: 'culture',
  latitude,
  longitude,
});

const PAD = { top: 100, minTop: 100, bottom: 300 };

interface LatLng {
  lat: number;
  lng: number;
}

interface FakeClick {
  target?: unknown;
  clientX?: number;
  clientY?: number;
}

class FakeElement {
  className = '';
  textContent = '';
  innerHTML = '';
  offsetWidth = 60;
  attributes: Record<string, string> = {};
  children: FakeElement[] = [];
  stopPropagation = vi.fn();
  private listeners: Record<string, (event: object) => void> = {};

  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  appendChild(child: FakeElement) {
    this.children.push(child);
  }
  addEventListener(type: string, listener: (event: object) => void) {
    this.listeners[type] = listener;
  }
  press() {
    this.listeners.pointerdown({ target: this });
  }
  click(event: FakeClick = {}) {
    this.listeners.click({ target: this, stopPropagation: this.stopPropagation, ...event });
  }
}

// 버튼(누르는 영역)의 한 변. 클래스가 없으면 안이 모두 absolute라 폭이 없다.
const boxOf = ({ className }: FakeElement) => {
  const names = className.split(' ');
  if (names.includes('focus')) return 46;
  if (names.includes('dot')) return 32;
  return names.includes('pin') || names.includes('num') ? 44 : 0;
};

// 0은 원, 1은 이름표
const nameOf = (element: FakeElement) => element.children[1];

interface RunOptions {
  fitPadding?: MapFitPadding;
  // 'manual'이면 finishLoad를 부를 때까지 카카오맵이 준비되지 않는다.
  sdk?: 'ready' | 'manual' | 'missing';
}

// HTML의 스크립트를 순서대로 가짜 kakao·document로 실행한다. 화면 좌표는 경도·위도 1도를 1000px로 친다.
function runMap(
  places: MapHomePlace[] = [],
  { fitPadding = { top: 48, minTop: 48, bottom: 48 }, sdk = 'ready' }: RunOptions = {},
) {
  const posted: unknown[] = [];
  const overlays: FakeOverlay[] = [];
  const listeners: Record<string, (() => void)[]> = {};
  const size = { clientWidth: 400, clientHeight: 800 };
  const center = { lat: 35.2, lng: 127.7 };
  const latLng = (lat: number, lng: number): LatLng => ({ lat, lng });
  const map = {
    setBounds: vi.fn(),
    level: 9,
    getLevel: () => map.level,
    setLevel: vi.fn((level: number) => {
      map.level = level;
    }),
    getBounds: () => ({
      getSouthWest: () => ({ getLat: () => 35, getLng: () => 127 }),
      getNorthEast: () => ({ getLat: () => 36, getLng: () => 128 }),
    }),
    getCenter: () => center,
    setCenter: vi.fn(),
    panTo: vi.fn(),
    relayout: vi.fn(),
    getProjection: () => ({
      containerPointFromCoords: (p: LatLng) => ({
        x: 200 + (p.lng - center.lng) * 1000,
        y: 400 - (p.lat - center.lat) * 1000,
      }),
      coordsFromContainerPoint: (p: { x: number; y: number }) =>
        latLng(center.lat - (p.y - 400) / 1000, center.lng + (p.x - 200) / 1000),
    }),
  };
  class FakeOverlay {
    content: FakeElement;
    position: LatLng;
    zIndex: number | undefined;
    visible = false;
    // 카카오맵은 지도에 올릴 때만 크기를 재서 가운데를 맞추고, 그 뒤로 크기가 바뀌어도 다시 재지 않는다.
    measured = 0;
    constructor(options: { content: FakeElement; position: LatLng; zIndex?: number }) {
      this.content = options.content;
      this.position = options.position;
      this.zIndex = options.zIndex;
      overlays.push(this);
    }
    setMap(target: unknown) {
      if (target !== null && !this.visible) this.measured = boxOf(this.content);
      this.visible = target !== null;
    }
    setZIndex(zIndex: number) {
      this.zIndex = zIndex;
    }
  }
  let finishLoad = () => {};
  const kakao = {
    maps: {
      load: (ready: () => void) => {
        finishLoad = ready;
        if (sdk === 'ready') ready();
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
        const lats = () => points.map((p) => p.lat);
        const lngs = () => points.map((p) => p.lng);
        return {
          points,
          extend: (p: LatLng) => points.push(p),
          isEmpty: () => points.length === 0,
          getSouthWest: () => latLng(Math.min(...lats()), Math.min(...lngs())),
          getNorthEast: () => latLng(Math.max(...lats()), Math.max(...lngs())),
        };
      },
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      Point: function FakePoint(x: number, y: number) {
        return { x, y };
      },
      // biome-ignore lint/style/useNamingConvention: 카카오맵 SDK 이름 그대로다
      CustomOverlay: FakeOverlay,
      event: {
        addListener: (_target: unknown, type: string, listener: () => void) => {
          listeners[type] = [...(listeners[type] ?? []), listener];
        },
      },
    },
  };
  const window: Record<string, unknown> = {
    // biome-ignore lint/style/useNamingConvention: react-native-webview 전역 이름 그대로다
    ReactNativeWebView: { postMessage: (data: string) => posted.push(JSON.parse(data)) },
  };
  const document = {
    getElementById: () => size,
    createElement: () => new FakeElement(),
  };
  const html = buildKakaoMapHomeHtml({ appKey: 'k', places, fitPadding });
  // 인라인 스크립트는 전역을 함께 쓰므로 이어 붙여 실행한다. 외부 스크립트의 onerror는 돌려준 함수로 흉내 낸다.
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
  const failScript = new Function(
    'window',
    'document',
    'kakao',
    `${inline.join('\n')}\nreturn failMap;`,
  )(window, document, sdk === 'missing' ? undefined : kakao) as () => void;

  return {
    map,
    posted,
    failScript,
    finishLoad: () => finishLoad(),
    run: (script: string) => new Function('window', script)(window),
    fire: (type: string) => {
      for (const listener of listeners[type] ?? []) listener();
    },
    shown: () => overlays.filter((overlay) => overlay.visible),
    classes: () => overlays.filter((o) => o.visible).map((o) => o.content.className),
    // 화면 좌표로 누른 것처럼 그 핀에 클릭을 보낸다.
    pressAt: (overlay: FakeOverlay, clientX: number, clientY: number) =>
      overlay.content.click({ clientX, clientY }),
    fitted: () => map.setBounds.mock.calls.map(([, ...pad]) => pad),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('앱에서 지도로 보내는 스크립트', () => {
  it('이름의 <, U+2028, U+2029를 이스케이프해도 값은 그대로 전달한다', () => {
    const name = `</script>"'\\\u2028\u2029`;
    const calls = [
      [showAnswerScript([{ ...pin('1', 1), name }], PAD), 'showAnswer'],
      [focusPlaceScript({ ...place('1'), name }), 'focusPlace'],
      [setPlacesScript([{ ...place('1'), name }], { fit: true }), 'setPlaces'],
    ] as const;
    for (const [script, method] of calls) {
      expect(script).not.toMatch(/[<\u2028\u2029]/);
      expect(script.endsWith('true;')).toBe(true);
      const spy = vi.fn();
      new Function('window', script)({ mapHome: { [method]: spy } });
      expect(JSON.stringify(spy.mock.calls[0][0])).toContain(JSON.stringify(name));
    }
  });

  it('지도가 준비되기 전에는 아무것도 하지 않는다', () => {
    for (const script of [
      showAnswerScript([pin('1', 1)], PAD),
      selectAnswerScript(null),
      CLEAR_ANSWER_SCRIPT,
      focusPlaceScript(null),
      dimPlacesScript(true),
      holdViewScript(true),
      setPaddingScript(PAD),
      setPlacesScript([], { fit: true }),
    ]) {
      expect(() => new Function('window', script)({})).not.toThrow();
    }
  });
});

describe('지도 불러오기', () => {
  it('준비되면 ready만 보내고 시간이 지나도 error를 보내지 않는다', () => {
    const { posted } = runMap();
    vi.advanceTimersByTime(20000);
    expect(posted).toEqual([{ type: 'ready' }]);
  });

  it('스크립트를 못 받으면 예외 없이 error를 한 번만 보낸다', () => {
    const { posted, failScript } = runMap([place('1')], { sdk: 'missing' });
    failScript();
    vi.advanceTimersByTime(20000);
    expect(posted).toEqual([{ type: 'error' }]);
  });

  it('스크립트 태그의 onerror가 앞선 스크립트의 함수를 부른다', () => {
    const html = buildKakaoMapHomeHtml({ appKey: 'k', places: [] });
    const sdkTag = html.indexOf('onerror="failMap()"');
    expect(sdkTag).toBeGreaterThan(html.indexOf('function failMap()'));
    expect(html.indexOf('kakao.maps.load')).toBeGreaterThan(sdkTag);
  });

  it('10초 안에 준비되지 않으면 error를 보내고, 뒤늦게 준비되면 ready를 보낸다', () => {
    const { posted, finishLoad, failScript } = runMap([], { sdk: 'manual' });
    vi.advanceTimersByTime(9999);
    expect(posted).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(posted).toEqual([{ type: 'error' }]);
    finishLoad();
    failScript();
    expect(posted).toEqual([{ type: 'error' }, { type: 'ready' }]);
  });
});

describe('핀이 없는 곳 누르기', () => {
  const taps = (posted: unknown[]) =>
    posted.filter((message) => (message as { type: string }).type === 'tap').length;

  it('누르고 잠시 뒤 tap을 한 번 보낸다', () => {
    const { fire, posted } = runMap();
    fire('click');
    expect(taps(posted)).toBe(0);
    vi.advanceTimersByTime(300);
    expect(taps(posted)).toBe(1);
  });

  it('핀 클릭과 지도 클릭이 어느 순서로 겹쳐도 핀만 알린다', () => {
    for (const mapFirst of [true, false]) {
      const { fire, posted, shown } = runMap([place('1')]);
      const { content } = shown()[0];
      if (mapFirst) fire('click');
      content.click();
      if (!mapFirst) fire('click');
      vi.advanceTimersByTime(1000);
      expect(content.stopPropagation).toHaveBeenCalled();
      expect(posted).toEqual([{ type: 'ready' }, { type: 'select', id: '1' }]);
    }
  });

  it('핀을 누르기 시작하면, 지도 클릭 뒤 핀 클릭이 늦게 와도 빈 곳으로 알리지 않는다', () => {
    const { fire, posted, shown } = runMap([place('1')]);
    const { content } = shown()[0];
    fire('click');
    content.press();
    vi.advanceTimersByTime(100);
    fire('click');
    vi.advanceTimersByTime(1000);
    expect(taps(posted)).toBe(0);
    content.click();
    expect(posted.at(-1)).toEqual({ type: 'select', id: '1' });
  });

  it('핀을 누르고 시간이 지난 뒤의 빈 곳은 다시 알린다', () => {
    const { fire, posted, shown } = runMap([place('1')]);
    shown()[0].content.click();
    vi.advanceTimersByTime(400);
    fire('click');
    vi.advanceTimersByTime(300);
    expect(taps(posted)).toBe(1);
  });

  it.each(['dragstart', 'dragend', 'zoom_start', 'zoom_changed', 'dblclick'])(
    '%s와 겹친 클릭은 tap이 아니다',
    (type) => {
      const { fire, posted } = runMap();
      fire('click');
      fire(type);
      fire('click');
      vi.advanceTimersByTime(1000);
      expect(taps(posted)).toBe(0);
    },
  );
});

describe('여백', () => {
  it('처음 여백으로 맞추고, setPadding은 지도를 옮기지 않고 다음 맞춤부터 쓴다', () => {
    const { run, map, fitted } = runMap([place('1')], {
      fitPadding: { top: 180.4, minTop: 120, bottom: 364 },
    });
    expect(fitted()).toEqual([[180, 48, 364, 48]]);
    run(setPaddingScript({ top: 120, minTop: 80, bottom: 200.6 }));
    expect(map.setBounds).toHaveBeenCalledTimes(1);
    expect(map.panTo).not.toHaveBeenCalled();
    run('window.mapHome.fitAll()');
    expect(fitted().at(-1)).toEqual([120, 48, 201, 48]);
  });

  it('숫자가 아닌 여백은 무시한다', () => {
    const { run, fitted } = runMap([place('1')]);
    run(setPaddingScript({ top: Number.NaN, minTop: Number.NaN, bottom: 90 }));
    run('window.mapHome.fitAll()');
    expect(fitted().at(-1)).toEqual([48, 48, 90, 48]);
  });

  // 지도 높이는 800이다.
  it.each([
    ['넉넉하면 그대로 둔다', 445, [195, 445]],
    ['모자라면 위부터 줄인다', 480, [160, 480]],
    ['위를 다 줄여 들어가면 아래는 그대로 둔다', 580, [139, 580]],
    ['그래도 모자랄 때만 아래를 줄인다', 660, [139, 581]],
  ])('남는 높이가 %s', (_name, bottom, [top, fittedBottom]) => {
    const { run, fitted } = runMap();
    run(showAnswerScript([pin('1', 1), pin('2', 2, 35.3)], { top: 195, minTop: 139, bottom }));
    expect(fitted().at(-1)).toEqual([top, 48, fittedBottom, 48]);
  });

  it('지나친 확대를 막을 때와 고른 핀을 옮길 때도 줄인 여백의 빈 영역을 쓴다', () => {
    const { run, map, fitted } = runMap();
    map.level = 1;
    run(showAnswerScript([pin('1', 1)], { top: 320, minTop: 140, bottom: 960 }));
    expect(fitted().at(-1)).toEqual([140, 48, 580, 48]);
    expect(map.setLevel).toHaveBeenCalledWith(5);
    // 핀(화면 가운데)이 빈 영역(140~220) 가운데에 오도록 중심을 내린다.
    expect(map.setCenter.mock.calls[0][0].lat).toBeCloseTo(34.98);
    run(selectAnswerScript('1'));
    expect(map.panTo.mock.calls[0][0].lat).toBeCloseTo(34.98);
  });
});

describe('장소 바꾸기', () => {
  it('앞 장소를 지우고 새 장소에 맞춘 뒤 지금 범위를 알린다', () => {
    const page = runMap([place('1')]);
    page.map.setBounds.mockClear();
    page.run(setPlacesScript([place('2', 36.8), place('3', 36.9)], { fit: true }));
    expect(page.shown().map((o) => o.content.attributes['aria-label'])).toEqual(['장소2', '장소3']);
    expect(page.map.setBounds).toHaveBeenCalledTimes(1);
    expect(page.posted.at(-1)).toEqual({
      type: 'bounds',
      south: 35,
      west: 127,
      north: 36,
      east: 128,
    });
  });

  it('답이나 고른 곳을 보는 중이거나 fit이 아니면 지도를 옮기지 않고, 답이 있으면 점으로 그린다', () => {
    const answered = runMap([place('1')]);
    answered.run(showAnswerScript([pin('9', 1)], PAD));
    answered.map.setBounds.mockClear();
    answered.run(setPlacesScript([place('2'), place('9')], { fit: true }));
    expect(answered.map.setBounds).not.toHaveBeenCalled();
    expect(answered.classes().sort()).toEqual(['num', 'pin dot']);

    const focused = runMap([place('1')]);
    focused.run(focusPlaceScript(place('2')));
    focused.map.setBounds.mockClear();
    focused.run(setPlacesScript([place('2'), place('3')], { fit: true }));
    expect(focused.map.setBounds).not.toHaveBeenCalled();
    expect(focused.classes().sort()).toEqual(['focus', 'pin']);

    const still = runMap([place('1')]);
    still.map.setBounds.mockClear();
    still.run(setPlacesScript([place('2')], { fit: false }));
    expect(still.map.setBounds).not.toHaveBeenCalled();
  });
});

describe('지역이 바뀔 때', () => {
  const next = [place('2', 36.8), place('3', 36.9)];
  // 마지막으로 맞춘 곳들의 위도
  const fittedLats = (map: ReturnType<typeof runMap>['map']) =>
    map.setBounds.mock.calls.at(-1)?.[0].points.map((point: LatLng) => point.lat);

  it('앞 지역의 답 핀 때문에 미룬 맞춤은 핀을 걷을 때 한다', () => {
    const { run, map } = runMap([place('1')]);
    run(showAnswerScript([pin('9', 1)], PAD));
    run(setPlacesScript(next, { fit: true }));
    map.setBounds.mockClear();
    run(CLEAR_ANSWER_SCRIPT);
    expect(fittedLats(map)).toEqual([36.8, 36.9]);
  });

  it('고른 곳 때문에 미룬 맞춤은 고른 곳을 풀 때 한 번만 한다', () => {
    const { run, map } = runMap([place('1')]);
    run(focusPlaceScript(place('1')));
    map.setBounds.mockClear();
    run(setPlacesScript(next, { fit: true }));
    expect(map.setBounds).not.toHaveBeenCalled();
    run(focusPlaceScript(null));
    expect(fittedLats(map)).toEqual([36.8, 36.9]);
    run(focusPlaceScript(place('2', 36.8)));
    run(focusPlaceScript(null));
    expect(map.setBounds).toHaveBeenCalledTimes(1);
  });

  it('답과 고른 곳이 함께 있으면 둘 다 없어진 뒤에 새 지역만 맞춘다', () => {
    const { run, map } = runMap([place('1')]);
    run(showAnswerScript([pin('9', 1)], PAD));
    run(focusPlaceScript(place('1')));
    map.setBounds.mockClear();
    run(setPlacesScript(next, { fit: true }));
    run(CLEAR_ANSWER_SCRIPT);
    expect(map.setBounds).not.toHaveBeenCalled();
    run(focusPlaceScript(null));
    expect(fittedLats(map)).toEqual([36.8, 36.9]);
  });

  it('새 답에 맞췄으면 미룬 맞춤은 버린다', () => {
    const { run, map } = runMap([place('1')]);
    run(focusPlaceScript(place('1')));
    run(setPlacesScript(next, { fit: true }));
    run(showAnswerScript([pin('2', 1, 36.8)], PAD));
    map.setBounds.mockClear();
    run(focusPlaceScript(null));
    expect(map.setBounds).not.toHaveBeenCalled();
  });
});

describe('지도를 붙들어 둘 때', () => {
  const next = [place('2', 36.8), place('3', 36.9)];

  it('답을 걷거나 새 장소를 받거나 고른 곳을 풀어도 움직이지 않고, 풀리면 한 번 맞춘다', () => {
    const { run, map } = runMap([place('1')]);
    run(showAnswerScript([pin('9', 1)], PAD));
    run(focusPlaceScript(place('1')));
    vi.advanceTimersByTime(200);
    map.setBounds.mockClear();
    map.setCenter.mockClear();
    run(holdViewScript(true));
    run(CLEAR_ANSWER_SCRIPT);
    run(setPlacesScript(next, { fit: true }));
    run(focusPlaceScript(null));
    expect(map.setBounds).not.toHaveBeenCalled();
    expect(map.setCenter).not.toHaveBeenCalled();
    expect(map.panTo).not.toHaveBeenCalled();
    run(holdViewScript(false));
    expect(map.setBounds).toHaveBeenCalledTimes(1);
    expect(map.setBounds.mock.calls[0][0].getSouthWest().lat).toBeCloseTo(36.8);
    run(holdViewScript(false));
    expect(map.setBounds).toHaveBeenCalledTimes(1);
  });

  it('다시 불러온 직후의 새 장소와 200ms 보정도 풀릴 때까지 미룬다', () => {
    const { run, map } = runMap();
    run(holdViewScript(true));
    run(setPlacesScript(next, { fit: true }));
    vi.advanceTimersByTime(200);
    expect(map.relayout).toHaveBeenCalled();
    expect(map.setBounds).not.toHaveBeenCalled();
    run(holdViewScript(false));
    expect(map.setBounds).toHaveBeenCalledTimes(1);
  });

  it('미룬 것이 없으면 풀려도 사용자가 보던 지도를 옮기지 않는다', () => {
    const { run, map } = runMap([place('1')]);
    vi.advanceTimersByTime(200);
    map.setBounds.mockClear();
    run(holdViewScript(true));
    run(holdViewScript(false));
    expect(map.setBounds).not.toHaveBeenCalled();
  });
});

describe('답 핀', () => {
  it('답과 같은 장소는 숨기고 다른 장소는 점으로 바꾸며, 이전 답 핀을 지운다', () => {
    const { run, shown, classes, posted } = runMap([place('1', 35.1), place('2', 35.3)]);
    run(showAnswerScript([pin('1', 1)], PAD));
    expect(classes()).toEqual(['pin dot', 'num']);
    run(showAnswerScript([{ ...pin('2', 1), name: '<b>화개' }], PAD));
    expect(classes()).toEqual(['pin dot', 'num']);
    const [dot, answer] = shown().map((o) => o.content);
    expect(answer.attributes['aria-label']).toBe('1번 <b>화개');
    expect(nameOf(answer).textContent).toBe('<b>화개');
    expect(answer.innerHTML + nameOf(answer).innerHTML).toBe('');
    answer.click();
    dot.click();
    expect(posted.slice(1)).toEqual([
      { type: 'answer', id: '2' },
      { type: 'select', id: '1' },
    ]);
  });

  it('고른 핀을 위로 올리고, 가려져 있으면 빈 영역 가운데로 옮긴다', () => {
    const { run, map, shown, classes } = runMap();
    // y=400은 빈 영역(100~500) 안, 35.0은 y=600이라 패널에 가린다.
    run(showAnswerScript([pin('1', 1), pin('2', 2, 35.0)], PAD));
    run(selectAnswerScript('1', { pan: true }));
    expect(map.panTo).not.toHaveBeenCalled();
    run(selectAnswerScript('2', { pan: true }));
    expect(classes()).toEqual(['num other', 'num selected']);
    expect(shown().map((o) => o.content.attributes['aria-pressed'])).toEqual(['false', 'true']);
    expect(shown()[1].zIndex).toBeGreaterThan(shown()[0].zIndex ?? 0);
    expect(map.panTo.mock.calls[0][0].lat).toBeCloseTo(34.9);
    run(selectAnswerScript(null));
    expect(classes()).toEqual(['num', 'num']);
  });

  it('pan:false로 고르면 가려져 있어도, 200ms 보정에서도 지도를 옮기지 않는다', () => {
    const { run, map } = runMap();
    run(showAnswerScript([pin('1', 1), pin('2', 2, 35.0)], PAD));
    map.setBounds.mockClear();
    run(selectAnswerScript('2', { pan: false }));
    vi.advanceTimersByTime(200);
    expect(map.relayout).toHaveBeenCalled();
    expect(map.panTo).not.toHaveBeenCalled();
    expect(map.setBounds).not.toHaveBeenCalled();
    // 크기를 다시 잰 뒤 보던 가운데를 지킨다.
    expect(map.setCenter.mock.calls).toEqual([[map.getCenter()]]);
  });

  it('200ms 보정이 답 맞춤을 덮지 않고, 그 전에 고른 핀이 가려져 있으면 옮긴다', () => {
    const { run, map, shown, fitted } = runMap([place('9', 35.23, 127.65)]);
    run(showAnswerScript([pin('1', 1), pin('2', 2, 35.0)], PAD));
    run(selectAnswerScript('2'));
    map.setBounds.mockClear();
    map.panTo.mockClear();
    nameOf(shown()[2].content).className = '';
    vi.advanceTimersByTime(200);
    expect(fitted()).toEqual([[100, 48, 300, 48]]);
    // 지역 장소(경도 127.65)가 아니라 답 핀(127.7)만 담은 범위여야 한다.
    expect(map.setBounds.mock.calls[0][0].getSouthWest().lng).toBeCloseTo(127.7);
    expect(nameOf(shown()[2].content).className).toBe('name');
    expect(map.panTo).toHaveBeenCalledTimes(1);
  });

  it('불러오자마자 사용자가 지도를 끌면 200ms 보정이 되돌리지 않는다', () => {
    const { fire, map } = runMap([place('1')]);
    map.setBounds.mockClear();
    fire('dragstart');
    vi.advanceTimersByTime(200);
    expect(map.setBounds).not.toHaveBeenCalled();
  });

  it('이름이 옆 핀이나 다른 이름에 겹치면 옆으로 옮기고, 자리가 없으면 숨긴다', () => {
    const { run, shown } = runMap();
    const names = () => shown().map((o) => nameOf(o.content).className);
    // 2번이 1번 바로 아래(30px)에 있어 1번 이름은 오른쪽으로 간다.
    run(showAnswerScript([pin('1', 1), pin('2', 2, 35.17)], PAD));
    expect(names()).toEqual(['name right', 'name']);
    // 아래·오른쪽·왼쪽이 모두 다른 핀으로 막혔다.
    const crowded = [
      pin('1', 1),
      pin('2', 2, 35.17),
      pin('3', 3, 35.2, 127.74),
      pin('4', 4, 35.2, 127.66),
    ];
    run(showAnswerScript(crowded, PAD));
    expect(names()[0]).toBe('name hidden');
    // 고르면 이름이 위로라도 보인다.
    run(selectAnswerScript('1'));
    expect(names()[0]).toBe('name above');
  });

  it('7곳까지는 이름을 보여 주고, 넘으면 번호만 보여 주되 고른 핀의 이름은 보인다', () => {
    const { run, shown, classes } = runMap();
    const pins = Array.from({ length: 8 }, (_, i) => pin(String(i + 1), i + 1, 35.5 - i * 0.08));
    const visibleNames = () =>
      shown()
        .filter((o) => !nameOf(o.content).className.includes('hidden'))
        .map((o) => nameOf(o.content).textContent);
    run(showAnswerScript(pins.slice(0, 7), PAD));
    expect(visibleNames()).toHaveLength(7);
    expect(classes()[0]).toBe('num');
    run(showAnswerScript(pins, PAD));
    expect(visibleNames()).toEqual([]);
    expect(classes()[0]).toBe('num many');
    run(selectAnswerScript('3'));
    expect(visibleNames()).toEqual(['장소3']);
    expect(classes().slice(2, 4)).toEqual(['num many selected', 'num many other']);
  });

  it('누른 자리에 보이는 원이 없으면 위에 있는 핀이 아니라 가장 가까운 핀을 알린다', () => {
    // 1번 원은 216까지, 2번 원은 229부터, 점은 224다.
    const { run, shown, pressAt, posted } = runMap([place('9', 35.2, 127.724)]);
    run(showAnswerScript([pin('1', 1), pin('2', 2, 35.2, 127.745)], PAD));
    const [, first] = shown();
    pressAt(first, 218, 400);
    pressAt(first, 230, 400);
    pressAt(first, 205, 400);
    // 이름표는 어디를 눌러도 그 핀의 것이다.
    first.content.click({ target: nameOf(first.content), clientX: 229, clientY: 420 });
    expect(posted.slice(1)).toEqual([
      { type: 'select', id: '9' },
      { type: 'answer', id: '2' },
      { type: 'answer', id: '1' },
      { type: 'answer', id: '1' },
    ]);
  });

  it('점이 큰 핀의 원에 가려져 있으면 큰 핀을 알린다', () => {
    const { run, shown, pressAt, posted } = runMap([place('9', 35.2, 127.715)]);
    run(showAnswerScript([pin('1', 1), pin('2', 2, 35.2, 127.73)], PAD));
    const last = () => posted.at(-1);
    const dot = shown()[0];
    pressAt(dot, 213, 400);
    expect(last()).toEqual({ type: 'answer', id: '1' });
    // 고르면 원이 22px로 커져 옆 번호 핀과 겹친 자리도 덮는다.
    run(selectAnswerScript('1'));
    pressAt(dot, 221, 400);
    expect(last()).toEqual({ type: 'answer', id: '1' });
    pressAt(dot, 224, 400);
    expect(last()).toEqual({ type: 'answer', id: '2' });

    const focused = runMap([place('9', 35.2, 127.715)]);
    focused.run(dimPlacesScript(true));
    focused.run(focusPlaceScript(place('x')));
    focused.pressAt(focused.shown()[0], 215, 400);
    expect(focused.posted.at(-1)).toEqual({ type: 'select', id: 'x' });
  });

  it('clearAnswer는 처음 모양으로 되돌리고, 답이 없을 때 불러도 안전하다', () => {
    const { run, map, classes } = runMap([place('1')]);
    map.setBounds.mockClear();
    run(CLEAR_ANSWER_SCRIPT);
    expect(map.setBounds).not.toHaveBeenCalled();
    run(showAnswerScript([pin('1', 1)], PAD));
    run(CLEAR_ANSWER_SCRIPT);
    expect(classes()).toEqual(['pin']);
    expect(map.setBounds).toHaveBeenCalledTimes(2);
  });
});

describe('고른 곳 핀', () => {
  it('원래 핀을 숨기고 코랄 핀과 이름으로 보여 주며, 해제하면 되돌린다', () => {
    const { run, shown, classes } = runMap([place('1', 35.1), place('2', 35.3)]);
    run(focusPlaceScript({ ...place('1', 35.1), name: '<b>쌍계사' }));
    expect(classes()).toEqual(['pin', 'focus']);
    const { content } = shown()[1];
    expect(nameOf(content).textContent).toBe('<b>쌍계사');
    expect(nameOf(content).className).toBe('name');
    expect(content.attributes['aria-label']).toBe('<b>쌍계사');
    run(focusPlaceScript(place('2', 35.3)));
    expect(classes()).toEqual(['pin', 'focus']);
    run(focusPlaceScript(null));
    expect(classes()).toEqual(['pin', 'pin']);
  });

  it('목록에 없는 장소도 그리고, 화면 밖이면 보이게 옮긴다', () => {
    const { run, map, shown, posted } = runMap([place('1')]);
    run(focusPlaceScript(place('far', 36.8)));
    expect(shown()).toHaveLength(2);
    expect(map.panTo).toHaveBeenCalledTimes(1);
    shown()[1].content.click();
    expect(posted.at(-1)).toEqual({ type: 'select', id: 'far' });
    map.panTo.mockClear();
    run(focusPlaceScript(place('far', 36.8), { pan: false }));
    vi.advanceTimersByTime(200);
    expect(map.panTo).not.toHaveBeenCalled();
  });

  it('보는 중에 keepView로 답이 오면 핀만 바꾸고 지도와 고른 곳을 그대로 둔다', () => {
    const { run, map, classes } = runMap([place('1', 35.1), place('2', 35.3)]);
    run(focusPlaceScript(place('2', 35.3)));
    map.setBounds.mockClear();
    run(showAnswerScript([pin('1', 1, 35.1), pin('3', 2, 35.0)], PAD, { keepView: true }));
    vi.advanceTimersByTime(200);
    expect(classes()).toEqual(['focus small', 'num', 'num']);
    expect(map.setBounds).not.toHaveBeenCalled();
    expect(map.setLevel).not.toHaveBeenCalled();
    expect(map.panTo).not.toHaveBeenCalled();
    // 장소가 없는 답이어도 지도는 그대로다.
    run(showAnswerScript([], PAD, { keepView: true }));
    expect(classes()).toEqual(['pin', 'focus']);
    expect(map.setBounds).not.toHaveBeenCalled();
    // 답을 펼치면 keepView 없이 다시 불러 맞춘다.
    run(showAnswerScript([pin('1', 1, 35.1)], PAD));
    expect(map.setBounds).toHaveBeenCalledTimes(1);
  });

  it('답에 보던 곳이 들어 있으면 번호 핀을 겹쳐 그리지 않고, 해제하면 번호 핀이 보인다', () => {
    const { run, classes } = runMap([place('1')]);
    run(focusPlaceScript(place('1')));
    run(showAnswerScript([pin('1', 1), pin('2', 2, 35.3)], PAD, { keepView: true }));
    expect(classes()).toEqual(['focus small', 'num']);
    run(focusPlaceScript(null));
    expect(classes()).toEqual(['num', 'num']);
  });

  it('이름이 번호 핀에 가리면 위로 옮기고, 7곳을 넘어도 이름을 보여 준다', () => {
    const { run, shown } = runMap();
    const pins = Array.from({ length: 8 }, (_, i) => pin(String(i), i + 1, 35.17 - i * 0.05));
    run(showAnswerScript(pins, PAD));
    run(focusPlaceScript(place('x')));
    const names = shown().map((o) => nameOf(o.content).className);
    expect(names.at(-1)).toBe('name above');
    expect(names.slice(0, -1).every((name) => name === 'name hidden')).toBe(true);
  });
});

describe('핀의 자리', () => {
  it('어떤 상태로 바뀌어도 지도에 올릴 때 잰 크기가 지금 크기와 같아 좌표에서 밀리지 않는다', () => {
    const { run, shown } = runMap([place('1'), place('2', 35.3)]);
    const steps = [
      focusPlaceScript(place('1')),
      dimPlacesScript(true),
      focusPlaceScript(place('2', 35.3)),
      dimPlacesScript(false),
      focusPlaceScript(null),
      showAnswerScript([pin('1', 1), pin('3', 2, 35.1)], PAD),
      selectAnswerScript('1'),
      focusPlaceScript(place('2', 35.3)),
      focusPlaceScript(null),
      CLEAR_ANSWER_SCRIPT,
    ];
    for (const step of steps) {
      run(step);
      for (const overlay of shown()) {
        expect([step, overlay.measured]).toEqual([step, boxOf(overlay.content)]);
      }
    }
  });
});

describe('답을 기다리는 동안', () => {
  it('장소를 점으로 물렸다가 되돌리고, 번호 핀이 있으면 계속 점이다', () => {
    const { run, map, classes } = runMap([place('1'), place('2', 35.3)]);
    map.setBounds.mockClear();
    run(dimPlacesScript(true));
    expect(classes()).toEqual(['pin dot', 'pin dot']);
    run(dimPlacesScript(false));
    expect(classes()).toEqual(['pin', 'pin']);
    expect(map.setBounds).not.toHaveBeenCalled();
    run(showAnswerScript([pin('1', 1)], PAD));
    run(dimPlacesScript(false));
    expect(classes()).toEqual(['pin dot', 'num']);
  });
});

describe('여행지로 보기 어려운 매장', () => {
  const store = (id: string, latitude = 35.2, longitude = 127.7): MapHomePlace => ({
    ...place(id, latitude, longitude),
    everydayStore: true,
  });

  it('빼지 않고 다른 장소보다 작고 흐린 점으로 그 아래에 그린다', () => {
    const app = runMap([place('1'), store('2')]);
    const [normal, faint] = app.shown();
    expect(app.classes()).toEqual(['pin', 'pin store']);
    expect(faint.zIndex).toBeLessThan(normal.zIndex ?? 0);
    expect(faint.content.attributes['aria-label']).toBe('장소2');
  });

  it('답이 떠서 장소가 점으로 물러났다가 돌아와도 매장은 계속 흐리다', () => {
    const app = runMap([place('1'), store('2', 35.3)]);
    app.run(dimPlacesScript(true));
    expect(app.classes()).toEqual(['pin dot', 'pin dot store']);
    app.run(dimPlacesScript(false));
    expect(app.classes()).toEqual(['pin', 'pin store']);
  });

  it('겹친 자리를 누르면 더 크게 보이는 장소가, 따로 있으면 매장이 골라진다', () => {
    const app = runMap([place('1'), store('2', 35.205), store('3', 35.3)]);
    const [, near, far] = app.shown();
    app.pressAt(near, 200, 395);
    app.pressAt(far, 200, 300);
    expect(app.posted.slice(-2)).toEqual([
      { type: 'select', id: '1' },
      { type: 'select', id: '3' },
    ]);
  });

  it('고르면 다른 장소와 똑같이 크게 보인다', () => {
    const app = runMap([store('2')]);
    app.run(focusPlaceScript(store('2')));
    expect(app.classes()).toEqual(['focus']);
  });
});
