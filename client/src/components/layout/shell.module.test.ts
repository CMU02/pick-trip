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
  panel?: "open" | "floating";
  hasTalk?: boolean;
}

// AppShell이 그리는 틀에 고른 핀의 간단 정보와 아래 버튼 줄까지 둔다.
function setup({ route, scroll, size, basketMap, panel, hasTalk }: Screen) {
  const { dataset } = document.documentElement;
  if (basketMap) dataset.basketMap = basketMap;
  if (hasTalk) dataset.talk = "";
  document.body.innerHTML = `
    <div class="frame">
      <div class="stage" data-map-route="${route}" data-scroll="${scroll}"
        ${panel ? `data-panel="${panel}"` : ""}>
        <div class="column">
          <div class="body">
            ${scroll === "page" ? '<div data-slot="action-bar"></div>' : ""}
          </div>
        </div>
        <div class="map"><div data-slot="docked-peek"></div></div>
      </div>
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
  delete document.documentElement.dataset.talk;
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

  it("고른 핀을 둔 채 목록으로 돌아오면 알림은 다시 아래 버튼 줄 위에 뜬다", () => {
    const base = { route: "basket", scroll: "page" } as const;
    const open = setup({ ...base, size: MOBILE, basketMap: "open" });
    expect(open(".notice").bottom).toBe("auto");

    document.head.innerHTML = "";
    const folded = setup({ ...base, size: MOBILE, basketMap: "folded" });
    expect(folded(".notice").bottom).not.toBe("auto");
    expect(folded(".frame").getPropertyValue("--notice-gap")).toBe("112px");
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
    expect(style(".notice").bottom).toBe("auto");
  });
});
