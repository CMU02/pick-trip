import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/contentService", () => ({
  getNearbyContents: vi.fn(),
}));

import { ApiError } from "@/lib/errors";
import { getNearbyContents } from "@/services/contentService";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { ContentDetail, NearbyContent } from "@/types/content";

import { NearbyContents } from "./NearbyContents";

const mockGetNearbyContents = vi.mocked(getNearbyContents);

const makeNearby = (overrides: Partial<NearbyContent> = {}): NearbyContent => ({
  id: "2",
  name: "화개장터",
  region: "HADONG",
  category: "ATTRACTION",
  imageUrl: null,
  address: "경남 하동군 화개면",
  summary: undefined,
  latitude: 35.13,
  longitude: 127.62,
  distanceKm: 1.4,
  durationMinutes: 4,
  distanceBasis: "ROAD",
  ...overrides,
});

const origin = {
  id: "1",
  name: "가탄마을",
  latitude: 35.2,
  longitude: 127.6,
} as ContentDetail;

function renderNearby() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NearbyContents content={origin} />
    </QueryClientProvider>,
  );
}

describe("NearbyContents", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: false });
    useDamiStore.getState().reset();
    useDamiStore.setState({ hydrated: true });
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
  });

  it("ROAD 항목은 자동차 소요 시간과 도로 거리를 함께 표시한다", async () => {
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [
        makeNearby({
          id: "2",
          name: "화개장터",
          durationMinutes: 7,
          distanceKm: 2.3,
        }),
        makeNearby({
          id: "3",
          name: "쌍계사",
          durationMinutes: 2,
          distanceKm: 0.6,
        }),
      ],
    });

    renderNearby();

    expect(await screen.findByText("화개장터")).toBeInTheDocument();
    expect(screen.getByText(/차로 약 7분 · 2\.3km/)).toBeInTheDocument();
    expect(screen.getByText(/차로 약 2분 · 600m/)).toBeInTheDocument();
  });

  it("STRAIGHT 항목은 직선거리로 표기하고 소요 시간을 숨긴다", async () => {
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "TOURAPI",
      contents: [
        makeNearby({
          id: "2",
          name: "먼 전망대",
          distanceKm: 0.35,
          durationMinutes: undefined,
          distanceBasis: "STRAIGHT",
        }),
      ],
    });

    renderNearby();

    // 1km 미만은 m 단위로 표기한다.
    expect(await screen.findByText(/직선거리 약 350m/)).toBeInTheDocument();
    expect(screen.queryByText(/차로/)).not.toBeInTheDocument();
  });

  it("0분이나 0m가 나올 만큼 가까우면 거리만 적거나 바로 옆이라고 한다", async () => {
    const near = { distanceKm: 0, durationMinutes: 0 };
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [
        makeNearby({ id: "2", name: "소백산 자락길", ...near }),
        makeNearby({ id: "3", name: "인삼주막", ...near, distanceKm: 0.15 }),
        makeNearby({
          id: "4",
          name: "소수서원",
          distanceKm: 0.0004,
          durationMinutes: undefined,
          distanceBasis: "STRAIGHT",
        }),
      ],
    });

    renderNearby();

    const meta = async (name: string) =>
      (await screen.findByText(name)).nextSibling?.textContent;
    expect(await meta("소백산 자락길")).toBe("관광지 · 바로 옆");
    expect(await meta("인삼주막")).toBe("관광지 · 150m");
    expect(await meta("소수서원")).toBe("관광지 · 바로 옆");
  });

  it("size=3으로 조회한다", async () => {
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [makeNearby()],
    });

    renderNearby();

    await waitFor(() =>
      expect(mockGetNearbyContents).toHaveBeenCalledWith("1", { size: 3 }),
    );
  });

  it("카드는 쿼리 없는 상세 주소로 링크한다", async () => {
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [makeNearby({ id: "2", name: "화개장터" })],
    });

    renderNearby();

    const link = await screen.findByRole("link", { name: /화개장터/ });
    expect(link).toHaveAttribute("href", "/contents/2");
  });

  it("담기를 누르면 거리 값을 뺀 콘텐츠를 바구니에 담고, 다시 누르면 뺀다", async () => {
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [makeNearby()],
    });
    renderNearby();

    await userEvent.click(
      await screen.findByRole("button", { name: "화개장터 담기" }),
    );
    const [item] = useBasketStore.getState().items;
    expect(item.content.id).toBe("2");
    expect(item.content).not.toHaveProperty("distanceKm");
    expect(
      screen.getByRole("button", { name: "화개장터 담았어요" }),
    ).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(
      screen.getByRole("button", { name: "화개장터 담았어요" }),
    );
    expect(useBasketStore.getState().items).toHaveLength(0);
  });

  it("다른 지역의 장소를 담으려 하면 묻고, 거절하면 바구니가 그대로다", async () => {
    await useDamiStore.getState().toggleBasket({
      id: "y",
      name: "부석사",
      region: "YEONGJU",
      imageUrl: null,
      address: "",
    });
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [makeNearby()],
    });
    renderNearby();

    await userEvent.click(
      await screen.findByRole("button", { name: "화개장터 담기" }),
    );
    expect(useDamiStore.getState().regionConfirm).toMatchObject({
      region: "HADONG",
      dropCount: 1,
    });
    await act(async () => useDamiStore.getState().answerRegionConfirm(false));

    expect(useBasketStore.getState().items.map((i) => i.content.id)).toEqual([
      "y",
    ]);
  });

  it("모두 직선거리면 직선으로 잰 거리라고 알린다", async () => {
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "TOURAPI",
      contents: [makeNearby({ distanceBasis: "STRAIGHT" })],
    });
    renderNearby();

    expect(
      await screen.findByText("가탄마을에서 직선으로 잰 거리예요"),
    ).toBeInTheDocument();
  });

  it("근처에 결과가 없으면 아무것도 렌더하지 않는다", async () => {
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [],
    });

    const { container } = renderNearby();

    expect(screen.getByRole("status")).toHaveTextContent(
      "가까운 곳을 찾고 있어요",
    );
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("서버가 이곳의 자리를 모르면 다시 시도할 것이 없어 묶음을 뺀다", async () => {
    mockGetNearbyContents.mockRejectedValueOnce(
      new ApiError(404, "", "CONTENT_LOCATION_UNKNOWN"),
    );

    const { container } = renderNearby();

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("조회가 실패하면 알리고 다시 시도한다", async () => {
    mockGetNearbyContents.mockRejectedValueOnce(new ApiError(502, "실패"));
    renderNearby();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "가까운 곳을 불러오지 못했어요",
    );
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [makeNearby()],
    });
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("화개장터")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // 누른 버튼이 사라졌으므로 제목이 초점을 받는다.
    expect(screen.getByRole("heading", { name: "가까운 곳" })).toHaveFocus();
  });

  it("줄을 가리키면 핀이, 핀을 가리키거나 고르면 줄이 강조된다", async () => {
    mockGetNearbyContents.mockResolvedValueOnce({
      originContentId: "1",
      radiusKm: 5,
      source: "LOCAL",
      contents: [makeNearby()],
    });
    renderNearby();
    const row = (await screen.findByText("화개장터")).closest(
      "li",
    ) as HTMLElement;
    const stage = useMapStageStore.getState();

    await userEvent.hover(row);
    expect(useMapStageStore.getState().hotId).toBe("2");
    await userEvent.unhover(row);
    expect(useMapStageStore.getState().hotId).toBeNull();
    expect(row).not.toHaveAttribute("data-lit");

    act(() => stage.hover("2"));
    expect(row).toHaveAttribute("data-lit");
    act(() => {
      stage.hover(null);
      stage.select("2");
    });
    expect(row).toHaveAttribute("data-lit");
    expect(row).toHaveAttribute("aria-current", "true");
  });
});
