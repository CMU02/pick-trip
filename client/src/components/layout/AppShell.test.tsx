import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { flushSync } from "react-dom";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BASKET_MAP_KEY,
  EXPLORE_MAP_KEY,
  MEMBER_HOME,
  SIDEBAR_KEY,
  saveMemberHint,
} from "@/lib/memberHint";
import { useDamiStore } from "@/stores/damiStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { mockViewport } from "@/test/viewport";

const { nav, auth } = vi.hoisted(() => ({
  nav: { pathname: "/explore", replace: vi.fn(), push: vi.fn() },
  auth: { status: "loading", user: null as object | null, logout: vi.fn() },
}));
const router = { push: nav.push, replace: nav.replace };
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => router,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...auth }) }));
// 카카오 지도는 띄우지 않고, 언제 만들어지고 언제 보이는지만 본다.
vi.mock("@/components/map/MapStage", () => ({
  MapStage: ({ isVisible }: { isVisible: boolean }) => (
    <section aria-label="지도" data-visible={isVisible} />
  ),
}));

import { NoMap } from "@/components/map/NoMap";
import { useBlankMap } from "@/hooks/useBlankMap";
import { type FoldRoute, useMapFold } from "@/hooks/useMapFold";
import { usePlaceTrailStore } from "@/stores/placeTrailStore";

import { AppShell } from "./AppShell";

const onMount = vi.fn();
const onUnmount = vi.fn();
function Body() {
  useEffect(() => {
    onMount();
    return () => onUnmount();
  }, []);
  return <main>본문</main>;
}

const shell = () => (
  <AppShell
    header={<header>비로그인 헤더</header>}
    footer={<footer>비로그인 푸터</footer>}
  >
    <Body />
  </AppShell>
);

type Status = "loading" | "authenticated" | "unauthenticated";
function setStatus(status: Status) {
  auth.status = status;
  auth.user =
    status === "authenticated" ? { uid: "u1", nickname: "김여행" } : null;
}

const guestHeader = () => screen.queryByText("비로그인 헤더");
const guestFooter = () => screen.queryByText("비로그인 푸터");
const sidebar = () => screen.queryByRole("complementary", { name: "사이드바" });
const topBar = () =>
  document.querySelector<HTMLElement>("[data-slot='member-top-bar']");
const memberFooter = () =>
  screen.queryByRole("navigation", { name: "고객 지원과 약관" });
const tabBar = () => screen.queryByRole("navigation", { name: "하단 메뉴" });
const map = () => screen.queryByRole("region", { name: "지도" });
const stage = () => document.querySelector("[data-slot='app-stage']");

let setWidth: (width: number) => void;

beforeEach(() => {
  setWidth = mockViewport(1440);
  nav.pathname = "/explore";
  setStatus("loading");
  localStorage.clear();
  delete document.documentElement.dataset.sidebar;
  for (const name of ["basketMap", "exploreMap", "placeMap"]) {
    delete document.documentElement.dataset[name];
  }
  useMapStageStore.setState(useMapStageStore.getInitialState(), true);
  usePlaceTrailStore.setState(usePlaceTrailStore.getInitialState(), true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AppShell 본문", () => {
  it.each<[Status, Status]>([
    ["loading", "authenticated"],
    ["loading", "unauthenticated"],
    ["authenticated", "unauthenticated"],
  ])("%s에서 %s로 바뀌어도 본문이 다시 마운트되지 않는다", (from, to) => {
    setStatus(from);
    const { rerender } = render(shell());
    const body = screen.getByText("본문");

    setStatus(to);
    rerender(shell());

    expect(screen.getByText("본문")).toBe(body);
    expect(onMount).toHaveBeenCalledTimes(1);
    expect(onUnmount).not.toHaveBeenCalled();
  });

  it("틀이 없는 화면과 푸터가 없는 화면으로 옮겨도 본문 자리는 같다", () => {
    setStatus("authenticated");
    const { rerender } = render(shell());

    for (const pathname of ["/share/abc", "/chat", "/login", "/basket"]) {
      nav.pathname = pathname;
      rerender(shell());
    }

    expect(onMount).toHaveBeenCalledTimes(1);
    expect(onUnmount).not.toHaveBeenCalled();
  });

  it("서버가 그린 화면을 오류 없이 이어받고, 접힌 상태도 그대로 이어받는다", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(shell());
    document.body.append(container);
    document.documentElement.dataset.sidebar = "collapsed";
    const onRecoverableError = vi.fn();
    const consoleError = vi.spyOn(console, "error");

    const root = await act(async () =>
      hydrateRoot(container, shell(), { onRecoverableError }),
    );

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(onMount).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.sidebar).toBe("collapsed");
    expect(
      screen.getByRole("button", { name: "사이드바 펼치기" }),
    ).toHaveAttribute("aria-expanded", "false");
    await act(async () => root.unmount());
    container.remove();
  });
});

describe("AppShell 이어지는 지도", () => {
  it.each(["authenticated", "unauthenticated"] as const)(
    "%s: 지도 화면과 아닌 화면을 오가도 본문이 다시 마운트되지 않는다",
    (status) => {
      setStatus(status);
      nav.pathname = MEMBER_HOME;
      const { rerender } = render(shell());
      const body = screen.getByText("본문");

      for (const pathname of ["/chat", "/chat/history", "/explore", "/chat"]) {
        nav.pathname = pathname;
        rerender(shell());
        expect(screen.getByText("본문")).toBe(body);
      }

      expect(onMount).toHaveBeenCalledTimes(1);
      expect(onUnmount).not.toHaveBeenCalled();
    },
  );

  it("지도 화면에 처음 들어올 때 지도를 만들고, 떠나면 지우지 않고 감춘다", () => {
    setStatus("authenticated");
    nav.pathname = MEMBER_HOME;
    const { rerender } = render(shell());
    expect(map()).not.toBeInTheDocument();

    nav.pathname = "/chat";
    rerender(shell());
    const section = map();
    expect(section).toHaveAttribute("data-visible", "true");

    nav.pathname = MEMBER_HOME;
    rerender(shell());
    expect(map()).toBe(section);
    expect(section).toHaveAttribute("data-visible", "false");

    nav.pathname = "/chat/history";
    rerender(shell());
    expect(map()).toBe(section);
    expect(section).toHaveAttribute("data-visible", "true");
  });

  it("지도 화면으로 바로 들어오면 서버가 그린 첫 화면부터 지도 자리가 있다", () => {
    nav.pathname = "/chat";

    expect(renderToString(shell())).toContain('data-map-route="chat"');
    expect(renderToString(shell())).toContain('aria-label="지도"');
  });

  it("패널 상태를 틀에 적는다. 대화 화면에서 아직 모르면 적지 않는다", () => {
    setStatus("authenticated");
    nav.pathname = "/chat";
    const { rerender } = render(shell());
    expect(stage()).toHaveAttribute("data-map-route", "chat");
    expect(stage()).not.toHaveAttribute("data-panel");

    act(() => useMapStageStore.getState().setPanel("floating"));
    expect(stage()).toHaveAttribute("data-panel", "floating");

    nav.pathname = "/chat/history";
    rerender(shell());
    expect(stage()).toHaveAttribute("data-map-route", "history");
    expect(stage()).toHaveAttribute("data-panel", "open");

    nav.pathname = "/favorites";
    rerender(shell());
    expect(stage()).not.toHaveAttribute("data-map-route");
    expect(stage()).not.toHaveAttribute("data-panel");
  });

  it("푸터도 본문과 같은 열에 있다", () => {
    setStatus("authenticated");
    render(shell());

    const column = document.querySelector("[data-slot='app-column']");
    expect(column).toContainElement(screen.getByText("본문"));
    expect(column).toContainElement(memberFooter());
  });
});

function FoldButton({ route = "basket" }: { route?: FoldRoute }) {
  const { isFolded, toggle } = useMapFold(route);
  return (
    <button type="button" onClick={toggle}>
      {isFolded ? "지도 보기" : "지도 접기"}
    </button>
  );
}

describe("AppShell 바구니와 일정의 지도", () => {
  const basket = () => (
    <AppShell header={null} footer={null}>
      <FoldButton />
      <Body />
    </AppShell>
  );
  const button = (name: string) => screen.getByRole("button", { name });
  const listButton = () => screen.queryByRole("button", { name: "목록 보기" });

  beforeEach(() => {
    setStatus("authenticated");
    nav.pathname = "/basket";
  });

  it("지도 화면을 오가도 본문은 한 번만 마운트되고 지도도 하나다", () => {
    nav.pathname = "/chat";
    const { rerender } = render(shell());
    const section = map();

    for (const pathname of [
      "/basket",
      "/itinerary",
      "/favorites",
      "/itinerary",
    ]) {
      nav.pathname = pathname;
      rerender(shell());
      expect(screen.getAllByRole("region", { name: "지도" })).toEqual([
        section,
      ]);
      expect(section).toHaveAttribute(
        "data-visible",
        String(pathname !== "/favorites"),
      );
    }

    expect(onMount).toHaveBeenCalledTimes(1);
    expect(onUnmount).not.toHaveBeenCalled();
  });

  it("문서 전체가 스크롤되는 화면인지 틀에 적는다", () => {
    const { rerender } = render(shell());
    for (const [pathname, scroll] of [
      ["/basket", "page"],
      ["/itinerary", "page"],
      ["/chat", "inside"],
      ["/chat/history", "inside"],
    ]) {
      nav.pathname = pathname;
      rerender(shell());
      expect(stage()).toHaveAttribute("data-scroll", scroll);
    }
    nav.pathname = "/favorites";
    rerender(shell());
    expect(stage()).not.toHaveAttribute("data-scroll");
  });

  it.each(["/basket", "/itinerary"])(
    "%s에는 대화 패널의 상태를 적지 않는다",
    (pathname) => {
      useMapStageStore.getState().setPanel("floating");
      nav.pathname = pathname;
      render(shell());

      expect(stage()).not.toHaveAttribute("data-panel");
    },
  );

  it.each(["/basket", "/itinerary"])(
    "%s에는 푸터가 본문과 같은 열에 있다",
    (pathname) => {
      nav.pathname = pathname;
      const { rerender } = render(shell());
      const column = document.querySelector("[data-slot='app-column']");
      expect(column).toContainElement(memberFooter());

      setStatus("unauthenticated");
      rerender(shell());
      expect(column).toContainElement(guestFooter());
    },
  );

  it("바구니에서 접으면 지도를 감추고, 다시 열면 같은 지도가 나온다", async () => {
    render(basket());
    const section = map();
    expect(section).toHaveAttribute("data-visible", "true");

    await userEvent.click(button("지도 접기"));
    expect(map()).toBe(section);
    expect(section).toHaveAttribute("data-visible", "false");

    await userEvent.click(button("지도 보기"));
    expect(map()).toBe(section);
    expect(section).toHaveAttribute("data-visible", "true");
  });

  it("접힌 채로 들어오면 지도를 만들지 않고, 일정으로 가면 만든다", () => {
    localStorage.setItem(BASKET_MAP_KEY, "folded");
    const { rerender } = render(basket());
    expect(map()).not.toBeInTheDocument();

    nav.pathname = "/itinerary";
    rerender(basket());
    expect(map()).toHaveAttribute("data-visible", "true");
  });

  it("서버는 바구니의 지도가 접혔는지 몰라 지도를 그리지 않고, 확정된 뒤에 만든다", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(basket());
    document.body.append(container);
    expect(container.innerHTML).toContain('data-map-route="basket"');
    expect(map()).not.toBeInTheDocument();
    const onRecoverableError = vi.fn();

    const root = await act(async () =>
      hydrateRoot(container, basket(), { onRecoverableError }),
    );

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(map()).toHaveAttribute("data-visible", "true");
    await act(async () => root.unmount());
    container.remove();
  });

  it("넓은 화면에는 목록 보기 버튼이 없다", () => {
    render(basket());

    expect(map()).toBeInTheDocument();
    expect(listButton()).not.toBeInTheDocument();
  });

  it("휴대폰에서 지도를 열면 목록 보기로 초점이 가고, 돌아오면 누른 버튼과 스크롤이 그대로다", async () => {
    setWidth(390);
    // 목록을 감추면 브라우저가 스크롤을 0으로 자른다.
    const isListShown = () =>
      document.documentElement.dataset.basketMap === "folded";
    let scrollY = 640;
    vi.spyOn(window, "scrollY", "get").mockImplementation(() => {
      if (!isListShown()) scrollY = 0;
      return scrollY;
    });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {
      expect(isListShown()).toBe(true);
    });
    render(basket());
    expect(map()).not.toBeInTheDocument();
    expect(listButton()).not.toBeInTheDocument();
    const opener = button("지도 보기");

    await userEvent.click(opener);
    expect(map()).toHaveAttribute("data-visible", "true");
    expect(listButton()).toHaveFocus();
    const column = document.querySelector("[data-slot='app-column']");
    expect(column).not.toContainElement(listButton());
    expect(window.scrollY).toBe(0);

    await userEvent.click(button("목록 보기"));
    expect(map()).toHaveAttribute("data-visible", "false");
    expect(listButton()).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 640);
    expect(onMount).toHaveBeenCalledTimes(1);
  });

  it("넓은 화면에서 보던 지도는 창이 좁아져도 쓰던 곳의 초점을 빼앗지 않는다", () => {
    // 브라우저는 미디어 쿼리마다 따로 알리고, React는 그 사이에도 그린다.
    const matchMedia = window.matchMedia;
    vi.stubGlobal("matchMedia", (query: string) => {
      const media = matchMedia(query);
      const wrapped = new Map<unknown, () => void>();
      return {
        get matches() {
          return media.matches;
        },
        addEventListener: (type: string, fn: () => void) => {
          const notify = () => flushSync(fn);
          wrapped.set(fn, notify);
          media.addEventListener(type, notify);
        },
        removeEventListener: (type: string, fn: () => void) => {
          const notify = wrapped.get(fn);
          if (notify) media.removeEventListener(type, notify);
        },
      };
    });
    render(basket());
    const focused = button("지도 접기");
    focused.focus();

    act(() => setWidth(390));

    expect(listButton()).not.toBeInTheDocument();
    expect(focused).toHaveFocus();
  });

  it("휴대폰에서 지도를 연 채 떠났다 돌아오면 목록부터 보인다", async () => {
    setWidth(390);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const { rerender } = render(basket());
    await userEvent.click(button("지도 보기"));

    nav.pathname = "/explore";
    rerender(basket());
    nav.pathname = "/basket";
    rerender(basket());

    expect(map()).toHaveAttribute("data-visible", "false");
    expect(button("지도 보기")).toBeInTheDocument();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

function Blank({ owner }: { owner: "saved" | "trip" }) {
  useBlankMap(owner, true);
  return null;
}

describe("AppShell 저장한 일정의 지도", () => {
  const blankShell = (owner: "saved" | "trip" | null) => (
    <AppShell header={null} footer={null}>
      {owner && <Blank key={owner} owner={owner} />}
    </AppShell>
  );

  beforeEach(() => {
    setStatus("authenticated");
    nav.pathname = "/itineraries";
  });

  it("목록에서 일정으로 옮겨도 지도와 본문이 다시 마운트되지 않는다", () => {
    const { rerender } = render(shell());
    const section = map();
    expect(section).toHaveAttribute("data-visible", "true");
    expect(stage()).toHaveAttribute("data-map-route", "saved");
    expect(stage()).toHaveAttribute("data-scroll", "page");

    nav.pathname = "/itineraries/x";
    rerender(shell());

    expect(map()).toBe(section);
    expect(section).toHaveAttribute("data-visible", "true");
    expect(stage()).toHaveAttribute("data-map-route", "trip");
    expect(stage()).toHaveAttribute("data-scroll", "page");
    expect(stage()).not.toHaveAttribute("data-map-blank");
    expect(onMount).toHaveBeenCalledTimes(1);
    expect(onUnmount).not.toHaveBeenCalled();
  });

  it("휴대폰의 목록에서는 지도를 만들지 않고, 일정을 열면 만든다", () => {
    setWidth(390);
    const { rerender } = render(shell());
    expect(map()).not.toBeInTheDocument();

    nav.pathname = "/itineraries/x";
    rerender(shell());
    expect(map()).toHaveAttribute("data-visible", "true");

    nav.pathname = "/itineraries";
    rerender(shell());
    expect(map()).toHaveAttribute("data-visible", "false");
  });

  it.each(["/itineraries", "/itineraries/x"])(
    "%s는 회원으로 확인된 뒤에만 지도를 만들고, 비회원이면 자리도 없앤다",
    (pathname) => {
      nav.pathname = pathname;
      setStatus("loading");
      const { rerender } = render(shell());
      expect(map()).not.toBeInTheDocument();
      expect(stage()).not.toHaveAttribute("data-map-blank");

      setStatus("unauthenticated");
      rerender(shell());
      expect(map()).not.toBeInTheDocument();
      expect(stage()).toHaveAttribute("data-map-blank");

      setStatus("authenticated");
      rerender(shell());
      expect(map()).toHaveAttribute("data-visible", "true");
      expect(stage()).not.toHaveAttribute("data-map-blank");
    },
  );

  it("비회원의 바구니와 일정은 지도를 그대로 둔다", () => {
    setStatus("unauthenticated");
    for (const pathname of ["/basket", "/itinerary"]) {
      nav.pathname = pathname;
      const { unmount } = render(shell());
      expect(map()).toHaveAttribute("data-visible", "true");
      expect(stage()).not.toHaveAttribute("data-map-blank");
      unmount();
    }
  });

  it("보일 것이 없다고 한 화면에서만 지도를 없애고, 떠나면 되돌린다", () => {
    const { rerender } = render(blankShell("saved"));
    expect(map()).toHaveAttribute("data-visible", "false");
    expect(stage()).toHaveAttribute("data-map-blank");

    // 앞 화면이 정리되는 사이에 새 화면도 없다고 알린다.
    nav.pathname = "/itineraries/x";
    rerender(blankShell("trip"));
    expect(map()).toHaveAttribute("data-visible", "false");
    expect(stage()).toHaveAttribute("data-map-blank");

    rerender(blankShell(null));
    expect(map()).toHaveAttribute("data-visible", "true");
    expect(stage()).not.toHaveAttribute("data-map-blank");
  });

  it("앞 화면의 표시는 다른 화면의 지도를 없애지 않는다", () => {
    useMapStageStore.getState().setBlank("saved", true);
    for (const pathname of ["/itineraries/x", "/chat", "/itinerary"]) {
      nav.pathname = pathname;
      const { unmount } = render(shell());
      expect(map()).toHaveAttribute("data-visible", "true");
      expect(stage()).not.toHaveAttribute("data-map-blank");
      unmount();
    }
  });
});

describe("AppShell 탐색과 상세의 지도", () => {
  // 화면마다 다른 본문이 온다. NoMap은 좌표 없는 장소의 본문에만 있다.
  const page = (route: FoldRoute, isNoMap = false) => (
    <AppShell header={null} footer={null}>
      <Body />
      <FoldButton key={route} route={route} />
      {isNoMap && <NoMap key={nav.pathname} />}
    </AppShell>
  );
  const button = (name: string) => screen.getByRole("button", { name });
  const backButton = () =>
    screen.queryByRole("button", { name: /^(목록|상세) 보기$/ });
  const { dataset } = document.documentElement;

  beforeEach(() => {
    setStatus("authenticated");
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  });

  it("탐색과 상세를 오가도 본문이 다시 마운트되지 않고 지도도 하나다", () => {
    const { rerender } = render(shell());
    const section = map();
    expect(section).toHaveAttribute("data-visible", "true");
    expect(stage()).toHaveAttribute("data-map-route", "explore");
    expect(stage()).toHaveAttribute("data-scroll", "page");

    for (const pathname of ["/contents/1", "/contents/2", "/explore"]) {
      nav.pathname = pathname;
      rerender(shell());
      expect(screen.getAllByRole("region", { name: "지도" })).toEqual([
        section,
      ]);
      expect(section).toHaveAttribute("data-visible", "true");
      expect(stage()).toHaveAttribute("data-scroll", "page");
    }
    expect(onMount).toHaveBeenCalledTimes(1);
    expect(onUnmount).not.toHaveBeenCalled();
  });

  it.each(["loading", "unauthenticated"] as const)(
    "%s: 회원이 아니어도 두 화면에 지도가 있다",
    (status) => {
      setStatus(status);
      for (const pathname of ["/explore", "/contents/1"]) {
        nav.pathname = pathname;
        const { unmount } = render(shell());
        expect(map()).toHaveAttribute("data-visible", "true");
        expect(stage()).not.toHaveAttribute("data-map-blank");
        unmount();
      }
    },
  );

  it("접어 둔 탐색에서는 지도를 만들지 않고, 상세로 가면 만든다", () => {
    localStorage.setItem(EXPLORE_MAP_KEY, "folded");
    const { rerender } = render(shell());
    expect(map()).not.toBeInTheDocument();

    nav.pathname = "/contents/1";
    rerender(shell());
    expect(map()).toHaveAttribute("data-visible", "true");
  });

  it("NoMap이면 지도를 만들지 않는다: 앱 안에서 옮겨 왔을 때", () => {
    nav.pathname = MEMBER_HOME;
    const { rerender } = render(page("place"));
    nav.pathname = "/contents/1";
    rerender(page("place", true));
    expect(map()).not.toBeInTheDocument();
    expect(stage()).toHaveAttribute("data-map-blank");

    nav.pathname = "/contents/2";
    rerender(page("place", true));
    expect(map()).not.toBeInTheDocument();
    expect(stage()).toHaveAttribute("data-map-blank");

    nav.pathname = "/contents/3";
    rerender(page("place"));
    expect(map()).toHaveAttribute("data-visible", "true");
    expect(stage()).not.toHaveAttribute("data-map-blank");
  });

  it("NoMap이면 지도를 만들지 않는다: 오류 화면처럼 처음부터 브라우저가 그릴 때", () => {
    nav.pathname = "/contents/1";
    render(page("place", true));
    expect(map()).not.toBeInTheDocument();
    expect(stage()).toHaveAttribute("data-map-blank");
  });

  it("NoMap이면 지도를 만들지 않는다: 주소를 바로 열었을 때", async () => {
    nav.pathname = "/contents/1";
    const container = document.createElement("div");
    container.innerHTML = renderToString(page("place", true));
    document.body.append(container);
    expect(container.querySelector("[data-slot='no-map']")).not.toBeNull();
    expect(map()).not.toBeInTheDocument();
    // 한 번이라도 만들면 SDK를 받는다.
    const seen: boolean[] = [];
    const observer = new MutationObserver(() => seen.push(map() !== null));
    observer.observe(container, { childList: true, subtree: true });
    const onRecoverableError = vi.fn();

    const root = await act(async () =>
      hydrateRoot(container, page("place", true), { onRecoverableError }),
    );

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(map()).not.toBeInTheDocument();
    expect(seen).not.toContain(true);
    expect(stage()).toHaveAttribute("data-map-blank");
    observer.disconnect();
    await act(async () => root.unmount());
    container.remove();
  });

  it("보던 지도는 좌표 없는 장소에서 감추고, 돌아오면 그대로 나온다", () => {
    const { rerender } = render(page("explore"));
    const section = map();
    nav.pathname = "/contents/1";
    rerender(page("place", true));
    expect(map()).toBe(section);
    expect(section).toHaveAttribute("data-visible", "false");

    nav.pathname = "/explore";
    rerender(page("explore"));
    expect(map()).toBe(section);
    expect(section).toHaveAttribute("data-visible", "true");
    expect(stage()).not.toHaveAttribute("data-map-blank");
  });

  it.each([
    ["explore", "/explore", "목록 보기"],
    ["place", "/contents/1", "상세 보기"],
  ] as const)(
    "휴대폰의 %s: 지도를 열면 돌아가는 버튼으로 초점이 가고, 돌아오면 스크롤과 초점이 그대로다",
    async (route, pathname, name) => {
      setWidth(390);
      nav.pathname = pathname;
      vi.stubGlobal("scrollY", 640);
      render(page(route));
      expect(map()).not.toBeInTheDocument();
      expect(backButton()).not.toBeInTheDocument();
      const opener = button("지도 보기");

      await userEvent.click(opener);
      expect(map()).toHaveAttribute("data-visible", "true");
      expect(button(name)).toHaveFocus();

      await userEvent.click(button(name));
      expect(map()).toHaveAttribute("data-visible", "false");
      expect(backButton()).not.toBeInTheDocument();
      expect(opener).toHaveFocus();
      expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 640);
    },
  );

  it("넓은 화면에는 돌아가는 버튼이 없다", () => {
    render(page("explore"));
    expect(map()).toHaveAttribute("data-visible", "true");
    expect(backButton()).not.toBeInTheDocument();
  });

  it("휴대폰에서 탐색의 지도로 상세에 다녀오면 지도가 열린 채고, 목록의 스크롤도 남아 있다", async () => {
    setWidth(390);
    vi.stubGlobal("scrollY", 640);
    const { rerender } = render(page("explore"));
    await userEvent.click(button("지도 보기"));

    nav.pathname = "/contents/1";
    rerender(page("place"));
    expect(map()).toHaveAttribute("data-visible", "false");
    expect(dataset.exploreMap).toBe("open");

    nav.pathname = "/explore";
    rerender(page("explore"));
    expect(map()).toHaveAttribute("data-visible", "true");
    await userEvent.click(button("목록 보기"));
    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 640);
  });

  it("휴대폰에서 다른 화면으로 떠나면 탐색과 상세의 지도를 모두 접는다", async () => {
    setWidth(390);
    const { rerender } = render(page("explore"));
    await userEvent.click(button("지도 보기"));
    nav.pathname = "/contents/1";
    rerender(page("place"));
    await userEvent.click(button("지도 보기"));
    expect(dataset).toMatchObject({ exploreMap: "open", placeMap: "open" });

    nav.pathname = MEMBER_HOME;
    rerender(page("explore"));
    expect(dataset).toMatchObject({ exploreMap: "folded", placeMap: "folded" });
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it.each(["/contents/2", "/explore"])(
    "휴대폰에서 상세의 지도를 연 채 %s로 가면 상세의 지도를 접는다",
    async (pathname) => {
      setWidth(390);
      nav.pathname = "/contents/1";
      const { rerender } = render(page("place"));
      await userEvent.click(button("지도 보기"));
      expect(dataset.placeMap).toBe("open");

      nav.pathname = pathname;
      rerender(page("place"));
      expect(dataset.placeMap).toBe("folded");
      expect(window.scrollTo).not.toHaveBeenCalled();
    },
  );

  it("주소가 바뀔 때마다 상세까지 온 길을 적는다", () => {
    const { rerender } = render(shell());
    for (const pathname of ["/contents/1", "/contents/2"]) {
      nav.pathname = pathname;
      rerender(shell());
    }
    expect(usePlaceTrailStore.getState()).toMatchObject({
      entries: ["/explore", "/contents/1", "/contents/2"],
      cursor: 2,
    });
  });
});

describe("AppShell 지역 확인", () => {
  afterEach(() => useDamiStore.setState({ regionConfirm: null }));

  it.each(["/explore", "/chat", "/login"])(
    "%s에서도 지역을 바꿀지 묻는 창이 하나 뜬다",
    (pathname) => {
      setStatus("unauthenticated");
      nav.pathname = pathname;
      render(shell());
      const regionConfirm = {
        region: "YEONGJU" as const,
        dropCount: 2,
        keepCount: 0,
      };
      act(() => useDamiStore.setState({ regionConfirm }));
      expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    },
  );
});

describe("AppShell 하단 탭과 상단 바", () => {
  it("로그인했으면 하단 탭이 있고, 상단 바는 대화 화면에서만 없다", () => {
    setStatus("authenticated");
    const { rerender } = render(shell());
    expect(tabBar()).toBeInTheDocument();
    expect(topBar()).toBeInTheDocument();

    for (const pathname of ["/chat", "/chat/history"]) {
      nav.pathname = pathname;
      rerender(shell());
      expect(tabBar()).toBeInTheDocument();
      expect(topBar()).not.toBeInTheDocument();
    }
    for (const pathname of ["/basket", "/itinerary"]) {
      nav.pathname = pathname;
      rerender(shell());
      expect(tabBar()).toBeInTheDocument();
      expect(topBar()).toBeInTheDocument();
    }
  });

  it("비로그인이면 어느 화면에도 하단 탭과 보기 전환이 없고 헤더는 있다", () => {
    setStatus("unauthenticated");
    for (const pathname of ["/explore", "/chat", "/chat/history"]) {
      nav.pathname = pathname;
      const { unmount } = render(shell());
      expect(tabBar()).not.toBeInTheDocument();
      expect(
        screen.queryByRole("navigation", { name: "홈 보기" }),
      ).not.toBeInTheDocument();
      expect(guestHeader()).toBeInTheDocument();
      unmount();
    }
  });
});

describe("AppShell 틀", () => {
  it("세션을 확인하는 동안에는 두 틀을 모두 그리고 CSS로 하나만 보이게 한다", () => {
    render(shell());

    for (const element of [guestHeader(), guestFooter()]) {
      expect(element?.closest(".guest-only")).not.toBeNull();
    }
    for (const element of [sidebar(), topBar(), memberFooter(), tabBar()]) {
      expect(element?.closest(".member-only")).not.toBeNull();
    }
    expect(screen.getByText("본문").closest(".guest-only")).toBeNull();
    expect(screen.getByText("본문").closest(".member-only")).toBeNull();
  });

  it("비로그인이면 헤더와 푸터만 있다", () => {
    setStatus("unauthenticated");
    render(shell());

    expect(guestHeader()).toBeInTheDocument();
    expect(guestFooter()).toBeInTheDocument();
    expect(sidebar()).not.toBeInTheDocument();
    expect(topBar()).not.toBeInTheDocument();
    expect(memberFooter()).not.toBeInTheDocument();
  });

  it("로그인했으면 사이드바와 상단 바, 짧은 푸터만 있다", () => {
    setStatus("authenticated");
    render(shell());

    expect(guestHeader()).not.toBeInTheDocument();
    expect(guestFooter()).not.toBeInTheDocument();
    expect(sidebar()).toBeInTheDocument();
    expect(topBar()).toBeInTheDocument();
    const footer = within(memberFooter() as HTMLElement);
    for (const [name, href] of [
      ["자주 묻는 질문", "/faq"],
      ["서비스 문의", "mailto:support@pick-trip.app"],
      ["이용약관", "/terms"],
      ["개인정보처리방침", "/privacy"],
      ["계정 삭제 안내", "/account-deletion"],
    ]) {
      expect(footer.getByRole("link", { name })).toHaveAttribute("href", href);
    }
  });

  it("푸터의 링크가 본문에 있는 내 정보에서만, 휴대폰에서 푸터를 감춘다", () => {
    setStatus("authenticated");
    nav.pathname = "/mypage";
    const { rerender } = render(shell());
    expect(memberFooter()?.closest(".max-md\\:hidden")).not.toBeNull();

    nav.pathname = "/faq";
    rerender(shell());
    expect(memberFooter()?.closest(".max-md\\:hidden")).toBeNull();
  });

  it.each(["/login", "/share/abc"])("%s에는 틀이 없다", (pathname) => {
    nav.pathname = pathname;
    for (const status of [
      "loading",
      "authenticated",
      "unauthenticated",
    ] as const) {
      setStatus(status);
      const { unmount } = render(shell());
      expect(screen.getByText("본문")).toBeVisible();
      for (const element of [
        guestHeader(),
        guestFooter(),
        sidebar(),
        topBar(),
        memberFooter(),
        tabBar(),
      ]) {
        expect(element).not.toBeInTheDocument();
      }
      unmount();
    }
  });

  it.each(["/chat", "/chat/history", MEMBER_HOME])(
    "%s에는 푸터가 없다",
    (pathname) => {
      nav.pathname = pathname;
      for (const status of ["authenticated", "unauthenticated"] as const) {
        setStatus(status);
        const { unmount } = render(shell());
        expect(guestFooter()).not.toBeInTheDocument();
        expect(memberFooter()).not.toBeInTheDocument();
        unmount();
      }
    },
  );
});

describe('AppShell 랜딩("/")', () => {
  beforeEach(() => {
    nav.pathname = "/";
  });

  it("로그인했으면 랜딩을 숨기고 홈으로 보낸다", () => {
    setStatus("authenticated");
    render(shell());

    expect(screen.getByText("본문")).not.toBeVisible();
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith(MEMBER_HOME);
  });

  it("비로그인이면 그대로 보여 준다", () => {
    setStatus("unauthenticated");
    render(shell());

    expect(screen.getByText("본문")).toBeVisible();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('ISR로 다시 만들 때의 "/index"도 랜딩으로 다룬다', () => {
    nav.pathname = "/index";
    render(shell());

    expect(screen.getByText("본문").closest(".guest-only")).not.toBeNull();
  });

  it("확인하는 동안에는 회원 표시가 있을 때만 랜딩이 숨는다", () => {
    render(shell());

    expect(screen.getByText("본문").closest(".guest-only")).not.toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe("AppShell 뒤로 가기로 되살아난 화면", () => {
  const reload = vi.fn();
  const show = (persisted: boolean) =>
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));

  beforeEach(() => {
    vi.stubGlobal("location", { href: "http://localhost/", reload });
  });

  it("떠난 뒤 로그인·로그아웃했거나 다른 회원이면 새로 고친다", () => {
    setStatus("unauthenticated");
    const { rerender } = render(shell());
    saveMemberHint("u1");
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);

    setStatus("authenticated");
    rerender(shell());
    saveMemberHint(null);
    show(true);
    expect(reload).toHaveBeenCalledTimes(2);

    saveMemberHint("다른 회원");
    show(true);
    expect(reload).toHaveBeenCalledTimes(3);
  });

  it("상태가 같거나 새로 연 화면이면 그대로 둔다", () => {
    setStatus("authenticated");
    render(shell());
    saveMemberHint("u1");
    show(true);
    saveMemberHint(null);
    show(false);

    expect(reload).not.toHaveBeenCalled();
  });
});

describe("AppShell 사이드바 접기", () => {
  const toggle = () =>
    screen.getByRole("button", { name: /사이드바 (접기|펼치기)/ });
  const collapsed = () => document.documentElement.dataset.sidebar;

  beforeEach(() => setStatus("authenticated"));

  it("넓은 화면에서 접으면 기억하고, 펼치면 지운다", async () => {
    render(shell());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(toggle());
    expect(collapsed()).toBe("collapsed");
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem(SIDEBAR_KEY)).toBe("collapsed");

    await userEvent.click(toggle());
    expect(collapsed()).toBeUndefined();
    expect(localStorage.getItem(SIDEBAR_KEY)).toBeNull();
  });

  it("좁은 화면에서 펼친 것은 기억하지 않는다", async () => {
    localStorage.setItem(SIDEBAR_KEY, "collapsed");
    document.documentElement.dataset.sidebar = "collapsed";
    setWidth(1024);
    render(shell());

    await userEvent.click(toggle());

    expect(collapsed()).toBeUndefined();
    expect(localStorage.getItem(SIDEBAR_KEY)).toBe("collapsed");
  });

  it("창이 좁아지면 접고, 다시 넓어지면 기억한 대로 돌아온다", () => {
    render(shell());

    act(() => setWidth(1024));
    expect(collapsed()).toBe("collapsed");
    expect(toggle()).toHaveAttribute("aria-expanded", "false");

    act(() => setWidth(1440));
    expect(collapsed()).toBeUndefined();
  });

  it("저장소를 쓸 수 없어도 접고 펼 수 있다", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    render(shell());

    await userEvent.click(toggle());
    expect(collapsed()).toBe("collapsed");

    act(() => setWidth(1024));
    act(() => setWidth(1440));
    expect(collapsed()).toBeUndefined();
  });

  it("Ctrl+B와 ⌘+B로 접고 펴되, 글을 쓰는 중에는 무시한다", async () => {
    render(
      <>
        <input aria-label="검색" />
        {shell()}
      </>,
    );

    await userEvent.keyboard("{Control>}b{/Control}");
    expect(collapsed()).toBe("collapsed");
    await userEvent.keyboard("{Meta>}b{/Meta}");
    expect(collapsed()).toBeUndefined();

    await userEvent.keyboard("b");
    await userEvent.keyboard("{Control>}{Shift>}b{/Shift}{/Control}");
    await userEvent.click(screen.getByRole("textbox", { name: "검색" }));
    await userEvent.keyboard("{Control>}b{/Control}");
    expect(collapsed()).toBeUndefined();
  });

  it("비로그인 화면에서는 단축키가 동작하지 않는다", async () => {
    setStatus("unauthenticated");
    render(shell());

    await userEvent.keyboard("{Control>}b{/Control}");

    expect(collapsed()).toBeUndefined();
  });

  it("휴대폰에는 사이드바가 보이지 않으므로 단축키를 브라우저에 맡긴다", () => {
    setWidth(390);
    render(shell());
    const before = collapsed();

    const isLeftAlone = fireEvent.keyDown(window, { key: "b", metaKey: true });

    expect(isLeftAlone).toBe(true);
    expect(collapsed()).toBe(before);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
