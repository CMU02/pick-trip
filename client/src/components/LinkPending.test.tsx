import { fireEvent, render, screen } from "@testing-library/react";
import { useLinkStatus } from "next/link";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ContentImage } from "./ContentImage";
import { LinkPendingSpinner } from "./LinkPending";

vi.mock("next/link", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/link")>()),
  useLinkStatus: vi.fn(),
}));

const mockLinkStatus = vi.mocked(useLinkStatus);

describe("링크 이동 중 표시", () => {
  beforeEach(() => {
    mockLinkStatus.mockReturnValue({ pending: false });
  });

  it("평소에는 보이지 않는다", () => {
    render(<ContentImage src="/a.jpg" alt="사진" size="lg" />);

    expect(screen.queryByTestId("link-pending")).not.toBeInTheDocument();
  });

  it.each([
    ["사진이 있는 카드", "/a.jpg"],
    ["사진이 없는 카드", null],
  ])("%s의 링크를 누르면 나타난다", (_, src) => {
    mockLinkStatus.mockReturnValue({ pending: true });

    render(<ContentImage src={src} alt="사진" size="lg" />);

    expect(screen.getByTestId("link-pending")).toBeInTheDocument();
  });

  it("글자 링크에서도 누른 동안만 나타난다", () => {
    const { rerender } = render(<LinkPendingSpinner />);
    expect(screen.queryByTestId("link-pending")).not.toBeInTheDocument();

    mockLinkStatus.mockReturnValue({ pending: true });
    rerender(<LinkPendingSpinner key="pending" />);
    expect(screen.getByTestId("link-pending")).toBeInTheDocument();
  });
});

describe("ContentImage", () => {
  it("사진을 못 불러온 뒤 다른 사진으로 바뀌면 다시 보여준다", () => {
    const { rerender } = render(
      <ContentImage src="/a.jpg" alt="a" size="lg" />,
    );
    fireEvent.error(screen.getByAltText("a"));
    expect(screen.queryByAltText("a")).not.toBeInTheDocument();

    rerender(<ContentImage src="/b.jpg" alt="b" size="lg" />);

    expect(screen.getByAltText("b")).toBeInTheDocument();
  });
});
