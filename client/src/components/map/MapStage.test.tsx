import { readFileSync } from "node:fs";

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useMapStageStore } from "@/stores/mapStageStore";
import {
  installKakaoMock,
  type KakaoMockInstances,
  uninstallKakaoMock,
} from "@/test/kakaoMapMock";
import { mockViewport } from "@/test/viewport";
import type { MapScene, SceneLine, ScenePin } from "@/types/mapScene";

const loadKakaoMaps = vi.fn(() => Promise.resolve());
const lateReadyListeners = new Set<() => void>();
vi.mock("@/lib/kakaoMapLoader", () => ({
  loadKakaoMaps: () => loadKakaoMaps(),
  onKakaoMapsLateReady: (listener: () => void) => {
    lateReadyListeners.add(listener);
    return () => lateReadyListeners.delete(listener);
  },
}));

import { MapStage } from "./MapStage";

type MockMap = KakaoMockInstances["maps"][number];

let instances: KakaoMockInstances;
let size = { width: 800, height: 600 };
const mapHandlers: Record<string, Set<() => void>> = {};
const observers = new Set<FakeResizeObserver>();
const panTo = vi.fn();
let failBounds = false;
// 실제 SDK는 지도를 옮기는 호출 안에서 idle을 알린다. 늦게 알려도 맞아야 한다.
let isIdleLate = false;
let lateIdles = 0;

const notifyMap = (type: "idle" | "click") => {
  for (const handler of [...(mapHandlers[type] ?? [])]) handler();
};
const notifyIdle = () => {
  if (isIdleLate) lateIdles += 1;
  else notifyMap("idle");
};
const flushIdles = () =>
  act(() => {
    for (; lateIdles > 0; lateIdles -= 1) notifyMap("idle");
  });
// 처음 볼 때와 크기가 달라졌을 때만, 만든 순서대로 알린다.
class FakeResizeObserver {
  private seen = new Map<HTMLElement, string>();
  constructor(private callback: () => void) {
    observers.add(this);
  }
  observe(target: HTMLElement) {
    this.seen.set(target, "");
  }
  disconnect() {
    this.seen.clear();
  }
  deliver() {
    let isChanged = false;
    for (const [target, before] of this.seen) {
      const isCard = target.dataset.slot === "floating-peek";
      const now = isCard ? "card" : `${size.width}x${size.height}`;
      if (now === before) continue;
      this.seen.set(target, now);
      isChanged = true;
    }
    if (isChanged) this.callback();
  }
}
const resize = () => {
  act(() => {
    for (const observer of observers) observer.deliver();
  });
  flushIdles();
};
const fire = (type: "idle" | "click") => act(() => notifyMap(type));

// 공용 가짜에 없는 것(이벤트, 보이는 범위, 핀 순서)을 채우고, 실제 SDK처럼 핀을
// 지도 상자 안에 붙인다.
function installKakao() {
  instances = installKakaoMock();
  // biome-ignore lint/suspicious/noExplicitAny: 테스트에서만 SDK 표면을 바꿔 끼운다
  const maps = (window as any).kakao.maps;
  maps.event = {
    addListener: (_: unknown, type: string, handler: () => void) => {
      mapHandlers[type] ??= new Set();
      mapHandlers[type].add(handler);
    },
    removeListener: (_: unknown, type: string, handler: () => void) =>
      mapHandlers[type]?.delete(handler),
  };
  maps.Map = class extends maps.Map {
    panTo = panTo;
    laidOut = { ...size };
    constructor(container: HTMLElement, options: unknown) {
      super(container, options);
      this.setCenter.mockImplementation((center: unknown) => {
        this.center = center;
        notifyIdle();
      });
      this.setLevel.mockImplementation((level: number) => {
        this.level = level;
        notifyIdle();
      });
      this.setBounds.mockImplementation(
        ({ points }: { points: { lat: number; lng: number }[] }) => {
          const middle = (values: number[]) =>
            (Math.min(...values) + Math.max(...values)) / 2;
          this.center = new maps.LatLng(
            middle(points.map((p) => p.lat)),
            middle(points.map((p) => p.lng)),
          );
          this.level = 9;
          notifyIdle();
        },
      );
      // 왼쪽 위를 붙든 채 크기만 바꾸므로 가운데가 밀린다.
      this.relayout.mockImplementation(() => {
        const dx = size.width - this.laidOut.width;
        const dy = size.height - this.laidOut.height;
        if (dx === 0 && dy === 0) return;
        this.laidOut = { ...size };
        this.center = new maps.LatLng(
          this.center.lat - dy / 2 / 5000,
          this.center.lng + dx / 2 / 5000,
        );
        notifyIdle();
      });
    }
    getBounds() {
      if (failBounds) throw new Error("x");
      const { lat, lng } = this.center;
      return {
        getSouthWest: () => new maps.LatLng(lat - 1, lng - 1),
        getNorthEast: () => new maps.LatLng(lat + 1, lng + 1),
      };
    }
    getProjection = () => ({
      containerPointFromCoords: (p: { lat: number; lng: number }) =>
        new maps.Point((p.lng - 127) * 5000, (36 - p.lat) * 5000),
      coordsFromContainerPoint: (p: { x: number; y: number }) =>
        new maps.LatLng(36 - p.y / 5000, 127 + p.x / 5000),
    });
  };
  maps.CustomOverlay = class extends maps.CustomOverlay {
    setZIndex = vi.fn();
    setPosition = vi.fn();
    constructor(options: { content: HTMLElement }) {
      super(options);
      this.setMap.mockImplementation((map: MockMap | null) => {
        if (map) map.container.append(options.content);
        else options.content.remove();
      });
    }
  };
}

const pin = (
  id: string,
  offset = 0,
  extra: Partial<ScenePin> = {},
): ScenePin => ({
  content: {
    id,
    name: `장소${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
  },
  number: null,
  isInBasket: false,
  lat: 35.9 - offset,
  lng: 127.02 + offset,
  ...extra,
});

const scene = (
  owner: MapScene["owner"],
  key: string | null,
  pins: ScenePin[],
): MapScene => ({
  owner,
  pins,
  fit: key === null ? null : { key, points: pins },
});

const lineOf = (path: [number, number][], isRoad = true): SceneLine => ({
  path: path.map(([lat, lng]) => ({ lat, lng })),
  isRoad,
});
const withLine = (
  next: MapScene,
  path: [number, number][],
  isRoad = true,
): MapScene => ({ ...next, lines: [lineOf(path, isRoad)] });

const show = (next: MapScene) => {
  act(() => useMapStageStore.getState().setScene(next));
  flushIdles();
};

const two = [pin("a", 0, { number: 1 }), pin("b", 0.05, { number: 2 })];

async function setup(first: MapScene | null = scene("chat", "k", two)) {
  if (first) show(first);
  const view = render(<MapStage isVisible />);
  await waitFor(() => expect(instances.maps).toHaveLength(1));
  flushIdles();
  return {
    ...view,
    map: instances.maps[0],
    setVisible: (isVisible: boolean) => {
      view.rerender(<MapStage isVisible={isVisible} />);
      flushIdles();
    },
  };
}

const latLng = (lat: number, lng: number): MockMap["center"] =>
  new (
    window as unknown as {
      kakao: {
        maps: { LatLng: new (a: number, b: number) => MockMap["center"] };
      };
    }
  ).kakao.maps.LatLng(lat, lng);
const moveTo = (map: MockMap, lat: number, lng: number, level: number) => {
  map.center = latLng(lat, lng);
  map.level = level;
  fire("idle");
};
const viewOf = ({ center, level }: MockMap) => [center.lat, center.lng, level];
const forgetMoves = (map: MockMap) => {
  map.setCenter.mockClear();
  map.setBounds.mockClear();
  map.setLevel.mockClear();
};
// 지도 상자는 화면 왼쪽 위에 있고 카드의 자리는 테스트가 정한다.
const placeCard = (left: number, top: number, height = 150) =>
  vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      return this.dataset.slot === "floating-peek"
        ? new DOMRect(left, top, 300, height)
        : new DOMRect(0, 0, size.width, size.height);
    });
const select = (id: string) => {
  act(() => useMapStageStore.getState().select(id));
  resize();
};
// 마지막 panTo가 화면을 아래로 옮긴 거리. 음수면 카드가 그만큼 내려온다.
const pannedDown = () => {
  const [to] = panTo.mock.lastCall ?? [];
  return (instances.maps[0].center.lat - to.lat) * 5000;
};
const shownNames = (container: HTMLElement) =>
  [...container.querySelectorAll("button > span + span:not([hidden])")].map(
    (name) => name.textContent,
  );
const expectStill = (map: MockMap) => {
  expect(map.setCenter).not.toHaveBeenCalled();
  expect(map.setBounds).not.toHaveBeenCalled();
  expect(map.setLevel).not.toHaveBeenCalled();
};

describe("MapStage", () => {
  beforeEach(() => {
    size = { width: 800, height: 600 };
    failBounds = false;
    isIdleLate = false;
    lateIdles = 0;
    panTo.mockReset();
    observers.clear();
    lateReadyListeners.clear();
    for (const handlers of Object.values(mapHandlers)) handlers.clear();
    loadKakaoMaps.mockImplementation(() => Promise.resolve());
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
      () => size.width,
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
      () => size.height,
    );
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    mockViewport(1440);
    useMapStageStore.setState({
      scene: null,
      bounds: null,
      selectedId: null,
      hotId: null,
      panel: null,
    });
    installKakao();
  });

  afterEach(() => {
    uninstallKakaoMock();
    vi.unstubAllGlobals();
  });

  it("보이기 전에는 지도를 만들지 않는다", async () => {
    render(<MapStage isVisible={false} />);
    await act(async () => {});
    expect(instances.maps).toHaveLength(0);
  });

  it("숨겼다 보여도 지도를 다시 만들지 않고 보던 곳을 지킨다", async () => {
    const { map, setVisible, container } = await setup();
    moveTo(map, 35.5, 127.5, 7);
    forgetMoves(map);
    map.relayout.mockClear();

    size = { width: 0, height: 0 };
    setVisible(false);
    resize();
    expect(container.querySelector("section")).not.toBeVisible();
    // 감춘 사이 SDK가 틀어 놓아도 감추기 전으로 돌린다.
    moveTo(map, 33, 125, 1);
    show(scene("chat", "k", [two[0]]));
    expectStill(map);
    expect(map.relayout).not.toHaveBeenCalled();

    size = { width: 800, height: 600 };
    setVisible(true);
    expect(instances.maps).toHaveLength(1);
    expect(map.relayout).toHaveBeenCalled();
    expect(map.setBounds).not.toHaveBeenCalled();
    expect(viewOf(map)).toEqual([35.5, 127.5, 7]);
    expect(screen.queryByRole("button", { name: /장소b/ })).toBeNull();
  });

  it("크기가 0이면 움직이거나 범위를 알리지 않고, 자리가 생기면 맞춘다", async () => {
    size = { width: 0, height: 0 };
    const { map } = await setup();
    fire("idle");
    expectStill(map);
    expect(useMapStageStore.getState().bounds).toBeNull();

    size = { width: 800, height: 600 };
    resize();
    expect(map.setBounds).toHaveBeenCalledTimes(1);
    expect(useMapStageStore.getState().bounds).not.toBeNull();
  });

  it.each([
    ["옮기는 중에", false],
    ["나중에", true],
  ])(
    "idle이 %s 와도, 다른 화면의 장면을 보고 돌아오면 새로 맞추지 않고 보던 곳으로 간다",
    async (_, isLate) => {
      isIdleLate = isLate;
      const { map } = await setup();
      moveTo(map, 35.5, 127.5, 7);
      show(scene("history", "talk", [pin("c", 0.1)]));
      expect(map.level).toBe(5);
      map.setBounds.mockClear();

      show(scene("chat", "k", two));
      expect(map.setBounds).not.toHaveBeenCalled();
      expect(viewOf(map)).toEqual([35.5, 127.5, 7]);

      show(scene("chat", "k2", two));
      expect(map.setBounds).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["옮기는 중에", false],
    ["나중에", true],
  ])(
    "idle이 %s 와도, explore에서 place로 갔다 오면 지도가 보던 곳으로 돌아간다",
    async (_, isLate) => {
      isIdleLate = isLate;
      const { map } = await setup(scene("explore", "HADONG||", two));
      moveTo(map, 35.5, 127.5, 7);

      show(scene("place", "a", [two[0]]));
      expect(map.level).toBe(5);
      show(scene("place", "a:near", two));
      show(scene("place", "b", [two[1]]));
      forgetMoves(map);

      // 돌아온 화면은 목록을 다 받기 전에 빈 장면을 먼저 놓을 수 있다.
      show(scene("explore", "HADONG||", []));
      expect(viewOf(map)).toEqual([35.5, 127.5, 7]);
      show(scene("explore", "HADONG||", two));
      expect(viewOf(map)).toEqual([35.5, 127.5, 7]);
      expect(map.setBounds).not.toHaveBeenCalled();
    },
  );

  it("이름을 보이라고 한 핀은 번호가 없어도 이름표가 있고, 나머지 작은 핀에는 없다", async () => {
    const { container } = await setup(
      scene("place", "k", [
        pin("current", 0, { hasName: true, isCurrent: true }),
        pin("near", 0.05, { hasName: true }),
        pin("small", 0.1),
      ]),
    );
    expect(shownNames(container)).toEqual(["장소current", "장소near"]);
  });

  it("이름표가 겹치면 번호 핀, 보고 있는 곳, 나머지 차례로 남긴다", async () => {
    // 세로로 24px씩 떨어져 원은 닿지 않지만 이름표끼리는 닿는다.
    const step = 24 / 5000;
    const at = (id: string, row: number, extra: Partial<ScenePin>) =>
      pin(id, 0, { lat: 35.9 - row * step, ...extra });
    const near = at("near", 0, { hasName: true });
    const { container } = await setup(
      scene("place", "k", [
        near,
        at("current", 1, { hasName: true, isCurrent: true }),
      ]),
    );
    expect(shownNames(container)).toEqual(["장소current"]);

    show(
      scene("place", "k", [
        at("current", 1, { hasName: true, isCurrent: true }),
        { ...near, number: 1 },
      ]),
    );
    expect(shownNames(container)).toEqual(["장소near"]);
  });

  it("보고 있는 곳과 흐린 매장을 핀에 적고, 달라지면 같은 핀을 고쳐 쓴다", async () => {
    const { container } = await setup(
      scene("place", "k", [
        pin("a", 0, { hasName: true, isCurrent: true }),
        pin("b", 0.1, { isFaint: true }),
      ]),
    );
    const buttons = () =>
      [...container.querySelectorAll("button[data-kind]")] as HTMLElement[];
    const [a, b] = buttons();
    expect(a.dataset).toMatchObject({ kind: "small", current: "", named: "" });
    expect(b.dataset).toMatchObject({ kind: "small", faint: "" });
    expect(b.dataset.current).toBeUndefined();
    for (const button of [a, b]) {
      expect(button.tabIndex).toBe(-1);
      expect(button).toHaveAttribute("aria-hidden", "true");
    }
    const zIndexes = instances.overlays.map((o) => Number(o.options.zIndex));
    expect(zIndexes[0]).toBeGreaterThan(zIndexes[1]);

    show(
      scene("place", "k", [
        pin("a", 0, { hasName: true }),
        pin("b", 0.1, { hasName: true, isCurrent: true }),
      ]),
    );
    expect(buttons()).toEqual([a, b]);
    expect(a.dataset.current).toBeUndefined();
    expect(b.dataset).toMatchObject({ current: "", named: "" });
    expect(b.dataset.faint).toBeUndefined();
  });

  it("보고 있는 곳의 핀은 고를 수 있고, 포커스를 돌려받으면 그렇다고 읽는다", async () => {
    const { container } = await setup(
      scene("place", "k", [pin("a", 0, { hasName: true, isCurrent: true })]),
    );
    const current = container.querySelector<HTMLElement>("[data-current]");
    if (current) fireEvent.click(current);
    expect(screen.getByRole("dialog", { name: "장소a" })).toHaveFocus();
    expect(screen.queryByRole("link", { name: /자세히 보기/ })).toBeNull();

    await userEvent.keyboard("{Escape}");
    expect(current).toHaveFocus();
    expect(current).toHaveAccessibleName("장소a, 지금 보고 있는 곳");
  });

  it("맞출 곳이 없는 장면은 보던 곳을 지키고, 다음 장면은 새로 맞춘다", async () => {
    const { map } = await setup();
    show(scene("history", "talk", [pin("c")]));
    show(scene("chat", "k", two));
    forgetMoves(map);
    show(scene("history", null, []));
    expectStill(map);
    show(scene("history", "talk", [pin("c")]));
    expect(map.setCenter).toHaveBeenCalled();
  });

  it("맞출 곳이 아직 비어 있으면 채워졌을 때 한 번만 맞춘다", async () => {
    const { map } = await setup(scene("chat", "region", []));
    expectStill(map);
    show(scene("chat", "region", two));
    expect(map.setBounds).toHaveBeenCalledTimes(1);
    show(scene("chat", "region", [...two, pin("c", 0.2)]));
    expect(map.setBounds).toHaveBeenCalledTimes(1);
  });

  it("담기만 바뀌면 지도가 움직이지 않고 같은 핀을 고쳐 쓴다", async () => {
    const { map } = await setup();
    const before = screen.getByRole("button", { name: "2 장소b, 담이 추천" });
    before.focus();
    forgetMoves(map);
    const count = instances.overlays.length;

    show(scene("chat", "k", [two[0], { ...two[1], isInBasket: true }]));
    const after = screen.getByRole("button", {
      name: "2 장소b, 바구니에 담음",
    });
    expect(after).toBe(before);
    expect(after).toHaveFocus();
    expect(instances.overlays).toHaveLength(count);
    expectStill(map);
  });

  it("작은 핀은 키보드와 낭독기에서 빼고, 눌러서 고를 수는 있다", async () => {
    const { container } = await setup(
      scene("chat", "k", [two[0], pin("s", 0.1, { isInBasket: true })]),
    );
    const small = container.querySelector<HTMLElement>(
      "button[aria-hidden=true]",
    );
    expect(small?.tabIndex).toBe(-1);
    expect(small?.dataset.inBasket).toBe("true");
    if (small) fireEvent.click(small);
    expect(useMapStageStore.getState().selectedId).toBe("s");
  });

  it("작은 핀도 포커스를 돌려받으면 낭독기가 이름을 읽고, 떠나면 다시 뺀다", async () => {
    const { container } = await setup(
      scene("chat", "k", [two[0], pin("s", 0.1)]),
    );
    const small = container.querySelector<HTMLElement>(
      "button[aria-hidden=true]",
    );
    if (small) fireEvent.click(small);
    await userEvent.keyboard("{Escape}");

    expect(small).toHaveFocus();
    expect(screen.getByRole("button", { name: "장소s" })).toBe(small);
    act(() => small?.blur());
    expect(small).toHaveAttribute("aria-hidden", "true");
  });

  it("겹치는 이름표는 숨기고, 강조한 핀은 이름을 보이며 맨 위로 올린다", async () => {
    await setup(
      scene("chat", "k", [
        pin("a", 0, { number: 1 }),
        pin("d", 0.001, { number: 2 }),
      ]),
    );
    const names = instances.overlays.map((o) =>
      (o.options.content as HTMLElement).querySelector("span + span"),
    );
    expect(names.map((n) => n?.hasAttribute("hidden"))).toEqual([false, true]);
    // 이름표가 남은 앞 번호의 원이 위에 있어야 2번이 1번의 이름을 가진 듯 보이지 않는다.
    const [first, second] = instances.overlays.map((o) => o.options.zIndex);
    expect(first).toBeGreaterThan(Number(second));

    act(() => useMapStageStore.getState().hover("d"));
    expect(names[1]).not.toHaveAttribute("hidden");
    const overlay = instances.overlays[1] as unknown as {
      setZIndex: ReturnType<typeof vi.fn>;
    };
    const [raised] = overlay.setZIndex.mock.lastCall ?? [];
    act(() => useMapStageStore.getState().hover(null));
    expect(names[1]).toHaveAttribute("hidden");
    expect(overlay.setZIndex.mock.lastCall?.[0]).toBeLessThan(raised);
  });

  it("핀을 누르면 간단 정보가 뜨고, Esc 뒤 핀으로 포커스가 돌아간다", async () => {
    await setup();
    const target = screen.getByRole("button", { name: "2 장소b, 담이 추천" });
    await userEvent.click(target);
    expect(screen.getByRole("dialog", { name: "장소b" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(target).toHaveFocus();
  });

  it("닫기 버튼과 빈 지도 누르기로도 닫고 핀으로 돌아간다", async () => {
    await setup();
    const target = screen.getByRole("button", { name: "1 장소a, 담이 추천" });
    await userEvent.click(target);
    await userEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(target).toHaveFocus();

    await userEvent.click(target);
    fire("click");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(target).toHaveFocus();
  });

  it("고른 핀이 장면에서 사라지면 고른 것을 푼다", async () => {
    await setup();
    act(() => useMapStageStore.getState().select("b"));
    show(scene("chat", "k", [two[0]]));
    expect(useMapStageStore.getState().selectedId).toBeNull();
  });

  it("간단 정보가 지도 밖으로 나가면 그만큼 옮긴다", async () => {
    await setup(scene("history", "k", two));
    placeCard(-38, -88);
    select("a");
    expect(panTo).toHaveBeenCalledTimes(1);
    const [to] = panTo.mock.calls[0];
    const { center } = instances.maps[0];
    expect((to.lng - center.lng) * 5000).toBeCloseTo(-50);
    expect((to.lat - center.lat) * 5000).toBeCloseTo(100);
  });

  it("간단 정보를 연 채 다른 핀을 골라도 지도 안으로 들인다", async () => {
    await setup();
    placeCard(200, 200);
    select("a");
    expect(panTo).not.toHaveBeenCalled();

    placeCard(200, 500);
    select("b");
    expect(pannedDown()).toBeCloseTo(62);
  });

  it("간단 정보를 연 채 지도가 좁아지면, 중심을 되돌린 뒤 지도 안으로 들인다", async () => {
    // 지도와 간단 정보가 한 번에 뜰 때도 지도가 먼저 크기를 맞춰야 한다.
    show(scene("chat", "k", two));
    useMapStageStore.setState({ selectedId: "a" });
    placeCard(200, 200);
    const { map } = await setup(null);
    resize();
    expect(panTo).not.toHaveBeenCalled();

    size = { width: 800, height: 300 };
    resize();
    expect(pannedDown()).toBeCloseTo(62);
    expect(map.setCenter.mock.invocationCallOrder.at(-1)).toBeLessThan(
      panTo.mock.invocationCallOrder[0],
    );
  });

  it.each(["open", "floating"] as const)(
    "대화 화면에서는 패널이 %s이어도 간단 정보가 보기 전환을 비킨다",
    async (panel) => {
      useMapStageStore.setState({ panel });
      await setup();
      placeCard(200, 12);
      select("a");
      expect(pannedDown()).toBeCloseTo(-76);
    },
  );

  it("지난 대화에는 보기 전환이 없어 위쪽을 더 비우지 않는다", async () => {
    await setup(scene("history", "k", two));
    placeCard(200, 12);
    select("a");
    expect(panTo).not.toHaveBeenCalled();
  });

  it("지도가 낮으면 간단 정보의 아래쪽이 잘리지 않을 만큼만 비킨다", async () => {
    size = { width: 800, height: 260 };
    await setup();
    placeCard(200, 0, 200);
    select("a");
    expect(pannedDown()).toBeCloseTo(-48);
  });

  it("입력창이 지도 위에 떠 있으면 그 위까지만 간단 정보를 내린다", async () => {
    size = { width: 800, height: 326 };
    vi.stubGlobal("innerHeight", 390);
    act(() => useMapStageStore.getState().setPanel("floating"));
    await setup();
    placeCard(200, 0, 198);
    select("a");
    // 326 - 104(입력창) - 198(카드)
    expect(pannedDown()).toBeCloseTo(-24);
  });

  it("높은 화면에서는 떠 있는 요약 위까지 간단 정보를 올린다", async () => {
    size = { width: 800, height: 800 };
    vi.stubGlobal("innerHeight", 800);
    act(() => useMapStageStore.getState().setPanel("floating"));
    await setup();
    placeCard(200, 550, 198);
    select("a");
    expect(pannedDown()).toBeCloseTo(180);
  });

  it("카카오가 준 줄바꿈 금지를 간단 정보의 글이 물려받지 않는다", async () => {
    await setup();
    select("a");
    const style = document.createElement("style");
    style.textContent = readFileSync(
      "src/components/map/map-stage.module.css",
      "utf8",
    );
    document.head.append(style);
    const card = document.createElement("div");
    card.className = "floatingPeek";
    const overlay = document.createElement("div");
    overlay.style.whiteSpace = "nowrap";
    overlay.append(card);
    document.body.append(overlay);
    expect(getComputedStyle(card).whiteSpace).toBe("normal");
    overlay.remove();
    style.remove();
  });

  it("좁은 화면에서는 핀이 아니라 지도 아래쪽에 붙인다", async () => {
    mockViewport(390);
    await setup();
    const count = instances.overlays.length;
    act(() => useMapStageStore.getState().select("a"));
    expect(screen.getByRole("dialog", { name: "장소a" })).toBeInTheDocument();
    expect(instances.overlays).toHaveLength(count);
    expect(panTo).not.toHaveBeenCalled();
  });

  it("움직임이 끝날 때마다 보이는 범위를 알리고, 읽지 못하면 null이다", async () => {
    const { map } = await setup();
    moveTo(map, 35, 127, 7);
    expect(useMapStageStore.getState().bounds).toEqual({
      south: 34,
      west: 126,
      north: 36,
      east: 128,
    });
    // 범위가 그대로면 값도 그대로 두어 구독하는 화면이 다시 그려지지 않는다.
    const { bounds } = useMapStageStore.getState();
    show(scene("chat", "k", [...two]));
    expect(useMapStageStore.getState().bounds).toBe(bounds);

    failBounds = true;
    fire("idle");
    expect(useMapStageStore.getState().bounds).toBeNull();
  });

  it.each([
    ["옮기는 중에", false],
    ["나중에", true],
  ])(
    "아직 맞춘 곳이 없으면 idle이 %s 와도 처음 구도의 범위를 알리지 않는다",
    async (_, isLate) => {
      isIdleLate = isLate;
      const boundsNow = () => useMapStageStore.getState().bounds;
      const { map } = await setup(null);
      fire("idle");
      expect(boundsNow()).toBeNull();
      // 맞출 곳이 없는 장면과 아직 받는 중인 장면은 지도를 옮기지 않는다.
      show(scene("history", null, []));
      show(scene("chat", "region", []));
      size = { width: 500, height: 400 };
      resize();
      fire("idle");
      expect(map.setBounds).not.toHaveBeenCalled();
      expect(boundsNow()).toBeNull();

      show(scene("chat", "region", two));
      expect(boundsNow()).not.toBeNull();
      show(scene("history", null, []));
      expect(boundsNow()).not.toBeNull();
    },
  );

  it("맞춘 곳이 없어도 사용자가 지도를 끌면 그때부터 범위를 알린다", async () => {
    const { map } = await setup(scene("chat", "region", []));
    // 끌고 나서 idle이 오기 전에 장면이 바뀌어도 옮긴 것을 놓치지 않는다.
    map.center = latLng(35.2, 127.6);
    show(scene("chat", "region", []));
    expect(useMapStageStore.getState().bounds).toMatchObject({ south: 34.2 });
  });

  it("확대 버튼도 사용자가 옮긴 것으로 친다", async () => {
    await setup(scene("chat", "region", []));
    expect(useMapStageStore.getState().bounds).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "지도 확대" }));
    expect(useMapStageStore.getState().bounds).not.toBeNull();
  });

  it.each([
    ["옮기는 중에", false],
    ["나중에", true],
  ])(
    "idle이 %s 와도, 패널 너비가 바뀌면 보던 중심을 지킨다",
    async (_, isLate) => {
      isIdleLate = isLate;
      const { map } = await setup();
      moveTo(map, 35.5, 127.5, 7);
      size = { width: 500, height: 600 };
      resize();
      expect(map.relayout).toHaveBeenCalled();
      expect(viewOf(map)).toEqual([35.5, 127.5, 7]);
    },
  );

  it("확대, 축소, 모두 보기", async () => {
    const { map } = await setup();
    const level = map.level;
    fireEvent.click(screen.getByRole("button", { name: "지도 확대" }));
    expect(map.level).toBe(level - 1);
    fireEvent.click(screen.getByRole("button", { name: "지도 축소" }));
    expect(map.level).toBe(level);
    map.setBounds.mockClear();
    fireEvent.click(
      screen.getByRole("button", { name: "표시한 곳 모두 보기" }),
    );
    expect(map.setBounds).toHaveBeenCalledTimes(1);
  });

  it("SDK가 늦게 준비돼도 그 전에 놓인 장면을 그린다", async () => {
    loadKakaoMaps.mockImplementation(() => Promise.reject(new Error("x")));
    show(scene("chat", "k", two));
    render(<MapStage isVisible />);
    await screen.findByText("지도를 불러오지 못했어요");

    act(() => {
      for (const listener of lateReadyListeners) listener();
    });
    expect(
      screen.getByRole("button", { name: "2 장소b, 담이 추천" }),
    ).toBeInTheDocument();
    expect(instances.maps[0].setBounds).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("지도를 불러오지 못했어요")).toBeNull();
  });

  it("같은 장소가 두 번 나와도 핀을 둘 다 그리고, 고르기와 강조와 포커스는 누른 핀에만 간다", async () => {
    const [first] = two;
    await setup(
      scene("itinerary", "k", [
        { ...first, key: "item-1" },
        { ...first, key: "item-2", number: 3, lat: first.lat - 0.05 },
      ]),
    );
    const early = screen.getByRole("button", { name: /^1 장소a/ });
    const late = screen.getByRole("button", { name: /^3 장소a/ });

    fireEvent.pointerEnter(late);
    expect(useMapStageStore.getState().hotId).toBe("item-2");
    expect(late).toHaveAttribute("data-raised");
    expect(early).not.toHaveAttribute("data-raised");
    fireEvent.pointerLeave(late);

    await userEvent.click(late);
    expect(useMapStageStore.getState().selectedId).toBe("item-2");
    expect(late).toHaveAttribute("data-selected");
    expect(early).not.toHaveAttribute("data-selected");
    expect(screen.getByRole("dialog", { name: "장소a" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(late).toHaveFocus();
  });

  it.each([
    ["순서를 바꾸면", ["b", "c", "a"]],
    ["가운데에 되돌려 넣으면", ["a", "d", "b", "c"]],
  ])("%s 키보드도 새 번호 순서로 핀을 지난다", async (_, ids) => {
    const order = (list: string[]) =>
      list.map((id, i) => pin(id, i * 0.05, { number: i + 1 }));
    const { map } = await setup(scene("basket", "k", order(["a", "b", "c"])));
    const names = () =>
      screen
        .getAllByRole("button", { name: /장소/ })
        .map((button) => button.getAttribute("aria-label")?.slice(0, 5));
    const last = screen.getByRole("button", { name: /^3 장소c/ });
    last.focus();
    forgetMoves(map);

    show(scene("basket", "k", order(ids)));
    expect(names()).toEqual(ids.map((id, i) => `${i + 1} 장소${id}`));
    expect(last).toHaveFocus();
    expectStill(map);
  });

  it("작은 핀이던 곳이 추천을 받아도 번호 순서로 지난다", async () => {
    await setup(scene("chat", "k", [pin("a"), pin("b", 0.05), pin("c", 0.1)]));
    show(
      scene("chat", "k", [
        pin("c", 0.1, { number: 1 }),
        pin("a", 0, { number: 2 }),
        pin("b", 0.05),
      ]),
    );
    expect(
      screen
        .getAllByRole("button", { name: /장소/ })
        .map((button) => button.textContent),
    ).toEqual(["1장소c", "2장소a"]);
  });

  it("차례가 그대로면 핀을 지도에 다시 붙이지 않는다", async () => {
    await setup();
    show(scene("chat", "k", [...two, pin("c", 0.1, { number: 3 })]));
    show(scene("chat", "k", [two[0], { ...two[1], isInBasket: true }]));
    expect(instances.overlays[0].setMap).toHaveBeenCalledTimes(1);
    expect(instances.overlays[1].setMap).toHaveBeenCalledTimes(1);
  });

  it("간단 정보를 연 채 같은 자리의 장소가 바뀌면, 포커스는 두고 새 카드를 지도 안으로 들인다", async () => {
    const [first, second] = two;
    await setup(scene("itinerary", "k", [{ ...first, key: "item-1" }, second]));
    placeCard(200, 200);
    select("item-1");
    screen.getByRole("button", { name: /^2 장소b/ }).focus();
    expect(panTo).not.toHaveBeenCalled();

    placeCard(200, 500);
    show(
      scene("itinerary", "k", [
        { ...pin("z", 0.08, { number: 1 }), key: "item-1" },
        second,
      ]),
    );
    resize();
    expect(screen.getByRole("dialog", { name: "장소z" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^2 장소b/ })).toHaveFocus();
    expect(pannedDown()).toBeCloseTo(62);
  });

  it("화면이 준 문구를 핀의 낭독 문구로 쓰고, 문구만 바뀌어도 다시 쓴다", async () => {
    const [first] = two;
    await setup(scene("itinerary", "k", [{ ...first, status: "일정 1번째" }]));
    const button = screen.getByRole("button", {
      name: "1 장소a, 일정 1번째",
    });
    show(scene("itinerary", "k", [{ ...first, status: "일정 1번째, 고정" }]));
    expect(button).toHaveAccessibleName("1 장소a, 일정 1번째, 고정");
  });

  it.each([
    ["찻길이면 실선", true, "solid"],
    ["직선이면 점선", false, "shortdash"],
  ])("길이 %s으로 그리고 지도는 움직이지 않는다", async (_, isRoad, style) => {
    document.documentElement.style.setProperty("--foreground", "#123456");
    const { map } = await setup(scene("itinerary", "k", two));
    expect(instances.polylines).toHaveLength(0);
    forgetMoves(map);

    const path: [number, number][] = [
      [35.9, 127.02],
      [35.85, 127.07],
    ];
    show(withLine(scene("itinerary", "k", two), path, isRoad));
    expect(instances.polylines).toHaveLength(1);
    const [line] = instances.polylines;
    expect(line.options).toMatchObject({
      path: path.map(([lat, lng]) => ({ lat, lng })),
      strokeWeight: 5,
      strokeOpacity: 0.9,
      strokeColor: "#123456",
      strokeStyle: style,
    });
    expect(line.setMap).toHaveBeenLastCalledWith(map);
    expectStill(map);
    document.documentElement.style.removeProperty("--foreground");
  });

  describe("핀보다 멀리 돌아가는 길", () => {
    const far = [
      [35.9, 127.02],
      [37.5, 127.05],
      [35.85, 127.07],
    ] as [number, number][];
    const near = [
      [35.9, 127.02],
      [36.1, 127.05],
      [35.85, 127.07],
    ] as [number, number][];
    const roadScene = (
      road: [number, number][] = [],
      key = "k",
      owner: MapScene["owner"] = "itinerary",
    ): MapScene => {
      const line = lineOf(road);
      return {
        owner,
        pins: two,
        fit: { key, points: two, path: line.path },
        lines: [line],
      };
    };
    // 핀이 지도 안에 들도록, 가운데를 기준으로 1도를 300px로 그리게 한다.
    async function setupRoad(first: MapScene) {
      const view = await setup(first);
      const { map } = view;
      map.getProjection = vi.fn(() => ({
        containerPointFromCoords: ({ lat, lng }) => ({
          x: size.width / 2 + (lng - map.center.lng) * 300,
          y: size.height / 2 - (lat - map.center.lat) * 300,
        }),
      }));
      return view;
    }
    const fittedLats = (map: MockMap) =>
      map.setBounds.mock.lastCall?.[0].points.map(
        (p: { lat: number }) => p.lat,
      );
    const showAll = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "표시한 곳 모두 보기" }),
      );

    it("처음 맞출 때와 모두 보기에서 핀과 길을 함께 본다", async () => {
      const { map } = await setupRoad(roadScene(far));
      expect(map.setBounds).toHaveBeenCalledTimes(1);
      expect(fittedLats(map)).toEqual(
        expect.arrayContaining([35.9, 35.85, 37.5]),
      );

      forgetMoves(map);
      showAll();
      expect(fittedLats(map)).toContain(37.5);
    });

    it.each([
      ["옮기는 중에", false],
      ["나중에", true],
    ])(
      "idle이 %s 와도, 늦게 온 길이 화면 밖으로 나가면 한 번만 다시 맞춘다",
      async (_, isLate) => {
        isIdleLate = isLate;
        const { map } = await setupRoad(roadScene());
        forgetMoves(map);
        show(roadScene(far));
        expect(map.setBounds).toHaveBeenCalledTimes(1);
        expect(fittedLats(map)).toContain(37.5);

        show(roadScene(far));
        expect(map.setBounds).toHaveBeenCalledTimes(1);
      },
    );

    it("늦게 온 길이 화면 안이거나, 순서를 바꿔 길이 잠시 없어지면 움직이지 않는다", async () => {
      const { map } = await setupRoad(roadScene());
      forgetMoves(map);
      show(roadScene(near));
      show(roadScene());
      show(roadScene([...near].reverse()));
      expectStill(map);
    });

    it("길이 바로 바뀌어도 새 길이 잘리면 다시 맞춘다", async () => {
      const { map } = await setupRoad(roadScene(near));
      forgetMoves(map);
      show(roadScene(far));
      expect(map.setBounds).toHaveBeenCalledTimes(1);
    });

    it("지도 안이어도 맞출 때 비우는 가장자리에 걸리면 다시 맞춘다", async () => {
      const { map } = await setupRoad(roadScene());
      forgetMoves(map);
      // 위에서 22px 아래를 지난다. 위쪽은 64px을 비운다.
      show(roadScene([far[0], [36.8, 127.05], far[2]]));
      expect(map.setBounds).toHaveBeenCalledTimes(1);
    });

    it("길이 놓인 자리를 재지 못하면 움직이지 않는다", async () => {
      const { map } = await setupRoad(roadScene());
      forgetMoves(map);
      const project = map.getProjection();
      map.getProjection = vi.fn(() => ({
        ...project,
        containerPointFromCoords: () => {
          throw new Error("x");
        },
      }));
      show(roadScene(far));
      expectStill(map);
    });

    it.each([
      ["끌었으면", (map: MockMap) => moveTo(map, 35.5, 127.5, 9)],
      [
        "끌고 나서 idle이 아직 안 왔어도",
        (map: MockMap) => {
          map.center = latLng(35.5, 127.5);
        },
      ],
      [
        "확대했으면",
        () =>
          fireEvent.click(screen.getByRole("button", { name: "지도 확대" })),
      ],
    ])("사용자가 %s 길이 와도 건드리지 않는다", async (_, move) => {
      const { map } = await setupRoad(roadScene());
      move(map);
      forgetMoves(map);
      show(roadScene(far));
      expectStill(map);
    });

    it.each([
      ["옮기는 중에", false],
      ["나중에", true],
    ])(
      "idle이 %s 와도, 모두 보기를 누른 뒤에는 우리가 맞춘 것으로 친다",
      async (_, isLate) => {
        isIdleLate = isLate;
        const { map } = await setupRoad(roadScene());
        moveTo(map, 35.5, 127.5, 7);
        showAll();
        flushIdles();
        forgetMoves(map);
        show(roadScene(far));
        expect(map.setBounds).toHaveBeenCalledTimes(1);
      },
    );

    it("길을 받는 중에 모두 보기를 누르면, 앞서 본 길이 다시 와도 잘릴 때 맞춘다", async () => {
      const { map } = await setupRoad(roadScene(far));
      show(roadScene());
      showAll();
      map.setBounds.mockClear();
      show(roadScene(far));
      expect(map.setBounds).toHaveBeenCalledTimes(1);
      expect(fittedLats(map)).toContain(37.5);
    });

    it("다른 장면에 갔다 오면 이미 본 길로는 다시 맞추지 않는다", async () => {
      const { map } = await setupRoad(roadScene(far));
      const before = viewOf(map);
      show(scene("place", "a", [two[0]]));
      forgetMoves(map);
      // 이 길은 맞춘 뒤에도 가장자리에 걸리지만, 그때 보던 곳이 먼저다.
      show(roadScene());
      show(roadScene(far));
      expect(map.setBounds).not.toHaveBeenCalled();
      expect(viewOf(map)).toEqual(before);
    });

    it("옮기지 않고 다른 장면에 갔다 오면, 그사이 온 길이 잘릴 때 다시 맞춘다", async () => {
      const { map } = await setupRoad(roadScene());
      show(scene("place", "a", [two[0]]));
      map.setBounds.mockClear();
      show(roadScene(far));
      expect(map.setBounds).toHaveBeenCalledTimes(1);
      expect(fittedLats(map)).toContain(37.5);
    });

    it("옮겨 둔 채 다른 장면에 갔다 오면, 그사이 온 길이 있어도 보던 곳을 지킨다", async () => {
      const { map } = await setupRoad(roadScene());
      moveTo(map, 35.5, 127.5, 7);
      show(scene("place", "a", [two[0]]));
      map.setBounds.mockClear();
      show(roadScene(far));
      expect(map.setBounds).not.toHaveBeenCalled();
      expect(viewOf(map)).toEqual([35.5, 127.5, 7]);
    });

    it("창 크기가 바뀌어 SDK가 중심을 민 것은 사용자가 옮긴 것으로 치지 않는다", async () => {
      const { map } = await setupRoad(roadScene());
      size = { width: 800, height: 540 };
      // 창 크기가 바뀌면 SDK가 관찰자보다 먼저 스스로 다시 잰다.
      act(() => map.relayout());
      resize();
      map.setBounds.mockClear();
      show(roadScene(far));
      expect(map.setBounds).toHaveBeenCalledTimes(1);
    });

    it("날이 바뀌면 사용자가 옮겼어도 새 날의 핀과 길에 맞춘다", async () => {
      const { map } = await setupRoad(roadScene());
      moveTo(map, 35.5, 127.5, 7);
      map.setBounds.mockClear();
      show(roadScene([], "k2"));
      show(roadScene(far, "k2"));
      expect(map.setBounds).toHaveBeenCalledTimes(2);
      expect(fittedLats(map)).toContain(37.5);
    });
  });

  it("경로 내용이 같으면 길을 다시 만들지 않고, 달라지면 앞 길을 지우고 새로 그린다", async () => {
    const base = scene("itinerary", "k", two);
    const { map } = await setup(
      withLine(base, [
        [35.9, 127],
        [35.8, 127.1],
      ]),
    );
    const [first] = instances.polylines;
    show(
      withLine({ ...base, pins: [...two] }, [
        [35.9, 127],
        [35.8, 127.1],
      ]),
    );
    expect(instances.polylines).toHaveLength(1);
    expect(first.setMap).toHaveBeenCalledTimes(1);

    show(
      withLine(base, [
        [35.9, 127],
        [35.7, 127.1],
      ]),
    );
    expect(instances.polylines).toHaveLength(2);
    expect(first.setMap).toHaveBeenLastCalledWith(null);

    // 점은 그대로인데 길찾기만 실패한 경우다.
    show(
      withLine(
        base,
        [
          [35.9, 127],
          [35.7, 127.1],
        ],
        false,
      ),
    );
    expect(instances.polylines).toHaveLength(3);
    expect(instances.polylines[1].setMap).toHaveBeenLastCalledWith(null);
    expect(instances.polylines[2].setMap).toHaveBeenLastCalledWith(map);
  });

  it.each([
    ["다른 화면의 장면으로 바뀌면", () => show(scene("basket", "b", two))],
    ["길이 없어지면", () => show(scene("itinerary", "k", two))],
    [
      "이을 곳이 하나뿐이면",
      () => show(withLine(scene("itinerary", "k", two), [[35.9, 127]])),
    ],
    [
      "장면이 치워지면",
      () => act(() => useMapStageStore.getState().clearScene("itinerary")),
    ],
  ])("%s 앞 길을 지운다", async (_, change) => {
    await setup(
      withLine(scene("itinerary", "k", two), [
        [35.9, 127],
        [35.8, 127.1],
      ]),
    );
    change();
    expect(instances.polylines).toHaveLength(1);
    expect(instances.polylines[0].setMap).toHaveBeenLastCalledWith(null);
  });

  it("길이 여러 갈래면 모두 그리고, 바뀐 길만 다시 그리며, 줄면 남은 길을 뺀다", async () => {
    const base = scene("saved", "k", two);
    const first = (): SceneLine =>
      lineOf([
        [35.9, 127],
        [35.8, 127.1],
      ]);
    const second = (lat: number): SceneLine =>
      lineOf([
        [35.7, 127.2],
        [lat, 127.3],
      ]);
    const { map } = await setup({ ...base, lines: [first(), second(35.6)] });
    const [day1, day2] = instances.polylines;
    expect(instances.polylines).toHaveLength(2);
    expect(day1.setMap).toHaveBeenLastCalledWith(map);
    expect(day2.setMap).toHaveBeenLastCalledWith(map);

    show({ ...base, lines: [first(), second(35.5)] });
    expect(instances.polylines).toHaveLength(3);
    const changed = instances.polylines[2];
    expect(day1.setMap).toHaveBeenCalledExactlyOnceWith(map);
    expect(day2.setMap).toHaveBeenLastCalledWith(null);
    expect(changed.setMap).toHaveBeenLastCalledWith(map);

    // 첫 갈래가 빠져 차례가 당겨져도 남은 길은 그대로다.
    show({ ...base, lines: [second(35.5)] });
    expect(instances.polylines).toHaveLength(3);
    expect(day1.setMap).toHaveBeenLastCalledWith(null);
    expect(changed.setMap).toHaveBeenCalledExactlyOnceWith(map);
  });

  it("낮은 지도에서는 아래에 붙은 간단 정보가 떠 있는 동안 확대 버튼을 감춘다", async () => {
    mockViewport(390);
    size = { width: 390, height: 319 };
    await setup(scene("itinerary", "k", two));
    const zoomIn = () => screen.queryByRole("button", { name: "지도 확대" });
    expect(zoomIn()).toBeVisible();

    select("a");
    expect(zoomIn()).toBeNull();
    size = { width: 390, height: 320 };
    resize();
    expect(zoomIn()).toBeVisible();

    size = { width: 390, height: 280 };
    resize();
    expect(zoomIn()).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(zoomIn()).toBeVisible();
  });

  it("핀 옆에 뜨는 간단 정보는 확대 버튼을 비키므로 낮은 지도에서도 버튼을 남긴다", async () => {
    size = { width: 800, height: 280 };
    await setup(scene("itinerary", "k", two));
    select("a");
    expect(screen.getByRole("button", { name: "지도 확대" })).toBeVisible();
  });

  it("지도가 화면 아래 끝에 닿을 때만 그렇다고 표시한다", async () => {
    vi.stubGlobal("innerHeight", 600);
    placeCard(200, 200);
    size = { width: 800, height: 280 };
    const { container } = await setup(scene("itinerary", "k", two));
    const stage = container.querySelector("[data-slot=map-stage]");
    expect(stage).not.toHaveAttribute("data-at-bottom");

    size = { width: 800, height: 600 };
    resize();
    expect(stage).toHaveAttribute("data-at-bottom");
  });

  it("카카오 로고를 올리는 규칙은 화면 아래 끝에 닿은 지도의 로고에만 걸린다", () => {
    const css = readFileSync(
      "src/components/map/map-stage.module.css",
      "utf8",
    ).replace(/\/\*[\s\S]*?\*\//g, "");
    const [, selector = ""] =
      css.match(/([^{}]+)\{\s*translate:[^}]*--bottom-inset/) ?? [];
    const root = document.createElement("div");
    root.innerHTML = `<div class="stage"><div class="canvas">
      <div><a href="https://map.kakao.com/x"></a></div>
      <div id="logo"><a href="https://map.kakao.com/"></a></div>
      <div></div>
    </div></div>`;
    const lifted = () =>
      [...root.querySelectorAll(selector.trim())].map(({ id }) => id);
    expect(lifted()).toEqual([]);
    root.firstElementChild?.setAttribute("data-at-bottom", "true");
    expect(lifted()).toEqual(["logo"]);
  });

  it("불러오지 못하면 다시 시도할 수 있다", async () => {
    loadKakaoMaps.mockImplementationOnce(() => Promise.reject(new Error("x")));
    show(scene("chat", "k", two));
    render(<MapStage isVisible />);
    await screen.findByText("지도를 불러오지 못했어요");
    expect(screen.queryByRole("button", { name: "지도 확대" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(
      await screen.findByRole("button", { name: "2 장소b, 담이 추천" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
  });
});
