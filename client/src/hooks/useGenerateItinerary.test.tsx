import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";

import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/errors";
import { moveItem } from "@/lib/itineraryEdit";
import { apiClient } from "@/services/apiClient";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import {
  type DraftRequest,
  draftDays,
  useItineraryDraftStore,
} from "@/stores/itineraryDraftStore";
import { useSavedItinerariesStore } from "@/stores/savedItinerariesStore";
import type { BasketItem } from "@/types/basket";
import { useGenerateItinerary } from "./useGenerateItinerary";

// 로그인 확인과 스토어는 실물을 쓰고 서버만 흉내 낸다.
vi.mock("@/services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const METHODS = ["get", "post", "put", "patch", "delete"] as const;
const GENERATE = "post /api/v1/itineraries/generate";
const SAVE = "post /api/v1/itineraries";
const MODIFY = "patch /api/v1/itineraries/itinerary-1";
const SUMMARIES = "post /api/v1/contents/summaries";

const user = (uid: string) => ({
  uid,
  email: "user@example.com",
  nickname: "김여행",
  profileImageUrl: null,
  provider: "KAKAO",
  createdAt: "2026-01-01T00:00:00Z",
});
const MEMBER = { accessToken: "token-1", user: user("uid-1") };
const GUEST = { accessToken: null, user: null };

const item = (id: string): BasketItem => ({
  content: {
    id,
    name: `장소 ${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
  },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
});

const rawDay = (ids: string[]) => ({
  dayIndex: 1,
  date: "2026-08-01",
  totalTravelMinutes: null,
  totalTravelKm: null,
  dayNotes: [],
  items: ids.map((contentId, index) => ({
    contentId,
    title: `장소 ${contentId}`,
    order: index + 1,
    reason: "",
    startTime: `${10 + index}:00`,
    endTime: `${11 + index}:00`,
    notes: [],
  })),
});
const generatedData = {
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  days: [rawDay(["a", "b"])],
  adjustments: [],
};
const savedData = (ids: string[]) => ({
  itineraryId: "itinerary-1",
  title: "하동 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  lastModifiedAt: "2026-08-01T00:00:00Z",
  days: [
    {
      ...rawDay(ids),
      dayId: "day-1",
      items: rawDay(ids).items.map((raw) => ({
        ...raw,
        itemId: `saved-${raw.contentId}`,
        pinned: false,
      })),
    },
  ],
});

const request: DraftRequest = {
  region: "HADONG",
  startDate: "2026-08-01",
  nights: 0,
  companions: ["WITH_KIDS"],
  options: { mode: "STRICT", travelModes: ["CAR"] },
  items: [item("a"), item("b")],
};

const draft = () => useItineraryDraftStore.getState();
const placeIds = () =>
  draftDays(draft()).map((day) => day.items.map((i) => i.contentId));
const basketIds = () =>
  useBasketStore.getState().items.map((i) => i.content.id);

describe("useGenerateItinerary", () => {
  let calls: { key: string; body: unknown; token: unknown }[];
  let answers: Record<string, () => unknown>;

  const sent = (key: string) => calls.filter((call) => call.key === key);
  // 답을 붙들어 두었다가 원하는 때에 보낸다.
  function hold(key: string) {
    let settle = (_answer: () => unknown) => {};
    answers[key] = () =>
      new Promise((resolve) => {
        settle = (answer) =>
          resolve(new Promise((done) => done(answer())) as never);
      });
    return (answer: () => unknown) => act(async () => settle(answer));
  }
  const fail =
    (code: string, status = 401) =>
    () => {
      throw new ApiError(status, "실패했어요", code);
    };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    draft().reset();
    useDamiStore.getState().release();
    useBasketStore.getState().release();
    useSavedItinerariesStore.setState(
      useSavedItinerariesStore.getInitialState(),
      true,
    );
    useBasketStore.getState().save([item("a"), item("b")]);
    calls = [];
    answers = {
      "post /auth/session": () => MEMBER,
      "post /auth/logout": () => ({ ok: true }),
      "put /api/v1/baskets/conditions": () => ({
        basketId: "b",
        conditions: { duration: 1 },
        items: [],
      }),
      "get /api/v1/baskets": () => ({ items: [] }),
      "post /api/v1/baskets/items": () => ({}),
      [GENERATE]: () => generatedData,
      [SAVE]: () => savedData(["a", "b"]),
      [MODIFY]: () => savedData(["b", "a"]),
    };
    for (const method of METHODS) {
      const hasBody = method !== "get" && method !== "delete";
      (apiClient[method] as unknown as Mock)
        .mockReset()
        .mockImplementation(async (url: string, ...rest: unknown[]) => {
          const config = rest[hasBody ? 1 : 0] as
            | { headers?: { Authorization?: string } }
            | undefined;
          const key = `${method} ${url}`;
          calls.push({
            key,
            body: hasBody ? rest[0] : undefined,
            token: config?.headers?.Authorization,
          });
          return { data: await answers[key]() };
        });
    }
  });

  async function setup(status = "authenticated") {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let isShown = true;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    );
    // 화면은 사라져도 로그인 상태(AuthProvider)는 남는다.
    const auth = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(auth.result.current.status).toBe(status));
    const screen = renderHook(
      () => ({ auth: useAuth(), itinerary: useGenerateItinerary() }),
      { wrapper },
    );
    await waitFor(() => expect(screen.result.current.auth.status).toBe(status));
    calls = [];
    return {
      auth: () => auth.result.current,
      hook: () => screen.result.current.itinerary,
      leave: () => {
        if (isShown) screen.unmount();
        isShown = false;
      },
    };
  }

  async function setupPreview() {
    const view = await setup();
    act(() => view.hook().generate(request));
    await waitFor(() => expect(draft().phase.status).toBe("preview"));
    return view;
  }

  async function setupSavedEdit() {
    const view = await setupPreview();
    await act(async () => void (await view.hook().save("하동 여행")));
    act(() =>
      draft().edit((days) =>
        moveItem(days, days[0].dayId, days[0].items[1].itemId, "up"),
      ),
    );
    expect(placeIds()).toEqual([["b", "a"]]);
    return view;
  }

  describe("만들기", () => {
    it("조건과 바구니를 서버에 맞춘 뒤 정한 옵션으로 만들고, 바구니는 그대로 둔다", async () => {
      await setupPreview();

      expect(calls.map((call) => call.key)).toEqual([
        "put /api/v1/baskets/conditions",
        "get /api/v1/baskets",
        "post /api/v1/baskets/items",
        "post /api/v1/baskets/items",
        GENERATE,
      ]);
      expect(calls[0].body).toEqual({
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        companions: ["WITH_CHILD"],
      });
      expect(sent(GENERATE)[0]).toMatchObject({
        body: request.options,
        token: "Bearer token-1",
      });
      expect(placeIds()).toEqual([["a", "b"]]);
      expect(basketIds()).toEqual(["a", "b"]);
    });

    it("바구니를 맞추다 실패하면 만들기를 부르지 않고 오류를 남긴다", async () => {
      answers["post /api/v1/baskets/items"] = fail(
        "BASKET_LIMIT_EXCEEDED",
        400,
      );
      const { hook } = await setup();

      act(() => hook().generate(request));

      await waitFor(() =>
        expect(draft().phase).toMatchObject({
          status: "error",
          error: { code: "BASKET_LIMIT_EXCEEDED", message: "실패했어요" },
        }),
      );
      expect(sent(GENERATE)).toHaveLength(0);
      expect(draft().request).toEqual(request);
    });

    it("만드는 중에 또 불러도 요청은 한 번이다", async () => {
      const answer = hold(GENERATE);
      const { hook } = await setup();

      act(() => {
        hook().generate(request);
        hook().generate(request);
      });
      await waitFor(() => expect(sent(GENERATE)).toHaveLength(1));
      await answer(() => generatedData);

      expect(draft().phase.status).toBe("preview");
      expect(sent(GENERATE)).toHaveLength(1);
    });

    it("만드는 동안 화면이 사라져도 결과가 남는다", async () => {
      const answer = hold(GENERATE);
      const { hook, leave } = await setup();
      act(() => hook().generate(request));
      await waitFor(() => expect(sent(GENERATE)).toHaveLength(1));

      leave();
      await answer(() => generatedData);

      await waitFor(() => expect(draft().phase.status).toBe("preview"));
      expect(placeIds()).toEqual([["a", "b"]]);
    });

    it("비운 뒤에 온 늦은 결과는 버린다", async () => {
      const answer = hold(GENERATE);
      const { hook } = await setup();
      act(() => hook().generate(request));
      await waitFor(() => expect(sent(GENERATE)).toHaveLength(1));

      act(() => draft().reset());
      await answer(() => generatedData);

      expect(draft().phase.status).toBe("idle");
    });

    it("바구니를 맞추는 동안 그만두면 만들기를 부르지 않는다", async () => {
      const answer = hold("get /api/v1/baskets");
      const { hook } = await setup();
      act(() => hook().generate(request));
      await waitFor(() => expect(sent("get /api/v1/baskets")).toHaveLength(1));

      act(() => draft().reset());
      await answer(() => ({ items: [] }));

      await waitFor(() =>
        expect(sent("post /api/v1/baskets/items")).toHaveLength(2),
      );
      expect(sent(GENERATE)).toHaveLength(0);
    });
  });

  describe("비로그인", () => {
    it("서버를 부르지 않고 예시를 보이고, 만들어 달라는 요청을 남기지 않는다", async () => {
      answers["post /auth/session"] = () => GUEST;
      const { hook } = await setup("unauthenticated");

      await act(async () => hook().generate(request));

      expect(draft().phase.status).toBe("loginPreview");
      expect(placeIds()).toEqual([["a", "b"]]);
      expect(calls).toEqual([]);
      expect(sessionStorage).toHaveLength(0);
      expect(basketIds()).toEqual(["a", "b"]);
    });

    const timed = {
      ...request,
      options: { ...request.options, dayStartTimes: ["09:30"] },
    };
    const times = () =>
      draftDays(draft())[0].items.map((i) => [i.startTime, i.endTime]);

    it("바구니에 기본 머무는 시간이 없는 곳은 물어서 바구니와 같게 보인다", async () => {
      answers["post /auth/session"] = () => GUEST;
      answers[SUMMARIES] = () => ({
        items: [{ contentId: "b", region: "HADONG", defaultStayMinutes: 120 }],
      });
      const known = item("a");
      const { hook } = await setup("unauthenticated");

      act(() =>
        hook().generate({
          ...timed,
          items: [
            { ...known, content: { ...known.content, defaultStayMinutes: 30 } },
            item("b"),
          ],
        }),
      );

      await waitFor(() => expect(draft().phase.status).toBe("loginPreview"));
      expect(calls.map(({ key, body }) => [key, body])).toEqual([
        [SUMMARIES, { contentIds: ["b"] }],
      ]);
      expect(times()).toEqual([
        ["09:30", "10:00"],
        ["10:15", "12:15"],
      ]);
    });

    it("기본 머무는 시간을 받지 못해도 바구니처럼 1시간으로 예시를 보인다", async () => {
      answers["post /auth/session"] = () => GUEST;
      answers[SUMMARIES] = fail("", 503);
      const { hook } = await setup("unauthenticated");

      act(() => hook().generate(timed));

      await waitFor(() => expect(draft().phase.status).toBe("loginPreview"));
      expect(times()).toEqual([
        ["09:30", "10:30"],
        ["10:45", "11:45"],
      ]);
    });

    // 토큰이 만료되면 서버는 AUTH_EXPIRED_TOKEN을, 아예 없으면 AUTH_REQUIRED를 준다.
    it.each(["AUTH_REQUIRED", "AUTH_EXPIRED_TOKEN"])(
      "만드는 중에 세션이 끝나면(%s) 예시를 보인다",
      async (code) => {
        const { hook, auth } = await setup();
        answers["post /auth/session"] = () => GUEST;
        answers[GENERATE] = fail(code);

        act(() => hook().generate(request));

        await waitFor(() => expect(draft().phase.status).toBe("loginPreview"));
        await waitFor(() => expect(auth().status).toBe("unauthenticated"));
        expect(draft().request).toEqual(request);
        expect(sent(GENERATE)).toHaveLength(1);
        expect(sessionStorage).toHaveLength(0);
      },
    );

    it("토큰이 만료됐는데 로그인 상태를 확인하지 못했으면 예시가 아니라 오류를 보인다", async () => {
      const { hook, auth } = await setup();
      answers["post /auth/session"] = fail("", 503);
      answers[GENERATE] = fail("AUTH_EXPIRED_TOKEN");

      act(() => hook().generate(request));

      // 세션 확인은 1초 뒤에 한 번 더 해 본다.
      await waitFor(
        () =>
          expect(draft().phase).toMatchObject({
            status: "error",
            error: { code: "AUTH_EXPIRED_TOKEN" },
          }),
        { timeout: 4000 },
      );
      expect(auth().status).toBe("authenticated");
      expect(draft().request).toEqual(request);
    });
  });

  describe("저장", () => {
    it("고친 순서로 저장하고, 쓴 장소만 바구니에서 뺀다", async () => {
      const { hook } = await setupPreview();
      act(() =>
        draft().edit((days) =>
          moveItem(days, days[0].dayId, days[0].items[1].itemId, "up"),
        ),
      );
      // 그사이 다른 탭에서 한 곳을 더 담았다. 이 탭의 스토어는 모른다.
      localStorage.setItem(
        "pick-trip-basket",
        JSON.stringify([item("a"), item("b"), item("c")]),
      );

      let saved: unknown;
      await act(async () => {
        saved = await hook().save("우리 여행");
      });

      expect(sent(SAVE)).toHaveLength(1);
      expect(sent(SAVE)[0].body).toMatchObject({
        title: "우리 여행",
        region: "HADONG",
        travelDate: "2026-08-01",
        duration: 1,
        days: [
          {
            dayIndex: 1,
            items: [
              { contentId: "b", order: 0, startTime: "10:00" },
              { contentId: "a", order: 1, startTime: "11:00" },
            ],
          },
        ],
      });
      expect(saved).toMatchObject({ itineraryId: "itinerary-1" });
      expect(draft().phase).toEqual({ status: "saved", data: saved });
      expect(basketIds()).toEqual(["c"]);
      expect(useSavedItinerariesStore.getState().items).toMatchObject([
        { itineraryId: "itinerary-1", title: "하동 여행", duration: 0 },
      ]);
    });

    it("두 번 눌러도 한 번만 저장한다", async () => {
      const answer = hold(SAVE);
      const { hook } = await setupPreview();

      act(() => {
        void hook().save("하동 여행");
        void hook().save("하동 여행");
      });
      await answer(() => savedData(["a", "b"]));

      await waitFor(() => expect(draft().phase.status).toBe("saved"));
      expect(sent(SAVE)).toHaveLength(1);
    });

    it("장소를 모두 뺐으면 보내지 않는다", async () => {
      const { hook } = await setupPreview();
      act(() =>
        draft().edit((days) => days.map((day) => ({ ...day, items: [] }))),
      );

      await act(async () => {
        expect(await hook().save("하동 여행")).toBeNull();
      });

      expect(sent(SAVE)).toHaveLength(0);
      expect(draft().phase.status).toBe("preview");
    });

    it("실패하면 바구니와 일정을 그대로 두고 다시 저장할 수 있다", async () => {
      answers[SAVE] = fail("INTERNAL_ERROR", 500);
      const { hook } = await setupPreview();

      await act(async () => {
        expect(await hook().save("하동 여행")).toBeNull();
      });
      expect(draft().phase).toMatchObject({
        status: "preview",
        error: { code: "INTERNAL_ERROR" },
      });
      expect(basketIds()).toEqual(["a", "b"]);

      answers[SAVE] = () => savedData(["a", "b"]);
      await act(async () => void (await hook().save("하동 여행")));
      expect(draft().phase.status).toBe("saved");
    });

    it("저장하는 중에 세션이 끝나면 만든 일정이 남는다", async () => {
      const { hook, auth } = await setupPreview();
      answers["post /auth/session"] = () => GUEST;
      answers[SAVE] = fail("AUTH_EXPIRED_TOKEN");

      await act(async () => void (await hook().save("하동 여행")));

      await waitFor(() => expect(auth().status).toBe("unauthenticated"));
      expect(draft().phase.status).toBe("preview");
      expect(placeIds()).toEqual([["a", "b"]]);
    });

    it("세션이 끝난 뒤 같은 회원으로 이어져 저장하면 그 회원의 목록에 남긴다", async () => {
      const { hook, auth } = await setupPreview();
      answers["post /auth/session"] = () => GUEST;
      answers[SAVE] = fail("AUTH_EXPIRED_TOKEN");
      await act(async () => void (await hook().save("하동 여행")));
      await waitFor(() => expect(auth().status).toBe("unauthenticated"));

      // 다른 탭에서 다시 로그인했고, 이 탭은 저장하면서 알게 된다.
      answers["post /auth/session"] = () => MEMBER;
      answers[SAVE] = () => {
        const isMember = calls.at(-1)?.token === "Bearer token-1";
        return isMember ? savedData(["a", "b"]) : fail("AUTH_REQUIRED")();
      };
      await act(async () => void (await hook().save("하동 여행")));

      expect(draft().phase.status).toBe("saved");
      expect(useSavedItinerariesStore.getState().items).toMatchObject([
        { itineraryId: "itinerary-1" },
      ]);
    });

    it("저장하는 중에 로그아웃하면 늦게 온 응답은 화면과 바구니에 반영하지 않고, 그 회원의 목록에만 남긴다", async () => {
      const answer = hold(SAVE);
      const { hook, auth } = await setupPreview();
      let result: unknown = "아직";
      act(() => {
        void hook()
          .save("하동 여행")
          .then((value) => {
            result = value;
          });
      });
      await act(async () => auth().logout());
      useBasketStore.getState().save([item("a")]);

      await answer(() => savedData(["a", "b"]));

      await waitFor(() => expect(result).toBeNull());
      expect(draft().phase.status).toBe("idle");
      expect(basketIds()).toEqual(["a"]);
      expect(useSavedItinerariesStore.getState().items).toEqual([]);
      useSavedItinerariesStore.getState().claim("uid-1");
      expect(useSavedItinerariesStore.getState().items).toHaveLength(1);
    });

    it("그사이 다른 회원이 되었으면 앞 회원의 일정을 다시 보내지도, 목록에 넣지도 않는다", async () => {
      const { hook, auth } = await setupPreview();
      answers["post /auth/session"] = () => ({
        accessToken: "token-2",
        user: user("uid-2"),
      });
      answers[SAVE] = fail("AUTH_EXPIRED_TOKEN");

      await act(async () => {
        expect(await hook().save("하동 여행")).toBeNull();
      });

      await waitFor(() => expect(auth().user?.uid).toBe("uid-2"));
      expect(sent(SAVE)).toHaveLength(1);
      expect(draft().phase.status).toBe("idle");
      expect(useSavedItinerariesStore.getState().items).toEqual([]);
    });
  });

  describe("고친 것 저장", () => {
    it("지금 순서를 보내고 서버가 준 일정으로 맞춘다", async () => {
      const { hook } = await setupSavedEdit();

      await act(async () => {
        expect(await hook().saveChanges()).toMatchObject({
          itineraryId: "itinerary-1",
        });
      });

      expect(sent(MODIFY)[0].body).toMatchObject({
        title: "하동 여행",
        duration: 1,
        days: [{ items: [{ contentId: "b" }, { contentId: "a" }] }],
      });
      expect(draft()).toMatchObject({
        savedEdit: null,
        isSavingChanges: false,
      });
      expect(placeIds()).toEqual([["b", "a"]]);
    });

    it("저장하는 중에 또 눌러도 요청은 한 번이다", async () => {
      const answer = hold(MODIFY);
      const { hook } = await setupSavedEdit();

      act(() => {
        void hook().saveChanges();
        void hook().saveChanges();
      });
      expect(draft().isSavingChanges).toBe(true);
      await answer(() => savedData(["b", "a"]));

      await waitFor(() => expect(draft().isSavingChanges).toBe(false));
      expect(sent(MODIFY)).toHaveLength(1);
    });

    it("실패하면 까닭을 알리고, 고친 것을 둔 채 다시 저장할 수 있다", async () => {
      answers[MODIFY] = fail("INTERNAL_ERROR", 500);
      const { hook } = await setupSavedEdit();

      await act(async () => {
        expect(await hook().saveChanges()).toBeNull();
      });
      expect(hook().saveError).toMatchObject({ code: "INTERNAL_ERROR" });
      expect(draft().isSavingChanges).toBe(false);
      expect(placeIds()).toEqual([["b", "a"]]);

      answers[MODIFY] = () => savedData(["b", "a"]);
      await act(async () => void (await hook().saveChanges()));
      expect(hook().saveError).toBeNull();
      expect(draft().savedEdit).toBeNull();
    });

    it("그사이 비웠으면 늦게 온 실패를 알리지 않는다", async () => {
      const answer = hold(MODIFY);
      const { hook } = await setupSavedEdit();
      act(() => void hook().saveChanges());

      act(() => draft().reset());
      await answer(fail("INTERNAL_ERROR", 500));

      expect(hook().saveError).toBeNull();
      expect(draft().phase.status).toBe("idle");
    });
  });
});
