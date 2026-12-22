import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  installKakaoMock,
  type KakaoMockInstances,
  uninstallKakaoMock,
} from "@/test/kakaoMapMock";
import type { BasketItem } from "@/types/basket";
import type { DamiContent, DamiPlace } from "@/types/dami";

const loadKakaoMaps = vi.fn(() => Promise.resolve());
vi.mock("@/lib/kakaoMapLoader", () => ({
  loadKakaoMaps: () => loadKakaoMaps(),
  onKakaoMapsLateReady: () => () => {},
}));
const getContentById = vi.fn();
vi.mock("@/services/contentService", () => ({
  getContentById: (id: string) => getContentById(id),
}));
let places: DamiPlace[] = [];
vi.mock("@/lib/dami/chat", () => ({
  numberedPlaces: () => (places.length > 0 ? { messageId: "m", places } : null),
}));

import { ChatMap } from "./ChatMap";

let instances: KakaoMockInstances;
let resize: () => void = () => {};

const content = (id: string, name: string, offset: number): DamiContent => ({
  id,
  name,
  region: "HADONG",
  imageUrl: null,
  address: "",
  latitude: 35.1 + offset,
  longitude: 127.7 + offset,
});

const item = (c: BasketItem["content"]): BasketItem => ({
  content: c,
  addedAt: 0,
  priority: null,
  desiredStayMinutes: null,
});

const gatan = content("a", "가탄마을", 0);
const burger = content("b", "<b>고하버거</b>", 0.05);

function setup(basket: BasketItem[] = []) {
  const onSelect = vi.fn();
  const client = new QueryClient();
  const ui = (b: BasketItem[]) => (
    <QueryClientProvider client={client}>
      <ChatMap messages={[]} basket={b} onSelect={onSelect} />
    </QueryClientProvider>
  );
  const view = render(ui(basket));
  return {
    ...view,
    onSelect,
    update: (b: BasketItem[]) => view.rerender(ui(b)),
  };
}

// 핀은 SDK가 붙이는 DOM이라 목에서는 오버레이 옵션에서 꺼낸다.
const pinButtons = () =>
  instances.overlays
    .filter((o) => o.setMap.mock.lastCall?.[0] !== null)
    .map((o) => {
      const el = o.options.content;
      if (typeof el === "string") throw new Error("HTMLElement가 아니다");
      const button = el.querySelector("button");
      if (!button) throw new Error("버튼이 없다");
      return button;
    });

describe("ChatMap", () => {
  beforeEach(() => {
    places = [];
    loadKakaoMaps.mockImplementation(() => Promise.resolve());
    getContentById.mockResolvedValue({ latitude: 35.2, longitude: 127.8 });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    instances = installKakaoMock();
  });

  afterEach(() => {
    uninstallKakaoMock();
    vi.unstubAllGlobals();
  });

  it("번호 핀을 버튼으로 그리고 누르면 그 장소를 알려 준다", async () => {
    places = [
      { content: gatan, reason: "" },
      { content: burger, reason: "" },
    ];
    const view = setup([item(gatan)]);

    await waitFor(() => expect(pinButtons()).toHaveLength(2));
    const [first, second] = pinButtons();
    expect(first.getAttribute("aria-label")).toBe(
      "1 가탄마을, 바구니에 담음, 상세 보기",
    );
    expect(second.getAttribute("aria-label")).toBe(
      "2 <b>고하버거</b>, 담이 추천, 상세 보기",
    );
    expect(second.querySelector("b")).toBeNull();
    fireEvent.click(second);
    expect(view.onSelect).toHaveBeenCalledWith("b");
    expect(view.getByText("담이가 고른 2곳")).toBeInTheDocument();
    expect(view.getByRole("region", { name: "지도" })).toBeInTheDocument();
  });

  it("담기만 바뀌면 지도를 움직이지 않고, 핀이 늘면 다시 맞춘다", async () => {
    places = [
      { content: gatan, reason: "" },
      { content: burger, reason: "" },
    ];
    const view = setup();
    await waitFor(() => expect(pinButtons()).toHaveLength(2));
    const map = instances.maps[0];
    const before = pinButtons()[0];

    view.update([item(gatan), item(burger)]);
    expect(map.setBounds).toHaveBeenCalledTimes(1);
    expect(pinButtons()[0]).toBe(before);
    expect(view.getByText("바구니 2곳")).toBeInTheDocument();

    // 좌표 없는 바구니 장소는 상세 조회로 좌표를 구한다.
    view.update([
      item({
        id: "c",
        name: "화개장터",
        region: "HADONG",
        imageUrl: null,
        address: "",
      }),
    ]);
    await waitFor(() => expect(pinButtons()).toHaveLength(3));
    expect(pinButtons()[2].textContent).toBe("3화개장터");
    expect(map.setBounds).toHaveBeenCalledTimes(2);
  });

  it("핀이 없으면 세 지역이 보이게 맞추고 확대·축소·모두 보기가 동작한다", async () => {
    const view = setup();
    await waitFor(() => expect(instances.maps).toHaveLength(1));
    const map = instances.maps[0];
    const bounds = map.setBounds.mock.calls[0][0] as { points: unknown[] };
    expect(bounds.points).toHaveLength(3);
    expect(view.queryByText(/곳$/, { selector: "p" })).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "지도 확대" }));
    expect(map.level).toBe(10);
    fireEvent.click(view.getByRole("button", { name: "지도 축소" }));
    expect(map.level).toBe(11);
    fireEvent.click(view.getByRole("button", { name: "표시한 곳 모두 보기" }));
    expect(map.setBounds).toHaveBeenCalledTimes(2);
  });

  it("크기가 바뀌면 다시 그리고, 겹치는 이름표는 숨기며, 사라질 때 핀을 지운다", async () => {
    places = [
      { content: gatan, reason: "" },
      { content: content("d", "바로 옆", 0.001), reason: "" },
    ];
    const view = setup();
    await waitFor(() => expect(pinButtons()).toHaveLength(2));
    const names = pinButtons().map((b) => b.lastElementChild as HTMLElement);
    expect(names.map((n) => n.hidden)).toEqual([false, true]);

    act(() => resize());
    expect(instances.maps[0].relayout).toHaveBeenCalled();

    view.unmount();
    for (const o of instances.overlays) {
      expect(o.setMap).toHaveBeenLastCalledWith(null);
    }
  });

  it("지도를 불러오지 못하면 안내만 보여 준다", async () => {
    loadKakaoMaps.mockImplementation(() => Promise.reject(new Error("x")));
    const view = setup();

    expect(
      await view.findByText(
        "지도를 불러오지 못했어요. 대화는 계속할 수 있어요.",
      ),
    ).toBeInTheDocument();
    expect(view.queryByRole("button")).toBeNull();
  });
});
