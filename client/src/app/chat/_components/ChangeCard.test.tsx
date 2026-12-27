import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";

import { ChangeCard } from "./ChangeCard";

describe("ChangeCard", () => {
  it("담이가 말한 까닭을 바뀐 줄에 함께 적는다", () => {
    const snapshot = { trip: EMPTY_TRIP, basket: [] };
    render(
      <ChangeCard
        change={{
          rows: [
            {
              label: "이동수단",
              before: "정하지 않음",
              after: "자동차",
              reason: "버스가 드물어요",
            },
          ],
          before: snapshot,
          after: snapshot,
          undo: "expired",
        }}
        isLatest
        isDisabled={false}
        onUndo={vi.fn()}
      />,
    );
    expect(screen.getByText("버스가 드물어요")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "되돌리기" }),
    ).not.toBeInTheDocument();
  });
});
