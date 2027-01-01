"use client";

import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { revokeAiConsent } from "@/lib/aiConsent";
import { parseApiError } from "@/lib/errors";
import { dropLegacySavedTrips } from "@/lib/legacySavedTrips";
import { MEMBER_HINT_KEY, saveMemberHint } from "@/lib/memberHint";
import {
  FAVORITES_QUERY_KEY,
  ITINERARIES_QUERY_KEY,
  SESSION_QUERY_KEY,
} from "@/lib/queryKeys";
import { withSessionLock } from "@/lib/sessionLock";
import { apiClient } from "@/services/apiClient";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useDayStartStore } from "@/stores/dayStartStore";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import { dismissNotice } from "@/stores/noticeStore";
import { useRecentViewsStore } from "@/stores/recentViewsStore";
import { useTripEditStore } from "@/stores/tripEditStore";
import type { UserMeResponse } from "@/types/auth";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface SessionResponse {
  accessToken: string | null;
  user: UserMeResponse | null;
}

interface AuthContextValue {
  status: AuthStatus;
  // 회원이던 브라우저인데 세션을 아직 확인하지 못했다. 이때 status는 "loading"이다.
  isUnverified: boolean;
  accessToken: string | null;
  user: UserMeResponse | null;
  refresh: () => Promise<string | null>;
  logout: () => Promise<void>;
  // 회원 탈퇴. 성공(true) 시 로컬 세션이 비워진다. 실패(false) 시 세션은 유지된다.
  withdraw: () => Promise<boolean>;
  runAuthed: <T>(fn: (token?: string) => Promise<T>) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: React.ReactNode;
}

// 만료되거나 다른 탭에서 바뀐 앞 회원의 것을 화면에서 뺀다. 찜과 저장한 일정은 서버에
// 있어 다시 로그인하면 돌아온다.
function dropPreviousMember(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: FAVORITES_QUERY_KEY });
  queryClient.removeQueries({ queryKey: ITINERARIES_QUERY_KEY });
  useBasketStore.getState().resync();
  useRecentViewsStore.getState().resync();
}

// 만들거나 고치던 일정은 세션이 끝난 것만으로는 비우지 않는다. 다시 로그인해 이어 가야 한다.
function dropDraft() {
  useItineraryDraftStore.getState().release();
  useDayStartStore.getState().release();
  useTripEditStore.getState().release();
  // 남은 알림의 `되돌리기`가 앞 회원의 것을 되살린다.
  dismissNotice();
}

// 화면이 새로 고쳐지기 전에 만들거나 고치던 것을 되살린다.
function claimDrafts(uid: string | null) {
  useItineraryDraftStore.getState().claim(uid);
  useDayStartStore.getState().claim(uid);
  useTripEditStore.getState().claim(uid);
}

// 세션이 풀린 채 새로 고친 탭에는 앞 회원의 것이 보이지 않게 남아 있을 수 있다.
function forgetMemberDrafts() {
  useItineraryDraftStore.getState().forgetMember();
  useDayStartStore.getState().forgetMember();
  useTripEditStore.getState().forgetMember();
}

// 처음 두 번은 1초 사이로 묻는다(retry). 그것까지 실패한 뒤 다시 묻는 간격이다.
const RECHECK_DELAYS_MS = [2000, 4000, 10_000];

// <head>의 스크립트가 붙이고, 비회원으로 확인되면 뗀다.
const hasMemberMark = () =>
  typeof document !== "undefined" &&
  document.documentElement.dataset.member !== undefined;

const subscribeNothing = () => () => {};

// 다시 묻기 시작하면 React Query가 status와 error를 처음으로 돌린다. 실패한 횟수는
// 남으므로 그것으로 본다.
function isSessionUnknown(state?: {
  data: unknown;
  errorUpdateCount: number;
}): boolean {
  return state?.data === undefined && (state?.errorUpdateCount ?? 0) > 0;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const queryClient = useQueryClient();

  // 세션은 서버 상태이므로 React Query로 캐싱한다. staleTime을 무한으로 두어
  // 명시적 refresh/logout이 있을 때만 갱신한다.
  const sessionQuery = useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: async () => {
      const { data } = await withSessionLock(() =>
        apiClient.post<SessionResponse>("/auth/session"),
      ).catch((err: unknown) => {
        // 누구인지 몰라도 비회원이 만들던 것은 보여도 된다. 회원의 것은 확인될 때까지
        // 저장소에 남는다.
        claimDrafts(null);
        throw err;
      });
      // 요청 자체가 실패하면 여기까지 오지 않아 지난 표시가 남는다. 연결이
      // 끊긴 것만으로 회원을 비회원으로 기억하지 않기 위해서다.
      saveMemberHint(data.user?.uid ?? null);
      const previous =
        queryClient.getQueryData<SessionResponse>(SESSION_QUERY_KEY)?.user;
      if (previous && previous.uid !== data.user?.uid) {
        dropPreviousMember(queryClient);
      }
      // 세션이 먼저 끝나 앞 회원을 모르면, 화면에 남은 대화의 주인이 앞 회원이다.
      const lastUid = previous?.uid ?? useDamiStore.getState().owner;
      if (lastUid && data.user && lastUid !== data.user.uid) dropDraft();
      // 로그인 상태가 화면에 알려지기 전에 이 기기에 남은 것의 주인을 먼저
      // 맞춘다. 그래야 다른 회원의 것이 잠깐이라도 보이거나 쓰이지 않는다.
      if (data.user) {
        useBasketStore.getState().claim(data.user.uid);
        useDamiStore.getState().claim(data.user.uid);
        useRecentViewsStore.getState().claim(data.user.uid);
        dropLegacySavedTrips();
      }
      // 일정 화면은 확인이 끝났을 때 일정이 없으면 바구니로 보낸다.
      claimDrafts(data.user?.uid ?? null);
      return data;
    },
    staleTime: Number.POSITIVE_INFINITY,
    // Safari는 다른 주소로 떠나는 순간 진행 중인 요청을 끊는다. 바로 비로그인으로
    // 보면 로그인 전용 화면의 가드가 그 이동을 가로채 랜딩으로 끌고 간다.
    // 회원이던 브라우저가 스스로 다시 묻는 동안에는 아래 간격만 따른다.
    retry: (failureCount) =>
      failureCount < 1 &&
      !(
        isSessionUnknown(queryClient.getQueryState(SESSION_QUERY_KEY)) &&
        hasMemberMark()
      ),
    retryDelay: 1000,
    refetchInterval: ({ state }) => {
      if (
        state.fetchStatus !== "idle" ||
        !isSessionUnknown(state) ||
        !hasMemberMark()
      ) {
        return false;
      }
      const step = Math.min(state.errorUpdateCount, RECHECK_DELAYS_MS.length);
      return RECHECK_DELAYS_MS[step - 1];
    },
  });

  const accessToken = sessionQuery.data?.accessToken ?? null;
  const user = sessionQuery.data?.user ?? null;
  // 표시는 바뀌어도 알려 주지 않지만, 세션이 바뀌어 다시 그릴 때마다 새로 읽는다.
  const wasMember = useSyncExternalStore(
    subscribeNothing,
    hasMemberMark,
    () => false,
  );
  const isUnverified = wasMember && isSessionUnknown(sessionQuery);
  const status: AuthStatus =
    sessionQuery.isPending || isUnverified
      ? "loading"
      : accessToken
        ? "authenticated"
        : "unauthenticated";

  // <head>의 스크립트가 짐작해 붙인 표시를 확인된 결과로 맞춘다. 그리기 전에
  // 맞춰야 틀이 한 번에 바뀐다.
  useLayoutEffect(() => {
    if (status === "loading") return;
    const { dataset } = document.documentElement;
    if (status === "authenticated") dataset.member = "";
    else delete dataset.member;
  }, [status]);

  // 회원이 아니거나, 회원이던 표시도 없이 확인하지 못했으면 비로그인 대화를 연다.
  // 회원의 대화는 세션을 받을 때 이미 불러왔고, 그 뒤에 세션이 끝난 것이면 보던
  // 대화를 그대로 둔다.
  const isKnownGuest = status !== "loading" && user === null;
  useEffect(() => {
    if (isKnownGuest) useDamiStore.getState().startGuest();
  }, [isKnownGuest]);

  // 세션을 다시 조회하고 새 accessToken을 반환한다(없으면 null). 조회에 실패하면
  // data에 지난 토큰이 그대로 남아 있으므로 새 토큰으로 돌려주지 않는다.
  const refresh = async (): Promise<string | null> => {
    const { data, isError } = await sessionQuery.refetch();
    return isError ? null : (data?.accessToken ?? null);
  };

  // 다른 탭에서 로그인·로그아웃하면 이 탭도 따라간다. 새로 고치지 않아, 로그인할 때는
  // 작성하던 조건이나 저장하지 않은 일정이 남는다.
  const uid = user?.uid ?? null;
  const { refetch } = sessionQuery;
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== MEMBER_HINT_KEY) return;
      if (event.newValue) {
        if (event.newValue !== uid) void refetch();
        return;
      }
      // 이 탭의 세션이 먼저 끝났어도 앞 회원의 대화는 화면에 남아 있다. 그것도 비운다.
      if ((uid ?? useDamiStore.getState().owner) === null) {
        forgetMemberDrafts();
        return;
      }
      // 로그아웃은 서버에 묻지 않고 비운다. 다시 물으면 그 답이 또 다른 탭을 부른다.
      queryClient.setQueryData<SessionResponse>(SESSION_QUERY_KEY, {
        accessToken: null,
        user: null,
      });
      useDamiStore.getState().release("elsewhere");
      dropPreviousMember(queryClient);
      dropDraft();
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [uid, refetch, queryClient]);

  // 비회원이 남긴 것은 로그인해도 이어지고, 로그아웃·탈퇴하면 화면에서 비운다.
  // 같은 기기의 다음 사람에게 앞사람의 것이 보이지 않게 하기 위해서다.
  const releaseMember = async () => {
    useBasketStore.getState().release();
    useRecentViewsStore.getState().release();
    dropDraft();
    // 다른 탭은 이 표시를 보고 저장소를 다시 읽으므로 모두 비운 뒤에 지운다.
    saveMemberHint(null);
    // React Query는 바뀐 세션을 다음 태스크에 알린다. 그 전에 끝내면 부른 쪽이 "/"로
    // 옮길 때 아직 로그인한 상태라 AppShell이 다시 홈으로 보낸다.
    await new Promise((resolve) => setTimeout(resolve));
  };

  // 로그아웃은 실패해도 로컬 세션을 비우는 best-effort 정책을 유지한다.
  const logoutMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post("/auth/logout", null, {
        headers: accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : undefined,
      });
    },
    onSettled: () => {
      queryClient.setQueryData<SessionResponse>(SESSION_QUERY_KEY, {
        accessToken: null,
        user: null,
      });
      useDamiStore.getState().release();
      // 다음 로그인(다른 계정 포함) 때 이전 사용자의 찜과 일정 캐시가 재사용되지
      // 않도록 함께 비운다.
      queryClient.removeQueries({ queryKey: FAVORITES_QUERY_KEY });
      queryClient.removeQueries({ queryKey: ITINERARIES_QUERY_KEY });
      return releaseMember();
    },
  });

  const logout = async (): Promise<void> => {
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // best-effort: 서버 로그아웃이 실패해도 onSettled에서 로컬 세션을 비운다.
    }
  };

  // 탈퇴 성공(ok:true)일 때만 로컬 세션을 비운다. 서버가 아직 회원으로
  // 두는 실패(ok:false)나 요청 자체 실패면 세션을 유지하고 false를 반환한다.
  const withdraw = async (): Promise<boolean> => {
    try {
      // 탈퇴도 갱신 토큰을 바꾸므로 다른 탭의 세션 확인과 겹치지 않게 한다.
      const { data } = await withSessionLock(() =>
        apiClient.post<{ ok: boolean }>("/auth/withdraw"),
      );
      if (!data?.ok) {
        return false;
      }
      queryClient.setQueryData<SessionResponse>(SESSION_QUERY_KEY, {
        accessToken: null,
        user: null,
      });
      useDamiStore.getState().forget();
      revokeAiConsent();
      queryClient.removeQueries({ queryKey: FAVORITES_QUERY_KEY });
      queryClient.removeQueries({ queryKey: ITINERARIES_QUERY_KEY });
      useItineraryMapSnapshotStore.getState().clear();
      await releaseMember();
      return true;
    } catch {
      return false;
    }
  };

  // 인증이 필요한 호출을 실행하고, 토큰이 없거나 만료돼 실패하면 세션을 갱신해
  // 새 토큰으로 1회만 재시도한다.
  const runAuthed = async <T,>(
    fn: (token?: string) => Promise<T>,
  ): Promise<T> => {
    try {
      return await fn(accessToken ?? undefined);
    } catch (err) {
      const { code } = parseApiError(err);
      if (code !== "AUTH_REQUIRED" && code !== "AUTH_EXPIRED_TOKEN") {
        throw err;
      }
      const fresh = await refresh();
      if (!fresh) {
        throw err;
      }
      return await fn(fresh);
    }
  };

  // refresh/logout/runAuthed는 매 렌더 새로 만들어지지만 아래 네 값이
  // 바뀔 때 value를 재계산하면 최신 상태를 클로저로 참조하므로 이 넷만 의존성에 둔다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 위 함수들은 최신 상태를 클로저로 캡처한다
  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      isUnverified,
      accessToken,
      user,
      refresh,
      logout,
      withdraw,
      runAuthed,
    }),
    [status, isUnverified, accessToken, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth는 AuthProvider 내부에서만 사용할 수 있습니다");
  }
  return context;
}
