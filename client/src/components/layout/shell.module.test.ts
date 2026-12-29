import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const CSS = ["src/app/globals.css", "src/components/layout/shell.module.css"];

function isMatch(condition: string, width: number, height: number): boolean {
  return condition.split(",").some((query) =>
    [...query.matchAll(/(min|max)-(width|height): (\d+)px/g)].every(
      ([, bound, side, px]) => {
        const size = side === "width" ? width : height;
        return bound === "min" ? size >= Number(px) : size <= Number(px);
      },
    ),
  );
}

// jsdom은 @media를 따지지 않는다. 이 크기에 맞는 규칙만 골라 순서대로 붙인다.
function applyCss(width: number, height: number) {
  const source = document.createElement("style");
  source.textContent = CSS.map((path) => readFileSync(path, "utf8"))
    .join("\n")
    .replace(/^@(import|custom-variant).*$/gm, "");
  document.head.append(source);
  const rules = [...(source.sheet?.cssRules ?? [])].flatMap((rule) => {
    if (rule instanceof CSSStyleRule) return [rule.cssText];
    if (!(rule instanceof CSSMediaRule)) return [];
    return isMatch(rule.media.mediaText, width, height)
      ? [...rule.cssRules].map((inner) => inner.cssText)
      : [];
  });
  source.textContent = rules.join("\n");
}

interface Screen {
  route: string;
  scroll: "page" | "inside";
  size: [number, number];
  basketMap?: "open" | "folded";
  exploreMap?: "open" | "folded";
  placeMap?: "open" | "folded";
  hasNoMap?: boolean;
  hasMapFab?: boolean;
  hasPlaceHeader?: boolean;
  panel?: "open" | "floating";
  hasTalk?: boolean;
  isMember?: boolean;
  isBlank?: boolean;
  hasPeek?: boolean;
  hasSessionNotice?: boolean;
}

// AppShell이 그리는 틀에 고른 핀의 간단 정보와 아래 버튼 줄까지 둔다.
function setup({
  route,
  scroll,
  size,
  basketMap,
  exploreMap,
  placeMap,
  hasNoMap,
  hasMapFab,
  hasPlaceHeader,
  panel,
  hasTalk,
  isMember,
  isBlank,
  hasPeek = true,
  hasSessionNotice,
}: Screen) {
  const { dataset } = document.documentElement;
  if (basketMap) dataset.basketMap = basketMap;
  if (exploreMap) dataset.exploreMap = exploreMap;
  if (placeMap) dataset.placeMap = placeMap;
  if (hasTalk) dataset.talk = "";
  if (isMember) dataset.member = "";
  document.body.innerHTML = `
    <div class="frame">
      <div class="stage" data-map-route="${route}" data-scroll="${scroll}"
        ${panel ? `data-panel="${panel}"` : ""}
        ${isBlank ? "data-map-blank" : ""}>
        <div class="column">
          <div class="body">
            ${scroll === "page" && route !== "explore" ? '<div data-slot="action-bar"></div>' : ""}
            ${hasNoMap ? '<span hidden data-slot="no-map"></span>' : ""}
            ${hasPlaceHeader ? '<header data-slot="place-header"></header>' : ""}
            ${hasMapFab ? '<button data-slot="map-fab"></button>' : ""}
          </div>
        </div>
        <div class="map">${hasPeek ? '<div data-slot="docked-peek"></div>' : ""}</div>
      </div>
      ${hasSessionNotice ? '<div data-slot="session-notice"></div>' : ""}
      <div class="notice"></div>
    </div>`;
  applyCss(...size);
  return (selector: string) =>
    getComputedStyle(document.querySelector(selector) as Element);
}

const MOBILE: [number, number] = [390, 844];
const TABLET: [number, number] = [820, 1180];
const DESKTOP: [number, number] = [1440, 900];

afterEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  delete document.documentElement.dataset.basketMap;
  delete document.documentElement.dataset.exploreMap;
  delete document.documentElement.dataset.placeMap;
  delete document.documentElement.dataset.talk;
  delete document.documentElement.dataset.member;
});

describe("shell.module.css 바구니와 일정", () => {
  it.each([
    ["basket", MOBILE],
    ["basket", TABLET],
    ["basket", DESKTOP],
    ["itinerary", MOBILE],
    ["itinerary", TABLET],
    ["itinerary", DESKTOP],
  ] as const)(
    "%s의 지도는 %j에서 붙어 있고 조상이 스크롤을 가두지 않는다",
    (route, size) => {
      const style = setup({
        route,
        scroll: "page",
        size: [...size],
        basketMap: "open",
      });

      expect(style(".map").position).toBe("sticky");
      expect(style(".map").top).toBe("var(--header-h)");
      for (const name of [".stage", ".frame", ".column"]) {
        expect(style(name).overflow).not.toBe("hidden");
        expect(style(name).position).not.toBe("absolute");
      }
    },
  );

  it("좁은 화면에서는 지도를 본문 위로 올리고, 넓으면 옆에 둔다", () => {
    const narrow = setup({ route: "itinerary", scroll: "page", size: TABLET });
    expect(narrow(".map").order).toBe("-1");
    expect(narrow(".map").zIndex).toBe("20");

    document.head.innerHTML = "";
    const wide = setup({ route: "itinerary", scroll: "page", size: DESKTOP });
    expect(wide(".stage").flexDirection).toBe("row");
    expect(wide(".map").order).toBe("0");
  });

  it("낮은 화면에서는 지도를 붙이지 않고 그만큼 비우지도 않는다", () => {
    const style = setup({
      route: "itinerary",
      scroll: "page",
      size: [800, 360],
    });

    expect(style(".map").position).toBe("relative");
    expect(style("html").getPropertyValue("--map-h")).toBe("0px");
  });

  it("휴대폰의 바구니는 지도와 목록 가운데 하나만 보인다", () => {
    const base = { route: "basket", scroll: "page" } as const;
    const open = setup({ ...base, size: MOBILE, basketMap: "open" });
    expect(open(".column").display).toBe("none");
    expect(open(".map").display).toBe("grid");

    document.head.innerHTML = "";
    const folded = setup({ ...base, size: MOBILE, basketMap: "folded" });
    expect(folded(".column").display).toBe("flex");
    expect(folded(".map").display).toBe("none");
    expect(folded("html").getPropertyValue("--map-h")).toBe("0px");
  });
});

describe("shell.module.css 알림", () => {
  const LOW_MOBILE: [number, number] = [667, 375];
  const page = { scroll: "page", size: MOBILE } as const;
  const inside = { scroll: "inside", size: MOBILE } as const;
  const read = (style: ReturnType<typeof setup>, name: string) =>
    style(".frame").getPropertyValue(name).trim();

  it.each<[string, Screen, string, string]>([
    [
      "탐색 목록",
      { ...page, route: "explore", hasMapFab: true },
      "12px",
      "16px",
    ],
    [
      "탐색 지도",
      { ...page, route: "explore", exploreMap: "open" },
      "68px",
      "72px",
    ],
    [
      "바구니 목록",
      { ...page, route: "basket", basketMap: "folded" },
      "12px",
      "16px",
    ],
    [
      "바구니 지도",
      { ...page, route: "basket", basketMap: "open" },
      "68px",
      "72px",
    ],
    [
      "상세",
      { ...page, route: "place", hasPlaceHeader: true, placeMap: "folded" },
      "76px",
      "16px",
    ],
    [
      "상세 지도",
      { ...page, route: "place", hasPlaceHeader: true, placeMap: "open" },
      "68px",
      "72px",
    ],
    ["만든 일정", { ...page, route: "itinerary" }, "12px", "72px"],
    ["저장한 일정", { ...page, route: "trip", isMember: true }, "12px", "72px"],
    ["일정 목록", { ...page, route: "saved", isMember: true }, "12px", "16px"],
    [
      "접은 대화",
      { ...inside, route: "chat", panel: "floating" },
      "68px",
      "72px",
    ],
    [
      "열린 대화",
      { ...inside, route: "chat", panel: "open", hasPeek: false },
      "68px",
      "72px",
    ],
    // 간단 정보가 뜨면 보기 전환을 감춘다. 지도가 낮아 그 자리까지 올린다.
    [
      "핀을 고른 열린 대화",
      { ...inside, route: "chat", panel: "open" },
      "12px",
      "72px",
    ],
    // 낮은 화면에서는 대화의 머리가 맨 위에 있고 간단 정보는 그 뒤에 가려진다.
    [
      "낮은 화면의 대화",
      { ...inside, route: "chat", panel: "open", size: LOW_MOBILE },
      "68px",
      "72px",
    ],
  ])(
    "휴대폰의 %s에서는 위에 뜨고 거기 있는 버튼을 비킨다",
    (_, screen, gap, right) => {
      const style = setup(screen);

      expect(style(".notice").bottom).toBe("auto");
      expect(style(".notice").top).toContain("var(--header-h)");
      expect(style(".notice").top).toContain("env(safe-area-inset-top)");
      expect(style(".notice").top).toContain("var(--session-gap)");
      expect(read(style, "--session-gap")).toBe(gap);
      expect(read(style, "--notice-right")).toBe(right);
    },
  );

  it("휴대폰에서 세션 안내가 떠 있으면 그 아래로 내려간다", () => {
    const heightOf = (hasSessionNotice: boolean) => {
      document.head.innerHTML = "";
      const style = setup({ ...page, route: "explore", hasSessionNotice });
      expect(style(".notice").top).toContain("var(--session-h)");
      return read(style, "--session-h");
    };

    expect(heightOf(false)).toBe("0px");
    expect(heightOf(true)).toBe("88px");
  });

  it.each<[string, Screen, string]>([
    ["탐색", { ...page, route: "explore", size: TABLET }, "24px"],
    ["바구니", { ...page, route: "basket", size: DESKTOP }, "112px"],
    [
      "접은 대화",
      { ...inside, route: "chat", panel: "floating", size: DESKTOP },
      "212px",
    ],
    [
      "열린 대화",
      { ...inside, route: "chat", panel: "open", size: TABLET },
      "88px",
    ],
  ])("768px 이상의 %s에서는 아래에 뜬다", (_, screen, gap) => {
    const style = setup({ ...screen, hasPeek: false, hasSessionNotice: true });

    expect(style(".notice").top).toBe("auto");
    expect(style(".notice").bottom).toContain("var(--notice-gap)");
    expect(read(style, "--notice-gap")).toBe(gap);
  });
});

describe("shell.module.css 저장한 일정", () => {
  const LOW: [number, number] = [800, 360];
  const base = { scroll: "page", isMember: true } as const;
  const mapHeight = (style: ReturnType<typeof setup>) =>
    style("html").getPropertyValue("--map-h");

  it.each([
    ["saved", TABLET],
    ["saved", DESKTOP],
    ["trip", MOBILE],
    ["trip", TABLET],
    ["trip", DESKTOP],
  ] as const)("회원의 %s에는 %j에서 지도가 붙어 있다", (route, size) => {
    const style = setup({ ...base, route, size: [...size] });

    expect(style(".map").display).toBe("grid");
    expect(style(".map").position).toBe("sticky");
    expect(mapHeight(style) === "0px").toBe(size === DESKTOP);
    expect(style(".body").maxWidth).not.toBe("760px");
  });

  it("일정 화면의 크기는 만드는 일정과 같고, 목록의 열은 따로 정한다", () => {
    const read = (route: string, size: [number, number]) => {
      document.head.innerHTML = "";
      const style = setup({ ...base, route, size });
      return [
        mapHeight(style),
        style(".stage").getPropertyValue("--column-w").replace(/\s/g, ""),
      ];
    };

    expect(read("trip", MOBILE)).toEqual(read("itinerary", MOBILE));
    expect(read("trip", DESKTOP)).toEqual(read("itinerary", DESKTOP));
    expect(read("saved", DESKTOP)[1]).toBe("clamp(420px,41vw,580px)");
  });

  it.each([
    ["보일 것이 없는 목록", { route: "saved", isBlank: true }],
    ["보일 것이 없는 일정", { route: "trip", isBlank: true }],
    ["비회원의 목록", { route: "saved", isMember: false }],
    ["비회원의 일정", { route: "trip", isMember: false }],
  ])(
    "%s에는 어느 폭에서도 지도 자리가 없고 본문이 가운데로 온다",
    (_, screen) => {
      for (const size of [MOBILE, TABLET, DESKTOP, LOW]) {
        document.head.innerHTML = "";
        const style = setup({ ...base, ...screen, size });

        expect(style(".map").display).toBe("none");
        expect(mapHeight(style)).toBe("0px");
        expect(style(".column").flexGrow).toBe("1");
        expect(style(".column").width).toBe("auto");
        expect(style(".body").maxWidth).toBe("760px");
      }
    },
  );

  it("휴대폰의 목록에는 회원이어도 지도 자리가 없다", () => {
    const style = setup({ ...base, route: "saved", size: MOBILE });

    expect(style(".map").display).toBe("none");
    expect(mapHeight(style)).toBe("0px");
  });

  it.each(["basket", "itinerary"])(
    "비회원의 %s는 그대로 지도가 있다",
    (route) => {
      const style = setup({
        ...base,
        isMember: false,
        route,
        size: DESKTOP,
        basketMap: "open",
      });

      expect(style(".map").display).toBe("grid");
      expect(style(".column").width).toBe("var(--column-w)");
    },
  );
});

describe("shell.module.css 탐색과 상세", () => {
  const explore = { route: "explore", scroll: "page" } as const;
  const place = { route: "place", scroll: "page" } as const;
  const LOW: [number, number] = [800, 360];
  const mapHeight = (style: ReturnType<typeof setup>) =>
    style("html").getPropertyValue("--map-h");

  it.each([
    ["explore", TABLET, "42"],
    ["explore", DESKTOP, null],
    ["place", TABLET, "42"],
    ["place", DESKTOP, null],
  ] as const)(
    "%s의 지도는 %j에서 회원이 아니어도 붙어 있다",
    (route, size, share) => {
      const style = setup({
        route,
        scroll: "page",
        size: [...size],
        [`${route}Map`]: "open",
      });

      expect(style(".map").display).toBe("grid");
      expect(style(".map").position).toBe("sticky");
      expect(style(".column").display).toBe("flex");
      if (share) expect(mapHeight(style)).toContain(`0.${share}`);
      else expect(mapHeight(style)).toBe("0px");
    },
  );

  it("본문 열의 너비를 화면마다 정한다", () => {
    const widthOf = (route: string) => {
      document.head.innerHTML = "";
      return setup({ route, scroll: "page", size: DESKTOP })(".stage")
        .getPropertyValue("--column-w")
        .replace(/\s/g, "");
    };

    expect(widthOf("explore")).toBe("clamp(420px,39vw,580px)");
    expect(widthOf("place")).toBe("clamp(400px,36vw,520px)");
  });

  it.each([TABLET, DESKTOP])(
    "%j에서 접은 탐색은 지도 없이 전체 폭을 쓴다",
    (...size) => {
      const style = setup({
        ...explore,
        size: size as [number, number],
        exploreMap: "folded",
      });

      expect(style(".map").display).toBe("none");
      expect(mapHeight(style)).toBe("0px");
      expect(style(".column").width).toBe("auto");
      expect(style(".body").maxWidth).toBe("none");
    },
  );

  it("세션 안내는 상세의 머리와 휴대폰 지도의 버튼 아래로 비킨다", () => {
    const gapOf = (screen: Omit<Screen, "scroll">) => {
      document.head.innerHTML = "";
      return setup({ ...screen, scroll: "page" })(".frame")
        .getPropertyValue("--session-gap")
        .trim();
    };
    const place = { route: "place", hasPlaceHeader: true };

    expect(gapOf({ route: "explore", size: DESKTOP })).toBe("12px");
    expect(gapOf({ ...place, size: MOBILE, placeMap: "folded" })).toBe("76px");
    expect(gapOf({ ...place, size: DESKTOP })).toBe("72px");
    expect(gapOf({ ...place, size: MOBILE, placeMap: "open" })).toBe("68px");
    expect(gapOf({ route: "explore", size: MOBILE, exploreMap: "open" })).toBe(
      "68px",
    );
  });

  it("탐색을 접은 것이 바구니의 폭을 바꾸지 않는다", () => {
    const style = setup({
      route: "basket",
      scroll: "page",
      size: DESKTOP,
      basketMap: "folded",
      exploreMap: "folded",
    });
    expect(style(".body").maxWidth).toBe("760px");
  });

  it.each([
    ["explore", "exploreMap"],
    ["place", "placeMap"],
  ] as const)(
    "휴대폰의 %s는 지도와 본문 가운데 하나만 보인다",
    (route, mark) => {
      const base = { route, scroll: "page", size: MOBILE } as const;
      const open = setup({ ...base, [mark]: "open" });
      expect(open(".column").display).toBe("none");
      expect(open(".map").display).toBe("grid");
      expect(open(".map").height).toBe("var(--map-h)");
      expect(mapHeight(open)).toContain("100dvh");

      document.head.innerHTML = "";
      const folded = setup({ ...base, [mark]: "folded" });
      expect(folded(".column").display).toBe("flex");
      expect(folded(".map").display).toBe("none");
      expect(mapHeight(folded)).toBe("0px");
    },
  );

  it("탐색의 지도를 연 채 상세로 가도 상세의 본문이 보인다", () => {
    const style = setup({
      ...place,
      size: MOBILE,
      exploreMap: "open",
      placeMap: "folded",
    });
    expect(style(".column").display).toBe("flex");
    expect(style(".map").display).toBe("none");
  });

  it.each([
    ["서버가 그린 표시만 있어도", { hasNoMap: true }],
    ["화면이 알린 뒤에도", { hasNoMap: true, isBlank: true }],
  ])("지도가 없는 장소에는 %s 어느 폭에서나 지도 자리가 없다", (_, mark) => {
    for (const size of [MOBILE, TABLET, DESKTOP, LOW]) {
      document.head.innerHTML = "";
      const placeMap = size === MOBILE ? "folded" : "open";
      const style = setup({ ...place, ...mark, size, placeMap });

      expect(style(".map").display).toBe("none");
      expect(mapHeight(style)).toBe("0px");
      expect(style(".column").display).toBe("flex");
      expect(style(".column").width).toBe("auto");
      expect(style(".body").maxWidth).toBe("760px");
    }
  });
});

describe("shell.module.css 대화 화면", () => {
  it.each([
    ["chat", "open", false],
    ["history", "open", false],
    // 아직 패널을 모를 때는 보던 대화가 있으면 연다.
    ["chat", undefined, true],
  ] as const)(
    "%s에서 패널이 %s이고 보던 대화가 %s면 본문을 연다",
    (route, panel, hasTalk) => {
      const style = setup({
        route,
        scroll: "inside",
        size: MOBILE,
        panel,
        hasTalk,
      });

      expect(style(".stage").overflow).toBe("hidden");
      expect(style(".column").position).toBe("absolute");
      expect(style(".column").pointerEvents).toBe("auto");
      expect(style(".body").overflowY).toBe("auto");
    },
  );

  it("패널이 떠 있으면 빈 곳을 눌러 지도에 닿는다", () => {
    const style = setup({
      route: "chat",
      scroll: "inside",
      size: MOBILE,
      panel: "floating",
      hasTalk: true,
    });

    expect(style(".column").pointerEvents).toBe("none");
  });
});
