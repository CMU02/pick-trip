import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Roboto: () => ({ className: "font-google-button" }),
}));

import { LOGIN_PENDING_KEY, markLoginPending } from "@/lib/memberHint";

import LoginPage from "./page";

const renderPage = async (params: { next?: string; error?: string } = {}) =>
  render(await LoginPage({ searchParams: Promise.resolve(params) }));

const expectLoginLinks = (next: string) => {
  const query = `?next=${encodeURIComponent(next)}`;
  expect(screen.getByRole("link", { name: /카카오 로그인/ })).toHaveAttribute(
    "href",
    `/auth/kakao/start${query}`,
  );
  expect(screen.getByRole("link", { name: /Google로 로그인/ })).toHaveAttribute(
    "href",
    `/auth/google/start${query}`,
  );
};

describe("LoginPage", () => {
  it("안전한 next 경로는 카카오·Google 로그인 링크에 그대로 싣는다", async () => {
    await renderPage({ next: "/itinerary?id=1&tab=map" });

    expectLoginLinks("/itinerary?id=1&tab=map");
  });

  it.each(["https://evil.example.com", "//evil.example.com"])(
    "외부 주소(%s)는 홈으로 바꾼다",
    async (next) => {
      await renderPage({ next });

      expectLoginLinks("/dashboard");
    },
  );

  it("next가 없으면 홈으로 보낸다", async () => {
    await renderPage();

    expectLoginLinks("/dashboard");
  });

  it("error가 있으면 로그인 실패 안내를 보여준다", async () => {
    await renderPage({ error: "oauth_failed" });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "로그인에 실패했습니다. 다시 시도해주세요.",
    );
  });

  it("error가 없으면 오류 안내를 보여주지 않는다", async () => {
    await renderPage();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("로그인 없이 둘러볼 수 있다는 안내와 탐색 링크를 보여준다", async () => {
    await renderPage();

    expect(
      screen.getByText(/둘러보고 담는 것은 로그인 없이도 돼요/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "그냥 둘러보기" })).toHaveAttribute(
      "href",
      "/explore",
    );
  });

  it.each([/카카오 로그인/, /Google로 로그인/])(
    "%s 버튼을 누르면 로그인하러 떠난 표시를 남긴다",
    async (name) => {
      sessionStorage.clear();
      await renderPage();
      const link = screen.getByRole("link", { name });
      link.addEventListener("click", (event) => event.preventDefault());

      fireEvent.click(link);

      expect(sessionStorage.getItem(LOGIN_PENDING_KEY)).toBe("1");
    },
  );

  it("취소·실패나 뒤로 가기로 돌아오면 떠난 표시를 지운다", async () => {
    markLoginPending();
    await renderPage();
    expect(sessionStorage.getItem(LOGIN_PENDING_KEY)).toBeNull();

    markLoginPending();
    window.dispatchEvent(new Event("pageshow"));
    expect(sessionStorage.getItem(LOGIN_PENDING_KEY)).toBeNull();
  });
});
