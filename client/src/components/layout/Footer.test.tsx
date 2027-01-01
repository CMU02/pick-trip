import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUsePathname = vi.fn(() => "/explore");
vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

import { grantAiConsent, hasAiConsent, revokeAiConsent } from "@/lib/aiConsent";

import { Footer } from "./Footer";

describe("Footer", () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue("/explore");
  });

  it.each([
    ["/", "max-w-[1264px]"],
    ["/explore", "max-w-[1104px]"],
  ])("%s에서는 두 영역의 폭을 헤더와 같은 %s로 맞춘다", (pathname, width) => {
    mockUsePathname.mockReturnValue(pathname);

    render(<Footer />);

    const footer = screen.getByRole("contentinfo");
    expect(footer.firstElementChild).toHaveClass(width);
    expect(footer.lastElementChild?.firstElementChild).toHaveClass(width);
  });

  it("화면이 아니라 자기가 놓인 열의 너비에 맞춰 접힌다", () => {
    render(<Footer />);

    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveClass("@container");
    expect(footer.innerHTML).not.toMatch(/\b(max-)?sm:/);
  });

  // 비회원은 내 정보에 들어갈 수 없다.
  it("동의한 기기에서는 AI 이용 동의를 거둘 수 있고, 버튼이 사라져도 초점이 푸터에 남는다", async () => {
    revokeAiConsent();
    render(<Footer />);
    const button = () => screen.queryByRole("button", { name: "AI 이용 동의" });
    expect(button()).not.toBeInTheDocument();

    act(() => grantAiConsent());
    await userEvent.click(button() as HTMLElement);
    await userEvent.click(screen.getByRole("button", { name: "거두기" }));

    expect(hasAiConsent()).toBe(false);
    expect(button()).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("navigation", { name: "약관 및 정책" }),
      ).toHaveFocus(),
    );
  });

  it("거둘지 묻는 창에서 뒤로 가면 화면을 떠나지 않고 창만 닫는다", async () => {
    const watchers: { onclose: (() => void) | null }[] = [];
    vi.stubGlobal(
      "CloseWatcher",
      class {
        onclose: (() => void) | null = null;
        destroy = vi.fn();
        constructor() {
          watchers.push(this);
        }
      },
    );
    grantAiConsent();
    render(<Footer />);
    await userEvent.click(screen.getByRole("button", { name: "AI 이용 동의" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    act(() => watchers.at(-1)?.onclose?.());

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(hasAiConsent()).toBe(true);
    revokeAiConsent();
    vi.unstubAllGlobals();
  });

  it("서비스 메뉴 링크를 올바른 href로 보여준다", () => {
    render(<Footer />);

    expect(screen.getByRole("link", { name: "홈" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("link", { name: "콘텐츠 탐색" })).toHaveAttribute(
      "href",
      "/explore",
    );
    expect(
      screen.getByRole("link", { name: "AI 일정 만들기" }),
    ).toHaveAttribute("href", "/basket");
    expect(screen.getByRole("link", { name: "저장한 일정" })).toHaveAttribute(
      "href",
      "/itineraries",
    );
    expect(screen.getByRole("link", { name: "찜한 콘텐츠" })).toHaveAttribute(
      "href",
      "/favorites",
    );
  });

  it("지역 링크가 그 지역의 소개 페이지로 이동한다", () => {
    render(<Footer />);

    expect(screen.getByRole("link", { name: "하동" })).toHaveAttribute(
      "href",
      "/regions/hadong",
    );
    expect(screen.getByRole("link", { name: "영주" })).toHaveAttribute(
      "href",
      "/regions/yeongju",
    );
    expect(screen.getByRole("link", { name: "예천" })).toHaveAttribute(
      "href",
      "/regions/yecheon",
    );
  });

  it("문의·지원 링크와 연락처 정보를 보여준다", () => {
    render(<Footer />);

    expect(
      screen.getByRole("link", { name: "자주 묻는 질문" }),
    ).toHaveAttribute("href", "/faq");

    const contact = screen.getByRole("link", { name: "서비스 문의" });
    expect(contact).toHaveAttribute("href", "mailto:support@pick-trip.app");
    expect(contact).toHaveAttribute("target", "_blank");
    expect(contact).toHaveAttribute("rel", "noopener noreferrer");

    expect(
      screen.getByRole("link", { name: "support@pick-trip.app" }),
    ).toHaveAttribute("href", "mailto:support@pick-trip.app");
    expect(screen.getByText(/평일 09:00 – 18:00 응답/)).toBeInTheDocument();
  });

  it("하단 바에는 법적 링크가 이용약관, 개인정보처리방침, 계정 삭제 안내 3개뿐이다", () => {
    render(<Footer />);

    const legalNav = screen.getByRole("navigation", { name: "약관 및 정책" });
    const links = within(legalNav).getAllByRole("link");

    expect(links).toHaveLength(3);
    expect(links[0]).toHaveTextContent("이용약관");
    expect(links[0]).toHaveAttribute("href", "/terms");
    expect(links[1]).toHaveTextContent("개인정보처리방침");
    expect(links[1]).toHaveAttribute("href", "/privacy");
    expect(links[2]).toHaveTextContent("계정 삭제 안내");
    expect(links[2]).toHaveAttribute("href", "/account-deletion");
  });

  it("저작권 문구를 보여준다", () => {
    render(<Footer />);

    expect(
      screen.getByText("© 2026 PickTrip. All rights reserved."),
    ).toBeInTheDocument();
  });
});
