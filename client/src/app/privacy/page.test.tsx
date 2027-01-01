import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PrivacyPage, { dynamic } from "./page";

const REVISION_AT = Date.parse("2027-01-09T00:00:00+09:00");

describe("PrivacyPage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("시행 전에는 안내, 바뀌는 내용, 지금 방침 순서로 보여 준다", () => {
    vi.setSystemTime(REVISION_AT - 1);
    render(<PrivacyPage />);

    const headings = screen
      .getAllByRole("heading")
      .map((heading) => heading.textContent);
    expect(headings.slice(1, 8)).toEqual([
      "변경 안내",
      "1월 9일부터 바뀌는 내용",
      "1. 수집하는 개인정보 항목",
      "2. 개인정보의 수집 및 이용 목적",
      "3. 개인정보의 보유 및 이용 기간",
      "5. 개인정보 처리의 위탁과 국외 이전",
      "1. 수집하는 개인정보 항목",
    ]);
    expect(
      screen.getByText(/^2027년 1월 9일부터 개인정보처리방침이 바뀝니다\./),
    ).toBeVisible();
    expect(screen.getByText("시행일: 2026년 8월 17일")).toBeVisible();
  });

  it("시행 시각이 되면 같은 코드가 새 방침을 그린다", () => {
    vi.setSystemTime(REVISION_AT);
    render(<PrivacyPage />);

    expect(screen.getByText("시행일: 2027년 1월 9일")).toBeVisible();
    expect(
      screen.getByRole("heading", {
        name: "5. 개인정보 처리의 위탁과 국외 이전",
      }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "1월 9일부터 바뀌는 내용" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/^2027년 1월 9일부터 개인정보처리방침이 바뀝니다\./),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/^2027년 1월 4일부터/)).toBeVisible();
  });

  it("예전 화면이 캐시에 남지 않게 요청마다 그린다", () => {
    expect(dynamic).toBe("force-dynamic");
  });
});
