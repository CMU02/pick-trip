import {
  focusManager,
  type QueryClient,
  useQueryClient,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { useAuth } from "@/hooks/useAuth";
import { itineraryDetailKey, itineraryListKey } from "@/lib/queryKeys";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import { useTripEditStore } from "@/stores/tripEditStore";
import {
  createAppFrame,
  createItineraryServer,
  failWith,
  GUEST,
  type ItineraryServer,
  MEMBER,
  resetItineraryStores,
  SESSION,
} from "@/test/itineraryServer";
import type {
  Day,
  ItineraryResponse,
  ItinerarySummary,
} from "@/types/itinerary";
import {
  isAbandoned,
  useDeleteItinerary,
  useItineraries,
  useItinerary,
  useItineraryDetail,
  useModifyItinerary,
  useShareItinerary,
} from "./useItineraries";

const ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const LIST = "get /api/v1/itineraries";
const DETAIL = `get /api/v1/itineraries/${ID}`;
const PATCH = `patch /api/v1/itineraries/${ID}`;
const DELETE = `delete /api/v1/itineraries/${ID}`;
const UID = MEMBER.user.uid;
const OTHER_MEMBER = {
  accessToken: "token-2",
  user: { ...MEMBER.user, uid: "uid-2" },
};

const day = (ids: string[]): Day => ({
  dayId: "day-1",
  dayIndex: 1,
  items: ids.map((contentId, index) => ({
    itemId: `item-${contentId}`,
    contentId,
    title: `장소 ${contentId}`,
    order: index + 1,
    reason: "",
    pinned: false,
  })),
});

// 서버의 기간은 일수다.
const summary = (id: string, over: Record<string, unknown> = {}) => ({
  itineraryId: id,
  title: `일정 ${id.slice(0, 1)}`,
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  lastModifiedAt: "2026-07-01T00:00:00",
  ...over,
});
const detail = (ids: string[], over: Record<string, unknown> = {}) => ({
  ...summary(ID, over),
  days: [day(ids)],
});

let server: ItineraryServer;
let client: QueryClient;
let auth: ReturnType<typeof useAuth>;

/** 로그인 상태와 캐시가 이어지는 틀에서 훅을 그린다. */
function render<Result, Props>(
  hook: (props: Props) => Result,
  initialProps?: Props,
) {
  return renderHook(
    (props: Props) => {
      client = useQueryClient();
      auth = useAuth();
      return hook(props);
    },
    { wrapper: createAppFrame(), initialProps },
  );
}

const ids = (items: ItinerarySummary[]) => items.map((i) => i.itineraryId);
const contentIds = (data: ItineraryResponse | null | undefined) =>
  data?.days.flatMap((d) => d.items.map((item) => item.contentId));
const cachedDetail = (uid = UID) =>
  client.getQueryData<ItineraryResponse>(itineraryDetailKey(uid, ID));

const useListAndActions = () => ({
  list: useItineraries(),
  modify: useModifyItinerary(),
  remove: useDeleteItinerary(),
});

/** 목록을 받은 화면. */
async function renderReady() {
  const { result } = render(useListAndActions);
  await waitFor(() => expect(result.current.list.status).toBe("ready"));
  return result;
}

/** React Query는 바뀐 값을 다음 태스크에 알린다. 그것까지 그려지기를 기다린다. */
const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

/** 던진 것을 돌려준다. 던지지 않았으면 undefined다. */
async function caught(run: () => Promise<unknown>): Promise<unknown> {
  let error: unknown;
  await act(async () => {
    try {
      await run();
    } catch (err) {
      error = err;
    }
  });
  return error;
}

beforeEach(() => {
  resetItineraryStores();
  useTripEditStore.getState().reset();
  server = createItineraryServer();
  server.answers[LIST] = () => [summary(ID), summary(OTHER_ID)];
  server.answers[DETAIL] = () => detail(["a", "b"]);
  server.answers[PATCH] = (body: Record<string, unknown>) => ({
    ...summary(ID),
    ...body,
    lastModifiedAt: "2026-07-02T00:00:00",
  });
  server.answers[DELETE] = () => "";
});

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useItineraries", () => {
  it("세션을 확인하는 동안에는 받는 중이고, 받으면 박 수로 준다", async () => {
    const { result } = render(useItineraries);
    expect(result.current).toMatchObject({ status: "loading", items: [] });

    await waitFor(() => expect(result.current.status).toBe("ready"));

    expect(ids(result.current.items)).toEqual([ID, OTHER_ID]);
    expect(result.current.items[0].duration).toBe(0);
  });

  it("비회원은 요청하지 않는다. 다시 받기를 불러도 그렇다", async () => {
    server.answers[SESSION] = () => GUEST;
    const { result } = render(useItineraries);
    await waitFor(() => expect(result.current.status).toBe("guest"));

    await act(async () => result.current.refetch());

    expect(result.current).toMatchObject({ status: "guest", items: [] });
    expect(server.sent(LIST)).toHaveLength(0);
  });

  it("받지 못하면 실패이고, 다시 받는 동안에도 실패로 남아 있다가 받으면 보인다", async () => {
    const answer = server.answers[LIST];
    server.answers[LIST] = failWith("INTERNAL");
    const { result } = render(useItineraries);
    await waitFor(() => expect(result.current.status).toBe("error"));

    server.answers[LIST] = answer;
    const release = server.hold(LIST);
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.isFetching).toBe(true));
    expect(result.current.status).toBe("error");

    await release();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(server.sent(LIST)).toHaveLength(2);
  });

  it("받은 뒤 다시 받기가 실패하면 목록이 남는다", async () => {
    const { result } = render(useItineraries);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    server.answers[LIST] = failWith("INTERNAL");

    act(() => result.current.refetch());
    await settle();

    expect(client.getQueryState(itineraryListKey(UID))?.error).toBeInstanceOf(
      Error,
    );
    expect(result.current.isFetching).toBe(false);
    expect(server.sent(LIST)).toHaveLength(2);
    expect(result.current.status).toBe("ready");
    expect(ids(result.current.items)).toEqual([ID, OTHER_ID]);
  });

  it("30초가 지난 뒤 화면으로 돌아오면 다른 기기에서 바꾼 것을 받는다", async () => {
    const { result } = render(useItineraries);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    server.answers[LIST] = () => [summary(OTHER_ID)];
    const comeBack = () =>
      act(async () => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });

    await comeBack();
    expect(server.sent(LIST)).toHaveLength(1);

    vi.setSystemTime(Date.now() + 31_000);
    await comeBack();
    await waitFor(() => expect(ids(result.current.items)).toEqual([OTHER_ID]));
  });

  it("다른 회원이 로그인하면 앞 회원의 목록이 보이지 않는다", async () => {
    const seen: [string | undefined, string[]][] = [];
    const { result } = render(() => {
      const list = useItineraries();
      seen.push([auth.user?.uid, ids(list.items)]);
      return list;
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    server.answers[SESSION] = () => OTHER_MEMBER;
    server.answers[LIST] = () => [];
    await act(async () => {
      await auth.refresh();
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    expect(auth.user?.uid).toBe("uid-2");
    expect(
      seen.filter(([uid, items]) => uid === "uid-2" && items.length > 0),
    ).toEqual([]);
  });
});

describe("useItinerary", () => {
  it("일정을 받는다", async () => {
    const { result } = render(() => useItinerary(ID));
    await waitFor(() => expect(result.current.status).toBe("ready"));

    expect(contentIds(result.current.data)).toEqual(["a", "b"]);
  });

  it("UUID가 아니면 요청 없이 없는 일정이다", async () => {
    const { result } = render(() => useItinerary("abc"));
    await waitFor(() => expect(result.current.status).toBe("notFound"));

    await act(async () => result.current.refetch());

    expect(server.sent("get /api/v1/itineraries/abc")).toHaveLength(0);
  });

  it("비회원은 요청하지 않는다", async () => {
    server.answers[SESSION] = () => GUEST;
    const { result } = render(() => useItinerary(ID));
    await waitFor(() => expect(result.current.status).toBe("guest"));

    expect(server.sent(DETAIL)).toHaveLength(0);
  });

  it.each([
    [
      "코드가 ITINERARY_NOT_FOUND면",
      failWith("ITINERARY_NOT_FOUND"),
      "notFound",
    ],
    ["응답이 404면", failWith("", "없어요", 404), "notFound"],
    ["그 밖의 실패면", failWith("INTERNAL"), "error"],
  ])("%s %#", async (_, answer, expected) => {
    server.answers[DETAIL] = answer;
    const { result } = render(() => useItinerary(ID));
    await waitFor(() => expect(result.current.status).not.toBe("loading"));

    expect(result.current).toMatchObject({ status: expected, data: null });
  });

  it("보던 일정을 다른 기기에서 지웠으면 없는 일정이 되고, 그 밖의 실패면 남는다", async () => {
    const { result } = render(() => useItinerary(ID));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const refetch = async () => {
      act(() => result.current.refetch());
      await settle();
    };

    server.answers[DETAIL] = failWith("INTERNAL");
    await refetch();
    expect(result.current.status).toBe("ready");

    server.answers[DETAIL] = failWith("ITINERARY_NOT_FOUND", "없어요", 404);
    await refetch();
    expect(result.current).toMatchObject({ status: "notFound", data: null });
  });
});

describe("useItineraryDetail", () => {
  const card = (over: Partial<ItinerarySummary> = {}): ItinerarySummary => ({
    ...(summary(ID) as ItinerarySummary),
    duration: 0,
    ...over,
  });
  const newer = { lastModifiedAt: "2026-07-05T00:00:00" };

  it("켜기 전이나 고른 일정이 없으면 묻지 않는다", async () => {
    const { result } = render(() => [
      useItineraryDetail(card(), false),
      useItineraryDetail(null),
    ]);
    await waitFor(() => expect(auth.status).toBe("authenticated"));

    expect(result.current).toEqual([undefined, undefined]);
    expect(server.sent(DETAIL)).toHaveLength(0);
  });

  it("받으면 상세 캐시도 채워 일정이 다시 묻지 않고 열린다", async () => {
    const { result } = render(() => {
      const data = useItineraryDetail(card());
      return { data, opened: useItinerary(data ? ID : "") };
    });

    await waitFor(() => expect(result.current.opened.status).toBe("ready"));

    expect(server.sent(DETAIL)).toHaveLength(1);
  });

  it("상세 캐시가 같은 때의 것이면 묻지 않는다", async () => {
    const { result, rerender } = render(
      (isOn: boolean) => useItineraryDetail(card(), isOn),
      false as boolean,
    );
    await waitFor(() => expect(auth.status).toBe("authenticated"));
    client.setQueryData(itineraryDetailKey(UID, ID), {
      ...card(),
      days: [day(["c"])],
    });

    rerender(true);

    await waitFor(() => expect(contentIds(result.current)).toEqual(["c"]));
    expect(server.sent(DETAIL)).toHaveLength(0);
  });

  it("목록이 새로 고친 때를 주면 다시 받고, 올 때까지 앞 값을 보인다", async () => {
    const { result, rerender } = render(
      (trip: ItinerarySummary) => useItineraryDetail(trip),
      card(),
    );
    await waitFor(() => expect(contentIds(result.current)).toEqual(["a", "b"]));

    server.answers[DETAIL] = () => detail(["b", "a"], newer);
    const release = server.hold(DETAIL);
    rerender(card(newer));
    await waitFor(() => expect(server.sent(DETAIL)).toHaveLength(2));
    expect(contentIds(result.current)).toEqual(["a", "b"]);

    await release();
    await waitFor(() => expect(contentIds(result.current)).toEqual(["b", "a"]));
    expect(contentIds(cachedDetail())).toEqual(["b", "a"]);
  });

  it("다른 일정으로 바꾸면 앞 일정의 값을 보이지 않는다", async () => {
    server.answers[`get /api/v1/itineraries/${OTHER_ID}`] = () =>
      new Promise(() => {});
    const { result, rerender } = render(
      (trip: ItinerarySummary) => useItineraryDetail(trip),
      card(),
    );
    await waitFor(() => expect(result.current).not.toBeNull());

    rerender(card({ itineraryId: OTHER_ID }));

    expect(result.current).toBeUndefined();
  });

  it("받는 사이 저장한 것을 늦게 온 답으로 덮지 않는다", async () => {
    const release = server.hold(DETAIL);
    render(() => useItineraryDetail(card()));
    await waitFor(() => expect(server.sent(DETAIL)).toHaveLength(1));
    const saved = { ...card(), days: [day(["b", "a"])] };
    act(() => {
      client.setQueryData(itineraryDetailKey(UID, ID), saved);
    });

    await release();

    expect(contentIds(cachedDetail())).toEqual(["b", "a"]);
  });

  it("받는 사이 회원이 바뀌면 상세 캐시에 쓰지 않는다", async () => {
    const release = server.hold(DETAIL);
    const { result } = render(() => useItineraryDetail(card()));
    await waitFor(() => expect(server.sent(DETAIL)).toHaveLength(1));
    server.answers[SESSION] = () => GUEST;
    await act(async () => {
      await auth.refresh();
    });

    await release();

    expect(cachedDetail()).toBeUndefined();
    expect(result.current).toBeUndefined();
  });
});

describe("useModifyItinerary", () => {
  const sentBody = () =>
    server.sent(PATCH)[0].body as { title: string; days: Day[] };

  it("이름을 바꿀 때 앱에서 바뀐 장소 순서가 그대로 실린다", async () => {
    const result = await renderReady();
    act(() => {
      client.setQueryData(itineraryDetailKey(UID, ID), detail(["a", "b"]));
    });
    server.answers[DETAIL] = () => detail(["b", "a"]);

    await act(async () => {
      await result.current.modify.rename(ID, "새 이름");
    });

    expect(sentBody()).toMatchObject({
      title: "새 이름",
      region: "HADONG",
      travelDate: "2026-08-01",
      duration: 1,
    });
    expect(contentIds(sentBody() as ItineraryResponse)).toEqual(["b", "a"]);
    expect(cachedDetail()?.title).toBe("새 이름");
  });

  it("고친 장소를 저장할 때 앱에서 바뀐 이름이 그대로 실리고, 목록을 다시 받는다", async () => {
    const result = await renderReady();
    server.answers[DETAIL] = () => detail(["a", "b"], { title: "앱의 이름" });
    useTripEditStore.getState().begin(ID, [day(["b", "a"])]);

    await act(async () => {
      await result.current.modify.saveDays(ID, [day(["b", "a"])]);
    });

    expect(sentBody().title).toBe("앱의 이름");
    expect(contentIds(sentBody() as ItineraryResponse)).toEqual(["b", "a"]);
    expect(contentIds(cachedDetail())).toEqual(["b", "a"]);
    expect(useTripEditStore.getState()).toMatchObject({
      edits: {},
      saving: [],
    });
    await waitFor(() => expect(server.sent(LIST)).toHaveLength(2));
  });

  it("저장하는 동안에는 저장 중으로 두고, 또 보내지 않는다", async () => {
    const result = await renderReady();
    useTripEditStore.getState().begin(ID, [day(["b"])]);
    const release = server.hold(PATCH);
    let first: Promise<unknown> = Promise.resolve();
    act(() => {
      first = result.current.modify.saveDays(ID, [day(["b"])]);
    });
    await waitFor(() => expect(server.sent(PATCH)).toHaveLength(1));
    expect(useTripEditStore.getState().saving).toEqual([ID]);

    const error = await caught(() =>
      result.current.modify.saveDays(ID, [day(["b"])]),
    );
    expect(error).toBeInstanceOf(Error);
    expect(useTripEditStore.getState().saving).toEqual([ID]);

    await release();
    await act(async () => {
      await first;
    });
    expect(server.sent(PATCH)).toHaveLength(1);
    expect(useTripEditStore.getState().saving).toEqual([]);
  });

  it("저장하지 못하면 던지고, 고친 것과 캐시가 남는다", async () => {
    const result = await renderReady();
    client.setQueryData(itineraryDetailKey(UID, ID), detail(["a", "b"]));
    useTripEditStore.getState().begin(ID, [day(["b"])]);
    server.answers[PATCH] = failWith("INTERNAL", "저장하지 못했어요");

    const error = await caught(() =>
      result.current.modify.saveDays(ID, [day(["b"])]),
    );

    expect(error).toMatchObject({ message: "저장하지 못했어요" });
    expect(useTripEditStore.getState()).toMatchObject({
      edits: { [ID]: [day(["b"])] },
      saving: [],
    });
    expect(contentIds(cachedDetail())).toEqual(["a", "b"]);
    expect(server.sent(LIST)).toHaveLength(1);
  });

  it.each(["saveDays", "rename"] as const)(
    "%s: 보내는 사이 회원이 바뀌면 PATCH를 보내지 않는다",
    async (action) => {
      const result = await renderReady();
      const release = server.hold(DETAIL);
      let error: Promise<unknown> = Promise.resolve();
      act(() => {
        const { saveDays, rename } = result.current.modify;
        const sent =
          action === "rename" ? rename(ID, "이름") : saveDays(ID, [day(["b"])]);
        error = sent.catch((err: unknown) => err);
      });
      await waitFor(() => expect(server.sent(DETAIL)).toHaveLength(1));
      server.answers[SESSION] = () => OTHER_MEMBER;
      await act(async () => {
        await auth.refresh();
      });

      await release();

      expect(await error).toBeInstanceOf(Error);
      expect(server.sent(PATCH)).toHaveLength(0);
    },
  );

  it("토큰을 새로 받다가 다른 회원이 되면 그 토큰으로 보내지 않는다", async () => {
    const result = await renderReady();
    server.answers[DETAIL] = failWith("AUTH_EXPIRED_TOKEN", "만료", 401);
    server.answers[SESSION] = () => OTHER_MEMBER;

    const error = await caught(() => result.current.modify.rename(ID, "이름"));

    expect(error).toBeInstanceOf(Error);
    expect(server.sent(DETAIL)).toHaveLength(1);
    expect(server.sent(PATCH)).toHaveLength(0);
  });

  it("답이 오기 전에 세션이 끝나면 캐시와 고친 것을 그대로 두고, 저장 중에서는 푼다", async () => {
    const result = await renderReady();
    useTripEditStore.getState().begin(ID, [day(["b"])]);
    const release = server.hold(PATCH);
    let error: Promise<unknown> = Promise.resolve();
    act(() => {
      error = result.current.modify
        .saveDays(ID, [day(["b"])])
        .catch((err: unknown) => err);
    });
    await waitFor(() => expect(server.sent(PATCH)).toHaveLength(1));
    server.answers[SESSION] = () => GUEST;
    await act(async () => {
      await auth.refresh();
    });

    await release();

    expect(await error).toBeInstanceOf(Error);
    expect(cachedDetail()).toBeUndefined();
    expect(useTripEditStore.getState()).toMatchObject({
      edits: { [ID]: [day(["b"])] },
      saving: [],
    });
  });
});

describe("useShareItinerary", () => {
  const SHARE = `post /api/v1/itineraries/${ID}/share`;

  async function renderMember() {
    const { result } = render(useShareItinerary);
    await waitFor(() => expect(auth.status).toBe("authenticated"));
    return result;
  }

  it("서버가 준 주소가 아니라 토큰으로 이 사이트의 주소를 만든다", async () => {
    server.answers[SHARE] = () => ({
      token: "share-1",
      shareUrl: "https://api.example.com/share/share-1",
    });
    const result = await renderMember();

    await expect(result.current(ID)).resolves.toBe(
      `${window.location.origin}/share/share-1`,
    );
  });

  it.each([
    ["성공", () => ({ token: "share-1", shareUrl: "" })],
    ["실패", failWith("INTERNAL")],
  ])(
    "다른 회원이 된 뒤 온 답은 %s여도 그만둔 요청으로 던진다",
    async (_, answer) => {
      server.answers[SHARE] = answer;
      const release = server.hold(SHARE);
      const result = await renderMember();
      const error = result.current(ID).catch((err: unknown) => err);

      server.answers[SESSION] = () => OTHER_MEMBER;
      await act(async () => {
        await auth.refresh();
      });
      await release();

      expect(isAbandoned(await error)).toBe(true);
    },
  );
});

describe("useDeleteItinerary", () => {
  it("카드가 받고 있던 상세가 늦게 와도 지운 일정을 되살리지 않는다", async () => {
    const release = server.hold(DETAIL);
    const { result } = render(() => {
      const list = useItineraries();
      useItineraryDetail(list.items[0] ?? null);
      return { list, remove: useDeleteItinerary() };
    });
    await waitFor(() => expect(server.sent(DETAIL)).toHaveLength(1));

    await act(async () => {
      await result.current.remove(ID);
    });
    await release();
    await settle();

    expect(ids(result.current.list.items)).toEqual([OTHER_ID]);
    expect(cachedDetail()).toBeUndefined();
  });

  it("지우면 목록·상세·지도 기록·고치던 내용에서 빠진다", async () => {
    const result = await renderReady();
    client.setQueryData(itineraryDetailKey(UID, ID), detail(["a"]));
    useTripEditStore.getState().begin(ID, [day(["b"])]);
    const snapshot = { v: 1 as const, savedAt: 1, days: [] };
    useItineraryMapSnapshotStore.getState().set(ID, snapshot);
    useItineraryMapSnapshotStore.getState().set(OTHER_ID, snapshot);

    await act(async () => {
      await result.current.remove(ID);
    });

    await waitFor(() =>
      expect(ids(result.current.list.items)).toEqual([OTHER_ID]),
    );
    expect(cachedDetail()).toBeUndefined();
    expect(useTripEditStore.getState().edits).toEqual({});
    expect(
      Object.keys(useItineraryMapSnapshotStore.getState().snapshots),
    ).toEqual([OTHER_ID]);
  });

  it("이미 지운 일정이면(404) 성공이고 목록에서 빠진다", async () => {
    const result = await renderReady();
    server.answers[DELETE] = failWith("ITINERARY_NOT_FOUND", "없어요", 404);

    expect(await caught(() => result.current.remove(ID))).toBeUndefined();

    await waitFor(() =>
      expect(ids(result.current.list.items)).toEqual([OTHER_ID]),
    );
  });

  it("삭제가 실패하면 던지고 목록이 그대로다", async () => {
    const result = await renderReady();
    server.answers[DELETE] = failWith("INTERNAL");

    expect(await caught(() => result.current.remove(ID))).toBeInstanceOf(Error);

    expect(ids(result.current.list.items)).toEqual([ID, OTHER_ID]);
  });

  it("지우는 사이 받고 있던 목록이 지운 일정을 되살리지 않는다", async () => {
    const result = await renderReady();
    const release = server.hold(LIST);
    act(() => result.current.list.refetch());
    await waitFor(() => expect(server.sent(LIST)).toHaveLength(2));

    await act(async () => {
      await result.current.remove(ID);
    });
    await release();
    await settle();

    expect(ids(result.current.list.items)).toEqual([OTHER_ID]);
  });

  it.each([
    [ID, "idle"],
    [OTHER_ID, "saved"],
  ])(
    "방금 저장한 일정(%s)을 지웠을 때만 만든 일정을 비운다",
    async (saved, expected) => {
      const result = await renderReady();
      useItineraryDraftStore.setState({
        phase: {
          status: "saved",
          data: { ...detail(["a"]), itineraryId: saved } as ItineraryResponse,
        },
      });

      await act(async () => {
        await result.current.remove(ID);
      });

      expect(useItineraryDraftStore.getState().phase.status).toBe(expected);
    },
  );
});
