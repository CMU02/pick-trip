import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Content } from "@/types/content";
import type { Region } from "@/types/region";

const getContents = vi.fn();
vi.mock("@/services/contentService", () => ({
  getContents: (params: unknown) => getContents(params),
}));

import { useRegionPlaces } from "./useRegionPlaces";

const page = (from: number, count: number, region: Region = "HADONG") =>
  Array.from(
    { length: count },
    (_, i): Content => ({
      id: `${region}-${from + i}`,
      name: `장소 ${from + i}`,
      region,
      imageUrl: null,
      address: "",
    }),
  );

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(({ region }) => useRegionPlaces(region), {
    wrapper,
    initialProps: { region: "HADONG" as Region },
  });
}

describe("useRegionPlaces", () => {
  beforeEach(() => {
    getContents.mockReset();
  });

  it("40개씩 끝까지 받고, 다 받기 전에는 끝났다고 하지 않는다", async () => {
    let finish: (value: unknown) => void = () => {};
    getContents
      .mockResolvedValueOnce({ contents: page(0, 40), total: 90 })
      .mockResolvedValueOnce({ contents: page(40, 40), total: 90 })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const { result } = setup();
    expect(result.current).toMatchObject({ places: [], isComplete: false });

    await waitFor(() => expect(getContents).toHaveBeenCalledTimes(3));
    expect(result.current.places).toHaveLength(80);
    expect(result.current.isComplete).toBe(false);

    await act(async () => finish({ contents: page(80, 10), total: 90 }));
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.places).toHaveLength(90);
    expect(getContents.mock.calls.map(([params]) => params)).toEqual(
      [0, 1, 2].map((n) =>
        expect.objectContaining({ regions: ["HADONG"], page: n, size: 40 }),
      ),
    );
  });

  it("두 장에 걸쳐 온 같은 장소는 한 번만 준다", async () => {
    getContents
      .mockResolvedValueOnce({ contents: page(0, 40), total: 45 })
      .mockResolvedValueOnce({ contents: page(39, 6), total: 45 });
    const { result } = setup();

    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.places).toHaveLength(45);
  });

  it("첫 장부터 실패하면 알리고, 다시 시도하면 받는다", async () => {
    getContents.mockRejectedValueOnce(new Error("x"));
    const { result } = setup();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current).toMatchObject({ places: [], isComplete: false });

    getContents.mockResolvedValueOnce({ contents: page(0, 3), total: 3 });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.isError).toBe(false);
  });

  it("중간에 실패하면 받은 것은 두고 멈추며, 다시 시도하면 이어서 받는다", async () => {
    getContents
      .mockResolvedValueOnce({ contents: page(0, 40), total: 50 })
      .mockRejectedValueOnce(new Error("x"));
    const { result } = setup();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.places).toHaveLength(40);
    expect(result.current.isComplete).toBe(false);
    expect(getContents).toHaveBeenCalledTimes(2);

    getContents.mockResolvedValueOnce({ contents: page(40, 10), total: 50 });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(getContents).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1 }),
    );
  });

  it("지역을 바꾸면 그 지역의 장소만 준다", async () => {
    getContents.mockImplementation(({ regions }: { regions: Region[] }) =>
      Promise.resolve({ contents: page(0, 2, regions[0]), total: 2 }),
    );
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.isComplete).toBe(true));

    rerender({ region: "YEONGJU" });
    expect(result.current.places).toEqual([]);
    await waitFor(() => expect(result.current.isComplete).toBe(true));
    expect(result.current.places.map((c) => c.region)).toEqual([
      "YEONGJU",
      "YEONGJU",
    ]);
  });
});
