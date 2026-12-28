import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNoticeStore } from "@/stores/noticeStore";
import type { Content } from "@/types/content";
import { useFavoriteHeart } from "./useFavoriteHeart";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/explore",
}));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

const mockUseFavorites = vi.fn();
vi.mock("@/hooks/useFavorites", () => ({
  useFavorites: () => mockUseFavorites(),
}));

const stub: Content = {
  id: "1",
  name: "쌍계사",
  region: "HADONG",
  category: "CULTURE",
  imageUrl: null,
  address: "경남 하동군",
  summary: "천년 고찰",
  indoor: false,
};

describe("useFavoriteHeart", () => {
  const add = vi.fn();
  const remove = vi.fn();
  const isFavoritePending = vi.fn(() => false);

  beforeEach(() => {
    mockPush.mockClear();
    add.mockClear();
    remove.mockClear();
    isFavoritePending.mockClear();
    isFavoritePending.mockReturnValue(false);
    mockUseAuth.mockReturnValue({ status: "authenticated" });
    mockUseFavorites.mockReturnValue({
      items: [],
      add,
      remove,
      isFavoritePending,
    });
  });

  it("찜하지 않은 상태면 active는 false다", () => {
    const { result } = renderHook(() => useFavoriteHeart(stub));
    expect(result.current.active).toBe(false);
  });

  it("찜한 상태면 active는 true다", () => {
    mockUseFavorites.mockReturnValue({
      items: [stub],
      add,
      remove,
      isFavoritePending,
    });

    const { result } = renderHook(() => useFavoriteHeart(stub));
    expect(result.current.active).toBe(true);
  });

  it("찜하지 않은 상태에서 toggle하면 add를 호출한다", () => {
    const { result } = renderHook(() => useFavoriteHeart(stub));
    result.current.toggle();
    expect(add).toHaveBeenCalledWith(stub);
    expect(remove).not.toHaveBeenCalled();
  });

  it("찜한 상태에서 toggle하면 remove를 호출한다", () => {
    mockUseFavorites.mockReturnValue({
      items: [stub],
      add,
      remove,
      isFavoritePending,
    });

    const { result } = renderHook(() => useFavoriteHeart(stub));
    result.current.toggle();
    expect(remove).toHaveBeenCalledWith(stub.id);
    expect(add).not.toHaveBeenCalled();
  });

  it("비로그인 상태에서 toggle하면 로그인으로 유도하고 add/remove를 호출하지 않는다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });

    const { result } = renderHook(() => useFavoriteHeart(stub));
    result.current.toggle();

    expect(mockPush).toHaveBeenCalledWith("/login?next=%2Fexplore");
    expect(add).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("세션을 확인하는 동안에는 로그인으로 보내지 않고 알린다", () => {
    mockUseAuth.mockReturnValue({ status: "loading" });

    const { result } = renderHook(() => useFavoriteHeart(stub));
    result.current.toggle();

    expect(mockPush).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(useNoticeStore.getState().notice?.text).toMatch(
      /로그인 상태를 확인하고 있어요/,
    );
  });

  it("로그인하고 보던 조건으로 돌아오도록 쿼리까지 next에 담는다", () => {
    mockUseAuth.mockReturnValue({ status: "unauthenticated" });
    window.history.replaceState(null, "", "/explore?region=YEONGJU&q=부석사");

    const { result } = renderHook(() => useFavoriteHeart(stub));
    result.current.toggle();

    const next = new URLSearchParams(mockPush.mock.calls[0][0].split("?")[1]);
    expect(decodeURI(next.get("next") ?? "")).toBe(
      "/explore?region=YEONGJU&q=부석사",
    );
    window.history.replaceState(null, "", "/");
  });

  it("isFavoritePending이 false면 pending은 false이고, 콘텐츠 id로 조회한다", () => {
    const { result } = renderHook(() => useFavoriteHeart(stub));
    expect(result.current.pending).toBe(false);
    expect(isFavoritePending).toHaveBeenCalledWith(stub.id);
  });

  it("isFavoritePending이 true면 pending은 true다", () => {
    isFavoritePending.mockReturnValue(true);

    const { result } = renderHook(() => useFavoriteHeart(stub));
    expect(result.current.pending).toBe(true);
  });

  it("pending이면 toggle을 호출해도 add/remove를 호출하지 않는다", () => {
    isFavoritePending.mockReturnValue(true);

    const { result } = renderHook(() => useFavoriteHeart(stub));
    result.current.toggle();

    expect(add).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});
