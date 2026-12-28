import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { auth } = vi.hoisted(() => ({
  auth: { isUnverified: false, refresh: vi.fn() },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...auth }) }));

import { SessionNotice } from "./SessionNotice";

describe("SessionNotice", () => {
  it("확인하지 못한 동안에만 알리고, 누르면 다시 확인한다", async () => {
    auth.isUnverified = false;
    const { rerender } = render(<SessionNotice />);
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();

    auth.isUnverified = true;
    rerender(<SessionNotice />);
    expect(status).toHaveTextContent(
      "로그인 상태를 확인하지 못했어요. 다시 확인하고 있어요",
    );
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(auth.refresh).toHaveBeenCalledTimes(1);

    auth.isUnverified = false;
    rerender(<SessionNotice />);
    expect(status).toBeEmptyDOMElement();
  });
});
