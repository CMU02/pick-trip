import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentProps, useState } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Content, ContentDetail } from "@/types/content";

const mockBack = vi.fn();
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
  usePathname: () => "/contents/1",
}));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

// useFavorites는 서버 상태(React Query)라 전역 스토어로 직접 시드할 수 없다.
// 테스트 안에서는 React state로 동작하는 가벼운 대역으로 대체해 add/remove
// 클릭이 실제로 items를 바꾸고 재렌더되게 한다.
let mockFavoriteItems: Content[] = [];
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => {
    const [items, setItems] = useState<Content[]>(mockFavoriteItems);
    return {
      items,
      add: (content: Content) =>
        setItems((prev) =>
          prev.some((c) => c.id === content.id) ? prev : [...prev, content],
        ),
      remove: (contentId: string) =>
        setItems((prev) => prev.filter((c) => c.id !== contentId)),
      isFavorited: (contentId: string) => items.some((c) => c.id === contentId),
      isFavoritePending: () => false,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
      isAdding: false,
      isRemoving: false,
    };
  },
}));

const getNearbyContents = vi.hoisted(() => vi.fn());
vi.mock("@/services/contentService", () => ({ getNearbyContents }));

import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { dismissNotice, useNoticeStore } from "@/stores/noticeStore";
import { usePlaceTrailStore } from "@/stores/placeTrailStore";
import { useRecentViewsStore } from "@/stores/recentViewsStore";

import { ContentDetailView } from "./ContentDetailView";
import { ContentSummary } from "./ContentSummary";

const stub: ContentDetail = {
  id: "1",
  name: "쌍계사",
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "경남 하동군 화개면",
  summary: "천년 고찰, 봄이면 벚꽃이 만발한다",
  indoor: false,
  operatingHours: "09:00 - 18:00",
  closedDay: "연중무휴",
  parking: true,
  eventPeriod: null,
  stayDuration: "1시간",
  reservationRequired: false,
  dataSource: "한국관광공사",
  imageUrls: [],
  latitude: 35.2345,
  longitude: 127.6789,
};

function View(props: Partial<ComponentProps<typeof ContentDetailView>>) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <ContentDetailView content={stub} today="2026-12-28" {...props} />
    </QueryClientProvider>
  );
}

const noticeText = () => useNoticeStore.getState().notice?.text;

describe("ContentDetailView", () => {
  const clipboardWriteText = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/");
    mockBack.mockClear();
    mockPush.mockClear();
    mockUseAuth.mockReturnValue({ status: "authenticated" });
    getNearbyContents.mockReset().mockResolvedValue({ contents: [] });
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
    usePlaceTrailStore.setState(usePlaceTrailStore.getInitialState(), true);
    dismissNotice();
    // jsdom 에는 navigator.clipboard 가 없다 — 주소 복사 버튼용으로 주입한다.
    clipboardWriteText.mockClear();
    Object.assign(navigator, { clipboard: { writeText: clipboardWriteText } });
    // 전역 스토어는 테스트 간 상태가 누수되므로 초기 상태로 리셋한다.
    useBasketStore.setState({ items: [], hydrated: false });
    useDamiStore.getState().reset();
    useDamiStore.setState({ hydrated: true });
    mockFavoriteItems = [];
    useRecentViewsStore.setState({ items: [], hydrated: false });
  });

  it("콘텐츠 이름을 렌더한다", () => {
    render(<View />);
    expect(
      screen.getByRole("heading", { level: 1, name: "쌍계사" }),
    ).toBeInTheDocument();
  });

  // jsdom은 배치를 재지 않아, 배치를 정하는 표시와 클래스만 본다.
  it("틀의 안내가 비킬 머리를 표시하고, 내용이 짧아도 화면 높이를 채운다", () => {
    render(<View />);

    expect(
      screen
        .getByRole("button", { name: "찜하기" })
        .closest('[data-slot="place-header"]'),
    ).not.toBeNull();
    expect(screen.getByRole("main")).toHaveClass(
      "min-h-[calc(100dvh-var(--header-h)-var(--map-h)-var(--tabbar-h))]",
    );
  });

  it("운영시간을 렌더한다", () => {
    render(<View />);
    expect(screen.getByText("09:00 - 18:00")).toBeInTheDocument();
  });

  it("주차 가능이면 '가능'을 렌더한다", () => {
    render(<View />);
    expect(screen.getByText("가능")).toBeInTheDocument();
  });

  it("예약 불필요이면 '불필요'를 렌더한다", () => {
    render(<View />);
    expect(screen.getByText("불필요")).toBeInTheDocument();
  });

  it("값이 없는 이용 정보는 줄째 뺀다", () => {
    render(<View content={{ ...stub, operatingHours: null, parking: null }} />);
    expect(screen.queryByText("운영시간")).not.toBeInTheDocument();
    expect(screen.queryByText("주차")).not.toBeInTheDocument();
    expect(screen.queryByText("정보 없음")).not.toBeInTheDocument();
    expect(screen.getByText("휴무일")).toBeInTheDocument();
  });

  it("이용 정보가 하나도 없으면 확인해 달라고 적고 출처는 남긴다", () => {
    render(
      <View
        content={{
          ...stub,
          operatingHours: "<br>",
          closedDay: null,
          parking: null,
          stayDuration: "",
          reservationRequired: null,
        }}
      />,
    );
    expect(
      screen.getByText("이용 정보가 아직 없어요. 가기 전에 확인해 주세요."),
    ).toBeInTheDocument();
    expect(screen.getByText("한국관광공사")).toBeInTheDocument();
  });

  it("축제 기간을 이용 정보 맨 위에 적고, 끝났으면 알린다", () => {
    const eventPeriod = { start: "2026-04-03", end: "2026-04-05" };
    const content = { ...stub, eventPeriod };
    const { rerender } = render(<View content={content} today="2026-04-05" />);

    const info = screen
      .getByRole("heading", { name: "이용 정보" })
      .closest("section") as HTMLElement;
    expect(within(info).getAllByRole("term")[0]).toHaveTextContent("축제 기간");
    expect(screen.getByText("2026년 4월 3일 ~ 4월 5일")).toBeInTheDocument();
    expect(screen.queryByText("지난 축제예요")).not.toBeInTheDocument();

    rerender(<View content={content} today="2026-04-06" />);
    expect(screen.getByText("지난 축제예요")).toBeInTheDocument();
  });

  it("운영시간 원문에 <br> 태그가 있으면 여러 줄로 나눠 렌더한다", () => {
    render(
      <View
        content={{
          ...stub,
          operatingHours: "평일 09:00~18:00<br>주말 10:00~17:00",
        }}
      />,
    );
    expect(screen.getByText("평일 09:00~18:00")).toBeInTheDocument();
    expect(screen.getByText("주말 10:00~17:00")).toBeInTheDocument();
    expect(
      screen.queryByText(/평일 09:00~18:00<br>주말/),
    ).not.toBeInTheDocument();
  });

  it("데이터 출처를 렌더한다", () => {
    render(<View />);
    expect(screen.getByText("한국관광공사")).toBeInTheDocument();
  });

  it("백엔드가 내려주는 원본 dataSource 값과 무관하게 데이터 출처를 한국관광공사로 표시한다", () => {
    render(<View content={{ ...stub, dataSource: "TourAPI" }} />);
    expect(screen.getByText("한국관광공사")).toBeInTheDocument();
    expect(screen.queryByText("TourAPI")).not.toBeInTheDocument();
  });

  it("dataSource가 없으면 데이터 출처 행을 렌더하지 않는다", () => {
    render(<View content={{ ...stub, dataSource: null }} />);
    expect(screen.queryByText("데이터 출처")).not.toBeInTheDocument();
  });

  it("visitorStats가 없으면 방문자수 관련 항목을 렌더하지 않는다", () => {
    render(<View content={{ ...stub, visitorStats: null }} />);

    expect(screen.queryByText("하동 방문자")).not.toBeInTheDocument();
    expect(screen.queryByText("관심도")).not.toBeInTheDocument();
  });

  it("지역 통계가 있으면 누적·하루 평균과 기간, 근삿값, 출처를 보여준다", () => {
    render(
      <View
        content={{
          ...stub,
          visitorStats: {
            totalVisitors: 608_859,
            dailyAverageVisitors: 19_640,
            period: "2026-07~2026-08",
            source: "한국관광공사 지역별 방문자수",
            baseDate: "2026-08-31",
            approximate: true,
          },
        }}
      />,
    );

    expect(screen.getByText("608,859명")).toBeInTheDocument();
    expect(screen.getByText("19,640명")).toBeInTheDocument();
    expect(
      screen.getByText(
        "2026-07~2026-08 누적, 하동 기준 근삿값. 한국관광공사 지역별 방문자수",
      ),
    ).toBeInTheDocument();
  });

  it("자체 지표면 방문자수가 아니라 '관심도'로 담긴 횟수를 보여준다", () => {
    render(
      <View
        content={{
          ...stub,
          visitorStats: {
            totalVisitors: 12,
            dailyAverageVisitors: null,
            period: null,
            source: "PickTrip 내부 지표",
            baseDate: "2026-08-31",
            approximate: true,
          },
        }}
      />,
    );

    expect(screen.getByText("관심도")).toBeInTheDocument();
    expect(screen.getByText("여행 일정에 12번 담김")).toBeInTheDocument();
    expect(screen.queryByText("하동 방문자")).not.toBeInTheDocument();
  });

  it("담기 버튼을 누르면 새로고침 없이 '담았어요'로 바뀌고 다시 누르면 뺀다", async () => {
    render(<View />);

    await userEvent.click(
      screen.getByRole("button", { name: "바구니에 담기" }),
    );
    expect(useBasketStore.getState().items).toHaveLength(1);
    expect(screen.getByRole("button", { name: "담았어요" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await userEvent.click(screen.getByRole("button", { name: "담았어요" }));
    expect(useBasketStore.getState().items).toHaveLength(0);
  });

  it("다른 지역을 담으려 하면 묻고, 받아들이면 이곳만 남는다", async () => {
    await useDamiStore.getState().toggleBasket({
      id: "y",
      name: "부석사",
      region: "YEONGJU",
      imageUrl: null,
      address: "",
    });
    render(<View />);

    await userEvent.click(
      screen.getByRole("button", { name: "바구니에 담기" }),
    );
    expect(useDamiStore.getState().regionConfirm).toMatchObject({
      region: "HADONG",
      dropCount: 1,
    });
    await act(async () => useDamiStore.getState().answerRegionConfirm(true));

    expect(useBasketStore.getState().items.map((i) => i.content.id)).toEqual([
      "1",
    ]);
  });

  it("이름 아래에 지역과 읍·면을 적고 지역 페이지로 잇는다", () => {
    render(<View />);

    const region = screen.getByRole("link", { name: "하동" });
    expect(region).toHaveAttribute("href", "/regions/hadong");
    expect(region.parentElement).toHaveTextContent("하동 화개면");
  });

  it("실내인 곳은 분류 옆에 적는다", () => {
    render(<View content={{ ...stub, indoor: true }} />);

    expect(
      within(screen.getByRole("list", { name: "분류" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["문화", "실내"]);
  });

  it("다루지 않는 지역의 콘텐츠면 지역과 담기를 빼고 길찾기만 둔다", () => {
    render(
      <View
        content={{
          ...stub,
          region: null as unknown as ContentDetail["region"],
        }}
      />,
    );

    expect(screen.queryByRole("link", { name: "하동" })).toBeNull();
    expect(screen.queryByRole("button", { name: "바구니에 담기" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "카카오맵으로 길찾기" }),
    ).toBeInTheDocument();
  });

  it("서버가 만든 지역 콘텐츠 목록을 위치 뒤에 보여준다", () => {
    render(
      <View content={stub} moreContents={<h2>하동에서 더 둘러보기</h2>} />,
    );

    expect(
      screen
        .getByRole("heading", { name: "위치" })
        .compareDocumentPosition(
          screen.getByRole("heading", { name: "하동에서 더 둘러보기" }),
        ),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("공유 기능이 있으면 ?from= 없는 주소를 공유한다", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { share });
    window.history.replaceState(null, "", "/contents/1?from=explore");
    render(<View />);

    await userEvent.click(screen.getByRole("button", { name: "공유하기" }));

    expect(share).toHaveBeenCalledWith({
      title: "쌍계사",
      url: `${window.location.origin}/contents/1`,
    });
    expect(clipboardWriteText).not.toHaveBeenCalled();
    Reflect.deleteProperty(navigator, "share");
  });

  it("공유 창을 닫으면 주소를 복사하지 않는다", async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException("cancel", "AbortError"));
    Object.assign(navigator, { share });
    render(<View />);

    await userEvent.click(screen.getByRole("button", { name: "공유하기" }));

    expect(clipboardWriteText).not.toHaveBeenCalled();
    Reflect.deleteProperty(navigator, "share");
  });

  it("공유 기능이 없으면 주소를 복사하고 알린다", async () => {
    render(<View />);

    await userEvent.click(screen.getByRole("button", { name: "공유하기" }));

    expect(clipboardWriteText).toHaveBeenCalledWith(
      `${window.location.origin}${window.location.pathname}`,
    );
    await waitFor(() => expect(noticeText()).toBe("링크를 복사했어요"));
  });

  // jsdom은 배치를 하지 않아 잘림 여부를 높이 값으로 흉내 낸다.
  function mockSummaryHeight(scrollHeight: number) {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(
      scrollHeight,
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(112);
  }

  it("소개가 잘리면 전체 글을 담은 채 '더 보기'로 편다", async () => {
    mockSummaryHeight(280);
    render(<View />);

    expect(screen.getByText(stub.summary as string)).toBeInTheDocument();
    const more = screen.getByRole("button", { name: "더 보기" });
    expect(more).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(more);

    expect(screen.getByRole("button", { name: "접기" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("지도를 보느라 본문이 감춰져도 '더 보기'를 빼지 않는다", () => {
    let resize = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(onResize: () => void) {
          resize = onResize;
        }
        observe() {}
        disconnect() {}
      },
    );
    mockSummaryHeight(280);
    render(<ContentSummary text="천년 고찰" />);

    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(0);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(0);
    act(() => resize());
    vi.unstubAllGlobals();

    expect(screen.getByRole("button", { name: "더 보기" })).toBeInTheDocument();
  });

  it("소개가 잘리지 않으면 '더 보기'가 없다", () => {
    mockSummaryHeight(112);
    render(<View content={{ ...stub, summary: "마을 이야기. ".repeat(40) }} />);

    expect(
      screen.queryByRole("button", { name: "더 보기" }),
    ).not.toBeInTheDocument();
  });

  it("서버 HTML에는 동작하지 않는 '더 보기'를 넣지 않는다", () => {
    const html = renderToString(<ContentSummary text="천년 고찰" />);

    expect(html).toContain("천년 고찰");
    expect(html).not.toContain("<button");
  });

  it("DOM 순서가 좁은 화면의 읽는 순서(소개, 이용 정보, 위치)와 같다", () => {
    render(<View />);

    const summary = screen.getByText(stub.summary as string);
    const info = screen.getByRole("heading", { name: "이용 정보" });
    const location = screen.getByRole("heading", { name: "위치" });

    expect(summary.compareDocumentPosition(info)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(info.compareDocumentPosition(location)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("온 화면의 이름을 적고, 누르면 그 화면으로 돌아간다", async () => {
    const go = vi.spyOn(window.history, "go").mockImplementation(() => {});
    usePlaceTrailStore.setState({
      entries: ["/dashboard", "/contents/9", "/contents/1"],
      cursor: 2,
    });
    render(<View />);

    await userEvent.click(screen.getByRole("button", { name: "홈으로" }));

    expect(go).toHaveBeenCalledExactlyOnceWith(-2);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("주소를 바로 열었으면 '탐색으로'가 /explore로 간다", async () => {
    render(<View />);

    await userEvent.click(screen.getByRole("button", { name: "탐색으로" }));

    expect(mockPush).toHaveBeenCalledWith("/explore");
  });

  it("찜 버튼을 렌더하고 클릭하면 찜 상태가 토글된다", async () => {
    render(<View />);

    const heart = screen.getByRole("button", { name: "찜하기" });
    expect(heart).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(heart);

    expect(heart).toHaveAccessibleName("찜하기");
    expect(heart).toHaveAttribute("aria-pressed", "true");
  });

  it("비로그인 상태에서는 하트가 비활성이고 클릭 시 로그인으로 유도한다", async () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });
    mockFavoriteItems = [stub];

    render(<View />);

    const heart = screen.getByRole("button", { name: "찜하기" });
    expect(heart).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(heart);

    expect(mockPush).toHaveBeenCalledWith("/login?next=%2Fcontents%2F1");
    // 비로그인 상태라 add/remove가 호출되지 않고 하트는 그대로 비활성이다.
    expect(screen.getByRole("button", { name: "찜하기" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("로그인을 확인하는 동안에는 찜을 눌러도 로그인 화면으로 보내지 않는다", async () => {
    mockUseAuth.mockReturnValue({ status: "loading", isUnverified: true });
    render(<View />);

    await userEvent.click(screen.getByRole("button", { name: "찜하기" }));

    expect(mockPush).not.toHaveBeenCalled();
    expect(noticeText()).toMatch(/로그인 상태를 확인하고 있어요/);
  });

  it("마운트 시 최근 본 콘텐츠로 기록한다", () => {
    render(<View />);

    const items = useRecentViewsStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].content.id).toBe("1");
  });

  it("같은 사진이 두 번 나오지 않는다", () => {
    render(
      <View
        content={{
          ...stub,
          imageUrl: "https://example.com/1.jpg",
          imageUrls: ["http://example.com/1.jpg", "https://example.com/2.jpg"],
        }}
      />,
    );

    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /크게 보기$/ })).toHaveLength(
      2,
    );
  });

  it("좌표가 있으면 지도에서 보기와 새 탭으로 여는 길찾기를 둔다", () => {
    render(<View />);

    expect(
      screen.getByRole("button", { name: "지도에서 보기" }),
    ).toBeInTheDocument();
    const directions = screen.getByRole("link", {
      name: "카카오맵으로 길찾기",
    });
    expect(directions).toHaveAttribute(
      "href",
      `https://map.kakao.com/link/to/${encodeURIComponent("쌍계사")},35.2345,127.6789`,
    );
    expect(directions).toHaveAttribute("target", "_blank");
    expect(directions).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("좌표가 (0, 0)이면 지도와 길찾기, 가까운 곳을 빼고 주소는 남긴다", () => {
    render(<View content={{ ...stub, latitude: 0, longitude: 0 }} />);

    expect(
      screen.getByText("정확한 위치 정보가 아직 없어요"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "지도에서 보기" })).toBeNull();
    expect(screen.queryByRole("link", { name: /길찾기/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "가까운 곳" })).toBeNull();
    expect(getNearbyContents).not.toHaveBeenCalled();
    expect(useMapStageStore.getState().scene).toBeNull();
    expect(
      screen.getByRole("button", { name: "주소 복사" }),
    ).toBeInTheDocument();
  });

  it("주소를 복사하고 결과를 알린다", async () => {
    render(<View />);
    const copy = screen.getByRole("button", { name: "주소 복사" });

    await userEvent.click(copy);
    expect(clipboardWriteText).toHaveBeenCalledWith("경남 하동군 화개면");
    await waitFor(() => expect(noticeText()).toBe("주소를 복사했어요"));

    clipboardWriteText.mockRejectedValueOnce(new Error("denied"));
    await userEvent.click(copy);
    await waitFor(() => expect(noticeText()).toBe("주소를 복사하지 못했어요"));
  });

  it("가까운 곳을 받으면 장면에 더하고, 떠나면 장면을 지운다", async () => {
    getNearbyContents.mockResolvedValue({
      contents: [
        {
          id: "2",
          name: "화개장터",
          region: "HADONG",
          imageUrl: null,
          address: "",
          latitude: 35.13,
          longitude: 127.62,
          distanceKm: 1.4,
          distanceBasis: "STRAIGHT",
        },
      ],
    });
    const { unmount } = render(<View />);

    const scene = () => useMapStageStore.getState().scene;
    expect(scene()?.fit?.key).toBe("1");
    await waitFor(() => expect(scene()?.fit?.key).toBe("1:near"));
    expect(scene()?.pins.map((pin) => pin.content.id)).toEqual(["1", "2"]);

    unmount();
    expect(scene()).toBeNull();
  });
});
