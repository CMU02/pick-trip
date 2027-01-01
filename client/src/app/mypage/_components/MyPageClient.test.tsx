import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

const mockUseFavorites = vi.fn();
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => mockUseFavorites(),
}));

const mockUseItineraries = vi.fn();
vi.mock("@/hooks/useItineraries", () => ({
  useItineraries: () => mockUseItineraries(),
  useItineraryDetail: () => null,
}));
vi.mock("@/hooks/useTripPhoto", () => ({ useTripPhoto: () => null }));

import { grantAiConsent, hasAiConsent, revokeAiConsent } from "@/lib/aiConsent";
import { CONTACT_EMAIL } from "@/lib/site";
import { useRecentViewsStore } from "@/stores/recentViewsStore";
import { mockViewport } from "@/test/viewport";
import type { Content } from "@/types/content";
import type { ItinerarySummary } from "@/types/itinerary";

import { MyPageClient } from "./MyPageClient";

const MEMBER = {
  uid: "uid-1",
  email: "user@example.com" as string | null,
  nickname: "김여행",
  profileImageUrl: "",
  provider: "KAKAO",
  createdAt: "2026-01-15T00:00:00Z",
};

const logout = vi.fn();
const withdraw = vi.fn();
const refetchTrips = vi.fn();

const place = (n: number): Content => ({
  id: `${n}`,
  name: `장소${n}`,
  region: "HADONG",
  category: "CULTURE",
  imageUrl: `https://example.com/${n}.jpg`,
  address: "경남 하동군",
  createdAt: `2026-01-0${n}T00:00:00Z`,
});

const trip = (
  id: string,
  travelDate: string | null,
  duration = 0,
): ItinerarySummary => ({
  itineraryId: id,
  title: `일정 ${id}`,
  region: "YEONGJU",
  travelDate,
  duration,
  lastModifiedAt: "2026-12-01T00:00:00Z",
});

function setMember(user: Partial<typeof MEMBER> = {}) {
  mockUseAuth.mockReturnValue({
    status: "authenticated",
    user: { ...MEMBER, ...user },
    logout,
    withdraw,
  });
}

function setFavorites(items: Content[] = [], extra = {}) {
  mockUseFavorites.mockReturnValue({
    items,
    isLoading: false,
    isError: false,
    ...extra,
  });
}

function setTrips(items: ItinerarySummary[] = [], extra = {}) {
  mockUseItineraries.mockReturnValue({
    items,
    status: "ready",
    isFetching: false,
    refetch: refetchTrips,
    ...extra,
  });
}

const upcoming = () => screen.queryByRole("region", { name: "다가오는 여행" });
const rail = () => within(screen.getByRole("region", { name: "저장한 일정" }));
const kept = () =>
  within(screen.getByRole("navigation", { name: "모아 둔 것" }));

describe("MyPageClient", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 9, 12));
    localStorage.clear();
    useRecentViewsStore.setState({ items: [], hydrated: true });
    logout.mockResolvedValue(undefined);
    setMember();
    setFavorites();
    setTrips();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe.each([360, 1440])("AI 이용 동의 (폭 %i)", (width) => {
    const row = () => screen.queryByRole("button", { name: "AI 이용 동의" });

    beforeEach(() => {
      mockViewport(width);
      revokeAiConsent();
    });

    it("동의한 뒤에만 보이고, 다른 탭에서 거두면 사라진다", () => {
      render(<MyPageClient />);
      expect(row()).not.toBeInTheDocument();
      act(() => grantAiConsent());
      expect(row()).toBeInTheDocument();
      act(() => {
        localStorage.removeItem("ai.consent");
        window.dispatchEvent(
          new StorageEvent("storage", { key: "ai.consent" }),
        );
      });
      expect(row()).not.toBeInTheDocument();
    });

    it("확인한 뒤에만 거두고, 줄이 사라져도 초점을 잃지 않는다", async () => {
      grantAiConsent();
      render(<MyPageClient />);
      await userEvent.click(row() as HTMLElement);
      await userEvent.click(screen.getByRole("button", { name: "취소" }));
      expect(hasAiConsent()).toBe(true);
      await waitFor(() => expect(row()).toHaveFocus());

      await userEvent.click(row() as HTMLElement);
      await userEvent.click(screen.getByRole("button", { name: "거두기" }));
      expect(hasAiConsent()).toBe(false);
      expect(row()).not.toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole("heading", { name: "내 정보" })).toHaveFocus(),
      );
    });
  });

  it("비로그인이면 옮기지 않고 로그인 안내를 보여 준다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated", user: null });

    render(<MyPageClient />);

    expect(
      screen.getByRole("heading", { level: 1, name: "내 정보" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("김여행")).not.toBeInTheDocument();
    expect(screen.getByText("로그인하면 내 정보가 보여요")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인하기" })).toHaveAttribute(
      "href",
      "/login?next=/mypage",
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("loading이면 아무것도 렌더하지 않고 리다이렉트하지 않는다", () => {
    mockUseAuth.mockReturnValue({ status: "loading", user: null });

    const { container } = render(<MyPageClient />);

    expect(container).toBeEmptyDOMElement();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("별명, 연동 계정, 가입일, 이메일을 보여 준다", () => {
    render(<MyPageClient />);

    expect(
      screen.getByRole("heading", { level: 1, name: "내 정보" }),
    ).toBeInTheDocument();
    const account = within(screen.getByRole("region", { name: "계정" }));
    expect(account.getByText("김여행")).toBeInTheDocument();
    expect(
      account.getByText("카카오 · 2026년 1월 15일 가입"),
    ).toBeInTheDocument();
    expect(account.getByText("user@example.com")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("이메일이 없으면 이메일 항목을 표시하지 않는다", () => {
    setMember({ email: null });

    render(<MyPageClient />);

    expect(screen.queryByText("이메일")).not.toBeInTheDocument();
  });

  describe("다가오는 여행", () => {
    it("출발일이 가장 이른 끝나지 않은 일정 하나를 링크 하나로 보여 준다", () => {
      setTrips([
        trip("먼", "2027-02-06"),
        trip("지난", "2027-01-08"),
        trip("가까운", "2027-01-16", 1),
        trip("미정", null),
      ]);

      render(<MyPageClient />);

      const links = within(upcoming() as HTMLElement).getAllByRole("link");
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAttribute("href", "/itineraries/가까운");
      expect(links[0]).toHaveTextContent("D-7");
      expect(links[0]).toHaveTextContent("일정 가까운");
      expect(links[0]).toHaveTextContent(
        "영주 · 1월 16일(토)~17일(일) · 1박 2일",
      );
    });

    it("여행 중인 일정이 앞으로 갈 일정보다 먼저다", () => {
      setTrips([trip("내일", "2027-01-10"), trip("지금", "2027-01-08", 2)]);

      render(<MyPageClient />);

      const link = within(upcoming() as HTMLElement).getByRole("link");
      expect(link).toHaveAttribute("href", "/itineraries/지금");
      expect(link).toHaveTextContent("여행 중");
    });

    it("지난 일정과 날짜 없는 일정뿐이면 카드를 두지 않는다", () => {
      setTrips([trip("지난", "2026-11-21"), trip("미정", null)]);

      render(<MyPageClient />);

      expect(upcoming()).not.toBeInTheDocument();
      expect(rail().getAllByRole("listitem")).toHaveLength(2);
    });
  });

  describe("저장한 일정", () => {
    it("다가오는 것부터 지난 것까지 최대 8개를 개수와 함께 보여 준다", () => {
      setTrips([
        trip("지난", "2026-11-21"),
        ...[17, 16, 15, 14, 13, 12, 11].map((d) =>
          trip(`${d}일`, `2027-01-${d}`),
        ),
        trip("더 지난", "2026-10-21"),
      ]);

      render(<MyPageClient />);

      const cards = rail()
        .getAllByRole("listitem")
        .map((card) => within(card).getByRole("link"));
      expect(cards.map((card) => card.getAttribute("href"))).toEqual(
        ["11일", "12일", "13일", "14일", "15일", "16일", "17일", "지난"].map(
          (id) => `/itineraries/${id}`,
        ),
      );
      expect(cards[0]).toHaveTextContent("D-2");
      expect(cards[0]).toHaveTextContent("영주 · 1월 11일 · 당일치기");
      expect(cards[7]).toHaveTextContent("지난 여행");
      expect(rail().getByText("9")).toBeInTheDocument();
      expect(rail().getByRole("link", { name: /전체 보기/ })).toHaveAttribute(
        "href",
        "/itineraries",
      );
    });

    it("받는 동안에는 자리표시만 두고 없다고 하지 않는다", () => {
      setTrips([], { status: "loading" });

      render(<MyPageClient />);

      expect(rail().getByRole("status")).toBeInTheDocument();
      expect(
        screen.queryByText("아직 저장한 일정이 없어요"),
      ).not.toBeInTheDocument();
      expect(rail().queryByText("0")).not.toBeInTheDocument();
    });

    it("없으면 장소를 둘러보게 한다", () => {
      render(<MyPageClient />);

      expect(rail().getByText("아직 저장한 일정이 없어요")).toBeInTheDocument();
      expect(
        rail().getByRole("link", { name: "장소 둘러보기" }),
      ).toHaveAttribute("href", "/explore");
    });

    it("받지 못하면 다시 시도하고, 받으면 초점을 제목으로 옮긴다", async () => {
      const user = userEvent.setup();
      setTrips([], { status: "error" });
      const { rerender } = render(<MyPageClient />);

      expect(rail().getByRole("alert")).toHaveTextContent(
        "저장한 일정을 불러오지 못했어요",
      );
      expect(rail().queryByText("0")).not.toBeInTheDocument();
      const retry = rail().getByRole("button", { name: "다시 시도" });
      await user.click(retry);
      expect(refetchTrips).toHaveBeenCalledTimes(1);

      // 받는 동안에는 버튼이 남아 초점을 지키고, 또 눌러도 요청하지 않는다.
      setTrips([], { status: "error", isFetching: true });
      rerender(<MyPageClient />);
      expect(retry).toHaveFocus();
      await user.click(retry);
      expect(refetchTrips).toHaveBeenCalledTimes(1);

      setTrips([trip("a", "2027-01-16")]);
      rerender(<MyPageClient />);
      expect(
        screen.getByRole("heading", { name: "저장한 일정" }),
      ).toHaveFocus();
    });
  });

  describe("모아 둔 것", () => {
    it("찜한 곳은 최근 찜한 3곳의 사진과 개수를 보여 준다", () => {
      setFavorites([1, 2, 3, 4, 5].map(place));

      render(<MyPageClient />);

      const link = kept().getByRole("link", { name: "찜한 곳 5" });
      expect(link).toHaveAttribute("href", "/favorites");
      const photos = [...link.querySelectorAll("img")].map((img) =>
        decodeURIComponent(img.src),
      );
      expect(photos).toHaveLength(3);
      for (const [index, n] of [5, 4, 3].entries()) {
        expect(photos[index]).toContain(`https://example.com/${n}.jpg`);
      }
    });

    it("찜을 불러오지 못했거나 받는 중이면 0이라고 쓰지 않는다", () => {
      setFavorites([], { isError: true });
      const { rerender } = render(<MyPageClient />);
      expect(
        kept().getByRole("link", { name: "찜한 곳 불러오지 못했어요" }),
      ).toHaveAttribute("href", "/favorites");

      setFavorites([], { isLoading: true });
      rerender(<MyPageClient />);
      expect(kept().getByRole("link", { name: "찜한 곳" })).toBeInTheDocument();

      setFavorites([]);
      rerender(<MyPageClient />);
      expect(
        kept().getByRole("link", { name: "찜한 곳 0" }),
      ).toBeInTheDocument();
    });

    it("최근 본 곳은 저장소를 읽은 뒤에만 센다", () => {
      // 읽기 전 상태를 붙잡아 둔다.
      const { hydrate } = useRecentViewsStore.getState();
      useRecentViewsStore.setState({ hydrated: false, hydrate: () => {} });

      render(<MyPageClient />);
      expect(
        kept().getByRole("link", { name: "최근 본 곳" }),
      ).toBeInTheDocument();

      act(() =>
        useRecentViewsStore.setState({
          items: [{ content: place(1), viewedAt: 1 }],
          hydrated: true,
          hydrate,
        }),
      );
      expect(
        kept().getByRole("link", { name: "최근 본 곳 1" }),
      ).toHaveAttribute("href", "/collection#recent");
      expect(kept().getByRole("link", { name: "모아보기" })).toHaveAttribute(
        "href",
        "/collection",
      );
    });
  });

  it("도움말 묶음은 푸터가 없는 휴대폰에서만 보인다", () => {
    render(<MyPageClient />);

    const help = screen.getByRole("navigation", { name: "도움말과 약관" });
    expect(help).toHaveClass("md:hidden");
    expect(
      within(help)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["자주 묻는 질문", "/faq"],
      ["서비스 문의", `mailto:${CONTACT_EMAIL}`],
      ["이용약관", "/terms"],
      ["개인정보처리방침", "/privacy"],
      ["계정 삭제 안내", "/account-deletion"],
    ]);
  });

  it.each([
    [390, ["계정", "다가오는 여행", "저장한 일정", "모아 둔 것"]],
    [1023, ["계정", "다가오는 여행", "저장한 일정", "모아 둔 것"]],
    [1024, ["다가오는 여행", "저장한 일정", "계정", "모아 둔 것"]],
  ])("%ipx에서는 보이는 차례대로 놓고 버튼은 하나씩이다", (width, order) => {
    mockViewport(width);
    setTrips([trip("a", "2027-01-16")]);

    render(<MyPageClient />);

    const blocks = order.map((name) =>
      screen.getByRole(name === "모아 둔 것" ? "navigation" : "region", {
        name,
      }),
    );
    for (const [index, block] of blocks.slice(1).entries()) {
      expect(
        blocks[index].compareDocumentPosition(block) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    for (const name of ["로그아웃", "회원 탈퇴"]) {
      expect(screen.getAllByRole("button", { name })).toHaveLength(1);
    }
  });

  it("로그아웃이 끝난 뒤 처음 화면으로 옮기고 두 번 누르지 못한다", async () => {
    const user = userEvent.setup();
    let finish = () => {};
    logout.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    render(<MyPageClient />);

    const button = screen.getByRole("button", { name: "로그아웃" });
    await user.click(button);
    await user.click(button);
    expect(logout).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();

    finish();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
  });

  it("회원 탈퇴를 누르면 확인 창이 열린다", async () => {
    const user = userEvent.setup();
    render(<MyPageClient />);

    await user.click(screen.getByRole("button", { name: "회원 탈퇴" }));

    expect(
      screen.getByRole("alertdialog", { name: "정말 탈퇴하시겠어요?" }),
    ).toBeInTheDocument();
  });
});
