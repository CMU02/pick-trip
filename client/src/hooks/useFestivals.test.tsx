import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Content } from "@/types/content";
import type { Region } from "@/types/region";

const { getFestivals } = vi.hoisted(() => ({ getFestivals: vi.fn() }));
vi.mock("@/services/contentService", () => ({ getFestivals }));

import { useFestivals } from "./useFestivals";

const festival = (region: Region): Content => ({
  id: `f-${region}`,
  name: "축제",
  region,
  imageUrl: null,
  address: "",
});

function setup(region: Region | null) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook((props) => useFestivals(props.region), {
    wrapper,
    initialProps: { region },
  });
}

describe("useFestivals", () => {
  beforeEach(() => {
    getFestivals.mockImplementation(async (region: Region) => [
      festival(region),
    ]);
  });

  it("지역을 고르기 전에는 묻지 않고, 고르면 그 지역의 축제를 준다", async () => {
    const { result, rerender } = setup(null);
    expect(result.current).toEqual({ festivals: [], isLoading: false });
    expect(getFestivals).not.toHaveBeenCalled();

    rerender({ region: "HADONG" });
    expect(result.current).toEqual({ festivals: [], isLoading: true });
    await waitFor(() =>
      expect(result.current).toEqual({
        festivals: [festival("HADONG")],
        isLoading: false,
      }),
    );

    // 앞 지역의 축제가 남아 보이면 안 된다.
    rerender({ region: "YEONGJU" });
    expect(result.current.festivals).toEqual([]);
    rerender({ region: null });
    expect(result.current).toEqual({ festivals: [], isLoading: false });
  });

  it("실패는 빈 목록으로 본다", async () => {
    getFestivals.mockRejectedValue(new Error("network"));
    const { result } = setup("HADONG");

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.festivals).toEqual([]);
  });
});
