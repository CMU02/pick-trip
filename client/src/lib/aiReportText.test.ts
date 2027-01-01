import { describe, expect, it } from "vitest";
import { ADDED_REASON } from "@/lib/itineraryEdit";
import type { DamiMessage, DamiPlace, DamiReply } from "@/types/dami";
import type { Day, Item } from "@/types/itinerary";
import { itineraryAiText, questionBefore, replyAiText } from "./aiReportText";

const user = (id: string, text: string): DamiMessage => ({
  id,
  role: "user",
  text,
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
const dami = (id: string): DamiMessage => ({
  id,
  role: "dami",
  reply: reply(),
  changes: [],
  frozen: null,
});
const local = (id: string): DamiMessage => ({
  id,
  role: "local",
  text: "못 보냈어요",
  mood: "sad",
  actions: [],
});
const item = (title: string, over: Partial<Item> = {}): Item => ({
  itemId: title,
  contentId: title,
  title,
  order: 0,
  reason: "",
  pinned: false,
  ...over,
});
const day = (items: Item[], dayNotes?: string[]): Day => ({
  dayId: "d",
  dayIndex: 1,
  items,
  dayNotes,
});

describe("questionBefore", () => {
  it("그 답을 부른 질문을 찾고, 사이에 낀 앱의 말은 건너뛴다", () => {
    const messages = [
      user("1", "하나"),
      dami("2"),
      user("3", "둘"),
      local("4"),
      dami("5"),
    ];
    expect(questionBefore(messages, "2")).toBe("하나");
    expect(questionBefore(messages, "5")).toBe("둘");
  });

  it("오래돼 질문이 잘려 나갔으면 없다고 한다", () => {
    expect(questionBefore([dami("1")], "1")).toBeNull();
    expect(
      questionBefore([user("0", "앞"), dami("1"), dami("2")], "2"),
    ).toBeNull();
  });
});

const PLACE: DamiPlace = {
  content: {
    id: "a",
    name: "쌍계사",
    region: "HADONG",
    imageUrl: null,
    address: "",
    latitude: 35.2,
    longitude: 127.6,
  },
  reason: "걷기 좋아요",
};

describe("replyAiText", () => {
  it("답과 장소마다 적은 이유를 잇고, 카드와 부품에 겹친 것은 한 번만 적는다", () => {
    const text = replyAiText(
      reply({
        places: [PLACE, { ...PLACE, reason: "" }],
        surface: {
          surfaceId: "s",
          parts: [],
          places: { a: PLACE },
          compareFacts: {},
        },
      }),
    );
    expect(text).toBe("답\n쌍계사: 걷기 좋아요");
  });

  it("말이 비어 있으면 이유만, 둘 다 없으면 빈 문자열이다", () => {
    expect(replyAiText(reply({ text: " ", places: [PLACE] }))).toBe(
      "쌍계사: 걷기 좋아요",
    );
    expect(replyAiText(reply({ text: "" }))).toBe("");
  });
});

describe("itineraryAiText", () => {
  it("이유와 메모, 하루 메모, 조정한 내용을 잇는다", () => {
    expect(
      itineraryAiText(
        [
          day(
            [
              item("쌍계사", {
                reason: "절이 좋아요",
                notes: ["계단이 많아요"],
              }),
            ],
            ["첫날은 짧아요"],
          ),
        ],
        ["점심을 늦췄어요"],
      ),
    ).toBe(
      "쌍계사: 절이 좋아요\n쌍계사: 계단이 많아요\n첫날은 짧아요\n점심을 늦췄어요",
    );
  });

  it("사람이 더한 곳의 문구는 AI가 쓴 것이 아니다", () => {
    expect(itineraryAiText([day([item("a", { reason: ADDED_REASON })])])).toBe(
      "",
    );
  });
});
