import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import { MAX_TALKS } from "@/lib/dami/talks";
import type { DamiMessage } from "@/types/dami";
import type { TalkOwner, TalkRecord } from "@/types/talk";
import {
  clearTalks,
  listTalks,
  loadTalk,
  moveGuestTalks,
  readCurrentTalk,
  removeTalk,
  saveTalk,
  takeLegacyChat,
  writeCurrentTalk,
} from "./talkStorage";

const LEGACY_KEY = "pick-trip-dami";

const user = (id: string, text = "말"): DamiMessage => ({
  id,
  role: "user",
  text,
});

const talk = (
  id: string,
  updatedAt = 1,
  over: Partial<TalkRecord> = {},
): TalkRecord => ({
  id,
  title: `제목 ${id}`,
  region: "HADONG",
  placeCount: 2,
  thumb: { imageUrl: null, category: "FOOD" },
  createdAt: 1,
  updatedAt,
  messages: [user("1")],
  turns: [{ user: "말", dami: "답", places: [] }],
  snapshot: { trip: EMPTY_TRIP, basket: [] },
  ...over,
});

const ids = (owner: TalkOwner) => listTalks(owner).map((t) => t.id);

// 저장된 글자 수가 limit을 넘으면 던지는 저장소.
function limitStorage(limit: number) {
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    key: string,
    value: string,
  ) {
    const used = Object.keys(this)
      .filter((k) => k !== key)
      .reduce((sum, k) => sum + k.length + (this.getItem(k)?.length ?? 0), 0);
    if (used + key.length + value.length > limit) {
      throw new DOMException("full", "QuotaExceededError");
    }
    setItem.call(this, key, value);
  });
}

const usedSize = () =>
  Object.keys(localStorage).reduce(
    (sum, k) => sum + k.length + (localStorage.getItem(k)?.length ?? 0),
    0,
  );

function blockStorage() {
  const blocked = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  vi.spyOn(window, "localStorage", "get").mockImplementation(blocked);
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(blocked);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("대화 목록", () => {
  it("저장한 대화를 최근 것부터 보여 주고 그대로 다시 연다", () => {
    const saved = talk("b", 3);
    expect(saveTalk("uid-1", talk("a", 2))).toBe(true);
    expect(saveTalk("uid-1", saved)).toBe(true);
    expect(saveTalk("uid-1", talk("a", 4))).toBe(true);

    const { messages: _m, turns: _t, snapshot: _s, ...summary } = saved;
    expect(ids("uid-1")).toEqual(["a", "b"]);
    expect(listTalks("uid-1")[1]).toEqual(summary);
    expect(loadTalk("uid-1", "b")).toEqual(saved);
    expect(loadTalk("uid-1", "없음")).toBeNull();
  });

  it("회원과 비로그인의 목록이 섞이지 않는다", () => {
    saveTalk("uid-1", talk("a"));
    saveTalk("uid-2", talk("b"));
    saveTalk(null, talk("c"));

    expect(ids("uid-1")).toEqual(["a"]);
    expect(ids("uid-2")).toEqual(["b"]);
    expect(ids(null)).toEqual(["c"]);
    expect(loadTalk("uid-2", "a")).toBeNull();
  });

  it("31번째를 저장하면 그 사람의 가장 오래된 대화가 사라진다", () => {
    saveTalk("uid-2", talk("other", 0));
    for (let i = 1; i <= MAX_TALKS; i++) saveTalk("uid-1", talk(`t${i}`, i));
    expect(ids("uid-1")).toHaveLength(MAX_TALKS);

    saveTalk("uid-1", talk("new", 100));

    expect(ids("uid-1")).toHaveLength(MAX_TALKS);
    expect(ids("uid-1")[0]).toBe("new");
    expect(loadTalk("uid-1", "t1")).toBeNull();
    expect(loadTalk("uid-1", "t2")).not.toBeNull();
    expect(ids("uid-2")).toEqual(["other"]);
  });

  it("깨진 칸이 있어도 나머지가 나온다", () => {
    saveTalk(null, talk("a"));
    localStorage.setItem("pick-trip-talk:guest:x", "{");
    localStorage.setItem("pick-trip-talk:guest:y", '{"version":1}');

    expect(ids(null)).toEqual(["a"]);
    expect(loadTalk(null, "x")).toBeNull();
  });

  it("한 대화는 최근 메시지 40개까지 남긴다", () => {
    const messages = Array.from({ length: 41 }, (_, i) => user(`${i}`));
    saveTalk(null, talk("a", 1, { messages }));

    const stored = loadTalk(null, "a");
    expect(stored?.messages).toHaveLength(40);
    expect(stored?.messages.at(-1)?.id).toBe("40");
    expect(stored?.title).toBe("제목 a");
  });

  it("지운 대화는 돌려준 값으로 되돌릴 수 있다", () => {
    const saved = talk("a");
    saveTalk(null, saved);

    const removed = removeTalk(null, "a");
    expect(ids(null)).toEqual([]);
    expect(removed).toEqual(saved);
    expect(removeTalk(null, "a")).toBeNull();

    if (removed) saveTalk(null, removed);
    expect(ids(null)).toEqual(["a"]);
  });

  it("모두 지우기는 그 사람의 것만 지운다", () => {
    saveTalk("uid-1", talk("a"));
    saveTalk(null, talk("b"));
    localStorage.setItem("pick-trip-basket", "[]");

    clearTalks("uid-1");

    expect(ids("uid-1")).toEqual([]);
    expect(ids(null)).toEqual(["b"]);
    expect(localStorage.getItem("pick-trip-basket")).toBe("[]");
  });
});

describe("저장 공간이 모자랄 때", () => {
  const long = (id: string, updatedAt: number) =>
    talk(id, updatedAt, { messages: [user("1", "가".repeat(1000))] });

  it("오래된 것부터 필요한 만큼만 지우고 다시 저장한다", () => {
    saveTalk(null, long("b", 2));
    saveTalk(null, long("a", 1));
    saveTalk(null, long("c", 3));
    limitStorage(usedSize() + 100);

    expect(saveTalk(null, long("d", 4))).toBe(true);

    expect(ids(null)).toEqual(["d", "c", "b"]);
  });

  it("다 지워도 모자라면 메시지를 10개로 줄여 저장한다", () => {
    limitStorage(4000);
    const messages = Array.from({ length: 40 }, (_, i) =>
      user(`${i}`, "가".repeat(200)),
    );

    expect(saveTalk(null, talk("a", 1, { messages }))).toBe(true);

    expect(loadTalk(null, "a")?.messages.map((m) => m.id)).toEqual(
      messages.slice(-10).map((m) => m.id),
    );
  });

  it("끝내 저장하지 못하면 false이고, 지웠던 대화는 되돌려 둔다", () => {
    saveTalk(null, talk("a", 1));
    saveTalk(null, talk("b", 2));
    limitStorage(usedSize() + 100);

    const huge = talk("c", 3, { messages: [user("1", "가".repeat(9000))] });
    expect(saveTalk(null, huge)).toBe(false);

    expect(ids(null)).toEqual(["b", "a"]);
  });

  it("쓰기가 늘 막혀 있으면 던지지 않고 false다", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("no");
    });
    expect(saveTalk(null, talk("a"))).toBe(false);
  });
});

it("저장소를 아예 쓸 수 없어도 던지지 않는다", () => {
  blockStorage();

  expect(listTalks(null)).toEqual([]);
  expect(loadTalk(null, "a")).toBeNull();
  expect(saveTalk(null, talk("a"))).toBe(false);
  expect(removeTalk(null, "a")).toBeNull();
  expect(() => clearTalks(null)).not.toThrow();
  expect(() => moveGuestTalks("uid-1")).not.toThrow();
  expect(() =>
    writeCurrentTalk({ owner: null, id: "a", isReopened: false }),
  ).not.toThrow();
  expect(readCurrentTalk()).toBeNull();
  expect(takeLegacyChat()).toBeNull();
});

describe("moveGuestTalks", () => {
  it("비로그인 목록을 비우고 회원의 목록에 더한다", () => {
    saveTalk("uid-1", talk("a", 1));
    saveTalk(null, talk("b", 2));
    saveTalk(null, talk("c", 3));

    moveGuestTalks("uid-1");

    expect(ids(null)).toEqual([]);
    expect(ids("uid-1")).toEqual(["c", "b", "a"]);
  });

  it("합쳐서 30개를 넘으면 오래된 것부터 지운다", () => {
    for (let i = 1; i <= MAX_TALKS; i++) {
      saveTalk("uid-1", talk(`t${i}`, i * 10));
    }
    saveTalk(null, talk("old", 1));
    saveTalk(null, talk("new", 999));

    moveGuestTalks("uid-1");

    expect(ids("uid-1")).toHaveLength(MAX_TALKS);
    expect(ids("uid-1")).toContain("new");
    expect(ids("uid-1")).toContain("t2");
    expect(ids("uid-1")).not.toContain("t1");
    expect(ids("uid-1")).not.toContain("old");
  });

  it("보고 있는 대화는 오래됐어도 30개에 밀려나지 않는다", () => {
    for (let i = 1; i <= MAX_TALKS; i++) {
      saveTalk("uid-1", talk(`t${i}`, i * 10));
    }
    saveTalk(null, talk("shown", 1));

    moveGuestTalks("uid-1", "shown");

    expect(ids("uid-1")).toHaveLength(MAX_TALKS);
    expect(ids("uid-1")).toContain("shown");
    expect(ids("uid-1")).not.toContain("t1");
  });

  it("보고 있는 대화는 다른 대화를 옮길 자리를 내느라 지우지 않는다", () => {
    saveTalk(null, talk("shown", 1));
    saveTalk(null, talk("later", 2));
    // 회원 키가 길어진 만큼의 자리가 하나 몫만 남아 있다.
    const uid = "a-much-longer-uid";
    limitStorage(usedSize() + uid.length - "guest".length);

    moveGuestTalks(uid, "shown");

    expect(ids(uid)).toEqual(["shown"]);
  });

  it("옮길 자리가 없으면 비로그인 목록에 남긴다", () => {
    saveTalk(null, talk("a"));
    limitStorage(usedSize());

    moveGuestTalks("a-much-longer-uid");

    expect(ids(null)).toEqual(["a"]);
  });
});

describe("보고 있는 대화", () => {
  it("이 탭에만 적고 지울 수 있다", () => {
    const current = { owner: "uid-1", id: "a", isReopened: true };
    writeCurrentTalk(current);
    expect(readCurrentTalk()).toEqual(current);
    expect(localStorage).toHaveLength(0);

    writeCurrentTalk(null);
    expect(readCurrentTalk()).toBeNull();
  });

  it("모양이 다르면 없는 것으로 본다", () => {
    sessionStorage.setItem("pick-trip-talk-current", '{"id":1}');
    expect(readCurrentTalk()).toBeNull();
  });
});

describe("takeLegacyChat", () => {
  const { companionNote: _note, ...oldTrip } = EMPTY_TRIP;
  const legacy = {
    version: 1,
    messages: [user("1", "하동")],
    turns: [],
    trip: { ...oldTrip, region: "HADONG" },
    owner: "uid-1",
  };

  it("주인과 함께 한 번만 꺼내고 없던 값은 null로 채운다", () => {
    sessionStorage.setItem(LEGACY_KEY, JSON.stringify(legacy));

    expect(takeLegacyChat()).toEqual({
      owner: "uid-1",
      messages: legacy.messages,
      turns: [],
      trip: { ...EMPTY_TRIP, region: "HADONG", companionNote: null },
    });
    expect(sessionStorage.getItem(LEGACY_KEY)).toBeNull();
    expect(takeLegacyChat()).toBeNull();
  });

  it.each([
    ["JSON이 아닌 것", "{"],
    ["다른 버전", JSON.stringify({ ...legacy, version: 2 })],
    ["깨진 메시지", JSON.stringify({ ...legacy, messages: [{}] })],
  ])("%s은 버린다", (_, stored) => {
    sessionStorage.setItem(LEGACY_KEY, stored);
    expect(takeLegacyChat()).toBeNull();
    expect(sessionStorage.getItem(LEGACY_KEY)).toBeNull();
  });
});
