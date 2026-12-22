import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import { ApiError } from "@/lib/errors";
import { FAVORITES_QUERY_KEY } from "@/lib/queryKeys";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import type { UserMeResponse } from "@/types/auth";
import { AuthProvider, useAuth } from "./useAuth";

// apiClient를 mock해 /auth/session·/auth/logout 응답을 직접 제어한다.
vi.mock("@/services/apiClient", () => ({
  apiClient: { post: vi.fn() },
}));

import { apiClient } from "@/services/apiClient";

// axios 반환 타입(AxiosResponse) 제약을 피하려고 느슨한 Mock으로 캐스팅한다.
const mockPost = apiClient.post as unknown as Mock;

const mockUser: UserMeResponse = {
  uid: "uid-1",
  email: "user@example.com",
  nickname: "김여행",
  profileImageUrl: "https://example.com/profile.png",
  provider: "KAKAO",
  createdAt: "2026-01-01T00:00:00Z",
};

// 각 테스트는 독립된 QueryClient를 쓰고, useAuth가 요구하는 두 Provider를 함께 감싼다.
// 일부 테스트는 QueryClient를 직접 조작/검사해야 해서 client를 주입할 수 있게 한다.
function createWrapper(
  client: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

// apiClient.post는 { data } 형태를 반환하므로 세션 응답을 그 모양으로 감싼다.
function sessionData(body: {
  accessToken: string | null;
  user: UserMeResponse | null;
}) {
  return { data: body };
}

describe("useAuth", () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("담은 바구니", () => {
    const basketItem = {
      content: {
        id: "c1",
        name: "쌍계사",
        region: "HADONG" as const,
        imageUrl: null,
        address: "경남 하동군",
      },
      addedAt: 1,
      priority: "MUST" as const,
      desiredStayMinutes: 90,
    };

    beforeEach(() => {
      useBasketStore.getState().save([basketItem]);
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      );
    });

    afterEach(() => {
      useBasketStore.getState().release();
    });

    async function renderLoggedIn() {
      const rendered = renderHook(() => useAuth(), {
        wrapper: createWrapper(),
      });
      await waitFor(() =>
        expect(rendered.result.current.status).toBe("authenticated"),
      );
      return rendered;
    }

    function expectBasketKept() {
      expect(useBasketStore.getState().items).toEqual([basketItem]);
      expect(
        JSON.parse(localStorage.getItem("pick-trip-basket") ?? "[]"),
      ).toEqual([basketItem]);
    }

    function expectBasketEmptied() {
      expect(useBasketStore.getState().items).toEqual([]);
      expect(localStorage.getItem("pick-trip-basket")).toBeNull();
    }

    it("로그인이 확인돼도 비회원이 담은 장소·우선순위·머무는 시간이 유지된다", async () => {
      await renderLoggedIn();

      expectBasketKept();
    });

    it("같은 회원이 세션이 끝난 뒤 다시 로그인하면 바구니가 유지된다", async () => {
      localStorage.setItem("pick-trip-basket-owner", mockUser.uid);

      await renderLoggedIn();

      expectBasketKept();
    });

    it("로그아웃 없이 다른 회원으로 로그인하면 앞사람의 바구니가 비워진다", async () => {
      localStorage.setItem("pick-trip-basket-owner", "uid-other");

      await renderLoggedIn();

      expectBasketEmptied();
      expect(localStorage.getItem("pick-trip-basket-owner")).toBeNull();
    });

    it("앞사람이 바구니를 비우고 떠났으면 비회원으로 새로 담은 것은 다른 회원이 로그인해도 이어진다", async () => {
      // 앞사람: 로그인해 담고, 일정을 만들어 바구니가 비워진 뒤 세션이 끝났다.
      useBasketStore.getState().claim("uid-other");
      useBasketStore.getState().save([basketItem]);
      expect(localStorage.getItem("pick-trip-basket-owner")).toBe("uid-other");
      useBasketStore.getState().clear();
      expect(localStorage.getItem("pick-trip-basket-owner")).toBeNull();
      // 다음 사람: 새 페이지에서 비회원으로 담는다.
      useBasketStore.getState().release();
      useBasketStore.getState().save([basketItem]);

      await renderLoggedIn();

      expectBasketKept();
      expect(localStorage.getItem("pick-trip-basket-owner")).toBe(mockUser.uid);
    });

    it("로그아웃한 뒤 비회원으로 담은 것은 다른 회원이 로그인해도 이어진다", async () => {
      localStorage.setItem("pick-trip-basket-owner", "uid-other");
      useBasketStore.getState().release();
      useBasketStore.getState().save([basketItem]);

      await renderLoggedIn();

      expectBasketKept();
    });

    it("로그아웃하면 바구니가 비워진다", async () => {
      const { result } = await renderLoggedIn();
      mockPost.mockResolvedValueOnce({ data: { ok: true } });

      await act(async () => {
        await result.current.logout();
      });

      expectBasketEmptied();
    });

    it("서버 로그아웃이 실패해도 바구니가 비워진다", async () => {
      const { result } = await renderLoggedIn();
      mockPost.mockRejectedValueOnce(new Error("network"));

      await act(async () => {
        await result.current.logout();
      });

      expectBasketEmptied();
    });

    it("탈퇴에 성공하면 바구니가 비워진다", async () => {
      const { result } = await renderLoggedIn();
      mockPost.mockResolvedValueOnce({ data: { ok: true } });

      await act(async () => {
        await result.current.withdraw();
      });

      expectBasketEmptied();
    });

    it("탈퇴가 거절되면 바구니가 유지된다", async () => {
      const { result } = await renderLoggedIn();
      mockPost.mockResolvedValueOnce({ data: { ok: false } });

      await act(async () => {
        await result.current.withdraw();
      });

      expectBasketKept();
    });

    it("탈퇴 요청이 실패하면 바구니가 유지된다", async () => {
      const { result } = await renderLoggedIn();
      mockPost.mockRejectedValueOnce(new Error("network"));

      await act(async () => {
        await result.current.withdraw();
      });

      expectBasketKept();
    });

    it("세션이 만료된 채로 확인돼도 바구니가 유지된다", async () => {
      mockPost.mockReset();
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: null, user: null }),
      );
      const { result } = renderHook(() => useAuth(), {
        wrapper: createWrapper(),
      });
      await waitFor(() =>
        expect(result.current.status).toBe("unauthenticated"),
      );

      expectBasketKept();
    });
  });

  describe("담이 대화", () => {
    const messages = () => useDamiStore.getState().messages;

    beforeEach(() => {
      useDamiStore.getState().release();
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      );
    });

    afterEach(() => {
      useDamiStore.getState().release();
    });

    async function renderWithChat(owner: string | null) {
      if (owner) useDamiStore.getState().claim(owner);
      useDamiStore.getState().say({ mood: "happy", text: "안녕", actions: [] });
      const { result } = renderHook(() => useAuth(), {
        wrapper: createWrapper(),
      });
      await waitFor(() => expect(result.current.status).toBe("authenticated"));
      return result;
    }

    it("비회원 대화는 로그인하면 이어지고, 로그아웃하면 비워진다", async () => {
      const result = await renderWithChat(null);
      expect(messages()).toHaveLength(1);
      mockPost.mockResolvedValueOnce({ data: { ok: true } });

      await act(async () => {
        await result.current.logout();
      });

      expect(messages()).toEqual([]);
    });

    it("다른 회원으로 로그인하면 앞사람의 대화가 비워진다", async () => {
      await renderWithChat("uid-other");

      expect(messages()).toEqual([]);
    });

    it("탈퇴에 성공하면 대화가 비워진다", async () => {
      const result = await renderWithChat(null);
      mockPost.mockResolvedValueOnce({ data: { ok: true } });

      await act(async () => {
        await result.current.withdraw();
      });

      expect(messages()).toEqual([]);
    });
  });

  it("useAuth를 AuthProvider 밖에서 쓰면 에러를 던진다", () => {
    expect(() => renderHook(() => useAuth())).toThrow(
      "useAuth는 AuthProvider 내부에서만 사용할 수 있습니다",
    );
  });

  it("/auth/session이 토큰/유저를 반환하면 authenticated 상태가 된다", async () => {
    mockPost.mockResolvedValueOnce(
      sessionData({ accessToken: "access-1", user: mockUser }),
    );

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });

    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("authenticated"));
    expect(result.current.accessToken).toBe("access-1");
    expect(result.current.user).toEqual(mockUser);
    expect(mockPost).toHaveBeenCalledWith("/auth/session");
  });

  it("/auth/session이 빈 세션을 반환하면 unauthenticated 상태가 된다", async () => {
    mockPost.mockResolvedValueOnce(
      sessionData({ accessToken: null, user: null }),
    );

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.status).toBe("unauthenticated"));
    expect(result.current.accessToken).toBeNull();
    expect(result.current.user).toBeNull();
  });

  it("refresh는 세션을 다시 조회해 새 accessToken을 반환한다", async () => {
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-2", user: mockUser }),
      );

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    let fresh: string | null = null;
    await act(async () => {
      fresh = await result.current.refresh();
    });

    expect(fresh).toBe("access-2");
    await waitFor(() => expect(result.current.accessToken).toBe("access-2"));
  });

  it("runAuthed는 성공 시 현재 accessToken을 fn에 전달한다", async () => {
    mockPost.mockResolvedValueOnce(
      sessionData({ accessToken: "access-1", user: mockUser }),
    );

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    const fn = vi.fn(async (token?: string) => `ok:${token}`);
    let output = "";
    await act(async () => {
      output = await result.current.runAuthed(fn);
    });

    expect(fn).toHaveBeenCalledWith("access-1");
    expect(output).toBe("ok:access-1");
  });

  it.each(["AUTH_REQUIRED", "AUTH_EXPIRED_TOKEN"])(
    "runAuthed는 %s 실패 시 refresh 후 새 토큰으로 1회 재시도한다",
    async (code) => {
      mockPost
        .mockResolvedValueOnce(
          sessionData({ accessToken: "access-1", user: mockUser }),
        )
        .mockResolvedValueOnce(
          sessionData({ accessToken: "access-2", user: mockUser }),
        );

      const { result } = renderHook(() => useAuth(), {
        wrapper: createWrapper(),
      });
      await waitFor(() => expect(result.current.status).toBe("authenticated"));

      const fn = vi
        .fn<(token?: string) => Promise<string>>()
        .mockRejectedValueOnce(new ApiError(401, "인증이 필요합니다", code))
        .mockResolvedValueOnce("retried");

      let output = "";
      await act(async () => {
        output = await result.current.runAuthed(fn);
      });

      expect(fn).toHaveBeenNthCalledWith(1, "access-1");
      expect(fn).toHaveBeenNthCalledWith(2, "access-2");
      expect(output).toBe("retried");
    },
  );

  it("runAuthed는 refresh가 null이면 원래 에러를 던진다", async () => {
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockResolvedValueOnce(sessionData({ accessToken: null, user: null }));

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    const authError = new ApiError(401, "인증이 필요합니다", "AUTH_REQUIRED");
    const fn = vi
      .fn<(token?: string) => Promise<string>>()
      .mockRejectedValue(authError);

    await expect(
      act(async () => {
        await result.current.runAuthed(fn);
      }),
    ).rejects.toBe(authError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("logout 호출 시 Authorization 헤더를 붙여 /auth/logout을 호출하고 상태를 초기화한다", async () => {
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockResolvedValueOnce({ data: { ok: true } });

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    await act(async () => {
      await result.current.logout();
    });

    expect(mockPost).toHaveBeenCalledWith("/auth/logout", null, {
      headers: { Authorization: "Bearer access-1" },
    });
    await waitFor(() => expect(result.current.status).toBe("unauthenticated"));
    expect(result.current.accessToken).toBeNull();
    expect(result.current.user).toBeNull();
  });

  it("logout 성공 시 찜 쿼리 캐시를 비워 다음 로그인에서 재사용되지 않게 한다", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockResolvedValueOnce({ data: { ok: true } });

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));
    client.setQueryData(FAVORITES_QUERY_KEY, [{ id: "1" }]);

    await act(async () => {
      await result.current.logout();
    });

    expect(client.getQueryData(FAVORITES_QUERY_KEY)).toBeUndefined();
  });

  it("withdraw 성공 시 /auth/withdraw를 호출하고 세션을 초기화한다", async () => {
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockResolvedValueOnce({ data: { ok: true } });

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.withdraw();
    });

    expect(ok).toBe(true);
    expect(mockPost).toHaveBeenCalledWith("/auth/withdraw");
    await waitFor(() => expect(result.current.status).toBe("unauthenticated"));
    expect(result.current.accessToken).toBeNull();
    expect(result.current.user).toBeNull();
  });

  it("withdraw 성공 시 찜 쿼리 캐시를 비워 다음 로그인에서 재사용되지 않게 한다", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockResolvedValueOnce({ data: { ok: true } });

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(client),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));
    client.setQueryData(FAVORITES_QUERY_KEY, [{ id: "1" }]);

    await act(async () => {
      await result.current.withdraw();
    });

    expect(client.getQueryData(FAVORITES_QUERY_KEY)).toBeUndefined();
  });

  it("withdraw가 ok:false면 세션을 유지하고 false를 반환한다", async () => {
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockResolvedValueOnce({ data: { ok: false } });

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.withdraw();
    });

    expect(ok).toBe(false);
    expect(result.current.status).toBe("authenticated");
    expect(result.current.user).toEqual(mockUser);
  });

  it("withdraw 요청 자체가 실패하면 세션을 유지하고 false를 반환한다", async () => {
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockRejectedValueOnce(new Error("network"));

    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.withdraw();
    });

    expect(ok).toBe(false);
    expect(result.current.status).toBe("authenticated");
  });
});
