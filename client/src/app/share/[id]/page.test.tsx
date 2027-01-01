import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { sendAiReport } from "@/services/reportService";
import { getSharedItinerary } from "@/services/shareService";
import { passDoubleTap } from "@/test/promptDialog";

import SharePage from "./page";

vi.mock("@/services/shareService", () => ({ getSharedItinerary: vi.fn() }));
vi.mock("@/services/contentService", () => ({
  getContentById: () => Promise.reject(new Error("상세 없음")),
  getContentSummaries: () => Promise.resolve([]),
}));
vi.mock("@/services/reportService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/reportService")>()),
  sendAiReport: vi.fn(() => Promise.resolve()),
}));

const NOTICE = "AI가 짠 일정이에요. 설명이 사실과 다를 수 있어요.";

async function open(reason: string) {
  vi.mocked(getSharedItinerary).mockResolvedValue({
    title: "하동 여행",
    region: "HADONG",
    travelDate: "2026-10-10",
    duration: 0,
    days: [
      {
        dayId: "day-1",
        dayIndex: 1,
        items: [
          {
            itemId: "item-1",
            contentId: "c-1",
            title: "최참판댁",
            order: 0,
            reason,
            pinned: false,
          },
        ],
      },
    ],
  });
  const page = await SharePage({ params: Promise.resolve({ id: "token-1" }) });
  render(
    <QueryClientProvider client={new QueryClient()}>
      {page}
    </QueryClientProvider>,
  );
}

describe("공유 페이지의 AI 안내", () => {
  it("로그인하지 않고 받은 사람도 AI가 쓴 설명을 신고할 수 있다", async () => {
    await open("걷기 좋아요");
    expect(screen.getByText(NOTICE)).toBeVisible();

    await userEvent.click(
      screen.getByRole("button", { name: "이 일정 설명 신고하기" }),
    );
    await passDoubleTap();
    await userEvent.click(screen.getByRole("radio", { name: "사실과 달라요" }));
    await userEvent.click(screen.getByRole("button", { name: "신고하기" }));

    expect(
      await screen.findByRole("button", { name: "신고한 일정 설명" }),
    ).toBeVisible();
    expect(sendAiReport).toHaveBeenCalledExactlyOnceWith({
      target: "ITINERARY",
      reason: "INACCURATE",
      content: "최참판댁: 걷기 좋아요",
      question: null,
      detail: "",
    });
  });

  it("AI가 쓴 글이 없으면 두지 않는다", async () => {
    await open("");
    expect(screen.getByText("최참판댁")).toBeVisible();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "이 일정 설명 신고하기" }),
    ).not.toBeInTheDocument();
  });
});
