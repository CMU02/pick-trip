import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import { grantAiConsent, hasAiConsent } from "@/lib/aiConsent";
import { listTalks } from "@/lib/dami/talkStorage";
import { ApiError } from "@/lib/errors";
import {
  MEMBER_HINT_KEY,
  readMemberHint,
  saveMemberHint,
} from "@/lib/memberHint";
import {
  FAVORITES_QUERY_KEY,
  itineraryDetailKey,
  itineraryListKey,
} from "@/lib/queryKeys";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useDayStartStore } from "@/stores/dayStartStore";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import { showNotice, useNoticeStore } from "@/stores/noticeStore";
import { useRecentViewsStore } from "@/stores/recentViewsStore";
import { useTripEditStore } from "@/stores/tripEditStore";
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

function SessionProbe() {
  const { status, isUnverified } = useAuth();
  return <p>{`${status} ${isUnverified}`}</p>;
}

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

describe("useAuth", () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("담은 바구니", () => {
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

    it.each([
      ["로그아웃하면", "logout", true, true],
      ["탈퇴가 거절되면", "withdraw", false, true],
      ["탈퇴하면", "withdraw", true, false],
    ] as const)("AI 이용 동의: %s 남는지", async (_, action, ok, isKept) => {
      grantAiConsent();
      const { result } = await renderLoggedIn();
      mockPost.mockResolvedValueOnce({ data: { ok } });

      await act(async () => {
        await result.current[action]();
      });

      expect(hasAiConsent()).toBe(isKept);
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
    const titles = (owner: string | null) =>
      listTalks(owner).map((talk) => talk.title);
    const ask = (text: string) =>
      useDamiStore.getState().send(text, {
        request: async () => ({
          text: "답",
          mood: "happy",
          places: [],
          actions: [],
          suggestions: [],
          missing: [],
          readyToPlan: false,
          conditions: null,
          companionNote: null,
          surface: null,
        }),
        isGuest: false,
      });

    beforeEach(() => {
      localStorage.clear();
      sessionStorage.clear();
      delete document.documentElement.dataset.member;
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

    it("로그아웃하면 저장된 대화는 남고, 탈퇴하면 함께 지워진다", async () => {
      const result = await renderWithChat(null);
      await ask("하동");
      mockPost.mockResolvedValueOnce({ data: { ok: true } });
      await act(async () => {
        await result.current.logout();
      });
      expect(messages()).toEqual([]);
      expect(useDamiStore.getState().talks).toEqual([]);
      expect(titles(mockUser.uid)).toEqual(["하동"]);

      mockPost
        .mockResolvedValueOnce(
          sessionData({ accessToken: "access-1", user: mockUser }),
        )
        .mockResolvedValueOnce({ data: { ok: true } });
      await act(async () => {
        await result.current.refresh();
      });
      expect(useDamiStore.getState().talks).toHaveLength(1);
      await act(async () => {
        await result.current.withdraw();
      });
      expect(useDamiStore.getState().talks).toEqual([]);
      expect(titles(mockUser.uid)).toEqual([]);
      expect(titles(null)).toEqual([]);
    });

    it.each([
      ["비로그인으로 확인되면", null],
      ["확인에 실패하면", new Error("network")],
    ])("%s 어느 화면에서든 비로그인 대화를 연다", async (_, error) => {
      await ask("비로그인 대화");
      useDamiStore.setState(useDamiStore.getInitialState(), true);
      mockPost.mockReset();
      if (error) mockPost.mockRejectedValue(error);
      else {
        mockPost.mockResolvedValue(
          sessionData({ accessToken: null, user: null }),
        );
      }

      renderHook(() => useAuth(), { wrapper: createWrapper() });
      expect(useDamiStore.getState().hydrated).toBe(false);
      await waitFor(() => expect(useDamiStore.getState().hydrated).toBe(true), {
        timeout: 3000,
      });

      expect(useDamiStore.getState().owner).toBeNull();
      expect(messages()).toHaveLength(2);
    });

    it("세션이 끝나도 보던 대화는 남고, 그 뒤 다른 탭에서 로그아웃하면 비운다", async () => {
      const result = await renderWithChat(null);
      await ask("하동");
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: null, user: null }),
      );
      await act(async () => {
        await result.current.refresh();
      });
      await waitFor(() =>
        expect(result.current.status).toBe("unauthenticated"),
      );
      expect(messages()).toHaveLength(3);
      expect(useDamiStore.getState().owner).toBe(mockUser.uid);

      act(() => {
        window.dispatchEvent(
          new StorageEvent("storage", { key: MEMBER_HINT_KEY, newValue: null }),
        );
      });

      expect(messages()).toEqual([]);
      expect(useDamiStore.getState().owner).toBeNull();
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

  describe("회원 표시와 이 기기에 남은 기록", () => {
    const hasMemberFrame = () =>
      document.documentElement.dataset.member !== undefined;
    const spyStores = () =>
      [useBasketStore, useRecentViewsStore].map((store) => ({
        claim: vi.spyOn(store.getState(), "claim"),
        release: vi.spyOn(store.getState(), "release"),
      }));

    beforeEach(() => {
      saveMemberHint(null);
      delete document.documentElement.dataset.member;
    });

    async function renderWithSession(session: Promise<unknown>) {
      mockPost.mockReturnValueOnce(session);
      const { result } = renderHook(() => useAuth(), {
        wrapper: createWrapper(),
      });
      await waitFor(() => expect(result.current.status).not.toBe("loading"));
      return result;
    }

    const member = () =>
      Promise.resolve(sessionData({ accessToken: "access-1", user: mockUser }));
    const guest = () =>
      Promise.resolve(sessionData({ accessToken: null, user: null }));

    it("로그인이 확인되면 표시를 남기고 기록을 그 회원의 것으로 잇는다", async () => {
      const stores = spyStores();

      await renderWithSession(member());

      expect(readMemberHint()).toBe(mockUser.uid);
      expect(hasMemberFrame()).toBe(true);
      for (const { claim, release } of stores) {
        expect(claim).toHaveBeenCalledExactlyOnceWith(mockUser.uid);
        expect(release).not.toHaveBeenCalled();
      }
    });

    it("로그인이 아니라고 확인되면 표시만 지우고 기록은 비우지 않는다", async () => {
      saveMemberHint(mockUser.uid);
      document.documentElement.dataset.member = "";
      const stores = spyStores();

      await renderWithSession(guest());

      expect(readMemberHint()).toBeNull();
      expect(hasMemberFrame()).toBe(false);
      for (const { claim, release } of stores) {
        expect(claim).not.toHaveBeenCalled();
        expect(release).not.toHaveBeenCalled();
      }
    });

    it("끊긴 요청 하나로 비로그인으로 보지 않고 다시 확인한다", async () => {
      mockPost
        .mockRejectedValueOnce(new Error("network"))
        .mockReturnValueOnce(member());
      const statuses: string[] = [];

      renderHook(
        () => {
          const { status } = useAuth();
          statuses.push(status);
        },
        { wrapper: createWrapper() },
      );
      await waitFor(() => expect(statuses.at(-1)).toBe("authenticated"), {
        timeout: 3000,
      });

      expect(statuses).not.toContain("unauthenticated");
    });

    it("확인하는 동안에는 스크립트가 붙인 표시를 그대로 둔다", () => {
      document.documentElement.dataset.member = "";
      mockPost.mockReturnValueOnce(new Promise(() => {}));

      renderHook(() => useAuth(), { wrapper: createWrapper() });

      expect(hasMemberFrame()).toBe(true);
    });

    it.each(["logout", "withdraw"] as const)(
      "%s에 성공하면 표시를 지우고 기록을 내려놓고, 끝났을 때 이미 비로그인이다",
      async (action) => {
        const stores = spyStores();
        const result = await renderWithSession(member());
        mockPost.mockResolvedValueOnce({ data: { ok: true } });

        await act(async () => {
          await result.current[action]();
        });

        expect(readMemberHint()).toBeNull();
        expect(result.current.status).toBe("unauthenticated");
        expect(hasMemberFrame()).toBe(false);
        for (const { release } of stores) {
          expect(release).toHaveBeenCalledTimes(1);
        }
      },
    );

    it.each([
      ["만료되면", null],
      ["다른 회원으로 바뀌면", { ...mockUser, uid: "uid-other" }],
    ])("다시 확인한 세션이 %s 앞 회원의 일정과 찜을 뺀다", async (_, next) => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      mockPost.mockReturnValueOnce(member());
      const { result } = renderHook(() => useAuth(), {
        wrapper: ({ children }) => (
          <QueryClientProvider client={queryClient}>
            <AuthProvider>{children}</AuthProvider>
          </QueryClientProvider>
        ),
      });
      await waitFor(() => expect(result.current.status).toBe("authenticated"));
      queryClient.setQueryData(FAVORITES_QUERY_KEY, ["앞 회원의 찜"]);
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: next ? "access-2" : null, user: next }),
      );

      await act(async () => {
        await result.current.refresh();
      });

      expect(queryClient.getQueryData(FAVORITES_QUERY_KEY)).toBeUndefined();
    });

    it("다른 탭에서 로그인 상태가 바뀌면 세션을 다시 확인한다", async () => {
      const result = await renderWithSession(member());
      const change = (newValue: string | null) =>
        act(async () => {
          window.dispatchEvent(
            new StorageEvent("storage", { key: MEMBER_HINT_KEY, newValue }),
          );
        });

      await change(mockUser.uid);
      expect(mockPost).toHaveBeenCalledTimes(1);

      const other = { ...mockUser, uid: "uid-other" };
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: "access-2", user: other }),
      );
      await change(other.uid);
      await waitFor(() => expect(result.current.user).toEqual(other));
    });

    it("다른 탭에서 로그아웃하면 서버에 묻지 않고 앞 회원의 것을 뺀다", async () => {
      const result = await renderWithSession(member());
      useBasketStore.getState().save([basketItem]);
      useDamiStore.getState().say({ mood: "happy", text: "안녕", actions: [] });
      // 다른 탭의 로그아웃이 저장소를 비웠다.
      localStorage.clear();

      await act(async () => {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: MEMBER_HINT_KEY,
            newValue: null,
          }),
        );
      });

      await waitFor(() =>
        expect(result.current.status).toBe("unauthenticated"),
      );
      expect(mockPost).toHaveBeenCalledTimes(1);
      expect(useBasketStore.getState().items).toEqual([]);
      expect(useDamiStore.getState().messages).toEqual([]);
    });

    it("로그아웃하면 저장소를 비운 뒤에 다른 탭에 알린다", async () => {
      const result = await renderWithSession(member());
      useBasketStore.getState().save([basketItem]);
      mockPost.mockResolvedValueOnce({ data: { ok: true } });
      const removed = vi.spyOn(Storage.prototype, "removeItem");

      await act(async () => {
        await result.current.logout();
      });

      const keys = removed.mock.calls.map(([key]) => key);
      expect(keys).toContain("pick-trip-basket");
      expect(keys.at(-1)).toBe(MEMBER_HINT_KEY);
      removed.mockRestore();
    });

    it("탈퇴가 거절되면 표시와 기록을 유지한다", async () => {
      const stores = spyStores();
      const result = await renderWithSession(member());
      mockPost.mockResolvedValueOnce({ data: { ok: false } });

      await act(async () => {
        await result.current.withdraw();
      });

      expect(readMemberHint()).toBe(mockUser.uid);
      for (const { release } of stores) expect(release).not.toHaveBeenCalled();
    });
  });

  describe("세션을 확인하지 못했을 때", () => {
    const member = sessionData({ accessToken: "access-1", user: mockUser });
    const unavailable = () => new ApiError(503, "잠시 후 다시 시도해 주세요.");
    const hasMemberFrame = () =>
      document.documentElement.dataset.member !== undefined;
    // 화면에 한 번이라도 그려진 상태를 모두 남긴다.
    let seen: { status: string; isUnverified: boolean }[];

    beforeEach(() => {
      vi.useFakeTimers();
      localStorage.clear();
      sessionStorage.clear();
      useDamiStore.setState(useDamiStore.getInitialState(), true);
      seen = [];
    });

    afterEach(() => {
      vi.useRealTimers();
      delete document.documentElement.dataset.member;
      useBasketStore.getState().release();
      useDamiStore.getState().release();
    });

    function markMember() {
      saveMemberHint(mockUser.uid);
      document.documentElement.dataset.member = "";
    }

    // React Query는 바뀐 상태를 다음 태스크에 알리고, 가짜 시계는 그것을 1ms 뒤로 본다.
    const pass = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms + 1);
      });

    async function renderSession() {
      const { result } = renderHook(
        () => {
          const auth = useAuth();
          seen.push({ status: auth.status, isUnverified: auth.isUnverified });
          return auth;
        },
        { wrapper: createWrapper() },
      );
      await pass(0);
      return result;
    }

    it("503이면 회원이던 브라우저를 비회원으로 바꾸지 않는다", async () => {
      markMember();
      localStorage.setItem("pick-trip-basket-owner", mockUser.uid);
      useBasketStore.getState().save([basketItem]);
      mockPost.mockRejectedValue(unavailable());

      const result = await renderSession();
      expect(result.current.isUnverified).toBe(false);
      await pass(1000);
      expect(result.current).toMatchObject({
        status: "loading",
        isUnverified: true,
      });
      await pass(60_000);

      expect(new Set(seen.map(({ status }) => status))).toEqual(
        new Set(["loading"]),
      );
      expect(readMemberHint()).toBe(mockUser.uid);
      expect(hasMemberFrame()).toBe(true);
      expect(useBasketStore.getState().items).toEqual([basketItem]);
      expect(localStorage.getItem("pick-trip-basket-owner")).toBe(mockUser.uid);
      // 비로그인 대화를 열면 이 회원의 대화 자리에 섞인다.
      expect(useDamiStore.getState().hydrated).toBe(false);
    });

    it("1초, 2초, 4초, 그 뒤 10초마다 다시 묻는다", async () => {
      markMember();
      const askedAt: number[] = [];
      mockPost.mockImplementation(async () => {
        askedAt.push(Date.now());
        throw unavailable();
      });
      await renderSession();
      await pass(27_000);

      const gaps = askedAt.slice(1).map((time, i) => time - askedAt[i]);
      expect(gaps).toEqual([1000, 2000, 4000, 10_000, 10_000]);
    });

    it("탭이 보이지 않는 동안에는 묻지 않는다", async () => {
      markMember();
      mockPost.mockRejectedValue(unavailable());
      await renderSession();
      await pass(1000);
      const visibility = vi
        .spyOn(document, "visibilityState", "get")
        .mockReturnValue("hidden");

      await pass(60_000);
      expect(mockPost).toHaveBeenCalledTimes(2);

      visibility.mockReturnValue("visible");
      await pass(10_000);
      expect(mockPost.mock.calls.length).toBeGreaterThan(2);
    });

    it("서버가 돌아오면 저절로 로그인 상태가 된다", async () => {
      markMember();
      mockPost.mockRejectedValue(unavailable());
      const result = await renderSession();
      await pass(1000);
      mockPost.mockResolvedValue(member);
      await pass(2000);

      expect(result.current).toMatchObject({
        status: "authenticated",
        isUnverified: false,
        user: mockUser,
      });
      const { length } = mockPost.mock.calls;
      await pass(60_000);
      expect(mockPost).toHaveBeenCalledTimes(length);
    });

    it("다시 시도를 누르면 기다리지 않고 바로 묻는다", async () => {
      markMember();
      mockPost.mockRejectedValue(unavailable());
      const result = await renderSession();
      await pass(8000);
      const { length } = mockPost.mock.calls;
      mockPost.mockResolvedValue(member);

      await act(async () => {
        void result.current.refresh();
        await vi.advanceTimersByTimeAsync(1);
      });

      expect(mockPost).toHaveBeenCalledTimes(length + 1);
      expect(result.current.status).toBe("authenticated");
    });

    it("다시 묻는 동안 isUnverified가 그대로다", async () => {
      markMember();
      mockPost.mockRejectedValue(unavailable());
      const result = await renderSession();
      await pass(1000);
      seen = [];
      let fail: (error: Error) => void = () => {};
      mockPost.mockReturnValue(
        new Promise((_, reject) => {
          fail = reject;
        }),
      );

      await pass(5000);
      expect(mockPost).toHaveBeenCalledTimes(3);
      expect(result.current.isUnverified).toBe(true);
      fail(unavailable());
      await pass(0);

      expect(result.current.isUnverified).toBe(true);
      expect(seen.every(({ isUnverified }) => isUnverified)).toBe(true);
    });

    it("회원이던 표시가 없으면 비회원이다", async () => {
      mockPost.mockRejectedValue(new Error("network"));
      const result = await renderSession();
      expect(result.current.status).toBe("loading");
      await pass(1000);

      expect(result.current).toMatchObject({
        status: "unauthenticated",
        isUnverified: false,
      });
      expect(useDamiStore.getState().hydrated).toBe(true);
      await pass(60_000);
      expect(mockPost).toHaveBeenCalledTimes(2);
    });

    it("200 비회원 답은 바로 비회원이다", async () => {
      markMember();
      mockPost.mockResolvedValue(
        sessionData({ accessToken: null, user: null }),
      );
      const result = await renderSession();

      expect(result.current).toMatchObject({
        status: "unauthenticated",
        isUnverified: false,
      });
      expect(mockPost).toHaveBeenCalledTimes(1);
      expect(hasMemberFrame()).toBe(false);
    });

    it("거듭 실패하다 온 200 비회원 답도 비회원이다", async () => {
      markMember();
      mockPost.mockRejectedValue(unavailable());
      const result = await renderSession();
      await pass(1000);
      mockPost.mockResolvedValue(
        sessionData({ accessToken: null, user: null }),
      );
      await pass(2000);

      expect(result.current).toMatchObject({
        status: "unauthenticated",
        isUnverified: false,
      });
      expect(hasMemberFrame()).toBe(false);
    });

    it("받은 세션이 있으면 다시 확인하다 실패해도 로그인 상태이고 되풀이해 묻지 않는다", async () => {
      mockPost.mockResolvedValueOnce(member).mockRejectedValue(unavailable());
      const result = await renderSession();
      await act(async () => {
        void result.current.refresh();
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(mockPost).toHaveBeenCalledTimes(3);
      await pass(60_000);

      expect(result.current).toMatchObject({
        status: "authenticated",
        isUnverified: false,
      });
      expect(mockPost).toHaveBeenCalledTimes(3);
    });

    it("서버가 그린 화면을 회원이던 브라우저에서 오류 없이 이어받는다", async () => {
      mockPost.mockRejectedValue(unavailable());
      const Wrapper = createWrapper();
      const container = document.createElement("div");
      container.innerHTML = renderToString(
        <Wrapper>
          <SessionProbe />
        </Wrapper>,
      );
      expect(container).toHaveTextContent("loading false");
      markMember();
      const onRecoverableError = vi.fn();
      const root = await act(async () =>
        hydrateRoot(
          container,
          <Wrapper>
            <SessionProbe />
          </Wrapper>,
          { onRecoverableError },
        ),
      );
      await pass(1000);

      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(container).toHaveTextContent("loading true");
      act(() => root.unmount());
    });
  });

  describe("만들던 일정과 날마다의 출발 시각", () => {
    const other: UserMeResponse = { ...mockUser, uid: "uid-other" };
    const guest = { accessToken: null, user: null };

    beforeEach(() => {
      localStorage.clear();
      sessionStorage.clear();
      useDamiStore.getState().release();
      useItineraryDraftStore.getState().release();
      useDayStartStore.getState().release();
      useItineraryDraftStore.getState().start({
        region: "HADONG",
        startDate: "2026-08-01",
        nights: 1,
        companions: [],
        options: {},
        items: [basketItem],
      });
      useDayStartStore.getState().set("여행", ["10:00"]);
    });

    afterEach(() => {
      useItineraryDraftStore.getState().release();
      useDayStartStore.getState().release();
      useDamiStore.getState().release();
      useBasketStore.getState().release();
    });

    async function renderAs(user: UserMeResponse | null) {
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: user && "access-1", user }),
      );
      const { result } = renderHook(() => useAuth(), {
        wrapper: createWrapper(),
      });
      await waitFor(() => expect(result.current.status).not.toBe("loading"));
      return result;
    }

    async function refreshAs(
      result: Awaited<ReturnType<typeof renderAs>>,
      session: Parameters<typeof sessionData>[0],
    ) {
      mockPost.mockResolvedValueOnce(sessionData(session));
      await act(async () => {
        await result.current.refresh();
      });
      await waitFor(() => expect(result.current.user).toEqual(session.user));
    }

    const logOutElsewhere = () =>
      act(async () => {
        window.dispatchEvent(
          new StorageEvent("storage", { key: MEMBER_HINT_KEY, newValue: null }),
        );
      });

    const keptDrafts = () =>
      Object.keys(sessionStorage).filter((key) =>
        key.startsWith("pick-trip-draft:"),
      );

    function expectKept() {
      expect(useItineraryDraftStore.getState().phase.status).toBe("loading");
      expect(useDayStartStore.getState().times).toEqual(["10:00"]);
    }

    function expectEmptied() {
      expect(useItineraryDraftStore.getState()).toMatchObject({
        phase: { status: "idle" },
        request: null,
      });
      expect(useDayStartStore.getState().times).toEqual([]);
      expect(keptDrafts()).toEqual([]);
    }

    it.each(["logout", "withdraw"] as const)(
      "%s에 성공하면 비운다",
      async (action) => {
        const result = await renderAs(mockUser);
        expectKept();
        mockPost.mockResolvedValueOnce({ data: { ok: true } });

        await act(async () => {
          await result.current[action]();
        });

        expectEmptied();
      },
    );

    it("탈퇴가 거절되면 남긴다", async () => {
      const result = await renderAs(mockUser);
      mockPost.mockResolvedValueOnce({ data: { ok: false } });

      await act(async () => {
        await result.current.withdraw();
      });

      expectKept();
    });

    it("다른 탭에서 로그아웃하면 비운다", async () => {
      await renderAs(mockUser);

      await logOutElsewhere();

      expectEmptied();
    });

    it("세션이 풀린 채 새로 고친 탭도, 다른 탭에서 로그아웃하면 저장소에 남은 회원의 것을 지운다", async () => {
      const refreshPage = () => {
        useDamiStore.setState(useDamiStore.getInitialState(), true);
        useItineraryDraftStore.setState(
          useItineraryDraftStore.getInitialState(),
          true,
        );
        useDayStartStore.setState(useDayStartStore.getInitialState(), true);
      };
      await renderAs(mockUser);
      cleanup();
      refreshPage();
      await renderAs(null);
      expect(useDayStartStore.getState().times).toEqual([]);
      expect(keptDrafts()).toEqual(["pick-trip-draft:day-start"]);

      await logOutElsewhere();
      expect(keptDrafts()).toEqual([]);

      // 비회원으로 정한 것은 로그아웃한 회원의 것이 아니다.
      act(() => useDayStartStore.getState().set("여행", ["11:00"]));
      await logOutElsewhere();
      expect(useDayStartStore.getState().times).toEqual(["11:00"]);
      expect(keptDrafts()).toEqual(["pick-trip-draft:day-start"]);
    });

    it("다른 회원으로 바뀌면 비운다", async () => {
      const result = await renderAs(mockUser);

      await refreshAs(result, { accessToken: "access-2", user: other });

      expectEmptied();
    });

    it("비로그인에서 로그인하면 남긴다", async () => {
      const result = await renderAs(null);

      await refreshAs(result, { accessToken: "access-1", user: mockUser });

      expectKept();
    });

    it("세션이 끝나기만 하면 남고, 같은 회원이 돌아와도 남는다", async () => {
      const result = await renderAs(mockUser);

      await refreshAs(result, guest);
      expectKept();
      expect(useItineraryDraftStore.getState().owner).toBe(mockUser.uid);
      expect(useDayStartStore.getState().owner).toBe(mockUser.uid);

      await refreshAs(result, { accessToken: "access-2", user: mockUser });
      expectKept();
    });

    it("세션이 끝난 뒤 다른 회원이 로그인하면 비운다", async () => {
      const result = await renderAs(mockUser);
      await refreshAs(result, guest);

      await refreshAs(result, { accessToken: "access-2", user: other });

      expectEmptied();
    });

    it("세션이 끝난 뒤 다른 탭에서 로그아웃하면 비운다", async () => {
      const result = await renderAs(mockUser);
      await refreshAs(result, guest);

      await logOutElsewhere();

      expectEmptied();
    });
  });

  describe("저장한 일정", () => {
    const other: UserMeResponse = { ...mockUser, uid: "uid-other" };
    const days = [{ dayId: "day-1", dayIndex: 1, items: [] }];
    let client: QueryClient;

    beforeEach(() => {
      localStorage.clear();
      sessionStorage.clear();
      useDamiStore.getState().release();
      useTripEditStore.getState().release();
      useItineraryMapSnapshotStore
        .getState()
        .set("trip-1", { v: 1, savedAt: 1, days: [] });
      client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
    });

    afterEach(() => {
      useTripEditStore.getState().release();
      useItineraryMapSnapshotStore.getState().clear();
      useDamiStore.getState().release();
    });

    // 일정을 고치던 회원의 화면.
    async function renderMember() {
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      );
      const { result } = renderHook(() => useAuth(), {
        wrapper: createWrapper(client),
      });
      await waitFor(() => expect(result.current.status).toBe("authenticated"));
      client.setQueryData(itineraryListKey(mockUser.uid), ["앞 회원의 목록"]);
      client.setQueryData(
        itineraryDetailKey(mockUser.uid, "trip-1"),
        "앞 회원의 일정",
      );
      useTripEditStore.getState().begin("trip-1", days);
      return result;
    }

    const cached = () => [
      client.getQueryData(itineraryListKey(mockUser.uid)),
      client.getQueryData(itineraryDetailKey(mockUser.uid, "trip-1")),
    ];
    const hasMapRecord = () =>
      "trip-1" in useItineraryMapSnapshotStore.getState().snapshots &&
      (localStorage.getItem("pick-trip-itinerary-maps") ?? "").includes(
        "trip-1",
      );

    it.each([
      ["logout", true],
      ["withdraw", false],
    ] as const)(
      "%s에 성공하면 목록·상세와 고치던 내용을 비운다. 지도 기록이 남는지: %s",
      async (action, isMapKept) => {
        const result = await renderMember();
        showNotice("바꾼 내용을 버렸어요", {
          label: "되돌리기",
          onAction: vi.fn(),
        });
        mockPost.mockResolvedValueOnce({ data: { ok: true } });

        await act(async () => {
          await result.current[action]();
        });

        expect(cached()).toEqual([undefined, undefined]);
        expect(useTripEditStore.getState().edits).toEqual({});
        expect(sessionStorage.getItem("pick-trip-draft:trip-edits")).toBeNull();
        expect(useNoticeStore.getState().notice).toBeNull();
        expect(hasMapRecord()).toBe(isMapKept);
      },
    );

    it("탈퇴가 거절되면 모두 남긴다", async () => {
      const result = await renderMember();
      mockPost.mockResolvedValueOnce({ data: { ok: false } });

      await act(async () => {
        await result.current.withdraw();
      });

      expect(cached()).toEqual([["앞 회원의 목록"], "앞 회원의 일정"]);
      expect(useTripEditStore.getState().edits).toEqual({ "trip-1": days });
      expect(hasMapRecord()).toBe(true);
    });

    it("다른 회원이 로그인하면 목록·상세와 고치던 내용을 비운다", async () => {
      const result = await renderMember();
      mockPost.mockResolvedValueOnce(
        sessionData({ accessToken: "access-2", user: other }),
      );

      await act(async () => {
        await result.current.refresh();
      });

      expect(cached()).toEqual([undefined, undefined]);
      expect(useTripEditStore.getState().edits).toEqual({});
    });

    it("세션이 끝나면 목록·상세만 비우고, 고치던 내용은 다른 회원이 로그인할 때 비운다", async () => {
      const result = await renderMember();
      const refreshAs = async (user: UserMeResponse | null) => {
        mockPost.mockResolvedValueOnce(
          sessionData({ accessToken: user && "access-2", user }),
        );
        await act(async () => {
          await result.current.refresh();
        });
      };

      await refreshAs(null);
      expect(cached()).toEqual([undefined, undefined]);
      expect(useTripEditStore.getState().edits).toEqual({ "trip-1": days });

      await refreshAs(other);
      expect(useTripEditStore.getState().edits).toEqual({});
    });

    it("다른 탭에서 로그아웃하면 목록·상세와 고치던 내용을 비운다", async () => {
      await renderMember();

      await act(async () => {
        window.dispatchEvent(
          new StorageEvent("storage", { key: MEMBER_HINT_KEY, newValue: null }),
        );
      });

      expect(cached()).toEqual([undefined, undefined]);
      expect(useTripEditStore.getState().edits).toEqual({});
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

  it("다시 확인하다 실패(503)하면 refresh는 null을 주고 화면은 로그인 상태로 남는다", async () => {
    saveMemberHint(null);
    mockPost
      .mockResolvedValueOnce(
        sessionData({ accessToken: "access-1", user: mockUser }),
      )
      .mockRejectedValue(new ApiError(503, "잠시 후 다시 시도해주세요."));
    const statuses: string[] = [];
    const { result } = renderHook(
      () => {
        const auth = useAuth();
        statuses.push(auth.status);
        return auth;
      },
      { wrapper: createWrapper() },
    );
    await waitFor(() => expect(result.current.status).toBe("authenticated"));

    let fresh: string | null = "아직";
    await act(async () => {
      fresh = await result.current.refresh();
    });

    expect(fresh).toBeNull();
    expect(result.current.user).toEqual(mockUser);
    expect(statuses).not.toContain("unauthenticated");
    expect(readMemberHint()).toBe(mockUser.uid);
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
