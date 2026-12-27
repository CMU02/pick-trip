import { useQuery } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Providers } from "./providers";

vi.mock("@/hooks/useAuth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));

function Contents() {
  const { data } = useQuery({
    queryKey: ["contents", "시험"],
    queryFn: async () => "불러온 목록",
  });
  return data;
}

describe("Providers", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["저장소에 닿지 못해도", () => vi.spyOn(window, "localStorage", "get")],
    ["저장소를 읽지 못해도", () => vi.spyOn(Storage.prototype, "getItem")],
  ])("%s 목록을 불러온다", async (_, block) => {
    block().mockImplementation(() => {
      throw new DOMException("막힘", "SecurityError");
    });

    render(
      <Providers>
        <Contents />
      </Providers>,
    );
    expect(await screen.findByText("불러온 목록")).toBeInTheDocument();
  });
});
