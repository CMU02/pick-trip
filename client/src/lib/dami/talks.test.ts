import { describe, expect, it } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import type {
  DamiChange,
  DamiMessage,
  DamiPlace,
  DamiReply,
} from "@/types/dami";
import type { Region } from "@/types/region";
import type { TalkSummary } from "@/types/talk";
import {
  groupTalks,
  INTERRUPTED,
  restoreMessages,
  summarizeTalk,
  talkMeta,
  talkRegion,
} from "./talks";

const place = (
  id: string,
  region: Region = "HADONG",
  imageUrl: string | null = null,
): DamiPlace => ({
  content: {
    id,
    name: `장소${id}`,
    region,
    category: "CULTURE",
    imageUrl,
    address: "",
    latitude: 35,
    longitude: 127,
  },
  reason: "",
});

const reply = (...places: DamiPlace[]): DamiReply => ({
  text: "좋아요",
  mood: "happy",
  places,
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: null,
  companionNote: null,
  surface: null,
});

const user = (text: string): DamiMessage => ({ id: text, role: "user", text });
const dami = (
  value: DamiReply,
  changes: DamiChange[] = [],
  tripRegion: Region | null = null,
): DamiMessage => ({
  id: "d",
  role: "dami",
  reply: value,
  changes,
  frozen: null,
  tripRegion,
});
const notice: DamiMessage = {
  id: "n",
  role: "local",
  text: "언제요?",
  mood: "thinking",
  actions: [],
};

const at = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute).getTime();

const talk = (
  id: string,
  updatedAt: number,
  over: Partial<TalkSummary> = {},
): TalkSummary => ({
  id,
  title: id,
  region: "HADONG",
  placeCount: 6,
  thumb: null,
  createdAt: updatedAt,
  updatedAt,
  ...over,
});

describe("summarizeTalk", () => {
  it("내 말이 없는 대화는 남기지 않는다", () => {
    expect(summarizeTalk([])).toBeNull();
    expect(summarizeTalk([notice])).toBeNull();
  });

  it("처음 보낸 말을 한 줄 제목으로 쓰고 추천한 곳을 겹치지 않게 센다", () => {
    expect(
      summarizeTalk([
        user("비 오는 날\n갈 만한 곳"),
        dami(reply(place("1"), place("2", "HADONG", "https://a/2.jpg"))),
        user("더 있어?"),
        dami(reply(place("2", "HADONG", "https://a/2.jpg"), place("3"))),
      ]),
    ).toEqual({
      title: "비 오는 날 갈 만한 곳",
      region: "HADONG",
      placeCount: 3,
      // 사진이 있는 곳을 앞세운다.
      thumb: { imageUrl: "https://a/2.jpg", category: "CULTURE" },
    });
  });

  it("부품에만 실린 장소도 센다", () => {
    const value: DamiReply = {
      ...reply(place("1")),
      surface: {
        surfaceId: "s",
        parts: [],
        places: { "1": place("1"), "2": place("2") },
        compareFacts: {},
      },
    };
    expect(summarizeTalk([user("a"), dami(value)])?.placeCount).toBe(2);
  });

  it("사진은 목록에 적는 지역의 것을 쓴다", () => {
    expect(
      summarizeTalk([
        user("a"),
        dami(reply(place("1", "HADONG", "https://a/1.jpg"))),
        dami(reply(place("2", "YEONGJU", "https://a/2.jpg"))),
      ]),
    ).toMatchObject({
      region: "YEONGJU",
      thumb: { imageUrl: "https://a/2.jpg" },
    });
  });

  it("추천이 없으면 지역과 사진을 비운다", () => {
    expect(summarizeTalk([user("a"), dami(reply())])).toEqual({
      title: "a",
      region: null,
      placeCount: 0,
      thumb: null,
    });
  });
});

it("대화의 지역은 한 지역만 추천한 가장 최근 답을 따른다", () => {
  expect(
    talkRegion([
      dami(reply(place("1", "HADONG"))),
      dami(reply(place("2", "YEONGJU"))),
      dami(reply(place("3", "HADONG"), place("4", "YECHEON"))),
      dami(reply()),
    ]),
  ).toBe("YEONGJU");
  expect(talkRegion([user("a")])).toBeNull();
  // 지역을 바꾸지 않기로 한 답은 지도에도 올리지 않는다.
  expect(
    talkRegion([
      dami(reply(place("1", "HADONG"))),
      Object.assign(dami(reply(place("2", "YEONGJU"))), {
        declined: true as const,
      }),
    ]),
  ).toBe("HADONG");
});

describe("restoreMessages", () => {
  const snapshot = { trip: EMPTY_TRIP, basket: [] };
  const change = (undo: DamiChange["undo"]): DamiChange => ({
    rows: [],
    before: snapshot,
    after: snapshot,
    undo,
  });
  let count = 0;
  const makeId = () => {
    count += 1;
    return `new-${count}`;
  };

  it("되돌릴 수 있던 것만 때가 지난 것으로 바꾼다", () => {
    const [message] = restoreMessages(
      [
        dami(reply(), [
          change("undone"),
          change("changed"),
          change("available"),
        ]),
      ],
      null,
      makeId,
    );
    expect(
      message.role === "dami" && message.changes.map((c) => c.undo),
    ).toEqual(["undone", "changed", "expired"]);
  });

  it("답의 지역을 지금 여행에 맞춘다", () => {
    expect(
      restoreMessages(
        [user("a"), dami(reply(), [], "YEONGJU")],
        "HADONG",
        makeId,
      )[1],
    ).toMatchObject({ tripRegion: "HADONG" });
  });

  it("마지막이 내 말이면 다시 보내기를 붙인다", () => {
    count = 0;
    const messages = [user("a"), dami(reply()), user("b")];
    const restored = restoreMessages(messages, null, makeId);
    expect(restored).toHaveLength(4);
    expect(restored.at(-1)).toEqual({
      id: "new-1",
      role: "local",
      mood: "sad",
      text: INTERRUPTED,
      actions: [{ kind: "retry", text: "b" }],
    });
    expect(restoreMessages(messages.slice(0, 2), null, makeId)).toHaveLength(2);
  });
});

describe("목록의 시간", () => {
  const now = at(12, 26, 15, 30);

  it("오늘·어제·이전으로 묶고 빈 묶음은 뺀다", () => {
    const groups = groupTalks(
      [
        talk("a", at(12, 26, 0, 1)),
        talk("b", at(12, 25, 23, 59)),
        talk("c", at(12, 25)),
        talk("d", at(12, 24, 23, 59)),
      ],
      now,
    );
    expect(groups.map((g) => [g.title, g.talks.map((t) => t.id)])).toEqual([
      ["오늘", ["a"]],
      ["어제", ["b", "c"]],
      ["이전", ["d"]],
    ]);
    expect(groupTalks([talk("d", at(1, 1))], now).map((g) => g.title)).toEqual([
      "이전",
    ]);
  });

  it("시계를 뒤로 돌려 앞선 시간이 되어도 오늘로 묶는다", () => {
    expect(
      groupTalks([talk("a", at(12, 28))], now).map((g) => g.title),
    ).toEqual(["오늘"]);
  });

  it("오늘·어제는 시각, 그 전은 날짜, 다른 해는 연도까지 적는다", () => {
    const meta = (updatedAt: number, over: Partial<TalkSummary> = {}) =>
      talkMeta(talk("a", updatedAt, over), now);
    expect(meta(at(12, 26, 15, 10))).toBe("하동 · 추천 6곳 · 오후 3:10");
    expect(meta(at(12, 25, 0, 5))).toBe("하동 · 추천 6곳 · 오전 12:05");
    expect(meta(at(12, 26, 12))).toBe("하동 · 추천 6곳 · 오후 12:00");
    expect(meta(at(12, 9), { region: null, placeCount: 0 })).toBe(
      "추천 없음 · 12월 9일",
    );
    expect(meta(at(12, 9, 0, 0, 2025))).toBe(
      "하동 · 추천 6곳 · 2025년 12월 9일",
    );
  });
});
