import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  installKakaoMock,
  type KakaoMockInstances,
  uninstallKakaoMock,
} from "@/test/kakaoMapMock";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";

const kakaoKey = vi.hoisted(() => ({ value: "key" }));
vi.mock("@/lib/kakaoMap", () => ({
  get KAKAO_JS_KEY() {
    return kakaoKey.value;
  },
}));
const loadKakaoMaps = vi.fn(() => Promise.resolve());
vi.mock("@/lib/kakaoMapLoader", () => ({
  loadKakaoMaps: () => loadKakaoMaps(),
  onKakaoMapsLateReady: () => () => {},
}));
const getContentById = vi.fn();
vi.mock("@/services/contentService", () => ({
  getContentById: (id: string) => getContentById(id),
}));
const mockUseMediaQuery = vi.fn((_query: string) => true);
vi.mock("@/hooks/useMediaQuery", () => ({
  useMediaQuery: (query: string) => mockUseMediaQuery(query),
}));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { BrowseMap } from "./BrowseMap";

let instances: KakaoMockInstances;

const place = (
  id: string,
  offset = 0,
  extra: Partial<Content> = {},
): Content => ({
  id,
  name: `장소${id}`,
  region: "HADONG",
  imageUrl: null,
  address: "",
  latitude: 35.1 + offset,
  longitude: 127.7 + offset,
  ...extra,
});

const item = (content: Content): BasketItem => ({
  content,
  addedAt: 0,
  priority: null,
  desiredStayMinutes: null,
});

function setup(places: Content[], basket: Content[] = []) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const ui = (p: Content[], b: Content[]) => (
    <QueryClientProvider client={client}>
      <BrowseMap places={p} basket={b.map(item)} />
    </QueryClientProvider>
  );
  const view = render(ui(places, basket));
  return {
    ...view,
    update: (p: Content[], b: Content[] = []) => view.rerender(ui(p, b)),
  };
}

// 핀은 SDK가 붙이는 DOM이라 목에서는 오버레이 옵션에서 꺼낸다.
const pins = () =>
  instances.overlays
    .filter((overlay) => overlay.setMap.mock.lastCall?.[0] !== null)
    .map((overlay) => {
      const root = overlay.options.content;
      const link = typeof root === "string" ? null : root.querySelector("a");
      if (!link) throw new Error("핀이 링크가 아니다");
      return link;
    });

describe("BrowseMap", () => {
  beforeEach(() => {
    kakaoKey.value = "key";
    push.mockClear();
    loadKakaoMaps.mockClear();
    loadKakaoMaps.mockImplementation(() => Promise.resolve());
    getContentById.mockReset();
    mockUseMediaQuery.mockReturnValue(true);
    instances = installKakaoMock();
  });

  afterEach(() => {
    uninstallKakaoMock();
    vi.restoreAllMocks();
  });

  it("보이는 장소는 빈 원, 담은 곳은 바구니 번호로 그린다", async () => {
    const [a, b, c] = [place("a"), place("b", 0.1), place("c", 0.2)];
    setup([a, b, c], [c, a]);

    await waitFor(() => expect(pins()).toHaveLength(3));

    expect(pins().map((pin) => pin.textContent)).toEqual(["", "1", "2"]);
    const [empty, first] = pins();
    expect(empty).toHaveAttribute("aria-hidden", "true");
    expect(empty.tabIndex).toBe(-1);
    expect(first).toHaveAttribute(
      "aria-label",
      "1 장소c, 바구니에 담음, 상세 보기",
    );
    expect(getContentById).not.toHaveBeenCalled();
  });

  it("매장은 흐린 점으로 다른 핀 아래에 두고, 담으면 번호로 그린다", async () => {
    const store = place("s", 0.1, { everydayStore: true });
    const { update } = setup([place("a"), store]);
    await waitFor(() => expect(pins()).toHaveLength(2));

    const [normal, faint] = pins();
    expect(normal).not.toHaveAttribute("data-store");
    expect(faint).toHaveAttribute("data-store");
    const zIndexes = instances.overlays.map(
      ({ options }) => (options as { zIndex?: number }).zIndex ?? 0,
    );
    expect(zIndexes[1]).toBeLessThan(zIndexes[0]);

    update([place("a"), store], [store]);
    await waitFor(() => expect(pins().at(-1)).toHaveTextContent("1"));
    expect(pins().at(-1)).not.toHaveAttribute("data-store");
  });

  it("핀을 누르면 상세로 가고, 새 탭으로 여는 클릭은 그대로 둔다", async () => {
    setup([place("a")]);
    await waitFor(() => expect(pins()).toHaveLength(1));
    const [pin] = pins();
    expect(pin).toHaveAttribute("href", "/contents/a");

    fireEvent.click(pin, { metaKey: true });
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(pin);
    expect(push).toHaveBeenCalledWith("/contents/a");
  });

  it("핀에 올리면 이름을 보여 준다", async () => {
    setup([place("a")]);
    await waitFor(() => expect(pins()).toHaveLength(1));

    act(() => pins()[0].focus());
    fireEvent.pointerEnter(pins()[0]);
    expect(screen.getByText("장소a")).toBeInTheDocument();

    fireEvent.pointerLeave(pins()[0]);
    expect(screen.queryByText("장소a")).not.toBeInTheDocument();
  });

  it("이름이 뜬 채 그 핀이 사라지면 이름도 지운다", async () => {
    const { update } = setup([place("a"), place("b", 0.1)]);
    await waitFor(() => expect(pins()).toHaveLength(2));
    fireEvent.pointerEnter(pins()[0]);

    update([place("a"), place("b", 0.1), place("c", 0.2)]);
    expect(screen.getByText("장소a")).toBeInTheDocument();

    update([place("b", 0.1)]);
    expect(screen.queryByText("장소a")).not.toBeInTheDocument();
  });

  it("화면을 떠나면 핀을 떼고 지도 상자를 비운다", async () => {
    const { unmount } = setup([place("a")]);
    await waitFor(() => expect(pins()).toHaveLength(1));
    const { container } = instances.maps[0];
    container.append(document.createElement("div"));

    unmount();

    expect(pins()).toHaveLength(0);
    expect(container).toBeEmptyDOMElement();
  });

  it("수백 곳에서 하나를 담아도 그 핀만 다시 만들고 구도는 그대로 둔다", async () => {
    const places = Array.from({ length: 400 }, (_, i) =>
      place(String(i), i * 0.001),
    );
    const { update } = setup(places);
    await waitFor(() => expect(instances.overlays).toHaveLength(400));
    const [map] = instances.maps;
    expect(map.setBounds).toHaveBeenCalledTimes(1);

    update(places, [places[7]]);

    expect(instances.overlays).toHaveLength(401);
    expect(pins()).toHaveLength(400);
    expect(map.setBounds).toHaveBeenCalledTimes(1);

    update(places.slice(0, 20), [places[7]]);
    expect(pins()).toHaveLength(20);
    expect(instances.overlays).toHaveLength(401);
    expect(map.setBounds).toHaveBeenCalledTimes(2);
  });

  it("좌표 없이 담은 곳은 상세에서 좌표를 받고, 못 받아도 번호는 밀리지 않는다", async () => {
    getContentById.mockImplementation(async (id: string) =>
      id === "x"
        ? { latitude: 0, longitude: 0 }
        : { latitude: 35.2, longitude: 127.8 },
    );
    const noCoord = { latitude: undefined, longitude: undefined };
    setup([], [place("x", 0, noCoord), place("y", 0, noCoord)]);

    await waitFor(() => expect(pins()).toHaveLength(1));
    expect(pins()[0]).toHaveTextContent("2");
  });

  it("lg보다 좁으면 자리만 두고 SDK를 받지 않는다", () => {
    mockUseMediaQuery.mockReturnValue(false);
    setup([place("a")]);

    expect(mockUseMediaQuery).toHaveBeenCalledWith("(min-width: 64rem)");
    expect(loadKakaoMaps).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("region", { name: "장소 지도" }),
    ).not.toBeInTheDocument();
  });

  it("키가 없으면 자리도 두지 않는다", () => {
    kakaoKey.value = "";
    const { container } = setup([place("a")]);

    expect(container).toBeEmptyDOMElement();
    expect(loadKakaoMaps).not.toHaveBeenCalled();
  });

  it("SDK를 받지 못하면 지도 자리를 접는다", async () => {
    loadKakaoMaps.mockImplementation(() => Promise.reject(new Error("fail")));
    setup([place("a")]);

    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "장소 지도" }),
      ).not.toBeInTheDocument(),
    );
  });
});
