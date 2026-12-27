import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";

const getContentSummaries = vi.fn();
vi.mock("@/services/contentService", () => ({
  getContentSummaries: (ids: string[]) => getContentSummaries(ids),
}));

import { useStayDefaults } from "./useStayDefaults";

const item = (id: string, over: Partial<Content> = {}): BasketItem => ({
  content: {
    id,
    name: `장소 ${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
    ...over,
  },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
});

function setup(items: BasketItem[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook((props) => useStayDefaults(props.items), {
    wrapper,
    initialProps: { items },
  });
}

describe("useStayDefaults", () => {
  beforeEach(() => {
    getContentSummaries.mockImplementation(async (ids: string[]) =>
      ids.map((id) => ({
        ...item(id).content,
        defaultStayMinutes: 120,
        latitude: 35.1,
        longitude: 127.7,
      })),
    );
  });

  it("기본값을 모르는 곳만 한 번에 묻는다", async () => {
    const { result } = setup([
      item("1", { defaultStayMinutes: 90 }),
      item("2"),
      item("3", { defaultStayMinutes: null }),
      item("4"),
    ]);
    expect(result.current.defaults.get("1")).toBe(90);
    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.defaults.get("4")).toBe(120));
    expect(getContentSummaries).toHaveBeenCalledExactlyOnceWith(["2", "4"]);
    expect(result.current.defaults.get("3")).toBeNull();
    expect(result.current.coords.get("2")).toEqual({ lat: 35.1, lng: 127.7 });
    expect(result.current.isLoading).toBe(false);
  });

  it("모두 알고 있으면 묻지 않는다", () => {
    const { result } = setup([item("1", { defaultStayMinutes: 90 })]);

    expect(getContentSummaries).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("묻지 못하면 비워 두고, 다시 물을 수 있다", async () => {
    getContentSummaries.mockRejectedValueOnce(new Error("실패"));
    const { result } = setup([item("1")]);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.defaults.has("1")).toBe(false);
    expect(result.current.failedIds).toEqual(new Set(["1"]));

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.defaults.get("1")).toBe(120));
    expect(result.current.failedIds.size).toBe(0);
  });

  it("뒤에 담은 곳을 묻지 못해도 앞서 받은 값은 남는다", async () => {
    const { result, rerender } = setup([item("1")]);
    await waitFor(() => expect(result.current.defaults.get("1")).toBe(120));

    getContentSummaries.mockRejectedValueOnce(new Error("실패"));
    rerender({ items: [item("1"), item("2")] });
    await waitFor(() => expect(result.current.failedIds.has("2")).toBe(true));

    expect(result.current.defaults.get("1")).toBe(120);
    expect(result.current.coords.has("1")).toBe(true);
  });

  it("묻는 사이 뺀 곳은 기다리지도, 다시 묻지도 않는다", async () => {
    getContentSummaries.mockReturnValueOnce(new Promise(() => {}));
    const { result, rerender } = setup([item("1")]);
    expect(result.current.isLoading).toBe(true);
    rerender({ items: [item("2", { defaultStayMinutes: 90 })] });
    expect(result.current.isLoading).toBe(false);

    getContentSummaries.mockRejectedValueOnce(new Error("실패"));
    rerender({ items: [item("3")] });
    await waitFor(() => expect(result.current.failedIds.has("3")).toBe(true));
    rerender({ items: [item("2", { defaultStayMinutes: 90 })] });
    act(() => result.current.retry());
    expect(getContentSummaries).toHaveBeenCalledTimes(2);
  });

  it("서버에 없는 곳은 기본값이 없는 것으로 안다", async () => {
    getContentSummaries.mockResolvedValue([]);
    const { result } = setup([item("1")]);

    await waitFor(() => expect(result.current.defaults.get("1")).toBeNull());
  });

  it("찜에서 담아 분류가 없는 곳은 분류도 채운다", async () => {
    getContentSummaries.mockResolvedValue([
      { ...item("1").content, category: "FOOD", defaultStayMinutes: 60 },
    ]);
    const { result } = setup([item("1")]);

    await waitFor(() =>
      expect(result.current.categories.get("1")).toBe("FOOD"),
    );
  });

  it("한 곳을 더 담아 다시 묻는 동안에도 받은 값을 지킨다", async () => {
    const { result, rerender } = setup([item("1")]);
    await waitFor(() => expect(result.current.defaults.get("1")).toBe(120));

    getContentSummaries.mockReturnValue(new Promise(() => {}));
    rerender({ items: [item("1"), item("2")] });

    expect(result.current.defaults.get("1")).toBe(120);
    expect(result.current.isLoading).toBe(true);
  });
});
