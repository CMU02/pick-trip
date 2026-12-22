import { describe, expect, it } from "vitest";
import catalog from "../../../../server/src/main/resources/a2ui/dami-travel-catalog.json";
import reply from "../../test/damiReply.json";
import {
  DAMI_CATALOG_ID,
  isTreeValid,
  parseDamiPlace,
  parseDamiSurface,
  readPointer,
} from "./parseSurface";

type Json = Record<string, unknown>;

const summary = (contentId: string): Json => ({
  contentId,
  title: `장소${contentId}`,
  contentTypeId: 12,
  address: "주소",
  firstImage: "",
  latitude: 35,
  longitude: 127,
  category: "NATURE",
  summary: null,
  indoor: false,
  region: "HADONG",
  visitorStats: null,
});

const path = (pointer: string) => ({ "@path": pointer });
const event = (name: string, extra: Json = {}) => ({
  event: { name, ...extra },
});

const placeCard = (id = "c1"): Json => ({
  id,
  component: "PlaceCard",
  places: path("/placeList"),
  addAction: event("add_place"),
  addAllAction: event("add_all"),
  planAction: event("make_plan"),
});
const datePicker = (id = "c2"): Json => ({
  id,
  component: "DatePicker",
  startDate: path("/trip/startDate"),
  nights: path("/trip/nights"),
  action: event("set_trip_date"),
});
const companionPicker = (id = "c3"): Json => ({
  id,
  component: "CompanionPicker",
  value: path("/trip/companion"),
  options: ["WITH_CHILD", "WITH_PARENTS", "WHOLE_FAMILY"],
  action: event("set_companion"),
});
const placeCompare = (id = "c4", over: Json = {}): Json => ({
  id,
  component: "PlaceCompare",
  placeIds: ["3", "4"],
  facts: path("/compare"),
  addAction: event("add_place"),
  recommendId: "3",
  reason: "아이와 걷기 편해요",
  ...over,
});
const planPreview = (id = "c5"): Json => ({
  id,
  component: "PlanPreview",
  trip: path("/trip"),
});
const askDami = (id = "c6", question = "1박이면 충분해?"): Json => ({
  id,
  component: "AskDami",
  question,
  action: event("ask_dami", { userMessage: question }),
});
const primaryButton = (id = "c7"): Json => ({
  id,
  component: "PrimaryButton",
  intent: "MAKE_PLAN",
  action: event("make_plan"),
});

const dataModel = (over: Json = {}): Json => ({
  trip: {
    region: "HADONG",
    startDate: null,
    nights: null,
    companion: null,
    travelModes: null,
  },
  placeList: ["1", "2"],
  places: {
    "1": { content: summary("1"), reason: "바다가 보여요" },
    "2": { content: summary("2"), reason: "" },
    "3": { content: summary("3"), reason: "" },
    "4": { content: summary("4"), reason: "" },
  },
  compare: { "3": ["주차 가능"], "4": [] },
  ...over,
});

const surface = (
  components: unknown[],
  model: Json = dataModel(),
  over: Json = {},
) => [
  {
    version: "1.0",
    createSurface: {
      surfaceId: "dami-1",
      catalogId: DAMI_CATALOG_ID,
      components,
      dataModel: model,
      ...over,
    },
  },
];

// root Stack 아래에 부품을 그대로 둔다.
const withRoot = (...parts: Json[]) => [
  { id: "root", component: "Stack", children: parts.map((p) => p.id) },
  ...parts,
];

const allParts = () =>
  withRoot(
    placeCard(),
    datePicker(),
    companionPicker(),
    placeCompare(),
    planPreview(),
    askDami(),
    primaryButton(),
  );

// 기준이 되는 부품 하나(PrimaryButton)를 함께 둬서, 검사 대상만 빠지는지 본다.
const kindsOf = (...parts: Json[]) =>
  parseDamiSurface(
    surface(withRoot(...parts, primaryButton("keep"))),
  )?.parts.map((p) => p.kind);

// 서버 hasLineBreak와 같은 목록이다. 구현의 목록과 따로 적어 두어야 한쪽이 빠졌을 때 잡힌다.
const LINE_BREAK_CASES: [string, string][] = [
  ["LF", "\n"],
  ["CR", "\r"],
  ["VT", "\u000B"],
  ["FF", "\f"],
  ["NEL", "\u0085"],
  ["LS", "\u2028"],
  ["PS", "\u2029"],
];

describe("parseDamiSurface", () => {
  it("parses server surface into parts in root order", () => {
    const result = parseDamiSurface(surface(allParts()));
    expect(result).not.toBeNull();
    if (!result) return;
    expect(result.surfaceId).toBe("dami-1");
    expect(result.parts.map((p) => p.kind)).toEqual([
      "PlaceCard",
      "DatePicker",
      "CompanionPicker",
      "PlaceCompare",
      "PlanPreview",
      "AskDami",
      "PrimaryButton",
    ]);
    expect(result.parts[0]).toEqual({
      kind: "PlaceCard",
      id: "c1",
      placeIds: ["1", "2"],
    });
    expect(result.parts[2]).toEqual({
      kind: "CompanionPicker",
      id: "c3",
      options: ["WITH_KIDS", "WITH_PARENTS", "WHOLE_FAMILY"],
    });
    expect(result.parts[3]).toEqual({
      kind: "PlaceCompare",
      id: "c4",
      placeIds: ["3", "4"],
      recommendId: "3",
      reason: "아이와 걷기 편해요",
    });
    expect(result.parts[5]).toEqual({
      kind: "AskDami",
      id: "c6",
      question: "1박이면 충분해?",
      userMessage: "1박이면 충분해?",
    });
    expect(result.places["1"].content.id).toBe("1");
    expect(result.places["1"].reason).toBe("바다가 보여요");
    expect(result.compareFacts["3"]).toEqual(["주차 가능"]);
    expect(result.compareFacts["4"]).toEqual([]);
  });

  describe("returns null for", () => {
    it("missing or non-array a2ui", () => {
      expect(parseDamiSurface(undefined)).toBeNull();
      expect(parseDamiSurface(null)).toBeNull();
      expect(parseDamiSurface({ version: "1.0" })).toBeNull();
      expect(parseDamiSurface([])).toBeNull();
    });

    it("other version", () => {
      const [message] = surface(allParts());
      expect(parseDamiSurface([{ ...message, version: "0.9" }])).toBeNull();
    });

    it("other catalog", () => {
      expect(
        parseDamiSurface(
          surface(allParts(), dataModel(), { catalogId: "other" }),
        ),
      ).toBeNull();
    });

    it("missing root", () => {
      expect(parseDamiSurface(surface([primaryButton()]))).toBeNull();
    });

    it("root that is not a Stack", () => {
      expect(
        parseDamiSurface(
          surface([{ ...primaryButton(), id: "root" }, primaryButton()]),
        ),
      ).toBeNull();
    });

    it("dangling child id", () => {
      const components = [
        { id: "root", component: "Stack", children: ["c7", "missing"] },
        primaryButton(),
      ];
      expect(parseDamiSurface(surface(components))).toBeNull();
    });

    it("cycle", () => {
      const components = [
        { id: "root", component: "Stack", children: ["c1", "c7"] },
        { id: "c1", component: "Stack", children: ["root"] },
        primaryButton(),
      ];
      expect(parseDamiSurface(surface(components))).toBeNull();
    });

    it("empty root children", () => {
      expect(
        parseDamiSurface(
          surface([{ id: "root", component: "Stack", children: [] }]),
        ),
      ).toBeNull();
    });

    it("nested Stack with no children", () => {
      const components = [
        { id: "root", component: "Stack", children: ["s1", "c7"] },
        { id: "s1", component: "Stack", children: [] },
        primaryButton(),
      ];
      expect(parseDamiSurface(surface(components))).toBeNull();
    });

    it("every part skipped", () => {
      expect(
        parseDamiSurface(surface(withRoot({ id: "x", component: "Map" }))),
      ).toBeNull();
    });

    it("empty or non-string surfaceId", () => {
      expect(
        parseDamiSurface(surface(allParts(), dataModel(), { surfaceId: "" })),
      ).toBeNull();
      expect(
        parseDamiSurface(surface(allParts(), dataModel(), { surfaceId: 1 })),
      ).toBeNull();
    });

    it("duplicate component id", () => {
      const components = [...withRoot(primaryButton()), askDami("c7")];
      expect(parseDamiSurface(surface(components))).toBeNull();
    });

    it("null entry in components instead of throwing", () => {
      expect(
        parseDamiSurface(surface([...withRoot(primaryButton()), null])),
      ).toBeNull();
    });

    it("exception while parsing", () => {
      const message = {
        version: "1.0",
        get createSurface(): never {
          throw new Error("boom");
        },
      };
      expect(parseDamiSurface([message])).toBeNull();
    });
  });

  describe("skips only", () => {
    it("unknown component", () => {
      expect(kindsOf({ id: "x", component: "Map" })).toEqual(["PrimaryButton"]);
    });

    it("nested Stack and everything under it", () => {
      const components = [
        { id: "root", component: "Stack", children: ["s1", "c7"] },
        { id: "s1", component: "Stack", children: ["c6"] },
        askDami(),
        primaryButton(),
      ];
      expect(
        parseDamiSurface(surface(components))?.parts.map((p) => p.kind),
      ).toEqual(["PrimaryButton"]);
    });

    it("AskDami with an invalid question", () => {
      expect(kindsOf(askDami("a", "가".repeat(31)))).toEqual(["PrimaryButton"]);
      expect(kindsOf(askDami("a", ""))).toEqual(["PrimaryButton"]);
      expect(kindsOf(askDami("a", "   "))).toEqual(["PrimaryButton"]);
      expect(kindsOf(askDami("a", "가\n나"))).toEqual(["PrimaryButton"]);
      expect(kindsOf(askDami("a", "가\u2028나"))).toEqual(["PrimaryButton"]);
      expect(kindsOf(askDami("a", "가\u0085나"))).toEqual(["PrimaryButton"]);
      expect(kindsOf(askDami("a", "가".repeat(30)))).toEqual([
        "AskDami",
        "PrimaryButton",
      ]);
    });

    it.each(LINE_BREAK_CASES)(
      "AskDami question with %s",
      (_name, lineBreak) => {
        expect(kindsOf(askDami("a", `가${lineBreak}나`))).toEqual([
          "PrimaryButton",
        ]);
      },
    );

    it.each(LINE_BREAK_CASES)(
      "PlaceCompare reason with %s",
      (_name, lineBreak) => {
        expect(
          kindsOf(placeCompare("p", { reason: `가${lineBreak}나` })),
        ).toEqual(["PrimaryButton"]);
      },
    );

    it("AskDami counts code points", () => {
      expect(kindsOf(askDami("a", "😀".repeat(30)))).toEqual([
        "AskDami",
        "PrimaryButton",
      ]);
      expect(kindsOf(askDami("a", "😀".repeat(31)))).toEqual(["PrimaryButton"]);
    });

    it("PrimaryButton with another intent", () => {
      expect(
        parseDamiSurface(
          surface(
            withRoot({ ...primaryButton(), intent: "ADD_ALL" }, askDami()),
          ),
        )?.parts.map((p) => p.kind),
      ).toEqual(["AskDami"]);
    });

    it("PlaceCompare with invalid place ids", () => {
      expect(kindsOf(placeCompare("p", { placeIds: ["3"] }))).toEqual([
        "PrimaryButton",
      ]);
      expect(kindsOf(placeCompare("p", { placeIds: ["3", "3"] }))).toEqual([
        "PrimaryButton",
      ]);
      expect(kindsOf(placeCompare("p", { placeIds: ["3", "9"] }))).toEqual([
        "PrimaryButton",
      ]);
    });

    it("PlaceCompare with an invalid reason", () => {
      expect(kindsOf(placeCompare("p", { reason: "가".repeat(41) }))).toEqual([
        "PrimaryButton",
      ]);
      expect(kindsOf(placeCompare("p", { reason: "가\n나" }))).toEqual([
        "PrimaryButton",
      ]);
      expect(kindsOf(placeCompare("p", { reason: "가".repeat(40) }))).toEqual([
        "PlaceCompare",
        "PrimaryButton",
      ]);
    });

    it("PlaceCard without usable places", () => {
      const parse = (placeList: unknown) =>
        parseDamiSurface(
          surface(
            withRoot(placeCard(), primaryButton()),
            dataModel({ placeList }),
          ),
        )?.parts.map((p) => p.kind);
      expect(parse([])).toEqual(["PrimaryButton"]);
      expect(parse(["8", "9"])).toEqual(["PrimaryButton"]);
      expect(parse(undefined)).toEqual(["PrimaryButton"]);
    });

    it("PlaceCard keeps only known places once", () => {
      const result = parseDamiSurface(
        surface(
          withRoot(placeCard()),
          dataModel({ placeList: ["2", "9", "1", "2"] }),
        ),
      );
      expect(result?.parts[0]).toEqual({
        kind: "PlaceCard",
        id: "c1",
        placeIds: ["2", "1"],
      });
    });

    it("parts whose event name differs", () => {
      expect(kindsOf({ ...placeCard("p"), addAction: event("add") })).toEqual([
        "PrimaryButton",
      ]);
      expect(
        kindsOf({ ...placeCard("p"), addAllAction: event("add_place") }),
      ).toEqual(["PrimaryButton"]);
      expect(
        kindsOf({ ...placeCard("p"), planAction: event("ask_dami") }),
      ).toEqual(["PrimaryButton"]);
      expect(
        kindsOf({ ...datePicker("p"), action: event("set_companion") }),
      ).toEqual(["PrimaryButton"]);
      expect(
        kindsOf({ ...companionPicker("p"), action: event("set_trip_date") }),
      ).toEqual(["PrimaryButton"]);
      expect(
        kindsOf({ ...placeCompare("p"), addAction: event("add_all") }),
      ).toEqual(["PrimaryButton"]);
      expect(kindsOf({ ...askDami("p"), action: event("make_plan") })).toEqual([
        "PrimaryButton",
      ]);
      expect(
        parseDamiSurface(
          surface(
            withRoot(
              { ...primaryButton(), action: event("add_all") },
              askDami(),
            ),
          ),
        )?.parts.map((p) => p.kind),
      ).toEqual(["AskDami"]);
    });

    it("parts whose @path binding is missing", () => {
      expect(kindsOf({ ...placeCard("p"), places: ["1"] })).toEqual([
        "PrimaryButton",
      ]);
      expect(kindsOf({ ...datePicker("p"), nights: 1 })).toEqual([
        "PrimaryButton",
      ]);
      expect(kindsOf({ ...companionPicker("p"), value: undefined })).toEqual([
        "PrimaryButton",
      ]);
      expect(kindsOf({ ...placeCompare("p"), facts: undefined })).toEqual([
        "PrimaryButton",
      ]);
      expect(kindsOf({ ...planPreview("p"), trip: "/trip" })).toEqual([
        "PrimaryButton",
      ]);
    });

    it("parts whose @path is not a JSON Pointer", () => {
      expect(kindsOf({ ...placeCard("p"), places: path("placeList") })).toEqual(
        ["PrimaryButton"],
      );
      expect(
        kindsOf({ ...datePicker("p"), startDate: path("trip/startDate") }),
      ).toEqual(["PrimaryButton"]);
      expect(
        kindsOf({ ...companionPicker("p"), value: path("trip/companion") }),
      ).toEqual(["PrimaryButton"]);
      expect(kindsOf({ ...placeCompare("p"), facts: path("compare") })).toEqual(
        ["PrimaryButton"],
      );
      expect(kindsOf({ ...planPreview("p"), trip: path("trip") })).toEqual([
        "PrimaryButton",
      ]);
    });

    it("parts whose @path does not resolve", () => {
      expect(kindsOf({ ...placeCard("p"), places: path("/missing") })).toEqual([
        "PrimaryButton",
      ]);
      expect(
        kindsOf({ ...datePicker("p"), nights: path("/trip/days") }),
      ).toEqual(["PrimaryButton"]);
      expect(
        kindsOf({ ...companionPicker("p"), value: path("/trip/who") }),
      ).toEqual(["PrimaryButton"]);
      expect(
        kindsOf({ ...placeCompare("p"), facts: path("/missing") }),
      ).toEqual(["PrimaryButton"]);
      expect(kindsOf({ ...planPreview("p"), trip: path("/missing") })).toEqual([
        "PrimaryButton",
      ]);
    });

    it("trip parts when the trip keys are absent", () => {
      const parse = (trip: unknown) =>
        parseDamiSurface(
          surface(
            withRoot(
              datePicker(),
              companionPicker(),
              planPreview(),
              primaryButton(),
            ),
            dataModel({ trip }),
          ),
        )?.parts.map((p) => p.kind);
      expect(parse({})).toEqual(["PlanPreview", "PrimaryButton"]);
      expect(parse(undefined)).toEqual(["PrimaryButton"]);
    });

    it("PlaceCard whose bound value is not a string array", () => {
      const parse = (placeList: unknown) =>
        parseDamiSurface(
          surface(
            withRoot(placeCard(), primaryButton()),
            dataModel({ placeList }),
          ),
        )?.parts.map((p) => p.kind);
      expect(parse(["1", 2])).toEqual(["PrimaryButton"]);
      expect(parse({ 0: "1" })).toEqual(["PrimaryButton"]);
    });

    it("PlaceCompare whose bound facts are not an object", () => {
      expect(
        parseDamiSurface(
          surface(
            withRoot(placeCompare(), primaryButton()),
            dataModel({ compare: [] }),
          ),
        )?.parts.map((p) => p.kind),
      ).toEqual(["PrimaryButton"]);
    });
  });

  it("PlaceCard reads ids from its own @path", () => {
    const result = parseDamiSurface(
      surface(
        withRoot({ ...placeCard(), places: path("/customList") }),
        dataModel({ customList: ["2"] }),
      ),
    );
    expect(result?.parts[0]).toEqual({
      kind: "PlaceCard",
      id: "c1",
      placeIds: ["2"],
    });
  });

  it("PlaceCompare reads facts from its own @path", () => {
    const result = parseDamiSurface(
      surface(
        withRoot({ ...placeCompare(), facts: path("/customCompare") }),
        dataModel({ customCompare: { "4": ["계단 많음", "x", "y", "z"] } }),
      ),
    );
    expect(result?.parts.map((p) => p.kind)).toEqual(["PlaceCompare"]);
    expect(result?.compareFacts).toEqual({
      "3": [],
      "4": ["계단 많음", "x", "y"],
    });
  });

  it("trip parts keep working when the bound trip values are null", () => {
    const parts = parseDamiSurface(
      surface(withRoot(datePicker(), companionPicker(), planPreview())),
    )?.parts;
    expect(parts?.map((p) => p.kind)).toEqual([
      "DatePicker",
      "CompanionPicker",
      "PlanPreview",
    ]);
  });

  it("PlaceCompare optional keys", () => {
    const parse = (part: Json) =>
      parseDamiSurface(surface(withRoot(part)))?.parts.find(
        (p) => p.kind === "PlaceCompare",
      );
    const { recommendId: _r, reason: _s, ...bare } = placeCompare();
    expect(parse(bare)).toMatchObject({ recommendId: null, reason: null });
    expect(parse(placeCompare("c4", { recommendId: "9" }))).toMatchObject({
      recommendId: null,
    });
    expect(parse(placeCompare("c4", { recommendId: "4" }))).toMatchObject({
      recommendId: "4",
    });
    expect(parse(placeCompare("c4", { reason: "  " }))).toMatchObject({
      reason: null,
    });
  });

  it("PlaceCompare always has facts for both places", () => {
    const result = parseDamiSurface(
      surface(withRoot(placeCompare()), dataModel({ compare: {} })),
    );
    expect(result?.compareFacts).toEqual({ "3": [], "4": [] });
  });

  it("compare facts keep the first three strings", () => {
    const result = parseDamiSurface(
      surface(
        withRoot(placeCompare()),
        dataModel({ compare: { "3": ["a", "b", "c", "d"], "4": ["a", 1] } }),
      ),
    );
    expect(result?.compareFacts).toEqual({ "3": ["a", "b", "c"], "4": [] });
  });

  it("CompanionPicker options", () => {
    const parse = (options: unknown) =>
      parseDamiSurface(
        surface(withRoot({ ...companionPicker(), options }, primaryButton())),
      )?.parts[0];
    expect(
      parse(["WHOLE_FAMILY", "SOLO", "WHOLE_FAMILY", "WITH_CHILD"]),
    ).toEqual({
      kind: "CompanionPicker",
      id: "c3",
      options: ["WHOLE_FAMILY", "WITH_KIDS"],
    });
    expect(parse(undefined)).toMatchObject({
      options: ["WITH_KIDS", "WITH_PARENTS", "WHOLE_FAMILY"],
    });
    expect(parse(["SOLO", "constructor"])).toMatchObject({
      kind: "PrimaryButton",
    });
  });

  it("AskDami user message falls back to the question", () => {
    const part = { ...askDami("c6", "  주차돼?  "), action: event("ask_dami") };
    expect(parseDamiSurface(surface(withRoot(part)))?.parts[0]).toEqual({
      kind: "AskDami",
      id: "c6",
      question: "주차돼?",
      userMessage: "주차돼?",
    });
  });

  it("AskDami uses the event user message when it differs from the question", () => {
    const part = {
      ...askDami("c6", "주차돼?"),
      action: event("ask_dami", { userMessage: "거기 주차 돼?" }),
    };
    expect(parseDamiSurface(surface(withRoot(part)))?.parts[0]).toEqual({
      kind: "AskDami",
      id: "c6",
      question: "주차돼?",
      userMessage: "거기 주차 돼?",
    });
  });

  it("AskDami blank or non-string user message falls back to the question", () => {
    const parse = (userMessage: unknown) => {
      const part = {
        ...askDami("c6", "주차돼?"),
        action: event("ask_dami", { userMessage }),
      };
      return parseDamiSurface(surface(withRoot(part)))?.parts[0];
    };
    expect(parse("  ")).toMatchObject({ userMessage: "주차돼?" });
    expect(parse("")).toMatchObject({ userMessage: "주차돼?" });
    expect(parse(3)).toMatchObject({ userMessage: "주차돼?" });
  });

  it("place entries are validated before conversion", () => {
    const places = {
      "1": { content: summary("1") },
      "2": { content: null, reason: "" },
      "3": { content: summary("9"), reason: "" },
      "4": { content: { ...summary("4"), title: 4 }, reason: "" },
      "5": { content: { ...summary("5"), region: null }, reason: "" },
      "7": null,
    };
    const result = parseDamiSurface(
      surface(withRoot(primaryButton()), dataModel({ places, placeList: [] })),
    );
    expect(Object.keys(result?.places ?? {})).toEqual(["1"]);
    expect(result?.places["1"].reason).toBe("");
  });

  it("ignores other message kinds and uses the matching createSurface", () => {
    const [message] = surface(withRoot(primaryButton()));
    const result = parseDamiSurface([
      {
        version: "1.0",
        updateComponents: { surfaceId: "dami-1", components: [] },
      },
      { version: "1.0", deleteSurface: { surfaceId: "dami-0" } },
      message,
    ]);
    expect(result?.parts.map((p) => p.kind)).toEqual(["PrimaryButton"]);
  });

  it("keeps only the first part of each kind, and up to two AskDami", () => {
    const result = parseDamiSurface(
      surface(
        withRoot(
          placeCard("p1"),
          placeCard("p2"),
          primaryButton("b1"),
          primaryButton("b2"),
          askDami("a1", "1박이면 충분해?"),
          askDami("a2", "아이도 좋아해?"),
          askDami("a3", "주차돼?"),
        ),
      ),
    );
    expect(result?.parts.map((p) => p.id)).toEqual(["p1", "b1", "a1", "a2"]);
  });
});

describe("isTreeValid", () => {
  const tree = (...nodes: Json[]) =>
    new Map(nodes.map((n) => [n.id as string, n]));
  const stack = (id: string, children: string[]): Json => ({
    id,
    component: "Stack",
    children,
  });
  const leaf = (id: string): Json => ({ id, component: "PrimaryButton" });

  it("accepts a tree and a shared child that is not a cycle", () => {
    expect(isTreeValid("root", tree(stack("root", ["a"]), leaf("a")))).toBe(
      true,
    );
    const diamond = tree(
      stack("root", ["s1", "s2"]),
      stack("s1", ["a"]),
      stack("s2", ["a"]),
      leaf("a"),
    );
    expect(isTreeValid("root", diamond)).toBe(true);
  });

  it("rejects a cycle without overflowing the stack", () => {
    expect(isTreeValid("root", tree(stack("root", ["root"])))).toBe(false);
    const deep = tree(
      stack("root", ["a", "s1"]),
      leaf("a"),
      stack("s1", ["s2"]),
      stack("s2", ["s1"]),
    );
    expect(isTreeValid("root", deep)).toBe(false);
  });

  it("rejects dangling children and empty Stacks", () => {
    expect(isTreeValid("root", tree(stack("root", ["x"])))).toBe(false);
    expect(isTreeValid("root", tree(stack("root", [])))).toBe(false);
    expect(isTreeValid("missing", tree(leaf("a")))).toBe(false);
  });
});

describe("readPointer", () => {
  const doc = { a: [10, { b: "x" }], "a/b": 1, "~k": 2, "": 3 };

  it("reads JSON pointers", () => {
    expect(readPointer(doc, "")).toBe(doc);
    expect(readPointer(doc, "/a/0")).toBe(10);
    expect(readPointer(doc, "/a/1/b")).toBe("x");
    expect(readPointer(doc, "/a~1b")).toBe(1);
    expect(readPointer(doc, "/~0k")).toBe(2);
    expect(readPointer(doc, "/")).toBe(3);
  });

  it("returns undefined for missing or unsafe paths", () => {
    expect(readPointer(doc, "/missing")).toBeUndefined();
    expect(readPointer(doc, "/a/2")).toBeUndefined();
    expect(readPointer(doc, "/a/length")).toBeUndefined();
    expect(readPointer(doc, "/constructor")).toBeUndefined();
    expect(readPointer(doc, "/a/0/x")).toBeUndefined();
    expect(readPointer(doc, "a")).toBeUndefined();
  });
});

describe("catalog", () => {
  it("카탈로그의 부품을 모두 해석한다", () => {
    const kinds = parseDamiSurface(surface(allParts()))?.parts.map(
      (p) => p.kind,
    );
    expect([...(kinds ?? []), "Stack"].sort()).toEqual(
      Object.keys(catalog.components).sort(),
    );
  });
});

describe("실제 서버 답", () => {
  it("장소 카드와 달력을 해석한다", () => {
    const result = parseDamiSurface(reply.a2ui);
    expect(result?.parts).toEqual([
      {
        kind: "PlaceCard",
        id: "c1",
        placeIds: ["132146", "130885", "133650", "128503"],
      },
      { kind: "DatePicker", id: "c2" },
    ]);
    expect(result?.places["133650"].content).toMatchObject({
      name: "원조강변할매재첩회식당",
      region: "HADONG",
      category: "FOOD",
      imageUrl: null,
      latitude: 35.0072296971,
    });
  });
});

describe("parseDamiPlace", () => {
  const entry = (over: Json = {}) => ({
    content: { ...summary("1"), ...over },
    reason: "이유",
  });

  it("이름·사진 덮어쓰기를 적용한다", () => {
    const place = parseDamiPlace(entry({ contentId: "3442627" }));
    expect(place?.content.name).toBe("티카페하동");
    expect(place?.content.imageUrl).toContain("3442623");
  });

  it("빠진 선택 값은 비워 둔다", () => {
    const place = parseDamiPlace({
      content: { contentId: "1", title: "가", region: "YECHEON" },
    });
    expect(place).toMatchObject({
      reason: "",
      content: {
        address: "",
        imageUrl: null,
        latitude: 0,
        longitude: 0,
        visitorStats: null,
      },
    });
  });

  it("방문자 지표는 모양이 맞을 때만 싣는다", () => {
    const stats = {
      totalVisitors: 3,
      dailyAverageVisitors: null,
      period: null,
      source: "PickTrip 내부 지표",
      baseDate: "2026-12-01",
      approximate: true,
    };
    expect(
      parseDamiPlace(entry({ visitorStats: stats }))?.content.visitorStats,
    ).toEqual(stats);
    expect(
      parseDamiPlace(entry({ visitorStats: { totalVisitors: "3" } }))?.content
        .visitorStats,
    ).toBeNull();
  });

  it("모양이 깨졌거나 모르는 지역이면 null", () => {
    expect(parseDamiPlace(null)).toBeNull();
    expect(parseDamiPlace({ content: null })).toBeNull();
    expect(parseDamiPlace(entry({ region: "SEOUL" }))).toBeNull();
    expect(parseDamiPlace(entry({ title: 3 }))).toBeNull();
  });
});
