import { describe, expect, it } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import type {
  DamiChange,
  DamiMessage,
  DamiReply,
  DamiSnapshot,
} from "@/types/dami";
import { parseMessages, parseSnapshot, parseTrip, parseTurns } from "./guards";

const { companionNote: _note, ...oldTrip } = EMPTY_TRIP;
const oldSnapshot = { trip: oldTrip, basket: [] };
const snapshot: DamiSnapshot = { trip: EMPTY_TRIP, basket: [] };

const reply: DamiReply = {
  text: "답",
  mood: "happy",
  places: [],
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: ["REGION"],
  companionNote: "친구들과",
  surface: null,
};
const change: DamiChange = {
  rows: [{ label: "지역", before: "하동", after: "영주", reason: "비가 와서" }],
  before: snapshot,
  after: snapshot,
  undo: "expired",
};
const user = {
  id: "1",
  role: "user",
  text: "이 근처",
  sentFrom: {
    mapView: { south: 35, west: 127, north: 36, east: 128 },
    region: null,
  },
} satisfies DamiMessage;
const dami = {
  id: "2",
  role: "dami",
  reply,
  changes: [change],
  frozen: snapshot,
  tripRegion: "HADONG",
  declined: true,
  reported: true,
} satisfies DamiMessage;

describe("parseSnapshot의 출발 표시", () => {
  const item = {
    content: { id: "a", name: "가", region: "HADONG" },
    addedAt: 1,
    priority: null,
    desiredStayMinutes: null,
  };
  const withItem = (over: object) => ({
    trip: EMPTY_TRIP,
    basket: [{ ...item, ...over }],
  });

  it("없거나 true만 받는다", () => {
    expect(parseSnapshot(withItem({}))).not.toBeNull();
    expect(parseSnapshot(withItem({ isStart: true }))?.basket[0].isStart).toBe(
      true,
    );
    expect(parseSnapshot(withItem({ isStart: false }))).toBeNull();
    expect(parseSnapshot(withItem({ isStart: "yes" }))).toBeNull();
  });
});

describe("parseMessages", () => {
  it("지금 모양은 그대로 돌려준다", () => {
    const local: DamiMessage = {
      id: "3",
      role: "local",
      text: "안내",
      mood: "sad",
      actions: [{ kind: "retry", text: "이 근처" }],
    };
    const messages = [user, dami, local];
    expect(parseMessages(JSON.parse(JSON.stringify(messages)))).toEqual(
      messages,
    );
  });

  it("예전 모양에 없던 값은 null로 채운다", () => {
    const { conditions: _c, companionNote: _n, ...oldReply } = reply;
    const { tripRegion: _r, declined: _d, reported: _p, ...rest } = dami;
    const old = {
      ...rest,
      reply: oldReply,
      changes: [{ ...change, before: oldSnapshot, after: oldSnapshot }],
      frozen: oldSnapshot,
    };
    expect(parseMessages([old])).toEqual([
      {
        ...rest,
        reply: { ...reply, conditions: null, companionNote: null },
      },
    ]);
  });

  it("되돌릴 때 쓸 바구니의 여행이 있으면 함께 읽는다", () => {
    const withTrips = {
      ...dami,
      changes: [
        {
          ...change,
          basketTripBefore: { ...EMPTY_TRIP, region: "HADONG" },
          basketTripAfter: EMPTY_TRIP,
        },
      ],
    };
    expect(parseMessages([withTrips])).toEqual([withTrips]);
  });

  it.each([
    ["목록이 아닌 것", { ...user }],
    ["모르는 역할", [{ ...user, role: "system" }]],
    [
      "좌표가 빠진 범위",
      [{ ...user, sentFrom: { mapView: {}, region: null } }],
    ],
    ["없는 지역", [{ ...dami, tripRegion: "SEOUL" }]],
    ["모르는 되돌리기", [{ ...dami, changes: [{ ...change, undo: "?" }] }]],
    [
      "모양이 다른 바구니의 여행",
      [{ ...dami, changes: [{ ...change, basketTripBefore: {} }] }],
    ],
    ["값이 빠진 답", [{ ...dami, reply: { text: "답" } }]],
    ["답이 없는 것", [{ id: "2", role: "dami" }]],
  ])("%s은 받지 않는다", (_, value) => {
    expect(parseMessages(value)).toBeNull();
  });
});

it("턴·여행·바구니도 모양이 다르면 받지 않는다", () => {
  const turn = { user: "a", dami: null, places: [] };
  expect(parseTurns([turn])).toEqual([turn]);
  expect(parseTurns([{ ...turn, places: [{}] }])).toBeNull();

  expect(parseTrip(oldTrip)).toEqual(EMPTY_TRIP);
  expect(parseTrip({ ...EMPTY_TRIP, region: "SEOUL" })).toBeNull();
  expect(parseTrip(null)).toBeNull();

  expect(parseSnapshot(oldSnapshot)).toEqual(snapshot);
  expect(parseSnapshot({ ...snapshot, basket: [{}] })).toBeNull();
});
