import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installKakaoMock, uninstallKakaoMock } from "@/test/kakaoMapMock";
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

const loadKakaoMaps = vi.fn(() => Promise.resolve());
vi.mock("@/lib/kakaoMapLoader", () => ({
  loadKakaoMaps: () => loadKakaoMaps(),
  onKakaoMapsLateReady: () => () => {},
}));

// 근처 콘텐츠는 useQuery(네트워크)에 의존한다 — 이 화면 테스트에서는 렌더만
// 확인하면 되므로 빈 컴포넌트로 대체하고, 자체 동작은 NearbyContents.test.tsx에서 검증한다.
vi.mock("./NearbyContents", () => ({
  NearbyContents: () => null,
}));

import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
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

describe("ContentDetailView", () => {
  const clipboardWriteText = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/");
    mockBack.mockClear();
    mockPush.mockClear();
    mockUseAuth.mockReturnValue({ status: "authenticated" });
    loadKakaoMaps.mockReturnValue(Promise.resolve());
    installKakaoMock();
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

  afterEach(() => {
    uninstallKakaoMock();
  });

  it("콘텐츠 이름을 렌더한다", () => {
    render(<ContentDetailView content={stub} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "쌍계사" }),
    ).toBeInTheDocument();
  });

  it("운영시간을 렌더한다", () => {
    render(<ContentDetailView content={stub} />);
    expect(screen.getByText("09:00 - 18:00")).toBeInTheDocument();
  });

  it("주차 가능이면 '가능'을 렌더한다", () => {
    render(<ContentDetailView content={stub} />);
    expect(screen.getByText("가능")).toBeInTheDocument();
  });

  it("예약 불필요이면 '불필요'를 렌더한다", () => {
    render(<ContentDetailView content={stub} />);
    expect(screen.getByText("불필요")).toBeInTheDocument();
  });

  it("운영시간이 null이면 정보 없음을 표시한다", () => {
    render(<ContentDetailView content={{ ...stub, operatingHours: null }} />);
    expect(screen.getAllByText("정보 없음").length).toBeGreaterThan(0);
  });

  it("운영시간 원문에 <br> 태그가 있으면 여러 줄로 나눠 렌더한다", () => {
    render(
      <ContentDetailView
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
    render(<ContentDetailView content={stub} />);
    expect(screen.getByText("한국관광공사")).toBeInTheDocument();
  });

  it("백엔드가 내려주는 원본 dataSource 값과 무관하게 데이터 출처를 한국관광공사로 표시한다", () => {
    render(<ContentDetailView content={{ ...stub, dataSource: "TourAPI" }} />);
    expect(screen.getByText("한국관광공사")).toBeInTheDocument();
    expect(screen.queryByText("TourAPI")).not.toBeInTheDocument();
  });

  it("dataSource가 없으면 데이터 출처 행을 렌더하지 않는다", () => {
    render(<ContentDetailView content={{ ...stub, dataSource: null }} />);
    expect(screen.queryByText("데이터 출처")).not.toBeInTheDocument();
  });

  it("visitorStats가 없으면 방문자수 관련 항목을 렌더하지 않는다", () => {
    render(<ContentDetailView content={{ ...stub, visitorStats: null }} />);

    expect(screen.queryByText("하동 방문자")).not.toBeInTheDocument();
    expect(screen.queryByText("관심도")).not.toBeInTheDocument();
  });

  it("지역 통계가 있으면 누적·하루 평균과 기간, 근삿값, 출처를 보여준다", () => {
    render(
      <ContentDetailView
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
      <ContentDetailView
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
    render(<ContentDetailView content={stub} />);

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
    render(<ContentDetailView content={stub} />);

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

  it("경로 표시에 탐색, 지역, 이름을 보여준다", () => {
    render(<ContentDetailView content={stub} />);

    const crumb = screen.getByRole("navigation", { name: "현재 위치" });
    expect(crumb).toHaveTextContent("탐색하동쌍계사");
    expect(screen.getByRole("link", { name: "탐색" })).toHaveAttribute(
      "href",
      "/explore",
    );
    expect(screen.getByRole("link", { name: "하동" })).toHaveAttribute(
      "href",
      "/regions/hadong",
    );
  });

  it("다루지 않는 지역의 콘텐츠면 경로 표시에서 지역을 뺀다", () => {
    render(
      <ContentDetailView
        content={{
          ...stub,
          region: null as unknown as ContentDetail["region"],
        }}
      />,
    );

    const trail = screen.getByRole("navigation", { name: "현재 위치" });
    expect(trail).toHaveTextContent(`탐색${stub.name}`);
    expect(screen.queryByRole("button", { name: "바구니에 담기" })).toBeNull();
  });

  it("서버가 만든 지역 콘텐츠 목록을 위치 뒤에 보여준다", () => {
    render(
      <ContentDetailView
        content={stub}
        moreContents={<h2>하동의 다른 콘텐츠</h2>}
      />,
    );

    expect(
      screen
        .getByRole("heading", { name: "위치" })
        .compareDocumentPosition(
          screen.getByRole("heading", { name: "하동의 다른 콘텐츠" }),
        ),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("공유 기능이 있으면 ?from= 없는 주소를 공유한다", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { share });
    window.history.replaceState(null, "", "/contents/1?from=explore");
    render(<ContentDetailView content={stub} />);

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
    render(<ContentDetailView content={stub} />);

    await userEvent.click(screen.getByRole("button", { name: "공유하기" }));

    expect(clipboardWriteText).not.toHaveBeenCalled();
    Reflect.deleteProperty(navigator, "share");
  });

  it("공유 기능이 없으면 주소를 복사하고 알린다", async () => {
    render(<ContentDetailView content={stub} />);

    await userEvent.click(screen.getByRole("button", { name: "공유하기" }));

    expect(clipboardWriteText).toHaveBeenCalledWith(
      `${window.location.origin}${window.location.pathname}`,
    );
    expect(await screen.findByText("주소를 복사했어요")).toBeInTheDocument();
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
    render(<ContentDetailView content={stub} />);

    expect(screen.getByText(stub.summary as string)).toBeInTheDocument();
    const more = screen.getByRole("button", { name: "더 보기" });
    expect(more).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(more);

    expect(screen.getByRole("button", { name: "접기" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("소개가 잘리지 않으면 '더 보기'가 없다", () => {
    mockSummaryHeight(112);
    render(
      <ContentDetailView
        content={{ ...stub, summary: "마을 이야기. ".repeat(40) }}
      />,
    );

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
    render(<ContentDetailView content={stub} />);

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

  it("앱 내 히스토리가 있으면 '목록으로'가 router.back으로 직전 화면에 복귀한다", async () => {
    vi.spyOn(window.history, "length", "get").mockReturnValue(3);
    render(<ContentDetailView content={stub} />);

    await userEvent.click(screen.getByRole("button", { name: /목록으로/ }));

    expect(mockBack).toHaveBeenCalledOnce();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("직접 진입(히스토리 없음)이면 '목록으로'가 /explore로 이동한다", async () => {
    vi.spyOn(window.history, "length", "get").mockReturnValue(1);
    render(<ContentDetailView content={stub} />);

    await userEvent.click(screen.getByRole("button", { name: /목록으로/ }));

    expect(mockPush).toHaveBeenCalledWith("/explore");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("찜 버튼을 렌더하고 클릭하면 찜 상태가 토글된다", async () => {
    render(<ContentDetailView content={stub} />);

    const heart = screen.getByRole("button", { name: "찜하기" });
    expect(heart).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(heart);

    expect(heart).toHaveAccessibleName("찜하기");
    expect(heart).toHaveAttribute("aria-pressed", "true");
  });

  it("비로그인 상태에서는 하트가 비활성이고 클릭 시 로그인으로 유도한다", async () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });
    mockFavoriteItems = [stub];

    render(<ContentDetailView content={stub} />);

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

  it("마운트 시 최근 본 콘텐츠로 기록한다", () => {
    render(<ContentDetailView content={stub} />);

    const items = useRecentViewsStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].content.id).toBe("1");
  });

  it("사진이 여러 장이면 갤러리 화살표와 썸네일 버튼을 렌더한다", () => {
    render(
      <ContentDetailView
        content={{
          ...stub,
          imageUrl: "https://example.com/1.jpg",
          imageUrls: ["https://example.com/2.jpg", "https://example.com/3.jpg"],
        }}
      />,
    );

    expect(
      screen.getByRole("button", { name: "다음 사진" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /번 사진 보기$/ }),
    ).toHaveLength(3);
  });

  it("사진이 한 장뿐이면 갤러리 화살표를 렌더하지 않는다", () => {
    render(
      <ContentDetailView
        content={{ ...stub, imageUrl: "https://example.com/1.jpg" }}
      />,
    );

    expect(
      screen.queryByRole("button", { name: "다음 사진" }),
    ).not.toBeInTheDocument();
  });

  it("좌표가 유효하면 지도 패널과 '카카오맵 길찾기' 버튼을 렌더한다", () => {
    render(<ContentDetailView content={stub} />);

    expect(screen.getByTestId("content-map")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "카카오맵 길찾기" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/위치 좌표가 없어요/)).not.toBeInTheDocument();
  });

  it("좌표가 (0, 0)이면 안내 문구를 보이고 길찾기 버튼을 숨긴다", () => {
    render(
      <ContentDetailView content={{ ...stub, latitude: 0, longitude: 0 }} />,
    );

    expect(screen.getByText(/위치 좌표가 없어요/)).toBeInTheDocument();
    expect(screen.queryByTestId("content-map")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "카카오맵 길찾기" }),
    ).not.toBeInTheDocument();
    // 좌표가 없어도 주소 복사는 남는다.
    expect(
      screen.getByRole("button", { name: "주소 복사" }),
    ).toBeInTheDocument();
  });

  it("'주소 복사' 클릭 시 clipboard.writeText가 주소로 호출되고 라벨이 바뀐다", async () => {
    render(<ContentDetailView content={stub} />);

    await userEvent.click(screen.getByRole("button", { name: "주소 복사" }));

    expect(clipboardWriteText).toHaveBeenCalledWith("경남 하동군 화개면");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "복사됨" }),
      ).toBeInTheDocument(),
    );
  });

  it("'카카오맵 길찾기' 클릭 시 카카오맵 길찾기 URL을 새 창으로 연다", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<ContentDetailView content={stub} />);

    await userEvent.click(
      screen.getByRole("button", { name: "카카오맵 길찾기" }),
    );

    expect(open).toHaveBeenCalledWith(
      `https://map.kakao.com/link/to/${encodeURIComponent("쌍계사")},35.2345,127.6789`,
      "_blank",
      "noopener,noreferrer",
    );
  });
});
