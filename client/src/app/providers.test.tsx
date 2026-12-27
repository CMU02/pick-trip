import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Providers } from "./providers";

vi.mock("@/hooks/useAuth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));

describe("Providers", () => {
  afterEach(() => vi.restoreAllMocks());

  it("저장소를 막은 브라우저에서도 화면을 그린다", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("막힘", "SecurityError");
    });

    render(<Providers>화면</Providers>);
    expect(screen.getByText("화면")).toBeInTheDocument();
  });
});
