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
import { companionAction, dateAction } from "@/lib/dami/surfaceRules";
import damiReply from "@/test/damiReply.json";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type {
  DamiAction,
  DamiMessage,
  DamiReply,
  DamiReplyMessage,
} from "@/types/dami";
import type { Region } from "@/types/region";

vi.mock("@/services/contentService", () => ({ getContentSummaries: vi.fn() }));

const CHAT_KEY = "pick-trip-dami";
const BASKET_KEY = "pick-trip-basket";
const KEEP = "바꾸지 않았어요. 지금 바구니를 그대로 둘게요.";

// 새로고침은 모듈을 다시 읽는 것으로 흉내 낸다. 저장소만 남고 메모리는 비워진다.
let store: typeof import("@/stores/damiStore")["useDamiStore"];
let basket: typeof import("@/stores/basketStore")["useBasketStore"];
let summaries: Mock;
let ApiError: typeof import("@/lib/errors")["ApiError"];

async function openPage() {
  vi.resetModules();
  ({ useDamiStore: store } = await import("@/stores/damiStore"));
  ({ useBasketStore: basket } = await import("@/stores/basketStore"));
  // 모듈을 다시 읽으면 클래스도 새로 생겨 instanceof가 어긋나므로 함께 읽는다.
  ({ ApiError } = await import("@/lib/errors"));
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
  surface: null,
  conditions: null,
  companionNote: null,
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
const storedChat = () => JSON.parse(sessionStorage.getItem(CHAT_KEY) ?? "null");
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
  await openPage();
  chat().hydrate();
});

afterEach(() => {
  vi.restoreAllMocks();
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
    expect(chat().regionConfirm).toEqual({ region: "YEONGJU", dropCount: 1 });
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
    expect(chat().regionConfirm).toEqual({ region: "YEONGJU", dropCount: 1 });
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

    await chat().applyAction(id, pick);
    await chat().applyAction(id, companionAction("WITH_PARENTS"));
    expect(lastReply().changes).toHaveLength(2);

    await chat().send("둘", answering(reply()));
    await chat().applyAction(id, companionAction("WITH_KIDS"));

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
    chat().hydrate();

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
    chat().hydrate();

    expect(lastReply().reply).toEqual(answer);
  });

  it("답을 기다리다 새로고침하면 같은 말을 다시 보낼 수 있다", async () => {
    void chat().send("하동", {
      request: () => new Promise(() => {}),
      isGuest: true,
    });

    await openPage();
    chat().hydrate();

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
    chat().hydrate();

    expect(texts()).toEqual(["영주로", "답을 받기 전에 화면이 닫혔어요."]);
  });

  it("최근 40개 메시지만 보관한다", async () => {
    for (let i = 0; i < 25; i++) {
      await chat().send(`말${i}`, answering(reply({ text: `답${i}` })));
    }

    expect(chat().messages).toHaveLength(50);
    expect(storedChat().messages).toHaveLength(40);
    expect(storedChat().messages[0].text).toBe("말5");
    expect(chat().turns).toHaveLength(20);
  });

  it("저장 한도를 넘으면 최근 10개만 보관한다", async () => {
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key,
      value,
    ) {
      if (key === CHAT_KEY && JSON.parse(value).messages.length > 10) {
        throw new DOMException("", "QuotaExceededError");
      }
      setItem.call(this, key, value);
    });

    for (let i = 0; i < 8; i++) {
      await chat().send(`말${i}`, answering(reply({ text: `답${i}` })));
    }

    expect(chat().messages).toHaveLength(16);
    expect(storedChat().messages).toHaveLength(10);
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
    sessionStorage.setItem(CHAT_KEY, stored);
    await openPage();

    chat().hydrate();

    expect(chat()).toMatchObject({ hydrated: true, messages: [], turns: [] });
  });
});

describe("대화 주인", () => {
  const talk = () => chat().send("하동", answering(reply()));

  it("비회원 대화는 로그인한 회원이 이어받는다", async () => {
    await talk();
    await openPage();

    // /chat이 아닌 화면에서는 대화를 불러오기 전에 세션이 먼저 확인된다.
    chat().claim("uid-1");

    expect(texts()).toEqual(["하동", "답"]);
    expect(storedChat().owner).toBe("uid-1");
  });

  it("같은 회원이면 그대로, 다른 회원이면 비운다", async () => {
    chat().claim("uid-1");
    await talk();
    await openPage();
    chat().claim("uid-1");
    expect(texts()).toEqual(["하동", "답"]);

    await openPage();
    chat().claim("uid-2");
    chat().hydrate();

    expect(chat().messages).toEqual([]);
    expect(sessionStorage.getItem(CHAT_KEY)).toBeNull();
  });

  it("새 대화로 비운 뒤 비회원이 나눈 대화는 다른 회원이 이어받는다", async () => {
    chat().claim("uid-1");
    await talk();
    await openPage();
    chat().hydrate();
    chat().reset();
    await talk();

    await openPage();
    chat().claim("uid-2");

    expect(texts()).toEqual(["하동", "답"]);
  });

  it("새 대화는 조건을 비우고 바구니는 둔다", async () => {
    await chat().toggleBasket(content("a"));
    await talk();

    chat().reset();

    expect(chat().trip.region).toBeNull();
    expect(basketIds()).toEqual(["a"]);
    expect(sessionStorage.getItem(CHAT_KEY)).toBeNull();
  });

  it("로그아웃하면 저장된 대화와 보내지 않은 첫 문장도 지운다", async () => {
    await talk();
    chat().queueDraft("영주");

    chat().release();

    expect(chat()).toMatchObject({ messages: [], draft: null, owner: null });
    expect(sessionStorage.getItem(CHAT_KEY)).toBeNull();
  });
});

it("같은 안내를 연달아 말하지 않는다", () => {
  const notice = { mood: "thinking" as const, text: "안내", actions: [] };

  chat().say(notice);
  chat().say(notice);

  expect(texts()).toEqual(["안내"]);
});
