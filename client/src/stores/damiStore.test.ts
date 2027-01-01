import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import { parseDamiPlace, parseDamiSurface } from "@/lib/dami/parseSurface";
import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import { companionAction, dateAction } from "@/lib/dami/surfaceRules";
import damiReply from "@/test/damiReply.json";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type {
  DamiAction,
  DamiMessage,
  DamiReply,
  DamiReplyMessage,
  DamiStep,
} from "@/types/dami";
import type { Region } from "@/types/region";
import type { TalkOwner } from "@/types/talk";

vi.mock("@/services/contentService", () => ({ getContentSummaries: vi.fn() }));

const LEGACY_KEY = "pick-trip-dami";
const CURRENT_KEY = "pick-trip-talk-current";
const TRIP_KEY = "pick-trip-trip";
const TALK_PREFIX = "pick-trip-talk:";
const BASKET_KEY = "pick-trip-basket";
const KEEP = "바꾸지 않았어요. 지금 바구니를 그대로 둘게요.";

// 새로고침은 모듈을 다시 읽는 것으로 흉내 낸다. 저장소만 남고 메모리는 비워진다.
let store: typeof import("@/stores/damiStore")["useDamiStore"];
let basket: typeof import("@/stores/basketStore")["useBasketStore"];
let summaries: Mock;
let ApiError: typeof import("@/lib/errors")["ApiError"];
let notices: typeof import("@/stores/noticeStore")["useNoticeStore"];
let storage: typeof import("@/lib/dami/talkStorage");
let dayStart: typeof import("@/stores/dayStartStore");

async function openPage() {
  vi.resetModules();
  ({ useDamiStore: store } = await import("@/stores/damiStore"));
  ({ useBasketStore: basket } = await import("@/stores/basketStore"));
  // 모듈을 다시 읽으면 클래스도 새로 생겨 instanceof가 어긋나므로 함께 읽는다.
  ({ ApiError } = await import("@/lib/errors"));
  ({ useNoticeStore: notices } = await import("@/stores/noticeStore"));
  storage = await import("@/lib/dami/talkStorage");
  dayStart = await import("@/stores/dayStartStore");
  const service = await import("@/services/contentService");
  summaries = vi.mocked(service.getContentSummaries);
  summaries.mockReset();
}

const content = (id: string, region: Region = "HADONG"): Content => ({
  id,
  name: `장소${id}`,
  region,
  imageUrl: null,
  address: "경상도",
});
const item = (id: string, region: Region = "HADONG"): BasketItem => ({
  content: content(id, region),
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
});
const place = (id: string, region: Region = "HADONG") => ({
  content: { ...content(id, region), latitude: 35, longitude: 127 },
  reason: "",
});

const action = (over: Partial<DamiAction>): DamiAction => ({
  type: "SET_REGION",
  region: null,
  startDate: null,
  nights: null,
  companion: null,
  styles: null,
  travelModes: null,
  contentIds: null,
  priority: null,
  stayMinutes: null,
  departTime: null,
  ...over,
});
const setRegion = (region: Region) => action({ region });
const addPlaces = (...contentIds: string[]) =>
  action({ type: "ADD_PLACES", contentIds });

const reply = (over: Partial<DamiReply> = {}): DamiReply => ({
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
  ...over,
});
const surface = {
  surfaceId: "s",
  parts: [{ kind: "DatePicker" as const, id: "d" }],
  places: {},
  compareFacts: {},
};

const answering = (answer: DamiReply, isGuest = false) => ({
  request: vi.fn().mockResolvedValue(answer),
  isGuest,
});

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const chat = () => store.getState();
const texts = () =>
  chat().messages.map((m) => (m.role === "dami" ? m.reply.text : m.text));
const basketIds = () => basket.getState().items.map((i) => i.content.id);
const storedBasketIds = () =>
  JSON.parse(localStorage.getItem(BASKET_KEY) ?? "[]").map(
    (i: BasketItem) => i.content.id,
  );
const current = () => JSON.parse(sessionStorage.getItem(CURRENT_KEY) ?? "null");
const titles = (owner: TalkOwner) =>
  storage.listTalks(owner).map((talk) => talk.title);
const savedMessages = () =>
  storage.loadTalk(chat().owner, chat().talkId ?? "")?.messages ?? [];
const waiting = { request: () => new Promise<never>(() => {}), isGuest: true };
const asked = () => vi.waitFor(() => expect(chat().regionConfirm).toBeTruthy());

function lastReply(): DamiReplyMessage {
  const found = chat().messages.findLast((m: DamiMessage) => m.role === "dami");
  if (found?.role !== "dami") throw new Error("담이 답이 없다");
  return found;
}

// 다른 탭은 이 탭의 스토어를 거치지 않고 저장소만 바꾼다.
const saveInOtherTab = (items: BasketItem[]) =>
  localStorage.setItem(BASKET_KEY, JSON.stringify(items));

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  // 지난 출발일은 버려지므로 날짜를 못박는다.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 26, 12) });
  await openPage();
  chat().startGuest();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("보내기", () => {
  it("말과 답을 쌓고, 다음 요청에 이전 턴과 지금 여행 상태를 싣는다", async () => {
    basket.getState().save([item("a")]);
    await chat().send(
      " 하동 갈래 ",
      answering(reply({ places: [place("b")] })),
    );
    const next = answering(reply({ text: "두 번째 답" }));

    await chat().send("또", next);

    expect(texts()).toEqual(["하동 갈래", "답", "또", "두 번째 답"]);
    expect(next.request.mock.calls[0][0]).toMatchObject({
      message: "또",
      history: [
        {
          user: "하동 갈래",
          dami: "답",
          places: [{ contentId: "b", title: "장소b", region: "HADONG" }],
        },
      ],
      snapshot: { basket: [{ content: { id: "a" } }] },
    });
    expect(chat().pending).toBe(false);
  });

  it("빈 말은 보내지 않고, 답을 기다리는 중에는 두 번째 말을 받지 않는다", async () => {
    const wait = deferred<DamiReply>();
    const first = { request: () => wait.promise, isGuest: false };
    const second = answering(reply());

    await chat().send("  ", second);
    const sending = chat().send("하나", first);
    await chat().send("둘", second);

    expect(chat().awaitingReply).toBe(true);
    expect(second.request).not.toHaveBeenCalled();
    wait.resolve(reply());
    await sending;
    expect(texts()).toEqual(["하나", "답"]);
  });

  it("다음 말을 보내는 순간 직전 답의 부품을 그때 값으로 굳힌다", async () => {
    basket.getState().save([item("a")]);
    await chat().send("하나", answering(reply({ surface })));

    await chat().send("둘", answering(reply()));
    basket.getState().clear();

    const first = chat().messages[1];
    expect(first.role === "dami" && first.frozen?.basket).toHaveLength(1);
  });

  it("실패한 말은 말풍선을 새로 붙이지 않고 다시 보낸다", async () => {
    await chat().send("하동", {
      request: vi.fn().mockRejectedValue(new ApiError(0, "연결 확인")),
      isGuest: true,
    });
    expect(texts()).toEqual(["하동", "연결 확인"]);
    const again = answering(reply());

    await chat().retry("없는 id", again);
    expect(again.request).not.toHaveBeenCalled();
    await chat().retry(chat().messages[1].id, again);

    expect(again.request.mock.calls[0][0]).toMatchObject({
      message: "하동",
      history: [],
    });
    expect(texts()).toEqual(["하동", "답"]);
  });

  it("랜딩에서 넘긴 첫 문장은 두 번 불려도 한 번만 보낸다", async () => {
    const requester = answering(reply());
    chat().queueDraft(" 하동 당일치기 ");

    await Promise.all([
      chat().sendDraft(requester),
      chat().sendDraft(requester),
    ]);
    await chat().sendDraft(requester);

    expect(requester.request).toHaveBeenCalledTimes(1);
    expect(texts()).toEqual(["하동 당일치기", "답"]);
  });
});

describe("담이 답의 변경 적용", () => {
  it("지역·날짜·장소를 한 번에 바꾸고 변경 카드를 붙인다", async () => {
    const saves = vi.spyOn(Storage.prototype, "setItem");

    await chat().send(
      "짜 줘",
      answering(
        reply({
          places: [place("a"), place("b")],
          actions: [
            setRegion("HADONG"),
            dateAction({ startDate: "2027-01-09", nights: 1 }),
            addPlaces("a", "b"),
          ],
        }),
      ),
    );

    expect(chat().trip).toMatchObject({
      region: "HADONG",
      tripDate: { startDate: "2027-01-09", nights: 1 },
    });
    expect(storedBasketIds()).toEqual(["a", "b"]);
    expect(saves.mock.calls.filter(([key]) => key === BASKET_KEY)).toHaveLength(
      1,
    );
    expect(lastReply().changes[0].rows.map((r) => r.label)).toEqual([
      "지역",
      "여행 날짜",
      "바구니",
    ]);
  });

  it("대화와 바구니에 이미 있는 장소는 다시 조회하지 않는다", async () => {
    basket.getState().save([item("b")]);
    await chat().send("추천", answering(reply({ places: [place("a")] })));
    summaries.mockResolvedValue([content("c")]);

    await chat().send(
      "담아",
      answering(reply({ actions: [addPlaces("a", "b", "c")] })),
    );

    expect(summaries).toHaveBeenCalledExactlyOnceWith(["c"]);
    expect(basketIds()).toEqual(["b", "a", "c"]);
  });

  it("장소 조회가 실패하면 같은 답의 다른 변경도 적용하지 않는다", async () => {
    basket.getState().save([item("x", "YEONGJU")]);
    summaries.mockRejectedValue(new ApiError(500, "오류"));

    await chat().send(
      "바꿔",
      answering(reply({ actions: [setRegion("HADONG"), addPlaces("a")] })),
    );

    expect(chat().regionConfirm).toBeNull();
    expect(basketIds()).toEqual(["x"]);
    expect(chat().trip.region).toBeNull();
    expect(texts().at(-1)).toContain("아무것도 바꾸지 않았어요");
    expect(chat().pending).toBe(false);
  });

  it("바구니를 저장할 수 없으면 여행 조건도 그대로 둔다", async () => {
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key,
      value,
    ) {
      if (key === BASKET_KEY) throw new DOMException("", "QuotaExceededError");
      setItem.call(this, key, value);
    });

    await chat().send(
      "담아",
      answering(
        reply({
          places: [place("a")],
          actions: [setRegion("HADONG"), addPlaces("a")],
        }),
      ),
    );

    expect(chat().trip.region).toBeNull();
    expect(basketIds()).toEqual([]);
    expect(lastReply().changes).toEqual([]);
    expect(texts().at(-1)).toContain("아무것도 바꾸지 않았어요");
  });

  it("지금 지역과 다른 장소는 담지 않고 알린다", async () => {
    basket.getState().save([item("a")]);

    await chat().send(
      "담아",
      answering(
        reply({
          places: [place("b"), place("y", "YEONGJU")],
          actions: [addPlaces("y", "b")],
        }),
      ),
    );

    expect(basketIds()).toEqual(["a", "b"]);
    expect(texts().at(-1)).toBe("지금 지역과 다른 곳은 담지 않았어요.");
  });

  it("지역이 없으면 첫 장소의 지역을 여행 지역으로 삼는다", async () => {
    await chat().send(
      "담아",
      answering(
        reply({
          places: [place("y", "YEONGJU"), place("a")],
          actions: [addPlaces("y", "a")],
        }),
      ),
    );

    expect(chat().trip.region).toBe("YEONGJU");
    expect(basketIds()).toEqual(["y"]);
  });

  it("바뀐 것이 없으면 변경 카드를 붙이지 않는다", async () => {
    await chat().send(
      "하동",
      answering(reply({ actions: [setRegion("HADONG")] })),
    );
    await chat().send(
      "하동",
      answering(reply({ actions: [setRegion("HADONG")] })),
    );

    expect(lastReply().changes).toEqual([]);
  });
});

describe("지역 변경 확인", () => {
  const toYeongju = () =>
    answering(
      reply({
        places: [place("y", "YEONGJU")],
        actions: [setRegion("YEONGJU"), addPlaces("y")],
      }),
    );

  beforeEach(() => basket.getState().save([item("a"), item("z", "YEONGJU")]));

  it("빠질 곳 수를 묻고, 승낙하면 새 지역이 아닌 곳만 뺀다", async () => {
    const sending = chat().send("영주로", toYeongju());
    await asked();
    expect(chat().regionConfirm).toEqual({
      region: "YEONGJU",
      dropCount: 1,
      keepCount: 1,
    });
    expect(basketIds()).toEqual(["a", "z"]);
    expect(chat().pending).toBe(true);

    chat().answerRegionConfirm(true);
    await sending;

    expect(basketIds()).toEqual(["z", "y"]);
    expect(chat().trip.region).toBe("YEONGJU");
    expect(chat().regionConfirm).toBeNull();
  });

  it("거절하면 아무것도 바꾸지 않는다", async () => {
    const sending = chat().send("영주로", toYeongju());
    await asked();

    chat().answerRegionConfirm(false);
    await sending;

    expect(basketIds()).toEqual(["a", "z"]);
    expect(chat().trip.region).toBeNull();
    expect(texts().at(-1)).toBe(KEEP);
  });

  it("묻는 동안 다른 탭에서 뺀 것을 되살리지 않는다", async () => {
    const sending = chat().send("영주로", toYeongju());
    await asked();
    saveInOtherTab([item("a"), item("w", "YEONGJU")]);

    chat().answerRegionConfirm(true);
    await sending;

    expect(storedBasketIds()).toEqual(["w", "y"]);
    const [change] = lastReply().changes;
    expect(change.before.basket.map((i) => i.content.id)).toEqual(["a", "w"]);
  });

  it("묻는 동안 빠질 곳이 늘었으면 다시 묻는다", async () => {
    const sending = chat().send("영주로", toYeongju());
    await asked();
    saveInOtherTab([item("a"), item("b")]);

    chat().answerRegionConfirm(true);
    await asked();

    expect(chat().regionConfirm?.dropCount).toBe(2);
    expect(storedBasketIds()).toEqual(["a", "b"]);
    chat().answerRegionConfirm(true);
    await sending;
    expect(storedBasketIds()).toEqual(["y"]);
  });

  it("묻는 동안 다른 조작은 받지 않고 첫 확인이 그대로 남는다", async () => {
    const sending = chat().send("영주로", toYeongju());
    await asked();
    const other = answering(reply());

    await chat().send("다른 말", other);
    await chat().applyAction(lastReply().id, companionAction("WITH_KIDS"));
    expect(await chat().toggleBasket(content("q", "YECHEON"))).toBeNull();
    expect(await chat().addAll([content("q", "YECHEON")])).toBeNull();
    expect(await chat().prepareRegion("YECHEON")).toBe(false);

    expect(other.request).not.toHaveBeenCalled();
    expect(chat().trip.companion).toBeNull();
    expect(chat().regionConfirm).toEqual({
      region: "YEONGJU",
      dropCount: 1,
      keepCount: 1,
    });
    chat().answerRegionConfirm(true);
    await sending;
    expect(basketIds()).toEqual(["z", "y"]);
  });

  it.each([
    ["새 대화", () => chat().reset()],
    ["로그아웃", () => chat().release()],
  ])(
    "묻는 동안 %s로 비우면 거절로 끝나고 새 대화에 흔적이 없다",
    async (_, empty) => {
      const sending = chat().send("영주로", toYeongju());
      await asked();

      empty();
      await sending;

      expect(chat()).toMatchObject({
        regionConfirm: null,
        messages: [],
        pending: false,
      });
      expect(basketIds()).toEqual(["a", "z"]);
    },
  );
});

describe("답을 기다리는 중 비우기", () => {
  it.each([
    ["새 대화", () => chat().reset()],
    ["로그아웃", () => chat().release()],
    ["다른 회원 로그인", () => chat().claim("uid-2")],
  ])(
    "%s 뒤에 온 답은 버리고, 그사이 새로 보낸 말을 건드리지 않는다",
    async (_, empty) => {
      chat().claim("uid-1");
      const old = deferred<DamiReply>();
      const fresh = deferred<DamiReply>();
      const oldSend = chat().send("옛 말", {
        request: () => old.promise,
        isGuest: false,
      });
      empty();
      const freshSend = chat().send("새 말", {
        request: () => fresh.promise,
        isGuest: false,
      });

      old.resolve(reply({ text: "옛 답", actions: [setRegion("HADONG")] }));
      await oldSend;

      expect(texts()).toEqual(["새 말"]);
      expect(chat()).toMatchObject({ pending: true, awaitingReply: true });
      expect(chat().trip.region).toBeNull();
      fresh.resolve(reply({ text: "새 답" }));
      await freshSend;
      expect(texts()).toEqual(["새 말", "새 답"]);
    },
  );

  it("비운 뒤에 온 오류도 버린다", async () => {
    const wait = deferred<DamiReply>();
    const sending = chat().send("옛 말", {
      request: () => wait.promise,
      isGuest: false,
    });
    chat().reset();

    wait.reject(new ApiError(504, "늦어요", "DAMI_TIMEOUT"));
    await sending;

    expect(chat().messages).toEqual([]);
  });

  it("답을 기다리는 동안에는 새 대화를 시작하지 않는다", async () => {
    const wait = deferred<DamiReply>();
    const sending = chat().send("말", {
      request: () => wait.promise,
      isGuest: false,
    });

    expect(chat().newTalk()).toBe(false);
    expect(texts()).toEqual(["말"]);

    wait.resolve(reply({ actions: [setRegion("HADONG")] }));
    await sending;
    expect(texts()).toEqual(["말", "답"]);

    expect(chat().newTalk()).toBe(true);
    expect(chat().messages).toEqual([]);
    expect(chat().trip.region).toBeNull();
  });

  it("장소를 조회하는 중에 비우면 새 사용자의 바구니에 담지 않는다", async () => {
    const wait = deferred<Content[]>();
    summaries.mockReturnValue(wait.promise);
    const sending = chat().send(
      "담아",
      answering(reply({ actions: [addPlaces("a")] })),
    );
    await vi.waitFor(() => expect(summaries).toHaveBeenCalled());
    chat().release();

    wait.resolve([content("a")]);
    await sending;

    expect(basketIds()).toEqual([]);
    expect(chat().messages).toEqual([]);
  });
});

describe("되돌리기", () => {
  async function added() {
    basket.getState().save([{ ...item("a"), priority: "MUST" }]);
    await chat().send(
      "담아",
      answering(
        reply({
          places: [place("b")],
          actions: [addPlaces("b"), companionAction("WITH_KIDS")],
        }),
      ),
    );
    return lastReply().id;
  }

  it("바구니와 조건을 함께 이전으로 돌린다", async () => {
    const id = await added();

    chat().undo(id);
    chat().undo(id);

    expect(basket.getState().items).toEqual([
      { ...item("a"), priority: "MUST" },
    ]);
    expect(chat().trip.companion).toBeNull();
    expect(lastReply().changes[0].undo).toBe("undone");
  });

  it("사용자가 손으로 바꾼 뒤에는 거절하고 바꾼 것을 지킨다", async () => {
    const id = await added();
    basket.getState().setPriority("b", "SHOULD");

    chat().undo(id);

    expect(basketIds()).toEqual(["a", "b"]);
    expect(lastReply().changes[0].undo).toBe("changed");
  });

  it("다른 탭에서 바꾼 뒤에도 거절한다", async () => {
    const id = await added();
    saveInOtherTab([item("c")]);

    chat().undo(id);

    expect(storedBasketIds()).toEqual(["c"]);
    expect(lastReply().changes[0].undo).toBe("changed");
  });

  it("그 뒤로 사용자가 말했으면 되돌리지 않는다", async () => {
    const id = await added();
    await chat().send("고마워", answering(reply()));

    chat().undo(id);

    expect(basketIds()).toEqual(["a", "b"]);
  });

  it("저장에 실패하면 알리고 다시 되돌릴 수 있게 둔다", async () => {
    const id = await added();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });

    chat().undo(id);

    expect(basketIds()).toEqual(["a", "b"]);
    expect(lastReply().changes[0].undo).toBe("available");
    expect(texts().at(-1)).toContain("되돌리지 못했어요");
  });
});

describe("부품 조작", () => {
  it("활성 답의 조작만 적용하고 그 답에 변경 카드를 덧붙인다", async () => {
    await chat().send("하나", answering(reply({ surface })));
    const id = lastReply().id;
    const pick = dateAction({ startDate: "2027-01-09", nights: 0 });

    expect(await chat().applyAction(id, pick)).toBe(true);
    // 같은 날짜를 다시 골라도 이어서 말할 수 있다.
    expect(await chat().applyAction(id, pick)).toBe(true);
    await chat().applyAction(id, companionAction("WITH_PARENTS"));
    expect(lastReply().changes).toHaveLength(2);

    await chat().send("둘", answering(reply()));
    expect(await chat().applyAction(id, companionAction("WITH_KIDS"))).toBe(
      false,
    );

    expect(chat().trip).toMatchObject({
      tripDate: { startDate: "2027-01-09", nights: 0 },
      companion: "WITH_PARENTS",
    });
  });
});

describe("바구니에 담기", () => {
  it("담고 빼면서 안내 문구를 돌려준다", async () => {
    expect(await chat().toggleBasket(content("a"))).toMatch(/담았어요$/);
    expect(chat().trip.region).toBe("HADONG");
    expect(await chat().toggleBasket(content("a"))).toMatch(/뺐어요$/);
    expect(basketIds()).toEqual([]);
  });

  it("다른 지역 장소는 물어보고 지역을 바꿔 담는다. 거절하면 문구가 없다", async () => {
    basket.getState().save([item("a")]);
    const declined = chat().toggleBasket(content("y", "YEONGJU"));
    await asked();
    chat().answerRegionConfirm(false);
    expect(await declined).toBeNull();
    expect(basketIds()).toEqual(["a"]);

    const accepted = chat().toggleBasket(content("y", "YEONGJU"));
    await asked();
    chat().answerRegionConfirm(true);
    expect(await accepted).toMatch(/담았어요$/);
    expect(basketIds()).toEqual(["y"]);
    expect(chat().trip.region).toBe("YEONGJU");
  });

  // 카드에서 묻지 않고 담던 때의 바구니에는 여행과 다른 지역의 장소가 있을 수 있다.
  it.each([
    ["다른 지역만", ["y"], 0, ["b"]],
    ["섞여", ["a", "y"], 1, ["a", "b"]],
  ])(
    "여행 지역의 장소를 담아도 바구니에 %s 있으면 묻고, 정해 둔 출발 시각은 지킨다",
    async (_, had, keepCount, ids) => {
      await chat().changeConditions([
        { kind: "region", region: "HADONG" },
        { kind: "departTime", time: "10:00" },
      ]);
      basket
        .getState()
        .save(had.map((id) => item(id, id === "y" ? "YEONGJU" : "HADONG")));

      const adding = chat().toggleBasket(content("b"));
      await asked();
      expect(basketIds()).toEqual(had);
      expect(chat().regionConfirm).toEqual({
        region: "HADONG",
        dropCount: 1,
        keepCount,
      });
      chat().answerRegionConfirm(true);

      expect(await adding).toMatch(/담았어요$/);
      expect(basketIds()).toEqual(ids);
      expect(chat().trip.departTime).toBe("10:00");
      expect(chat().basketTrip.departTime).toBe("10:00");
    },
  );

  it("모두 담기는 이미 담은 곳을 빼고 세며, 다 담았으면 그렇게 알린다", async () => {
    basket.getState().save([item("a")]);
    const all = [content("a"), content("b"), content("c")];

    expect(await chat().addAll(all)).toBe("2곳을 바구니에 담았어요");
    expect(await chat().addAll(all)).toBe("이미 모두 담았어요");
    expect(basketIds()).toEqual(["a", "b", "c"]);
  });

  it("모두 담기도 지역이 바뀌면 묻고, 거절하면 그대로 둔다", async () => {
    basket.getState().save([item("a")]);
    const adding = chat().addAll([content("y", "YEONGJU")]);
    await asked();

    chat().answerRegionConfirm(false);

    expect(await adding).toBeNull();
    expect(basketIds()).toEqual(["a"]);
  });

  it("저장할 수 없으면 실패를 알린다", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });

    expect(await chat().toggleBasket(content("a"))).toContain(
      "바꾸지 못했어요",
    );
    expect(chat()).toMatchObject({ pending: false, trip: { region: null } });
  });
});

describe("일정 만들기 전 지역 정리", () => {
  it("다른 지역 장소가 없으면 묻지 않는다", async () => {
    basket.getState().save([item("a")]);

    expect(await chat().prepareRegion("HADONG")).toBe(true);
    expect(chat().pending).toBe(false);
  });

  it("승낙하면 다른 지역만 빼고, 정해 둔 출발 시각은 지킨다", async () => {
    basket.getState().save([item("a"), item("y", "YEONGJU")]);
    await chat().send(
      "9시 출발",
      answering(
        reply({
          actions: [action({ type: "SET_DEPART_TIME", departTime: "09:00" })],
        }),
      ),
    );
    const preparing = chat().prepareRegion("HADONG");
    await asked();
    chat().answerRegionConfirm(true);

    expect(await preparing).toBe(true);
    expect(basketIds()).toEqual(["a"]);
    expect(chat().trip.departTime).toBe("09:00");
  });

  it("거절하면 false고 바구니가 그대로다", async () => {
    basket.getState().save([item("a"), item("y", "YEONGJU")]);
    const preparing = chat().prepareRegion("HADONG");
    await asked();
    chat().answerRegionConfirm(false);

    expect(await preparing).toBe(false);
    expect(basketIds()).toEqual(["a", "y"]);
  });

  it("저장할 수 없으면 false고 알린다", async () => {
    basket.getState().save([item("a"), item("y", "YEONGJU")]);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });
    const preparing = chat().prepareRegion("HADONG");
    await asked();
    chat().answerRegionConfirm(true);

    expect(await preparing).toBe(false);
    expect(texts().at(-1)).toContain("아무것도 바꾸지 않았어요");
  });
});

describe("보관과 복구", () => {
  it("새로고침해도 대화·조건이 이어지고 변경을 되돌릴 수 있다", async () => {
    await chat().send(
      "담아",
      answering(
        reply({
          places: [place("a")],
          surface: {
            surfaceId: "s",
            parts: [
              { kind: "PlaceCard", id: "1", placeIds: ["a"] },
              {
                kind: "PlaceCompare",
                id: "2",
                placeIds: ["a", "a"],
                recommendId: null,
                reason: null,
              },
              { kind: "CompanionPicker", id: "3", options: ["WITH_KIDS"] },
              { kind: "AskDami", id: "4", question: "q", userMessage: "u" },
              { kind: "PlanPreview", id: "5" },
            ],
            places: { a: place("a") },
            compareFacts: { a: ["실내"] },
          },
          actions: [
            addPlaces("a"),
            dateAction({ startDate: "2027-01-09", nights: 1 }),
          ],
        }),
      ),
    );
    const before = { ...chat() };

    await openPage();
    expect(chat()).toMatchObject({ messages: [], hydrated: false });
    chat().startGuest();

    expect(chat().messages).toEqual(before.messages);
    expect(chat().turns).toEqual(before.turns);
    expect(chat().trip).toEqual(before.trip);
    chat().undo(lastReply().id);
    expect(basketIds()).toEqual([]);
  });

  it("서버가 준 실제 답도 새로고침 뒤에 그대로 이어진다", async () => {
    const answer = reply({
      places: damiReply.places.flatMap((p) => parseDamiPlace(p) ?? []),
      surface: parseDamiSurface(damiReply.a2ui),
    });
    expect(answer.places).toHaveLength(4);
    expect(answer.surface).not.toBeNull();
    await chat().send("하동 갈래", answering(answer));

    await openPage();
    chat().startGuest();

    expect(lastReply().reply).toEqual(answer);
  });

  it("답을 기다리다 새로고침하면 같은 말을 다시 보낼 수 있다", async () => {
    void chat().send("하동", {
      request: () => new Promise(() => {}),
      isGuest: true,
    });

    await openPage();
    chat().startGuest();

    expect(chat().pending).toBe(false);
    expect(texts()).toEqual(["하동", "답을 받기 전에 화면이 닫혔어요."]);
    await chat().retry(chat().messages[1].id, answering(reply()));
    expect(texts()).toEqual(["하동", "답"]);
  });

  it("변경을 적용하기 전에 새로고침하면 적용되지 않은 답을 남기지 않는다", async () => {
    basket.getState().save([item("a")]);
    void chat().send(
      "영주로",
      answering(reply({ actions: [setRegion("YEONGJU")] })),
    );
    await asked();
    chat().say({ mood: "neutral", text: "안내", actions: [] });

    await openPage();
    chat().startGuest();

    expect(texts()).toEqual(["영주로", "답을 받기 전에 화면이 닫혔어요."]);
  });

  it("최근 40개 메시지만 보관한다", async () => {
    for (let i = 0; i < 25; i++) {
      await chat().send(`말${i}`, answering(reply({ text: `답${i}` })));
    }

    expect(chat().messages).toHaveLength(50);
    expect(savedMessages()).toHaveLength(40);
    expect(savedMessages()[0]).toMatchObject({ text: "말5" });
    expect(titles(null)).toEqual(["말0"]);
    expect(chat().turns).toHaveLength(20);
  });

  it("저장 한도를 넘으면 최근 10개만 보관한다", async () => {
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key,
      value,
    ) {
      if (
        key.startsWith(TALK_PREFIX) &&
        JSON.parse(value).messages.length > 10
      ) {
        throw new DOMException("", "QuotaExceededError");
      }
      setItem.call(this, key, value);
    });

    for (let i = 0; i < 8; i++) {
      await chat().send(`말${i}`, answering(reply({ text: `답${i}` })));
    }

    expect(chat().messages).toHaveLength(16);
    expect(savedMessages()).toHaveLength(10);
  });

  it("저장소를 전혀 쓸 수 없어도 대화는 계속된다", async () => {
    const blocked = () => {
      throw new DOMException("", "SecurityError");
    };
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(blocked);
    vi.spyOn(window, "localStorage", "get").mockImplementation(blocked);
    await openPage();

    chat().claim("uid-1");
    await chat().send(
      "하동",
      answering(reply({ actions: [setRegion("HADONG")] })),
    );

    expect(texts()).toEqual(["하동", "답"]);
    expect(chat().trip.region).toBe("HADONG");
  });

  const message = { id: "1", role: "user", text: "하동" };
  const valid = {
    version: 1,
    messages: [message],
    turns: [],
    trip: {
      region: null,
      tripDate: null,
      companion: null,
      styles: [],
      travelModes: [],
      departTime: null,
    },
    owner: null,
  };
  const damiMessage = {
    id: "1",
    role: "dami",
    reply: reply(),
    changes: [],
    frozen: null,
  };
  it.each([
    ["깨진 JSON", "{"],
    ["배열", "[]"],
    ["다른 버전", JSON.stringify({ ...valid, version: 2 })],
    [
      "모르는 지역",
      JSON.stringify({ ...valid, trip: { ...valid.trip, region: "SEOUL" } }),
    ],
    ["조건 없음", JSON.stringify({ ...valid, trip: null })],
    [
      "모르는 역할",
      JSON.stringify({ ...valid, messages: [{ ...message, role: "x" }] }),
    ],
    [
      "id 없는 말",
      JSON.stringify({ ...valid, messages: [{ role: "user", text: "a" }] }),
    ],
    [
      "깨진 안내",
      JSON.stringify({
        ...valid,
        messages: [{ ...message, role: "local", mood: "sad", actions: [null] }],
      }),
    ],
    [
      "깨진 답",
      JSON.stringify({
        ...valid,
        messages: [{ ...damiMessage, reply: { ...reply(), places: [{}] } }],
      }),
    ],
    [
      "깨진 부품",
      JSON.stringify({
        ...valid,
        messages: [
          {
            ...damiMessage,
            reply: reply({
              surface: { ...surface, parts: [{ kind: "X", id: "1" }] } as never,
            }),
          },
        ],
      }),
    ],
    [
      "깨진 변경",
      JSON.stringify({
        ...valid,
        messages: [{ ...damiMessage, changes: [{ rows: [] }] }],
      }),
    ],
    [
      "깨진 턴",
      JSON.stringify({
        ...valid,
        turns: [{ user: "a", dami: null, places: [{}] }],
      }),
    ],
  ])("%s 저장본은 버리고 빈 대화로 시작한다", async (_, stored) => {
    sessionStorage.setItem(LEGACY_KEY, stored);
    await openPage();

    chat().startGuest();

    expect(chat()).toMatchObject({ hydrated: true, messages: [], turns: [] });
  });
});

describe("신고한 답", () => {
  const isReported = () =>
    chat().messages.flatMap((m) => (m.role === "dami" ? [!!m.reported] : []));

  it("새로고침해도, 지난 대화로 다시 열어도 표시가 남는다", async () => {
    await chat().send("하나", answering(reply()));
    await chat().send("둘", answering(reply()));
    const talkId = chat().talkId as string;
    chat().markReported(talkId, chat().messages[1].id);
    expect(isReported()).toEqual([true, false]);

    await openPage();
    chat().startGuest();
    expect(isReported()).toEqual([true, false]);

    chat().newTalk();
    expect(chat().openTalk(talkId)).toBe(true);
    expect(isReported()).toEqual([true, false]);
  });

  it("다시 연 대화에서 신고해도 남고, 목록의 차례와 그때의 여행은 그대로다", async () => {
    await chat().send("하나", answering(reply()));
    const talkId = chat().talkId as string;
    const before = storage.loadTalk(null, talkId);
    chat().newTalk();
    chat().openTalk(talkId);

    chat().markReported(talkId, chat().messages[1].id);
    expect(isReported()).toEqual([true]);
    const after = storage.loadTalk(null, talkId);
    expect(after).toMatchObject({
      updatedAt: before?.updatedAt,
      snapshot: before?.snapshot,
    });

    chat().newTalk();
    chat().openTalk(talkId);
    expect(isReported()).toEqual([true]);
  });

  it("보내는 사이 다른 대화로 옮겨 갔어도 신고한 대화에 적는다", async () => {
    await chat().send("하나", answering(reply()));
    const talkId = chat().talkId as string;
    const { id } = chat().messages[1];
    chat().newTalk();
    chat().markReported(talkId, id);
    chat().openTalk(talkId);
    expect(isReported()).toEqual([true]);
  });

  it("저장소가 막혀도 보고 있는 동안은 남는다", async () => {
    await chat().send("하나", answering(reply()));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });
    chat().markReported(chat().talkId as string, chat().messages[1].id);
    expect(isReported()).toEqual([true]);
  });
});

describe("대화 주인", () => {
  const talk = (text = "하동") => chat().send(text, answering(reply()));

  it("비로그인 대화는 로그인한 회원의 목록으로 옮겨 이어 간다", async () => {
    await talk();
    await openPage();

    // 로그인하고 돌아오면 비로그인으로 불러오기 전에 세션이 먼저 확인된다.
    chat().claim("uid-1");

    expect(texts()).toEqual(["하동", "답"]);
    expect(chat()).toMatchObject({ owner: "uid-1", isReopened: false });
    expect(titles("uid-1")).toEqual(["하동"]);
    expect(titles(null)).toEqual([]);
    expect(current()).toMatchObject({ owner: "uid-1", id: chat().talkId });
  });

  it("보던 비로그인 대화를 회원 칸으로 옮기지 못하면 저장하지 못했다고 알린다", async () => {
    chat().startGuest();
    await talk();
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key,
      value,
    ) {
      if (key.startsWith(`${TALK_PREFIX}uid-1:`))
        throw new DOMException("", "QuotaExceededError");
      setItem.call(this, key, value);
    });

    chat().claim("uid-1");

    expect(texts()).toEqual(["하동", "답"]);
    expect(notices.getState().notice?.text).toContain("저장하지 못했어요");
  });

  it("같은 회원이면 새로고침 뒤에도 이어지고, 다른 회원이면 비운다", async () => {
    chat().claim("uid-1");
    await talk();
    await openPage();
    chat().claim("uid-1");
    expect(texts()).toEqual(["하동", "답"]);

    await openPage();
    chat().claim("uid-2");
    chat().startGuest();

    expect(chat()).toMatchObject({ messages: [], talks: [], owner: "uid-2" });
    expect(titles("uid-1")).toEqual(["하동"]);
    expect(titles("uid-2")).toEqual([]);
  });

  it("앞 회원의 세션이 끝난 뒤 비로그인으로 나눈 대화는 다음 회원이 이어받는다", async () => {
    chat().claim("uid-1");
    await talk("앞사람");
    await openPage();
    chat().startGuest();
    expect(chat()).toMatchObject({ messages: [], talks: [] });
    await talk("비로그인");

    await openPage();
    chat().claim("uid-2");

    expect(texts()).toEqual(["비로그인", "답"]);
    expect(titles("uid-2")).toEqual(["비로그인"]);
    expect(titles("uid-1")).toEqual(["앞사람"]);
  });

  it("세션 확인이 실패해 비로그인으로 시작했어도 나중에 확인되면 그 회원의 대화로 이어진다", async () => {
    chat().claim("uid-1");
    await talk("전날 대화");
    await openPage();
    chat().startGuest();
    const wait = deferred<DamiReply>();
    const sending = chat().send("그사이 물은 말", {
      request: () => wait.promise,
      isGuest: true,
    });

    chat().claim("uid-1");
    wait.resolve(reply());
    await sending;

    expect(texts()).toEqual(["그사이 물은 말", "답"]);
    expect(titles("uid-1").toSorted()).toEqual(["그사이 물은 말", "전날 대화"]);
    expect(savedMessages()).toHaveLength(2);
    expect(titles(null)).toEqual([]);
  });

  it("확인에 실패한 동안 아무 말도 하지 않았으면 회원이 보던 대화를 연다", async () => {
    chat().claim("uid-1");
    await talk();
    await openPage();
    chat().startGuest();
    expect(chat().messages).toEqual([]);

    chat().claim("uid-1");

    expect(texts()).toEqual(["하동", "답"]);
  });

  it("답을 기다리는 동안 같은 회원으로 다시 확인돼도 그 답을 받는다", async () => {
    chat().claim("uid-1");
    const wait = deferred<DamiReply>();
    const sending = chat().send("하동", {
      request: () => wait.promise,
      isGuest: false,
    });

    chat().claim("uid-1");
    expect(chat().pending).toBe(true);
    wait.resolve(reply());
    await sending;

    expect(texts()).toEqual(["하동", "답"]);
  });

  it("세션이 끝난 뒤 보낸 말도 원래 회원의 목록에만 저장한다", async () => {
    chat().claim("uid-1");
    await talk();
    // 세션이 끝났다고 확인돼도 보던 대화는 그대로다.
    chat().startGuest();

    await chat().send("또", answering(reply(), true));

    expect(texts()).toEqual(["하동", "답", "또", "답"]);
    expect(savedMessages()).toHaveLength(4);
    expect(titles("uid-1")).toEqual(["하동"]);
    expect(titles(null)).toEqual([]);

    await openPage();
    chat().startGuest();
    expect(chat()).toMatchObject({ messages: [], talks: [] });
  });

  it("보던 화면에서 다른 회원으로 바뀌면 화면, 여행, 보내지 않은 말을 모두 비운다", async () => {
    chat().claim("uid-1");
    await chat().send(
      "하동",
      answering(reply({ actions: [setRegion("HADONG")] })),
    );
    chat().queueDraft("앞사람이 쓰던 말");

    chat().claim("uid-2");

    expect(chat()).toMatchObject({
      messages: [],
      turns: [],
      talks: [],
      draft: null,
      owner: "uid-2",
    });
    expect(chat().trip.region).toBeNull();
    expect(titles("uid-1")).toEqual(["하동"]);
    await talk("다음 사람");
    expect(titles("uid-1")).toEqual(["하동"]);
    expect(titles("uid-2")).toEqual(["다음 사람"]);
  });

  it("로그아웃하면 화면만 비우고, 돌아온 그 회원에게만 목록이 보인다", async () => {
    chat().claim("uid-1");
    await chat().send(
      "하동",
      answering(reply({ actions: [setRegion("HADONG")] })),
    );
    chat().queueDraft("영주");

    chat().release();

    expect(chat()).toMatchObject({
      messages: [],
      talks: [],
      draft: null,
      owner: null,
    });
    expect(chat().trip.region).toBeNull();
    expect(current()).toBeNull();
    chat().claim("uid-2");
    expect(chat().talks).toEqual([]);
    chat().release();
    chat().claim("uid-1");
    expect(chat().talks.map((t) => t.title)).toEqual(["하동"]);
    expect(chat().messages).toEqual([]);
  });

  it("답을 기다리다 로그아웃해도 물은 말은 그 회원의 목록에만 남는다", async () => {
    chat().claim("uid-1");
    const wait = deferred<DamiReply>();
    const sending = chat().send("하동", {
      request: () => wait.promise,
      isGuest: false,
    });
    chat().release();
    wait.resolve(reply());
    await sending;

    expect(titles(null)).toEqual([]);
    expect(chat().messages).toEqual([]);
    chat().claim("uid-1");
    expect(chat().openTalk(chat().talks[0].id)).toBe(true);
    expect(texts()).toEqual(["하동", "답을 받기 전에 화면이 닫혔어요."]);
  });

  it("탈퇴하면 그 회원의 저장된 대화까지 지운다", async () => {
    storage.saveTalk("uid-2", {
      ...(await savedTalk("다른 회원")),
      id: "other",
    });
    chat().claim("uid-1");
    await talk();

    chat().forget();

    expect(chat()).toMatchObject({ messages: [], talks: [], owner: null });
    expect(titles("uid-1")).toEqual([]);
    expect(titles("uid-2")).toEqual(["다른 회원"]);
  });

  it("다른 탭에서 세션이 끝났으면 화면을 비우되 저장된 여행은 지우지 않는다", async () => {
    chat().claim("uid-1");
    await chat().send(
      "하동",
      answering(reply({ actions: [setRegion("HADONG")] })),
    );
    localStorage.setItem(
      TRIP_KEY,
      JSON.stringify({ ...chat().trip, region: "YEONGJU" }),
    );

    chat().release("elsewhere");

    expect(chat().messages).toEqual([]);
    expect(chat().trip.region).toBe("YEONGJU");
    expect(localStorage.getItem(TRIP_KEY)).not.toBeNull();
  });
});

// 지금 대화로 한 번 묻고, 저장된 것을 꺼낸 뒤 새 대화로 돌아온다.
async function savedTalk(text: string, over: Partial<DamiReply> = {}) {
  await chat().send(text, answering(reply(over)));
  const id = chat().talkId ?? "";
  const record = storage.loadTalk(chat().owner, id);
  if (!record) throw new Error("저장되지 않았다");
  chat().newTalk();
  return record;
}

function removeUndoable(id: string): () => void {
  const undo = chat().removeTalk(id);
  if (typeof undo !== "function") throw new Error("되돌릴 수 없다");
  return undo;
}

describe("새 대화와 지난 대화", () => {
  it("새 대화는 앞 대화를 목록에 남기고 조건을 비우고 바구니는 둔다", async () => {
    await chat().toggleBasket(content("a"));
    await chat().send("하동", answering(reply()));
    const before = chat().talkId;

    expect(chat().newTalk()).toBe(true);

    expect(chat().messages).toEqual([]);
    expect(chat().talkId).not.toBe(before);
    expect(chat().talks.map((t) => t.title)).toEqual(["하동"]);
    expect(chat().trip.region).toBeNull();
    expect(basketIds()).toEqual(["a"]);
    await openPage();
    chat().startGuest();
    expect(chat().messages).toEqual([]);
  });

  it("묻지 않은 대화는 남기지 않는다", () => {
    chat().say({ mood: "neutral", text: "안내", actions: [] });

    expect(chat().talks).toEqual([]);
    expect(current()).toBeNull();
  });

  it("불러오기 전에 새 대화를 누르면, 로그인이 확인된 뒤에도 새 대화다", async () => {
    chat().claim("uid-1");
    await savedTalk("하동");
    await chat().send("영주", answering(reply()));
    await openPage();

    expect(chat().newTalk()).toBe(true);
    expect(chat().hydrated).toBe(false);
    chat().claim("uid-1");

    expect(chat().messages).toEqual([]);
    expect(titles("uid-1").toSorted()).toEqual(["영주", "하동"]);
  });

  it("불러오기 전에 보낸 말은 누구의 대화에도 넣지 않고 맡아 둔다", async () => {
    await openPage();
    const requester = answering(reply());

    await chat().send("하동", requester);
    await chat().sendDraft(requester);

    expect(requester.request).not.toHaveBeenCalled();
    expect(chat()).toMatchObject({ messages: [], draft: "하동" });
  });

  it("답을 기다리는 동안에는 다른 대화를 열거나 지금 대화를 지울 수 없다", async () => {
    const { id } = await savedTalk("지난 대화");
    const wait = deferred<DamiReply>();
    const sending = chat().send("지금 대화", {
      request: () => wait.promise,
      isGuest: true,
    });
    const now = chat().talkId ?? "";

    expect(chat().newTalk()).toBe(false);
    expect(chat().openTalk(id)).toBe(false);
    expect(chat().removeTalk(now)).toBeNull();
    expect(chat().removeAllTalks()).toBe(false);
    expect(texts()).toEqual(["지금 대화"]);
    expect(chat().talks).toHaveLength(2);

    expect(chat().removeTalk(id)).toBeInstanceOf(Function);
    expect(chat().talks).toHaveLength(1);
    wait.resolve(reply());
    await sending;
    expect(texts()).toEqual(["지금 대화", "답"]);
  });

  it("없는 대화와 다른 사람의 대화는 열지 않는다", async () => {
    const { id } = await savedTalk("비로그인");
    chat().claim("uid-1");
    chat().release();

    expect(chat().openTalk("없음")).toBe(false);
    expect(chat().openTalk(id)).toBe(false);
    expect(chat().messages).toEqual([]);
  });

  it("하동 여행 중에 영주 대화를 열어도 여행과 바구니가 그대로고, 그때의 값은 따로 준다", async () => {
    const { id } = await savedTalk("영주", {
      places: [place("y", "YEONGJU")],
      actions: [setRegion("YEONGJU"), addPlaces("y")],
    });
    basket.getState().save([item("a")]);
    await chat().send(
      "하동",
      answering(reply({ actions: [setRegion("HADONG")] })),
    );
    const { trip } = chat();

    expect(chat().openTalk(id)).toBe(true);

    expect(texts()).toEqual(["영주", "답"]);
    expect(chat()).toMatchObject({ trip, isReopened: true, talkId: id });
    expect(basketIds()).toEqual(["a"]);
    expect(chat().frozenSnapshot).toMatchObject({
      trip: { region: "YEONGJU" },
      basket: [{ content: { id: "y" } }],
    });
    expect(lastReply().tripRegion).toBe("HADONG");
  });

  it("다시 연 대화에서는 되돌리기와 부품이 아무것도 바꾸지 않는다", async () => {
    const { id } = await savedTalk("담아", {
      surface,
      places: [place("a")],
      actions: [addPlaces("a")],
    });
    chat().openTalk(id);
    const { trip } = chat();

    chat().undo(lastReply().id);
    await chat().applyAction(lastReply().id, companionAction("WITH_KIDS"));

    expect(basketIds()).toEqual(["a"]);
    expect(chat().trip).toEqual(trip);
    expect(lastReply().changes.map((c) => c.undo)).toEqual(["expired"]);
  });

  it("다시 연 대화에서 담아도 그 대화에 저장된 여행은 그대로다", async () => {
    const record = await savedTalk("하동", { places: [place("a")] });
    chat().openTalk(record.id);

    expect(await chat().toggleBasket(content("a"))).toMatch(/담았어요$/);

    expect(basketIds()).toEqual(["a"]);
    expect(storage.loadTalk(null, record.id)).toEqual(record);
    expect(chat().isReopened).toBe(true);
  });

  it("다시 연 상태는 새로고침해도 이어지고, 새로 물으면 보통 대화로 돌아온다", async () => {
    const { id, createdAt } = await savedTalk("하동", {
      surface,
      actions: [companionAction("WITH_KIDS")],
    });
    chat().openTalk(id);
    await openPage();
    chat().startGuest();
    expect(chat()).toMatchObject({ isReopened: true, talkId: id });
    expect(chat().frozenSnapshot?.trip.companion).toBe("WITH_KIDS");

    vi.setSystemTime(new Date(2026, 11, 26, 13));
    const next = answering(reply({ text: "이어서" }));
    await chat().send("또", next);

    expect(chat()).toMatchObject({
      isReopened: false,
      frozenSnapshot: null,
      talkId: id,
    });
    const first = chat().messages[1];
    // 직전 답의 부품은 지금 여행이 아니라 보이던 값으로 굳는다.
    expect(first.role === "dami" && first.frozen?.trip.companion).toBe(
      "WITH_KIDS",
    );
    expect(next.request.mock.calls[0][0]).toMatchObject({
      history: [{ user: "하동" }],
      snapshot: { trip: { companion: null } },
    });
    expect(storage.loadTalk(null, id)).toMatchObject({
      title: "하동",
      createdAt,
      updatedAt: new Date(2026, 11, 26, 13).getTime(),
    });
    await openPage();
    chat().startGuest();
    expect(chat().isReopened).toBe(false);
  });

  it("앞이 잘린 채 다시 연 대화를 이어도 제목은 처음 물은 말이다", async () => {
    for (let i = 0; i < 25; i++) {
      await chat().send(`말${i}`, answering(reply()));
    }
    const id = chat().talkId ?? "";
    chat().newTalk();
    chat().openTalk(id);

    await chat().send("이어서", answering(reply()));

    expect(titles(null)).toEqual(["말0"]);
  });

  it("말이 늘지 않으면 목록의 순서를 바꾸지 않는다", async () => {
    await chat().send(
      "담아",
      answering(reply({ places: [place("a")], actions: [addPlaces("a")] })),
    );
    const { updatedAt } = chat().talks[0];
    vi.setSystemTime(new Date(2026, 11, 26, 13));

    chat().undo(lastReply().id);
    expect(chat().talks[0].updatedAt).toBe(updatedAt);
    await chat().send("또", answering(reply()));
    expect(chat().talks[0].updatedAt).toBeGreaterThan(updatedAt);
  });

  it("끊긴 대화를 다시 보내 답을 받으면 목록의 시각이 오른다", async () => {
    void chat().send("하동", waiting);
    await openPage();
    chat().startGuest();
    const { updatedAt } = chat().talks[0];
    vi.setSystemTime(new Date(2026, 11, 26, 13));
    const wait = deferred<DamiReply>();

    const retrying = chat().retry(chat().messages[1].id, {
      request: () => wait.promise,
      isGuest: true,
    });
    vi.setSystemTime(new Date(2026, 11, 26, 14));
    wait.resolve(reply());
    await retrying;

    expect(updatedAt).toBe(new Date(2026, 11, 26, 12).getTime());
    expect(chat().talks[0].updatedAt).toBe(
      new Date(2026, 11, 26, 14).getTime(),
    );
  });

  it("지운 대화를 되돌리고, 보던 대화였으면 여행과 함께 다시 연다", async () => {
    await chat().send(
      "하동",
      answering(reply({ actions: [setRegion("HADONG")] })),
    );
    const id = chat().talkId ?? "";

    const undo = removeUndoable(id);
    expect(chat()).toMatchObject({ messages: [], talks: [] });
    expect(chat().trip.region).toBeNull();
    undo();

    expect(texts()).toEqual(["하동", "답"]);
    expect(chat()).toMatchObject({ talkId: id, isReopened: false });
    expect(chat().trip.region).toBe("HADONG");
    expect(current()).toEqual({ owner: null, id, isReopened: false });
  });

  it("보던 대화를 되돌리면 그사이 다른 탭에서 바꾼 여행 조건으로 돌아간다", async () => {
    await chat().send(
      "하동",
      answering(
        reply({
          actions: [dateAction({ startDate: "2027-01-01", nights: 1 })],
        }),
      ),
    );
    const tripDate = { startDate: "2027-05-05", nights: 2 };
    localStorage.setItem(
      TRIP_KEY,
      JSON.stringify({ ...chat().trip, tripDate }),
    );

    removeUndoable(chat().talkId ?? "")();

    expect(chat().trip.tripDate).toEqual(tripDate);
    expect(JSON.parse(localStorage.getItem(TRIP_KEY) ?? "null")).toMatchObject({
      tripDate,
    });
  });

  it("다른 탭에서 이미 지운 대화를 지우면 되돌리기 없이 목록만 맞춘다", async () => {
    const { id } = await savedTalk("지난 대화");
    await chat().send("지금 대화", answering(reply()));
    storage.removeTalk(null, id);

    expect(chat().removeTalk(id)).toBe("gone");

    expect(chat().talks.map((t) => t.title)).toEqual(["지금 대화"]);
    expect(texts()).toEqual(["지금 대화", "답"]);
  });

  it("보던 대화가 다른 탭에서 이미 지워졌으면 화면도 비운다", async () => {
    await chat().send("하동", answering(reply()));
    const id = chat().talkId ?? "";
    storage.removeTalk(null, id);

    expect(chat().removeTalk(id)).toBe("gone");

    expect(chat()).toMatchObject({ messages: [], talks: [] });
  });

  it("그사이 새로 물었으면 되돌려도 목록에만 넣는다", async () => {
    await chat().send("하동", answering(reply()));
    const undo = removeUndoable(chat().talkId ?? "");
    await chat().send("영주", answering(reply()));

    undo();
    undo();

    expect(texts()).toEqual(["영주", "답"]);
    expect(
      chat()
        .talks.map((t) => t.title)
        .toSorted(),
    ).toEqual(["영주", "하동"]);
  });

  it("다시 연 대화를 지워도 지금 여행은 그대로다", async () => {
    const { id } = await savedTalk("지난 대화");
    await chat().toggleBasket(content("a"));
    chat().openTalk(id);

    chat().removeTalk(id);

    expect(chat().messages).toEqual([]);
    expect(chat().trip.region).toBe("HADONG");
  });

  it.each([
    ["로그아웃", () => chat().release()],
    ["탈퇴", () => chat().forget()],
    ["다른 회원 로그인", () => chat().claim("uid-2")],
    ["모두 지우기", () => chat().removeAllTalks()],
  ])("%s 뒤에는 지운 대화를 되살리지 않는다", async (_, change) => {
    chat().claim("uid-1");
    await chat().send("하동", answering(reply()));
    const undo = removeUndoable(chat().talkId ?? "");

    change();
    undo();

    expect(chat()).toMatchObject({ messages: [], talks: [] });
    expect(titles("uid-1")).toEqual([]);
    expect(titles("uid-2")).toEqual([]);
    expect(titles(null)).toEqual([]);
  });

  it("모두 지우면 목록과 화면을 비우고 다른 사람의 대화는 둔다", async () => {
    const record = await savedTalk("하동");
    storage.saveTalk("uid-2", record);
    await chat().send("영주", answering(reply()));

    expect(chat().removeAllTalks()).toBe(true);

    expect(chat()).toMatchObject({ messages: [], talks: [] });
    expect(titles(null)).toEqual([]);
    expect(titles("uid-2")).toEqual(["하동"]);
    await openPage();
    chat().startGuest();
    expect(chat().messages).toEqual([]);
  });

  it("저장하지 못하면 대화는 이어지고 대화마다 한 번만 알린다", async () => {
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key,
      value,
    ) {
      if (key.startsWith(TALK_PREFIX)) {
        throw new DOMException("", "QuotaExceededError");
      }
      setItem.call(this, key, value);
    });
    const told = vi.fn();
    notices.subscribe(({ notice }) => notice && told(notice.text));

    await chat().send("하나", answering(reply()));
    await chat().send("둘", answering(reply()));

    expect(texts()).toEqual(["하나", "답", "둘", "답"]);
    expect(told).toHaveBeenCalledExactlyOnceWith(
      "이 브라우저에 대화를 저장하지 못했어요. 지금 대화는 계속할 수 있어요.",
    );
    chat().newTalk();
    await chat().send("셋", answering(reply()));
    expect(told).toHaveBeenCalledTimes(2);
  });
});

describe("같은 대화를 다른 탭에서도 볼 때", () => {
  const LATER = new Date(2026, 11, 26, 13);

  // 다른 탭에서 한 번 더 묻고 답을 받는다.
  function continueInOtherTab() {
    const talk = storage.loadTalk(null, chat().talkId ?? "");
    if (!talk) throw new Error("저장된 대화가 없다");
    vi.setSystemTime(LATER);
    const messages: DamiMessage[] = [
      ...talk.messages,
      { id: "other-1", role: "user", text: "다른 탭의 말" },
      {
        id: "other-2",
        role: "dami",
        reply: reply({ text: "다른 탭의 답" }),
        changes: [],
        frozen: null,
      },
    ];
    const next = { ...talk, messages, updatedAt: LATER.getTime() };
    storage.saveTalk(null, next);
    return next;
  }

  it.each([
    ["담기", () => chat().toggleBasket(content("a"))],
    ["안내", () => chat().say({ mood: "neutral", text: "안내", actions: [] })],
  ])(
    "그 탭에서 이어 간 뒤 여기서 %s만 하면 저장본을 덮지 않는다",
    async (_, change) => {
      await chat().send("하동", answering(reply()));
      const { id, messages } = continueInOtherTab();

      await change();
      await change();

      expect(storage.loadTalk(null, id)?.messages).toEqual(messages);
      expect(chat().talks[0].updatedAt).toBe(LATER.getTime());
    },
  );

  it("그 탭에서 지운 뒤 여기서 담아도 되살리지 않는다", async () => {
    await chat().send("하동", answering(reply()));
    storage.removeTalk(null, chat().talkId ?? "");

    await chat().toggleBasket(content("a"));
    await chat().toggleBasket(content("a"));

    expect(titles(null)).toEqual([]);
    expect(chat().talks).toEqual([]);
    expect(texts()).toEqual(["하동", "답"]);
  });

  it("그 탭에서 이어 갔어도 여기서 다시 보내면 받은 답을 저장한다", async () => {
    await chat().send("하동", {
      request: () => Promise.reject(new Error("끊김")),
      isGuest: true,
    });
    continueInOtherTab();

    await chat().retry(chat().messages[1].id, answering(reply()));

    expect(savedMessages()).toEqual(chat().messages);
    expect(texts()).toEqual(["하동", "답"]);
  });

  it("앞서 저장하지 못한 대화는 담을 때 다시 저장한다", async () => {
    const full = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("", "QuotaExceededError");
      });
    await chat().send("하동", answering(reply()));
    expect(titles(null)).toEqual([]);
    full.mockRestore();

    await chat().toggleBasket(content("a"));

    expect(titles(null)).toEqual(["하동"]);
  });
});

describe("대화를 하나만 저장하던 때의 값", () => {
  const legacy = (owner: string | null) =>
    sessionStorage.setItem(
      LEGACY_KEY,
      JSON.stringify({
        version: 1,
        messages: [{ id: "1", role: "user", text: "예전 대화" }],
        turns: [],
        trip: {
          region: "HADONG",
          tripDate: null,
          companion: null,
          styles: [],
          travelModes: [],
          departTime: null,
        },
        owner,
      }),
    );

  it.each([
    ["비로그인 → 비로그인", null, null],
    ["비로그인 → 회원", null, "uid-1"],
    ["회원 → 같은 회원", "uid-1", "uid-1"],
  ])("%s: 목록에 옮기고 조건과 함께 이어서 연다", async (_, from, to) => {
    await openPage();
    legacy(from);

    if (to) chat().claim(to);
    else chat().startGuest();

    expect(texts()[0]).toBe("예전 대화");
    expect(chat()).toMatchObject({ owner: to, isReopened: false });
    expect(chat().trip.region).toBe("HADONG");
    expect(titles(to)).toEqual(["예전 대화"]);
    expect(current()).toMatchObject({ owner: to, id: chat().talkId });
    expect(sessionStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it.each([
    ["회원 → 비로그인", null],
    ["회원 → 다른 회원", "uid-2"],
  ])("%s: 원래 주인의 목록에만 넣고 열지 않는다", async (_, to) => {
    await openPage();
    legacy("uid-1");

    if (to) chat().claim(to);
    else chat().startGuest();

    expect(chat()).toMatchObject({ messages: [], talks: [], owner: to });
    expect(chat().trip.region).toBeNull();
    expect(titles(to)).toEqual([]);
    expect(titles("uid-1")).toEqual(["예전 대화"]);
  });
});

describe("지도 범위", () => {
  const mapView = { south: 35, west: 127, north: 36, east: 128 };
  const failing = () => ({
    request: vi.fn().mockRejectedValue(new ApiError(0, "연결 확인")),
    isGuest: true,
  });
  const sentView = (requester: { request: Mock }) =>
    requester.request.mock.calls[0][0].mapView ?? null;

  it("넘겼을 때만 싣고 내 말에 남긴다", async () => {
    const withView = answering(reply());
    const without = answering(reply());

    await chat().send("이 근처", withView, { mapView });
    await chat().send("또", without);

    expect(sentView(withView)).toEqual(mapView);
    expect(sentView(without)).toBeNull();
    expect(chat().messages[0]).toMatchObject({
      sentFrom: { mapView, region: null },
    });
    expect(chat().messages[2]).not.toHaveProperty("sentFrom");
  });

  it("다른 화면에서 넘긴 첫 문장에는 범위가 없다", async () => {
    const requester = answering(reply());
    chat().queueDraft("하동");

    await chat().sendDraft(requester);

    expect(sentView(requester)).toBeNull();
    expect(chat().messages[0]).not.toHaveProperty("sentFrom");
  });

  it("답을 기다리다 새로고침해도 처음 보낸 범위로 다시 보낸다", async () => {
    void chat().send("이 근처", waiting, { mapView });
    await openPage();
    chat().startGuest();
    expect(texts()).toEqual(["이 근처", "답을 받기 전에 화면이 닫혔어요."]);
    const again = answering(reply());

    await chat().retry(chat().messages[1].id, again);

    expect(again.request.mock.calls[0][0].message).toBe("이 근처");
    expect(sentView(again)).toEqual(mapView);
    expect(texts()).toEqual(["이 근처", "답"]);
  });

  it("그사이 여행 지역이 바뀌었으면 범위를 빼고 다시 보낸다", async () => {
    await chat().send("이 근처", failing(), { mapView });
    await chat().changeConditions([{ kind: "region", region: "YEONGJU" }]);
    const again = answering(reply());

    await chat().retry(chat().messages[1].id, again);

    expect(again.request).toHaveBeenCalledTimes(1);
    expect(sentView(again)).toBeNull();
  });
});

describe("조건 고치기", () => {
  it("변경 카드 없이 바꾸고 true를 준다. 바꿀 것이 없어도 이어서 물을 수 있다", async () => {
    await chat().send("하나", answering(reply()));

    expect(
      await chat().changeConditions([
        { kind: "companion", companion: "WITH_PARENTS" },
      ]),
    ).toBe(true);
    expect(await chat().changeConditions([])).toBe(true);

    expect(chat().trip.companion).toBe("WITH_PARENTS");
    expect(lastReply().changes).toEqual([]);
    expect(texts()).toEqual(["하나", "답"]);
  });

  it("지역 변경을 그만두면 false고 아무것도 바꾸지 않는다", async () => {
    basket.getState().save([item("a")]);
    const changing = chat().changeConditions([
      { kind: "region", region: "YEONGJU" },
    ]);
    await asked();
    expect(chat().isMoving).toBe(false);
    chat().answerRegionConfirm(false);

    expect(await changing).toBe(false);
    expect(basketIds()).toEqual(["a"]);
    expect(chat().trip.region).toBeNull();
    expect(chat().messages).toEqual([]);
  });

  it("다른 일을 하는 중이거나 저장하지 못하면 false다", async () => {
    basket.getState().save([item("a")]);
    void chat().send("말", waiting);
    expect(await chat().changeConditions([])).toBe(false);
    chat().reset();

    vi.spyOn(basket.getState(), "save").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });
    const changing = chat().changeConditions([
      { kind: "region", region: "YEONGJU" },
    ]);
    await asked();
    chat().answerRegionConfirm(true);

    expect(await changing).toBe(false);
    expect(texts().at(-1)).toContain("아무것도 바꾸지 않았어요");
  });
});

describe("지금 여행", () => {
  it("다른 탭이 바꾼 여행을 옛 값으로 덮지 않는다", async () => {
    await chat().toggleBasket(content("a"));
    localStorage.setItem(
      TRIP_KEY,
      JSON.stringify({ ...chat().trip, companion: "WITH_KIDS" }),
    );

    await chat().changeConditions([{ kind: "travelModes", modes: ["CAR"] }]);

    expect(JSON.parse(localStorage.getItem(TRIP_KEY) ?? "null")).toMatchObject({
      region: "HADONG",
      companion: "WITH_KIDS",
      travelModes: ["CAR"],
    });
    expect(chat().trip.companion).toBe("WITH_KIDS");
  });

  it("브라우저를 닫아도 남고, 지난 출발일은 버린다", async () => {
    await chat().changeConditions([
      { kind: "region", region: "HADONG" },
      { kind: "tripDate", tripDate: { startDate: "2026-12-27", nights: 1 } },
    ]);
    sessionStorage.clear();
    vi.setSystemTime(new Date(2026, 11, 28, 9));
    await openPage();
    chat().startGuest();

    expect(chat().trip).toMatchObject({ region: "HADONG", tripDate: null });
  });
});

describe("담이가 보는 값과 바구니가 보는 값", () => {
  const JAN_9 = { startDate: "2027-01-09", nights: 1 };
  const full: DamiStep[] = [
    { kind: "region", region: "HADONG" },
    { kind: "tripDate", tripDate: JAN_9 },
    { kind: "companion", companion: "WITH_KIDS" },
    { kind: "styles", styles: ["LESS_WALKING"] },
    { kind: "travelModes", modes: ["TRANSIT"] },
    { kind: "departTime", time: "10:00" },
  ];
  const all = {
    region: "HADONG",
    tripDate: JAN_9,
    companion: "WITH_KIDS",
    companionNote: null,
    styles: ["LESS_WALKING"],
    travelModes: ["TRANSIT"],
    departTime: "10:00",
  };
  const tastes = {
    ...EMPTY_TRIP,
    styles: ["LESS_WALKING"],
    travelModes: ["TRANSIT"],
  };

  // 조건을 모두 정한 뒤 새 대화를 시작한다.
  async function startOver() {
    await chat().changeConditions(full);
    chat().newTalk();
  }

  it("새 대화에서 담이는 스타일과 이동수단만 보고, 바구니에는 모두 남는다", async () => {
    await chat().changeConditions(full);
    expect(chat()).toMatchObject({ trip: all, basketTrip: all });

    expect(chat().newTalk()).toBe(true);

    expect(chat().trip).toEqual(tastes);
    expect(chat().basketTrip).toEqual(all);
    await openPage();
    chat().startGuest();
    expect(chat().trip).toEqual(tastes);
    expect(chat().basketTrip).toEqual(all);
  });

  it("담이에게는 이 대화에서 정한 값만 보낸다", async () => {
    await startOver();
    const requester = answering(reply());

    await chat().send("추천해 줘", requester);

    const { snapshot } = requester.request.mock.calls[0][0];
    expect(snapshot).toEqual({ trip: tastes, basket: [] });
  });

  it.each([
    ["로그아웃", () => chat().release()],
    ["탈퇴", () => chat().forget()],
    ["다른 회원 로그인", () => chat().claim("uid-2")],
  ])("%s하면 둘 다 비운다", async (_, leave) => {
    chat().claim("uid-1");
    await startOver();

    leave();

    expect(chat()).toMatchObject({ trip: EMPTY_TRIP, basketTrip: EMPTY_TRIP });
  });

  it.each<[string, DamiStep, typeof JAN_9 | null]>([
    ["빼면", { kind: "clearTripDate" }, null],
    [
      "바꾸면",
      { kind: "tripDate", tripDate: { startDate: "2027-02-01", nights: 0 } },
      { startDate: "2027-02-01", nights: 0 },
    ],
  ])(
    "새 대화에서 날짜를 %s 옛 날짜와 옛 출발 시각이 바구니에 다시 나오지 않는다",
    async (_, step, tripDate) => {
      await startOver();

      expect(await chat().changeConditions([step])).toBe(true);

      expect(chat().basketTrip).toEqual({ ...all, tripDate, departTime: null });
      await openPage();
      chat().startGuest();
      expect(chat().basketTrip).toEqual({ ...all, tripDate, departTime: null });
    },
  );

  it("새 대화에서 담이가 같은 지역과 날짜를 정하면 바구니의 출발 시각을 지킨다", async () => {
    await startOver();

    await chat().send(
      "하동 1월 9일",
      answering(reply({ actions: [setRegion("HADONG"), dateAction(JAN_9)] })),
    );

    expect(chat().trip).toMatchObject({
      region: "HADONG",
      tripDate: JAN_9,
      departTime: null,
    });
    expect(chat().basketTrip).toEqual(all);
  });

  it("빈 바구니에 다른 지역을 담으면 바구니의 지역도 따라가고 옛 출발 시각은 버린다", async () => {
    await startOver();

    await chat().toggleBasket(content("y", "YEONGJU"));

    expect(chat().regionConfirm).toBeNull();
    expect(chat().trip.region).toBe("YEONGJU");
    expect(chat().basketTrip).toEqual({
      ...all,
      region: "YEONGJU",
      departTime: null,
    });
  });

  it("지역보다 먼저 정한 출발 시각은 장소를 담아도 두 값에 남는다", async () => {
    await startOver();

    await chat().send(
      "9시에 나설래. 여기 담아",
      answering(
        reply({
          places: [place("y", "YEONGJU")],
          actions: [
            action({ type: "SET_DEPART_TIME", departTime: "09:00" }),
            addPlaces("y"),
          ],
        }),
      ),
    );

    expect(chat().trip).toMatchObject({
      region: "YEONGJU",
      departTime: "09:00",
    });
    expect(chat().basketTrip).toMatchObject({
      region: "YEONGJU",
      departTime: "09:00",
    });
  });

  it("지역 없이 정해 둔 바구니의 출발 시각은 처음 담아도 남는다", async () => {
    await chat().changeConditions([{ kind: "departTime", time: "10:00" }]);
    chat().newTalk();

    await chat().toggleBasket(content("a"));

    expect(chat().trip).toMatchObject({ region: "HADONG", departTime: null });
    expect(chat().basketTrip).toMatchObject({
      region: "HADONG",
      departTime: "10:00",
    });
  });

  it("새 대화에서 말로 들은 동행은 바구니에 남은 동행을 대신한다", async () => {
    await startOver();

    await chat().send(
      "친구들과 갈래",
      answering(reply({ companionNote: "친구들과" })),
    );

    const heard = { companion: null, companionNote: "친구들과" };
    expect(chat()).toMatchObject({ trip: heard, basketTrip: heard });
  });

  it("바구니에서 고친 조건은 담이도 정한 것으로 본다", async () => {
    await startOver();

    await chat().changeConditions(
      [{ kind: "companion", companion: "WITH_PARENTS" }],
      { isQuiet: true },
    );

    expect(chat().trip).toEqual({ ...tastes, companion: "WITH_PARENTS" });
    expect(chat().basketTrip).toEqual({ ...all, companion: "WITH_PARENTS" });
  });

  it("되돌리면 바구니의 여행도 그 답 이전으로 돌아간다", async () => {
    await startOver();
    await chat().send(
      "2월로",
      answering(
        reply({
          actions: [dateAction({ startDate: "2027-02-01", nights: 2 })],
        }),
      ),
    );
    expect(chat().basketTrip).toMatchObject({ departTime: null });
    await openPage();
    chat().startGuest();

    chat().undo(lastReply().id);

    expect(lastReply().changes[0].undo).toBe("undone");
    expect(chat()).toMatchObject({ trip: tastes, basketTrip: all });
  });

  it("바구니에서만 바뀐 것도 되돌리기로 덮지 않는다", async () => {
    await startOver();
    await chat().send(
      "담아",
      answering(reply({ places: [place("a")], actions: [addPlaces("a")] })),
    );
    await chat().changeConditions([{ kind: "companion", companion: null }]);

    chat().undo(lastReply().id);

    expect(lastReply().changes[0].undo).toBe("changed");
    expect(basketIds()).toEqual(["a"]);
    expect(chat().basketTrip.companion).toBeNull();
  });

  it("바구니의 여행이 없는 옛 기록은 담이의 값과 같게 돌린다", async () => {
    await chat().changeConditions([{ kind: "region", region: "HADONG" }]);
    await chat().send(
      "1월 9일",
      answering(reply({ actions: [dateAction(JAN_9)] })),
    );
    store.setState({
      messages: chat().messages.map((m) =>
        m.role === "dami"
          ? {
              ...m,
              changes: m.changes.map(
                ({ basketTripBefore: _b, basketTripAfter: _a, ...old }) => old,
              ),
            }
          : m,
      ),
    });

    chat().undo(lastReply().id);

    const before = { ...EMPTY_TRIP, region: "HADONG" };
    expect(chat()).toMatchObject({ trip: before, basketTrip: before });
  });

  it("대화를 지우면 새 대화와 같고, 되돌리면 지우기 직전의 값이다", async () => {
    await chat().changeConditions(full);
    await chat().send("하동", answering(reply()));

    const undo = removeUndoable(chat().talkId ?? "");
    expect(chat()).toMatchObject({ trip: tastes, basketTrip: all });

    undo();
    expect(chat()).toMatchObject({ trip: all, basketTrip: all });
  });

  it("지운 뒤 조건을 고쳤으면 되돌려도 고친 것을 지킨다", async () => {
    await chat().changeConditions(full);
    await chat().send("하동", answering(reply()));
    const undo = removeUndoable(chat().talkId ?? "");
    await chat().changeConditions([
      { kind: "companion", companion: "WITH_PARENTS" },
    ]);

    undo();

    expect(texts()).toEqual(["하동", "답"]);
    expect(chat().trip).toEqual({ ...tastes, companion: "WITH_PARENTS" });
    expect(chat().basketTrip.companion).toBe("WITH_PARENTS");
  });

  it("대화를 모두 지워도 바구니의 여행은 남는다", async () => {
    await chat().changeConditions(full);
    await chat().send("하동", answering(reply()));

    chat().removeAllTalks();

    expect(chat()).toMatchObject({ trip: tastes, basketTrip: all });
  });

  it("다른 지역만 뺄 때는 바구니의 지역이면 출발 시각을 지키고, 옮기면 버린다", async () => {
    await startOver();
    // 예전에는 여러 지역을 섞어 담을 수 있었다. 첫 장소가 바구니의 지역이 아니다.
    const mixed = [item("y", "YEONGJU"), item("a")];
    basket.getState().save(mixed);
    const keeping = chat().prepareRegion("HADONG");
    await asked();
    expect(chat().regionConfirm).toMatchObject({ dropCount: 1, keepCount: 1 });
    chat().answerRegionConfirm(true);
    expect(await keeping).toBe(true);
    expect(basketIds()).toEqual(["a"]);
    expect(chat().trip.region).toBe("HADONG");
    expect(chat().basketTrip).toEqual(all);

    basket.getState().save(mixed);
    const moving = chat().prepareRegion("YEONGJU");
    await asked();
    chat().answerRegionConfirm(true);
    expect(await moving).toBe(true);
    expect(basketIds()).toEqual(["y"]);
    expect(chat().basketTrip).toEqual({
      ...all,
      region: "YEONGJU",
      departTime: null,
    });
  });

  it("바구니의 지역이 담은 곳과 다르면 뺄 곳이 없어도 지역을 맞춘다", async () => {
    await chat().changeConditions([{ kind: "region", region: "YEONGJU" }]);
    basket.getState().save([item("a")]);

    expect(await chat().prepareRegion("HADONG")).toBe(true);

    expect(chat().trip.region).toBe("HADONG");
    expect(chat().basketTrip.region).toBe("HADONG");
  });

  describe("둘째 날부터의 출발 시각", () => {
    const times = () => dayStart.useDayStartStore.getState().times;
    beforeEach(async () => {
      await chat().changeConditions(full);
      await chat().toggleBasket(content("a"));
      dayStart.useDayStartStore
        .getState()
        .set(dayStart.tripKeyOf(chat().basketTrip), ["11:00"]);
    });

    it("날짜나 지역을 바꾸면 비우고, 그 밖의 조건이나 새 대화에는 남는다", async () => {
      await chat().changeConditions([{ kind: "companion", companion: null }]);
      await chat().toggleBasket(content("b"));
      chat().newTalk();
      expect(times()).toEqual(["11:00"]);

      await chat().changeConditions([{ kind: "clearTripDate" }]);
      expect(times()).toEqual([]);
    });

    it("지역을 바꾸지 않기로 하면 남고, 바꾸면 비운다", async () => {
      const declined = chat().toggleBasket(content("y", "YEONGJU"));
      await asked();
      chat().answerRegionConfirm(false);
      await declined;
      expect(times()).toEqual(["11:00"]);

      const accepted = chat().toggleBasket(content("y", "YEONGJU"));
      await asked();
      chat().answerRegionConfirm(true);
      await accepted;
      expect(times()).toEqual([]);
    });
  });
});

describe("답을 기다리는 동안", () => {
  function sendWaiting(text = "담아 줘") {
    const wait = deferred<DamiReply>();
    const sending = chat().send(text, {
      request: () => wait.promise,
      isGuest: true,
    });
    const answer = async (over: Partial<DamiReply>) => {
      wait.resolve(reply(over));
      await sending;
    };
    return { answer };
  }

  it("강제로 새 대화를 시작하면 늦은 답이 바구니와 여행을 바꾸지 않는다", async () => {
    basket.getState().save([item("a")]);
    const { answer } = sendWaiting("하동");

    expect(chat().newTalk({ isForced: true })).toBe(true);
    expect(chat()).toMatchObject({ messages: [], pending: false });
    await answer({
      places: [place("b")],
      actions: [addPlaces("b"), companionAction("WITH_KIDS")],
    });

    expect(basketIds()).toEqual(["a"]);
    expect(chat().trip.companion).toBeNull();
    expect(chat().basketTrip.companion).toBeNull();
    expect(chat().messages).toEqual([]);
    expect(titles(null)).toEqual(["하동"]);
  });

  it("담기는 막고 빼기는 바로 한다", async () => {
    basket.getState().save([item("a"), item("b")]);
    const { answer } = sendWaiting();

    expect(await chat().toggleBasket(content("c"))).toBeNull();
    expect(await chat().toggleBasket(content("a"))).toMatch(/뺐어요$/);

    expect(storedBasketIds()).toEqual(["b"]);
    expect(chat()).toMatchObject({ pending: true, awaitingReply: true });
    await answer({});
    expect(basketIds()).toEqual(["b"]);
  });

  it("빼지 못하면 알리고 그대로 둔다", async () => {
    basket.getState().save([item("a"), item("b")]);
    void chat().send("말", waiting);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });

    expect(await chat().toggleBasket(content("a"))).toContain(
      "바꾸지 못했어요",
    );
    expect(basketIds()).toEqual(["a", "b"]);
  });

  it("그사이 뺀 곳은 답이 담으라고 해도 돌아오지 않고, 새로 고른 곳만 담는다", async () => {
    basket.getState().save([item("a"), item("b")]);
    const { answer } = sendWaiting();
    await chat().toggleBasket(content("a"));

    await answer({ places: [place("c")], actions: [addPlaces("a", "b", "c")] });

    expect(summaries).not.toHaveBeenCalled();
    expect(basketIds()).toEqual(["b", "c"]);
  });

  it("지역을 묻는 동안 뺀 곳도, 다시 보낸 말의 답도 마찬가지다", async () => {
    basket.getState().save([item("a"), item("z", "YEONGJU")]);
    await chat().send("영주로", {
      request: () => Promise.reject(new Error("끊김")),
      isGuest: true,
    });
    const retrying = chat().retry(
      chat().messages[1].id,
      answering(
        reply({
          places: [place("y", "YEONGJU")],
          actions: [setRegion("YEONGJU"), addPlaces("z", "y")],
        }),
      ),
    );
    await asked();
    await chat().toggleBasket(content("z", "YEONGJU"));
    chat().answerRegionConfirm(true);
    await retrying;

    expect(basketIds()).toEqual(["y"]);
  });
});

describe("대화가 아닌 화면에서 바꿀 때", () => {
  it.each([
    [
      "조건",
      () =>
        chat().changeConditions([{ kind: "region", region: "YEONGJU" }], {
          isQuiet: true,
        }),
    ],
    ["지역 정리", () => chat().prepareRegion("YEONGJU", { isQuiet: true })],
  ])("%s 바꾸기가 실패하면 말풍선 대신 알림으로 알린다", async (_, change) => {
    basket.getState().save([item("a")]);
    vi.spyOn(basket.getState(), "save").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });
    const changing = change();
    await asked();
    chat().answerRegionConfirm(true);

    expect(await changing).toBe(false);
    expect(chat().messages).toEqual([]);
    expect(notices.getState().notice?.text).toContain("바꾸지 못했어요");
  });
});

describe("답에 남기는 것", () => {
  it("적용한 뒤의 여행 지역과, 그 action이 바꾼 줄의 이유를 남긴다", async () => {
    await chat().send(
      "하동",
      answering(
        reply({
          places: [place("a")],
          actions: [
            action({ region: "HADONG", reason: "차밭이 있어요" }),
            action({
              type: "ADD_PLACES",
              contentIds: ["a"],
              reason: "걷기 좋아요",
            }),
            // 받지 않는 값이라 적용되지 않는다.
            action({
              type: "SET_DEPART_TIME",
              departTime: "99:00",
              reason: "일찍 나서요",
            }),
            companionAction("WITH_KIDS"),
          ],
        }),
      ),
    );

    expect(lastReply().tripRegion).toBe("HADONG");
    expect(lastReply()).not.toHaveProperty("declined");
    expect(lastReply().changes[0].rows.map((r) => [r.label, r.reason])).toEqual(
      [
        ["지역", "차밭이 있어요"],
        ["동행", undefined],
        ["바구니", "걷기 좋아요"],
      ],
    );
  });

  it("담기와 빼기의 이유는 한 줄에 잇고, 장소마다 바꾼 것은 그 장소의 줄에 붙인다", async () => {
    basket.getState().save([item("a"), item("b")]);

    await chat().send(
      "바꿔",
      answering(
        reply({
          places: [place("c")],
          actions: [
            { ...addPlaces("c"), reason: "가까워요" },
            action({
              type: "REMOVE_PLACE",
              contentIds: ["b"],
              reason: "쉬는 날이에요",
            }),
            action({
              type: "SET_STAY_MINUTES",
              contentIds: ["a"],
              stayMinutes: 60,
              reason: "작은 곳이에요",
            }),
          ],
        }),
      ),
    );

    expect(lastReply().changes[0].rows.map((r) => [r.label, r.reason])).toEqual(
      [
        ["바구니", "가까워요 쉬는 날이에요"],
        ["장소a 머무는 시간", "작은 곳이에요"],
      ],
    );
  });

  it("지역을 바꾸지 않기로 했으면 표시하고, 말로 들은 동행도 버린다", async () => {
    basket.getState().save([item("a")]);
    const sending = chat().send(
      "영주로",
      answering(
        reply({
          actions: [setRegion("YEONGJU")],
          companionNote: "친구들과",
        }),
      ),
    );
    await asked();
    expect(chat().isMoving).toBe(true);
    // 그만뒀다는 표시가 붙기 전에 풀리면 그사이 그 답의 핀으로 지도가 옮겨 간다.
    const early: boolean[] = [];
    const unsubscribe = store.subscribe(({ isMoving, messages }) => {
      const reply = messages.findLast((m) => m.role === "dami");
      if (!isMoving) early.push(reply?.role === "dami" && !!reply.declined);
    });
    chat().answerRegionConfirm(false);
    await sending;
    unsubscribe();
    expect(early).not.toContain(false);

    expect(chat().isMoving).toBe(false);
    expect(lastReply()).toMatchObject({ declined: true, tripRegion: "HADONG" });
    expect(chat().trip.companionNote).toBeNull();
  });

  it("지역을 바꾸는 답이면 장소를 더 받는 동안에도 아직 옮기지 않은 것으로 본다", async () => {
    basket.getState().save([item("a")]);
    const loading = deferred<Content[]>();
    summaries.mockReturnValueOnce(loading.promise);
    const sending = chat().send(
      "영주로",
      answering(
        reply({ actions: [setRegion("YEONGJU"), addPlaces("unknown")] }),
      ),
    );
    await vi.waitFor(() => expect(texts()).toHaveLength(2));

    expect(chat().regionConfirm).toBeNull();
    expect(chat().isMoving).toBe(true);
    loading.resolve([]);
    await asked();
    chat().answerRegionConfirm(true);
    await sending;
    expect(chat()).toMatchObject({ isMoving: false });
    expect(chat().trip.region).toBe("YEONGJU");
  });

  it("고를 말에 없는 동행은 여행에 남기고, 동행을 고르면 비운다", async () => {
    await chat().send(
      "친구들과",
      answering(reply({ companionNote: "친구들과" })),
    );
    expect(chat().trip.companionNote).toBe("친구들과");
    expect(lastReply().changes[0].rows).toEqual([
      { label: "동행", before: "정하지 않음", after: "친구들과" },
    ]);

    await chat().send(
      "아이도",
      answering(
        reply({
          actions: [companionAction("WITH_KIDS")],
          companionNote: "친구들과",
        }),
      ),
    );
    expect(chat().trip).toMatchObject({
      companion: "WITH_KIDS",
      companionNote: null,
    });
  });
});

it("같은 안내를 연달아 말하지 않는다", () => {
  const notice = { mood: "thinking" as const, text: "안내", actions: [] };

  chat().say(notice);
  chat().say(notice);

  expect(texts()).toEqual(["안내"]);
});
