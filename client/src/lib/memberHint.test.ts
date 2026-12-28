import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BASKET_MAP_KEY,
  clearLoginPending,
  EXPLORE_MAP_KEY,
  LOGIN_PENDING_KEY,
  MEMBER_HINT_KEY,
  MEMBER_HOME,
  markLoginPending,
  PRE_PAINT_SCRIPT,
  readMemberHint,
  SIDEBAR_KEY,
  saveMemberHint,
  TALK_CURRENT_KEY,
} from "./memberHint";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const blockStorage = () => {
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };
  vi.stubGlobal("localStorage", blocked);
  vi.stubGlobal("sessionStorage", blocked);
};

describe("회원 표시", () => {
  it("남긴 표시를 읽고, 지우면 없는 것으로 본다", () => {
    expect(readMemberHint()).toBeNull();

    saveMemberHint("uid-1");
    expect(localStorage.getItem(MEMBER_HINT_KEY)).toBe("uid-1");
    expect(readMemberHint()).toBe("uid-1");

    saveMemberHint(null);
    expect(localStorage.getItem(MEMBER_HINT_KEY)).toBeNull();
    expect(readMemberHint()).toBeNull();
  });

  it("로그인하러 떠난 표시를 남기고 지운다", () => {
    markLoginPending();
    expect(sessionStorage.getItem(LOGIN_PENDING_KEY)).toBe("1");

    clearLoginPending();
    expect(sessionStorage.getItem(LOGIN_PENDING_KEY)).toBeNull();
  });

  it("저장소를 쓸 수 없어도 오류를 내지 않는다", () => {
    blockStorage();

    expect(() => {
      saveMemberHint("uid-1");
      saveMemberHint(null);
      markLoginPending();
      clearLoginPending();
    }).not.toThrow();
    expect(readMemberHint()).toBeNull();
  });
});

describe("PRE_PAINT_SCRIPT", () => {
  function run(pathname: string, innerWidth = 1440) {
    const dataset: Record<string, string> = {};
    const replace = vi.fn();
    new Function("document", "location", "innerWidth", PRE_PAINT_SCRIPT)(
      { documentElement: { dataset } },
      { pathname, replace },
      innerWidth,
    );
    return { dataset, replace };
  }

  it("표시가 없으면 아무것도 붙이지 않고 옮기지 않는다", () => {
    const { dataset, replace } = run("/");

    expect(dataset).toEqual({});
    expect(replace).not.toHaveBeenCalled();
  });

  it("회원 표시가 있으면 회원 화면으로 그리고 주소는 그대로 둔다", () => {
    localStorage.setItem(MEMBER_HINT_KEY, "uid-1");

    const { dataset, replace } = run("/favorites");

    expect(dataset).toEqual({ member: "" });
    expect(replace).not.toHaveBeenCalled();
  });

  it("회원 표시가 있는데 랜딩으로 들어오면 홈으로 보낸다", () => {
    localStorage.setItem(MEMBER_HINT_KEY, "uid-1");

    const { dataset, replace } = run("/");

    expect(dataset.member).toBe("");
    expect(replace).toHaveBeenCalledExactlyOnceWith(MEMBER_HOME);
  });

  it("로그인하고 돌아온 첫 화면은 회원으로 보고, 그 표시는 한 번만 쓴다", () => {
    markLoginPending();

    expect(run("/basket").dataset.member).toBe("");
    expect(sessionStorage.getItem(LOGIN_PENDING_KEY)).toBeNull();
    expect(run("/basket").dataset.member).toBeUndefined();
  });

  it("로그인하고 랜딩으로 돌아오면, 옮겨 간 홈의 첫 화면도 회원으로 본다", () => {
    markLoginPending();

    expect(run("/").replace).toHaveBeenCalledExactlyOnceWith(MEMBER_HOME);
    expect(run(MEMBER_HOME).dataset.member).toBe("");
    expect(sessionStorage.getItem(LOGIN_PENDING_KEY)).toBeNull();
  });

  it("로그인 화면으로 되돌아왔으면 회원으로 보지 않는다", () => {
    markLoginPending();

    expect(run("/login").dataset.member).toBeUndefined();
  });

  it("1280px보다 좁으면 사이드바를 접고, 1280px부터는 펼친다", () => {
    expect(run("/explore", 1279).dataset.sidebar).toBe("collapsed");
    expect(run("/explore", 1280).dataset.sidebar).toBeUndefined();
  });

  it("넓은 화면에서 접어 둔 것을 기억한다", () => {
    localStorage.setItem(SIDEBAR_KEY, "collapsed");

    expect(run("/explore").dataset.sidebar).toBe("collapsed");
  });

  it.each([
    ["둘 다 비로그인", null, null, true],
    ["같은 회원", "uid-1", "uid-1", true],
    ["다른 회원", "uid-1", "uid-2", false],
    ["회원의 대화인데 지금은 비로그인", "uid-1", null, false],
    ["비로그인 대화인데 지금은 회원", null, "uid-1", false],
  ])(
    "보던 대화의 주인이 지난번에 확인된 회원과 같을 때만 대화 자리를 잡아 둔다: %s",
    (_, owner, member, isMarked) => {
      sessionStorage.setItem(
        TALK_CURRENT_KEY,
        JSON.stringify({ owner, id: "talk-1", isReopened: false }),
      );
      saveMemberHint(member);

      expect("talk" in run("/chat").dataset).toBe(isMarked);
    },
  );

  it("보던 대화의 기록이 깨져 있어도 나머지 표시는 붙인다", () => {
    sessionStorage.setItem(TALK_CURRENT_KEY, "{");
    localStorage.setItem(MEMBER_HINT_KEY, "uid-1");

    expect(run("/chat").dataset).toEqual({ member: "" });
  });

  it("바구니의 지도는 1024px부터 펼치고, 그보다 좁으면 접는다", () => {
    expect(run("/basket", 1024).dataset.basketMap).toBe("open");
    expect(run("/basket", 1023).dataset.basketMap).toBe("folded");
    expect(run("/basket", 390).dataset.basketMap).toBe("folded");
  });

  it("768px 이상에서만 바구니의 지도를 접거나 편 것을 기억한다", () => {
    localStorage.setItem(BASKET_MAP_KEY, "folded");
    expect(run("/basket", 1440).dataset.basketMap).toBe("folded");

    localStorage.setItem(BASKET_MAP_KEY, "open");
    expect(run("/basket", 768).dataset.basketMap).toBe("open");
    expect(run("/basket", 767).dataset.basketMap).toBe("folded");
  });

  it("탐색의 지도는 768px부터 펼치고, 거기서 고른 것을 기억한다", () => {
    expect(run("/explore", 768).dataset.exploreMap).toBe("open");
    expect(run("/explore", 767).dataset.exploreMap).toBe("folded");

    localStorage.setItem(BASKET_MAP_KEY, "folded");
    expect(run("/explore").dataset.exploreMap).toBe("open");
    localStorage.setItem(EXPLORE_MAP_KEY, "folded");
    expect(run("/explore", 768).dataset.exploreMap).toBe("folded");
    localStorage.setItem(EXPLORE_MAP_KEY, "open");
    expect(run("/explore", 767).dataset.exploreMap).toBe("folded");
  });

  it("상세의 지도는 폭만 보고 정하고, 목록 주소에는 붙이지 않는다", () => {
    localStorage.setItem(BASKET_MAP_KEY, "folded");
    localStorage.setItem(EXPLORE_MAP_KEY, "folded");
    expect(run("/contents/126508", 768).dataset).toEqual({
      placeMap: "open",
      sidebar: "collapsed",
    });
    expect(run("/contents/126508", 767).dataset.placeMap).toBe("folded");
    for (const pathname of ["/contents", "/contents/1/x"]) {
      expect(run(pathname).dataset).toEqual({});
    }
  });

  it("지도를 접을 수 없는 화면에는 지도 표시를 붙이지 않는다", () => {
    localStorage.setItem(BASKET_MAP_KEY, "folded");

    expect(run("/itinerary").dataset).toEqual({});
  });

  it("저장소를 쓸 수 없어도 오류를 내지 않는다", () => {
    blockStorage();

    expect(run("/").dataset.member).toBeUndefined();
    expect(run("/basket", 390).dataset.basketMap).toBe("folded");
    expect(run("/basket", 1440).dataset.basketMap).toBe("open");
    expect(run("/explore", 1440).dataset.exploreMap).toBe("open");
    expect(run("/contents/1", 1440).dataset.placeMap).toBe("open");
  });
});
