import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ItinerarySuggestion } from "@/types/itinerary";
import { CongestionSuggestions } from "./CongestionSuggestions";

function makeSuggestion(
  overrides: Partial<ItinerarySuggestion> = {},
): ItinerarySuggestion {
  return {
    type: "CONGESTION_REORDER",
    message: "'화개장터'는 지금 시간대가 붐벼요. '쌍계사'를 먼저 가보세요.",
    dayIndex: 1,
    contentId: "content-2",
    swapWithContentId: "content-1",
    ...overrides,
  };
}

describe("CongestionSuggestions", () => {
  it("제안이 없으면 아무것도 렌더하지 않는다", () => {
    const { container } = render(
      <CongestionSuggestions
        suggestions={[]}
        onAccept={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("제안 문구와 '순서 바꾸기' 버튼을 보여준다", () => {
    render(
      <CongestionSuggestions
        suggestions={[makeSuggestion()]}
        onAccept={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        "'화개장터'는 지금 시간대가 붐벼요. '쌍계사'를 먼저 가보세요.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "순서 바꾸기" }),
    ).toBeInTheDocument();
  });

  it("'순서 바꾸기' 클릭 시 onAccept에 해당 제안을 넘긴다", async () => {
    const onAccept = vi.fn();
    const suggestion = makeSuggestion();
    render(
      <CongestionSuggestions
        suggestions={[suggestion]}
        onAccept={onAccept}
        onReject={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "순서 바꾸기" }));

    expect(onAccept).toHaveBeenCalledWith(suggestion);
  });

  it("'괜찮아요'를 누르면 onReject에 해당 제안을 넘긴다", async () => {
    const onReject = vi.fn();
    const suggestion = makeSuggestion();
    render(
      <CongestionSuggestions
        suggestions={[suggestion]}
        onAccept={vi.fn()}
        onReject={onReject}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "괜찮아요" }));

    expect(onReject).toHaveBeenCalledWith(suggestion);
  });

  it("swapWithContentId가 없으면 '순서 바꾸기' 버튼 없이 문구만 보여준다", () => {
    render(
      <CongestionSuggestions
        suggestions={[makeSuggestion({ swapWithContentId: null })]}
        onAccept={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole("button", { name: "순서 바꾸기" }),
    ).not.toBeInTheDocument();
  });

  it("서버가 함께 적은 조사를 이름에 맞는 것으로 바꾼다", () => {
    render(
      <CongestionSuggestions
        suggestions={[
          makeSuggestion({
            message:
              "1일차 · 12시쯤 구성공원은(는) 너무 붐빕니다. 카페 봄(영주)을(를) 먼저 방문하도록 순서를 바꿀까요?",
          }),
        ]}
        onAccept={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        "1일차 · 12시쯤 구성공원은 너무 붐빕니다. 카페 봄(영주)를 먼저 방문하도록 순서를 바꿀까요?",
      ),
    ).toBeInTheDocument();
  });

  it.each([
    "12시쯤 은(는) 너무 붐빕니다. 을(를) 먼저 방문하도록 순서를 바꿀까요?",
    "1일차 · 12시쯤 은(는) 너무 붐빕니다. 부석사을(를) 먼저 방문하도록 순서를 바꿀까요?",
    "12시쯤 부석사은(는) 너무 붐빕니다. 을(를) 먼저 방문하도록 순서를 바꿀까요?",
    "12시쯤 null은(는) 너무 붐빕니다. null을(를) 먼저 방문하도록 순서를 바꿀까요?",
  ])("이름이 빠진 제안만 있으면 아무것도 렌더하지 않는다: %s", (message) => {
    const { container } = render(
      <CongestionSuggestions
        suggestions={[makeSuggestion({ message })]}
        onAccept={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("이름이 빠진 제안만 빼고 나머지는 보여준다", () => {
    render(
      <CongestionSuggestions
        suggestions={[
          makeSuggestion({ message: "12시쯤 은(는) 너무 붐빕니다." }),
          makeSuggestion({ dayIndex: 2 }),
        ]}
        onAccept={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});
