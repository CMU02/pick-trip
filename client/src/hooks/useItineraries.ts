"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { loadDaysWithTravel } from "@/hooks/loadDaysWithTravel";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/errors";
import { toSaveDays } from "@/lib/itinerary";
import {
  itineraryDetailKey,
  itineraryListKey,
  SESSION_QUERY_KEY,
} from "@/lib/queryKeys";
import {
  deleteItinerary,
  getItineraries,
  getItinerary,
  modifyItinerary,
} from "@/services/itineraryService";
import { createShare } from "@/services/shareService";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import { useTripEditStore } from "@/stores/tripEditStore";
import type {
  Day,
  ItineraryResponse,
  ItinerarySummary,
  TravelMode,
} from "@/types/itinerary";

// 서버는 UUID가 아닌 id에 "없음"이 아니라 400이나 500을 준다.
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

const EMPTY_LIST: ItinerarySummary[] = [];

// 다른 기기에서 고친 것이 이 화면으로 돌아왔을 때 보여야 한다.
const FRESH_OPTIONS = { staleTime: 30_000, refetchOnWindowFocus: true };

function isNotFound(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.status === 404 || err.code === "ITINERARY_NOT_FOUND")
  );
}

class AbandonedRequest extends Error {}

/** 부른 회원이 로그아웃했거나 바뀌어 그만둔 요청인지. 지금 화면의 회원에게는 알리지 않는다. */
export const isAbandoned = (err: unknown) => err instanceof AbandonedRequest;

const cardKey = (uid: string, id: string) =>
  ["itineraries", uid, "card", id] as const;

/** 회원의 요청. 보낼 때마다, 그리고 답이 온 뒤에 부를 때의 회원인지 보고 아니면 던진다. */
function useMemberRequest() {
  const { status, user, runAuthed } = useAuth();
  const queryClient = useQueryClient();
  const uid = status === "authenticated" ? (user?.uid ?? null) : null;

  function assertMember(): string {
    const session = queryClient.getQueryData<{ user: { uid: string } | null }>(
      SESSION_QUERY_KEY,
    );
    if (!uid || session?.user?.uid !== uid) {
      throw new AbandonedRequest("그만둔 요청");
    }
    return uid;
  }

  async function send<T>(request: (token?: string) => Promise<T>): Promise<T> {
    try {
      return await runAuthed((token) => {
        assertMember();
        return request(token);
      });
    } finally {
      // 답이든 실패든 그새 회원이 바뀌었으면 그만둔 요청이다.
      assertMember();
    }
  }

  return { status, uid, assertMember, send };
}

// 다시 받는 동안 React Query는 오류를 지운다. 그대로 따르면 누른 `다시 시도`가 사라지므로
// 실패한 적이 있으면 받을 때까지 실패로 둔다.
function statusOf(
  authStatus: ReturnType<typeof useAuth>["status"],
  query: { data: unknown; errorUpdateCount: number },
): "loading" | "guest" | "error" | "ready" {
  if (authStatus === "loading") return "loading";
  if (authStatus === "unauthenticated") return "guest";
  if (query.data !== undefined) return "ready";
  return query.errorUpdateCount > 0 ? "error" : "loading";
}

/** 회원이 저장한 일정의 목록. 한 번 받았으면 다시 받다가 실패해도 그대로 준다. */
export function useItineraries(): {
  items: ItinerarySummary[];
  status: "loading" | "guest" | "error" | "ready";
  isFetching: boolean;
  refetch(): void;
} {
  const { status, uid, send } = useMemberRequest();
  const query = useQuery({
    ...FRESH_OPTIONS,
    queryKey: itineraryListKey(uid ?? ""),
    queryFn: () => send(getItineraries),
    enabled: uid !== null,
  });

  return {
    items: query.data ?? EMPTY_LIST,
    status: statusOf(status, query),
    isFetching: query.isFetching,
    refetch: () => {
      if (uid) void query.refetch();
    },
  };
}

/** 저장한 일정 하나. */
export function useItinerary(id: string): {
  data: ItineraryResponse | null;
  status: "loading" | "guest" | "error" | "notFound" | "ready";
  isFetching: boolean;
  refetch(): void;
} {
  const { status: authStatus, uid, send } = useMemberRequest();
  const isValidId = UUID.test(id);
  const query = useQuery({
    ...FRESH_OPTIONS,
    queryKey: itineraryDetailKey(uid ?? "", id),
    // 없는 일정은 null로 둔다. 실패로 두면 보던 일정이 지워져도 앞 값이 남는다.
    queryFn: () =>
      send((token) => getItinerary(id, token)).catch((err: unknown) => {
        if (isNotFound(err)) return null;
        throw err;
      }),
    enabled: uid !== null && isValidId,
  });

  const status = statusOf(authStatus, query);
  const isMissing = query.data === null || !isValidId;
  return {
    data: query.data ?? null,
    status: authStatus === "authenticated" && isMissing ? "notFound" : status,
    isFetching: query.isFetching,
    refetch: () => {
      if (uid && isValidId) void query.refetch();
    },
  };
}

/**
 * 목록 카드에 쓸 일정의 장소들. 목록이 새 lastModifiedAt을 주면 다시 받는다. undefined는
 * 받는 중, null은 받지 못함.
 */
export function useItineraryDetail(
  summary: ItinerarySummary | null,
  isEnabled = true,
): ItineraryResponse | null | undefined {
  const { uid, send } = useMemberRequest();
  const queryClient = useQueryClient();
  const id = summary?.itineraryId ?? "";
  const lastModifiedAt = summary?.lastModifiedAt ?? "";

  const { data, isError } = useQuery({
    queryKey: [...cardKey(uid ?? "", id), lastModifiedAt],
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const detailKey = itineraryDetailKey(uid ?? "", id);
      const readDetail = () =>
        queryClient.getQueryData<ItineraryResponse | null>(detailKey);
      const known = readDetail();
      if (known?.lastModifiedAt === lastModifiedAt) return known;

      const detail = await send((token) => getItinerary(id, token));
      // 받는 사이 저장했으면 이 답이 더 옛것이고, 지웠으면 되살리지 않는다.
      if (!signal.aborted && readDetail() === known) {
        queryClient.setQueryData(detailKey, detail);
      }
      return detail;
    },
    enabled: isEnabled && uid !== null && summary !== null,
    staleTime: Number.POSITIVE_INFINITY,
    placeholderData: (previous: ItineraryResponse | undefined) =>
      previous?.itineraryId === id ? previous : undefined,
  });

  return data ?? (isError ? null : undefined);
}

/**
 * 저장한 일정을 고친다. 실패하면 던진다. saveDays는 tripEditStore의 저장 중 표시와 저장한
 * 뒤 비우기까지 맡으므로, 부르는 쪽에서 startSaving과 endSaving을 부르지 않는다.
 */
export function useModifyItinerary(): {
  saveDays(
    id: string,
    days: Day[],
    travelMode?: TravelMode,
  ): Promise<ItineraryResponse>;
  rename(id: string, title: string): Promise<ItineraryResponse>;
} {
  const { assertMember, send } = useMemberRequest();
  const queryClient = useQueryClient();

  async function modify(
    id: string,
    change: { title: string } | { days: Day[] },
  ): Promise<ItineraryResponse> {
    const saved = await send(async (token) => {
      // 앱에서 바꾼 이름이나 순서를 이 화면의 옛 값으로 덮지 않게 새로 받아 채운다.
      const latest = await getItinerary(id, token);
      assertMember();
      const { title, region, travelDate, duration, days } = {
        ...latest,
        ...change,
      };
      return modifyItinerary(
        id,
        { title, region, travelDate, duration, days: toSaveDays(days) },
        token,
      );
    });
    // 저장하기 전에 보낸 조회가 늦게 와서 옛 값으로 덮지 않게 먼저 멈춘다.
    const queryKey = itineraryDetailKey(assertMember(), id);
    await queryClient.cancelQueries({ queryKey });
    const uid = assertMember();
    queryClient.setQueryData(queryKey, saved);
    void queryClient.invalidateQueries({ queryKey: itineraryListKey(uid) });
    return saved;
  }

  async function saveDays(id: string, days: Day[], travelMode?: TravelMode) {
    const { startSaving, endSaving } = useTripEditStore.getState();
    if (!startSaving(id)) throw new Error("이미 저장하는 중");
    try {
      const saved = await modify(id, {
        days: await loadDaysWithTravel(queryClient, days, travelMode),
      });
      endSaving(id, true);
      return saved;
    } catch (err) {
      endSaving(id, false);
      throw err;
    }
  }

  return { saveDays, rename: (id, title) => modify(id, { title }) };
}

/** 저장한 일정을 지운다. 이미 없는 일정이면 지운 것으로 보고, 실패하면 던진다. */
export function useDeleteItinerary(): (id: string) => Promise<void> {
  const { assertMember, send } = useMemberRequest();
  const queryClient = useQueryClient();

  return async (id) => {
    await send((token) =>
      deleteItinerary(id, token).catch((err: unknown) => {
        if (!isNotFound(err)) throw err;
      }),
    );
    const listKey = itineraryListKey(assertMember());
    // 지우기 전에 보낸 목록 조회가 늦게 오면 지운 일정이 되살아난다.
    await queryClient.cancelQueries({ queryKey: listKey });
    const uid = assertMember();
    await queryClient.cancelQueries({ queryKey: cardKey(uid, id) });
    queryClient.setQueryData<ItinerarySummary[]>(listKey, (items) =>
      items?.filter((item) => item.itineraryId !== id),
    );
    queryClient.removeQueries({ queryKey: itineraryDetailKey(uid, id) });
    useItineraryMapSnapshotStore.getState().remove(id);

    const { endSaving, discard } = useTripEditStore.getState();
    endSaving(id, false);
    discard(id);

    const { phase, reset } = useItineraryDraftStore.getState();
    if (phase.status === "saved" && phase.data.itineraryId === id) reset();
  };
}

/** 저장한 일정의 공유 주소를 만든다. 실패하면 던진다. */
export function useShareItinerary(): (id: string) => Promise<string> {
  const { send } = useMemberRequest();

  return async (id) => {
    const { token } = await send((accessToken) => createShare(id, accessToken));
    // 응답의 shareUrl은 API 도메인을 가리키기도 해, 토큰으로 직접 조립한다.
    return `${window.location.origin}/share/${token}`;
  };
}
