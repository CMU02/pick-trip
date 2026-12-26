import { describe, expect, it } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import { ApiError } from "@/lib/errors";
import type {
  DamiChange,
  DamiMessage,
  DamiPlace,
  DamiReply,
  DamiReplyMessage,
  DamiSurface,
} from "@/types/dami";
import type { Region } from "@/types/region";
import {
  activeReply,
  errorMessage,
  historyPlaces,
  latestChange,
  missingSentence,
  numberedPlaces,
  retryableMessageId,
} from "./chat";

const place = (id: string): DamiPlace => ({
  content: {
    id,
    name: `장소${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "경남 하동군",
    latitude: 35,
    longitude: 127,
  },
  reason: "",
});

const surfaceOf = (
  ids: string[],
  parts: DamiSurface["parts"],
): DamiSurface => ({
  surfaceId: "s",
  parts,
  places: Object.fromEntries(ids.map((id) => [id, place(id)])),
  compareFacts: {},
});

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

const snapshot = { trip: EMPTY_TRIP, basket: [] };
const change: DamiChange = {
  rows: [],
  before: snapshot,
  after: snapshot,
  undo: "available",
};

const user = (id: string): DamiMessage => ({ id, role: "user", text: "말" });
const dami = (
  id: string,
  over: Partial<DamiReply> = {},
  changes: DamiChange[] = [],
): DamiMessage => ({
  id,
  role: "dami",
  reply: reply(over),
  changes,
  frozen: null,
});
const local = (id: string, retry?: string): DamiMessage => ({
  id,
  role: "local",
  text: "안내",
  mood: "sad",
  actions: retry
    ? [{ kind: "explore" }, { kind: "retry", text: retry }]
    : [{ kind: "explore" }],
});

describe("activeReply", () => {
  it("뒤에 안내 말풍선만 있으면 마지막 담이 답이 활성이다", () => {
    expect(activeReply([dami("1"), dami("2"), local("3")])?.id).toBe("2");
  });

  it("사용자가 다시 말했거나 답이 없으면 활성 답이 없다", () => {
    expect(activeReply([dami("1"), user("2"), local("3")])).toBeNull();
    expect(activeReply([])).toBeNull();
  });
});

describe("latestChange", () => {
  it("변경이 있는 가장 최근 답의 마지막 변경을 찾는다", () => {
    const last = { ...change, undo: "undone" as const };
    expect(
      latestChange([
        user("0"),
        dami("1", {}, [change, last]),
        dami("2"),
        local("3"),
      ]),
    ).toEqual({ messageId: "1", index: 1, change: last });
  });

  it("그 뒤로 사용자가 말했으면 되돌릴 변경이 없다", () => {
    expect(latestChange([dami("1", {}, [change]), user("2")])).toBeNull();
  });
});

describe("retryableMessageId", () => {
  it("가장 최근 실패 말풍선만 다시 보낼 수 있다", () => {
    expect(
      retryableMessageId([
        user("0"),
        local("1", "하동"),
        user("2"),
        local("3", "영주"),
        local("4"),
      ]),
    ).toBe("3");
  });

  it("그 뒤로 새로 말했으면 다시 보낼 수 없다", () => {
    expect(
      retryableMessageId([user("0"), local("1", "하동"), user("2")]),
    ).toBeNull();
  });
});

describe("numberedPlaces", () => {
  it("장소가 있는 가장 최근 답에서 화면 순서대로 한 번씩만 센다", () => {
    const surface = surfaceOf(
      ["a", "b", "c"],
      [
        {
          kind: "PlaceCompare",
          id: "p1",
          placeIds: ["b", "a"],
          recommendId: null,
          reason: null,
        },
        { kind: "DatePicker", id: "p2" },
        { kind: "PlaceCard", id: "p3", placeIds: ["a", "c"] },
      ],
    );
    const messages = [
      dami("1", { places: [place("old")] }),
      user("2"),
      dami("3", { places: [place("a"), place("z")], surface }),
      user("4"),
      dami("5"),
    ];

    const numbered = numberedPlaces(messages);

    expect(numbered?.messageId).toBe("3");
    expect(numbered?.places.map((p) => p.content.id)).toEqual([
      "z",
      "b",
      "a",
      "c",
    ]);
  });

  it("장소가 나온 답이 없으면 번호가 없다", () => {
    expect(numberedPlaces([user("1"), dami("2")])).toBeNull();
  });
});

describe("지금 여행과 맞지 않는 답의 핀 걷기", () => {
  const inYeongju = (id: string): DamiPlace => {
    const { content, reason } = place(id);
    return { content: { ...content, region: "YEONGJU" }, reason };
  };
  const answered = (
    id: string,
    places: DamiPlace[],
    over: Partial<DamiReplyMessage> = {},
  ): DamiMessage => ({
    id,
    role: "dami",
    reply: reply({ places }),
    changes: [],
    frozen: null,
    tripRegion: "HADONG",
    ...over,
  });
  const first = answered("1", [place("a")]);
  const shown = (
    messages: DamiMessage[],
    tripRegion: Region | null,
    isMoving = false,
  ) => numberedPlaces(messages, { tripRegion, isMoving })?.messageId;

  it("지역을 바꿀지 묻는 동안에는 마지막 답 대신 앞 답을 보여 준다", () => {
    const messages = [first, user("2"), answered("3", [inYeongju("y")])];

    expect(shown(messages, "HADONG", true)).toBe("1");
    expect(shown(messages, "HADONG")).toBe("3");
    // 장소가 없는 답이 묻고 있을 때는 앞 답의 핀을 걷지 않는다.
    expect(shown([first, user("2"), answered("3", [])], "HADONG", true)).toBe(
      "1",
    );
  });

  it("바꾸지 않기로 한 답은 건너뛴다", () => {
    const declined = answered("3", [inYeongju("y")], { declined: true });

    expect(shown([first, user("2"), declined], "HADONG")).toBe("1");
  });

  it("여행 지역이 바뀌어 추천한 곳이 하나도 없으면 걷고, 돌아오면 다시 보인다", () => {
    expect(shown([first], "YEONGJU")).toBeUndefined();
    expect(shown([first], "HADONG")).toBe("1");
    const mixed = answered("1", [place("a"), inYeongju("y")]);
    expect(shown([mixed], "YEONGJU")).toBe("1");
  });

  it("여행 지역을 비우기만 했으면 옮긴 것이 아니므로 걷지 않는다", () => {
    expect(shown([first], null)).toBe("1");
  });

  it("담이가 다른 지역을 추천했을 뿐이거나 지역을 적지 않은 예전 답이면 걷지 않는다", () => {
    expect(shown([answered("1", [inYeongju("y")])], "HADONG")).toBe("1");
    expect(
      shown(
        [answered("1", [place("a")], { tripRegion: undefined })],
        "YEONGJU",
      ),
    ).toBe("1");
  });

  it("지금 여행을 알려 주지 않으면 건너뛰지 않는다", () => {
    const declined = answered("3", [inYeongju("y")], { declined: true });

    expect(numberedPlaces([first, declined])?.messageId).toBe("3");
  });
});

describe("historyPlaces", () => {
  it("비교한 두 곳을 앞에 두고 12곳까지만 싣는다", () => {
    const places = Array.from({ length: 14 }, (_, i) => place(`${i}`));
    const surface = surfaceOf(
      ["13", "12"],
      [
        {
          kind: "PlaceCompare",
          id: "p",
          placeIds: ["13", "12"],
          recommendId: null,
          reason: null,
        },
      ],
    );

    const result = historyPlaces(reply({ places, surface }));

    expect(result).toHaveLength(12);
    expect(result.slice(0, 3)).toEqual([
      { contentId: "13", title: "장소13", region: "HADONG" },
      { contentId: "12", title: "장소12", region: "HADONG" },
      { contentId: "0", title: "장소0", region: "HADONG" },
    ]);
  });
});

describe("errorMessage", () => {
  const kinds = (error: unknown, isGuest = false) =>
    errorMessage(error, "하동", isGuest).actions.map((a) => a.kind);

  it("한도를 넘으면 직접 둘러보기를 주고, 비회원에게는 로그인도 권한다", () => {
    const error = new ApiError(
      429,
      "오늘은 여기까지예요.",
      "DAMI_RATE_LIMITED",
    );

    expect(errorMessage(error, "하동", false)).toEqual({
      mood: "sad",
      text: "오늘은 여기까지예요.",
      actions: [{ kind: "explore" }],
    });
    expect(errorMessage(error, "하동", true)).toEqual({
      mood: "sad",
      text: "오늘은 여기까지예요.\n로그인하면 더 대화할 수 있어요.",
      actions: [{ kind: "login", next: "/chat" }, { kind: "explore" }],
    });
  });

  it.each([
    ["DAMI_TIMEOUT", new ApiError(504, "늦어요", "DAMI_TIMEOUT")],
    ["브라우저 대기 초과", new ApiError(0, "늦어요", "CLIENT_TIMEOUT")],
    ["코드 없는 5xx", new ApiError(503, "점검 중")],
  ])("%s이면 다시 보내기와 직접 둘러보기를 준다", (_, error) => {
    expect(kinds(error)).toEqual(["retry", "explore"]);
  });

  it("네트워크가 끊기면 같은 말을 다시 보내게 한다", () => {
    expect(errorMessage(new ApiError(0, "연결 확인"), "하동", true)).toEqual({
      mood: "sad",
      text: "연결 확인",
      actions: [{ kind: "retry", text: "하동" }],
    });
  });

  it("세션이 끝났으면 다시 보내기와 로그인을 준다", () => {
    expect(kinds(new ApiError(401, "만료", "AUTH_EXPIRED_TOKEN"))).toEqual([
      "retry",
      "login",
    ]);
  });

  it("다시 보내도 소용없는 요청 오류에는 버튼이 없다", () => {
    expect(kinds(new ApiError(400, "잘못된 요청", "INVALID"))).toEqual([]);
  });

  it("알 수 없는 오류는 원문을 감춘다", () => {
    expect(
      errorMessage(new TypeError("x is undefined"), "하동", false),
    ).toEqual({
      mood: "sad",
      text: "잠시 후 다시 보내 주세요.",
      actions: [{ kind: "retry", text: "하동" }],
    });
  });
});

it("모자란 조건을 한 문장으로 묻는다", () => {
  expect(missingSentence(["REGION", "PLACES"])).toBe(
    "일정을 만들려면 어느 지역으로 갈지, 가 볼 곳 두 곳 이상만 알려 주세요.",
  );
});
