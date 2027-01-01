import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { savePendingGenerateOptions } from "@/lib/pendingGenerate";
import { useBasketStore } from "@/stores/basketStore";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { showNotice, useNoticeStore } from "@/stores/noticeStore";
import {
  basketItem,
  createAppFrame,
  createItineraryServer,
  failWith,
  GENERATE,
  GUEST,
  generated,
  type ItineraryServer,
  listItem,
  rawDay,
  rawVariant,
  resetItineraryStores,
  SAVE,
  SESSION,
} from "@/test/itineraryServer";
import { passDoubleTap } from "@/test/promptDialog";
import type { SaveItineraryRequest } from "@/types/itinerary";

import { ItineraryClient } from "./ItineraryClient";

vi.mock("@/services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));
const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const OPTIONS = { mode: "STRICT" as const, travelModes: ["CAR" as const] };

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => userEvent.click(button(name));
const rows = () => screen.queryAllByTestId("place");
const row = (title: string) => {
  const found = rows().find((el) => within(el).queryByText(title));
  if (!found) throw new Error(`없는 줄: ${title}`);
  return within(found);
};
// 눈에 보이는 하루: 번호, 이름, 시작 시각
const shownDay = () =>
  rows().map((el) => [
    within(el).getByTestId("place-number").textContent,
    within(el).getByRole("link").textContent,
    /\d\d:\d\d/.exec(el.textContent ?? "")?.[0],
  ]);
const openDay = (n: number) =>
  userEvent.click(screen.getByRole("tab", { name: new RegExp(`^${n}일차`) }));
const move = (title: string, name: "위로 옮기기" | "아래로 옮기기") =>
  userEvent.click(row(title).getByRole("button", { name: `${title} ${name}` }));
const timetable = () =>
  screen
    .getByRole("heading", { name: /^\d일차$/ })
    .closest<HTMLElement>("[tabindex]");
const askRemove = (title: string) =>
  userEvent.click(row(title).getByRole("button", { name: /일정에서 빼기$/ }));
async function remove(title: string) {
  await askRemove(title);
  await userEvent.click(row(title).getByRole("button", { name: "빼기" }));
}

const TRAVEL_MISSING = "이동 시간을 모르는 구간은 빼고 이은 시각이에요";

describe("DraftView", () => {
  let server: ItineraryServer;

  beforeEach(() => {
    router.push.mockReset();
    router.replace.mockReset();
    window.history.replaceState(null, "", "/itinerary");
    resetItineraryStores();
    server = createItineraryServer();
    useBasketStore
      .getState()
      .save(["a", "b", "c", "d"].map((id) => basketItem(id)));
    savePendingGenerateOptions(OPTIONS);
  });

  afterEach(() => window.history.replaceState(null, "", "/"));

  async function open() {
    const Frame = createAppFrame();
    const show = () =>
      render(
        <ItineraryClient
          regions="HADONG"
          startDate="2026-08-01"
          nights="1"
          companions=""
        />,
        { wrapper: Frame },
      );
    const view = show();
    await screen.findByRole("heading", { name: "1일차" });
    return { ...view, show };
  }
  async function save(title?: string) {
    await click("저장하기");
    if (title) {
      const input = screen.getByRole("textbox", { name: "일정명" });
      await userEvent.clear(input);
      await userEvent.type(input, title);
    }
    await click("저장하기");
  }
  const waitUntilSaved = () =>
    waitFor(() =>
      expect(useNoticeStore.getState().notice?.text).toBe("일정을 저장했어요"),
    );
  const savedBody = () =>
    server.sent(SAVE)[0].body as unknown as SaveItineraryRequest;

  it("순서를 바꾸면 그날 시각에 새 순서의 이동 시간을 넣고, 다른 날은 그대로 둔다", async () => {
    await open();
    expect(shownDay()).toEqual([
      ["1", "장소 a", "10:00"],
      ["2", "장소 b", "11:30"],
    ]);
    expect(screen.queryByText(TRAVEL_MISSING)).not.toBeInTheDocument();

    await move("장소 a", "아래로 옮기기");

    // 길을 찾는 동안에는 머무는 시간만 잇고 그렇다고 적는다.
    expect(shownDay()).toEqual([
      ["1", "장소 b", "10:00"],
      ["2", "장소 a", "11:00"],
    ]);
    expect(screen.getAllByText(TRAVEL_MISSING)).toHaveLength(1);
    await waitFor(() =>
      expect(shownDay()).toEqual([
        ["1", "장소 b", "10:00"],
        ["2", "장소 a", "11:10"],
      ]),
    );
    expect(screen.queryByText(TRAVEL_MISSING)).not.toBeInTheDocument();
    await openDay(2);
    expect(shownDay()).toEqual([
      ["1", "장소 c", "10:00"],
      ["2", "장소 d", "11:30"],
    ]);
  });

  it("고정만 하면 시각은 서버가 준 그대로다", async () => {
    await open();
    await userEvent.click(row("장소 a").getByRole("button", { name: /고정$/ }));

    expect(
      row("장소 a").getByRole("button", { name: /고정$/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(shownDay()[1][2]).toBe("11:30");
    expect(screen.queryByText(TRAVEL_MISSING)).not.toBeInTheDocument();
  });

  it("상세에 다녀와도 고친 순서가 남고, 만들기는 한 번만 부른다", async () => {
    const { unmount, show } = await open();
    await move("장소 a", "아래로 옮기기");
    expect(row("장소 a").getByRole("link")).toHaveAttribute(
      "href",
      "/contents/a",
    );

    unmount();
    show();

    expect(shownDay().map(([, title]) => title)).toEqual(["장소 b", "장소 a"]);
    expect(server.sent(GENERATE)).toHaveLength(1);
  });

  it("바꾸고 빼고 더하고 고정한 것이 저장 요청에 그대로 실린다", async () => {
    server.answers.nearby = () => ({ items: [listItem("a"), listItem("e")] });
    await open();
    await userEvent.click(row("장소 b").getByRole("button", { name: /고정$/ }));
    await move("장소 b", "위로 옮기기");
    await remove("장소 a");
    await click("이 날에 장소 더하기");
    const picker = screen.getByRole("dialog", { name: "1일차에 장소 더하기" });
    // 방금 뺀 곳은 다시 고를 수 있다.
    expect(
      await within(picker).findByRole("button", { name: "장소 a 더하기" }),
    ).toBeInTheDocument();
    await click("장소 e 더하기");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await save("우리 여행");
    await waitUntilSaved();

    expect(savedBody()).toMatchObject({
      title: "우리 여행",
      region: "HADONG",
      travelDate: "2026-08-01",
      duration: 2,
    });
    const [first, second] = savedBody().days;
    expect(first.items).toEqual([
      expect.objectContaining({
        contentId: "b",
        order: 0,
        pinned: true,
        startTime: "10:00",
        endTime: "11:00",
      }),
      expect.objectContaining({
        contentId: "e",
        title: "장소 e",
        order: 1,
        pinned: false,
        // 고치자마자 저장해도 그 순서의 길을 기다려 이동 시간을 넣는다.
        startTime: "11:10",
        endTime: "12:10",
      }),
    ]);
    expect(first.totalTravelMinutes).toBe(10);
    expect(second).toMatchObject({
      dayIndex: 2,
      totalTravelMinutes: 30,
      items: [
        { contentId: "c", startTime: "10:00", pinned: false },
        { contentId: "d", startTime: "11:30", pinned: false },
      ],
    });
  });

  it("다른 곳으로 바꾸면 자리와 머무는 시간을 잇고, 일정에 있는 곳은 고르지 못한다", async () => {
    server.answers.nearby = () => ({
      items: ["b", "c", "e"].map((id) => listItem(id)),
    });
    await open();

    await userEvent.click(
      row("장소 a").getByRole("button", { name: "장소 a 다른 곳으로 바꾸기" }),
    );
    const picker = screen.getByRole("dialog", { name: "다른 곳으로 바꾸기" });
    await within(picker).findByText("장소 e");
    expect(within(picker).getAllByRole("listitem")).toHaveLength(1);
    expect(
      server.sent("get /api/v1/contents/a/nearby?radiusKm=20&size=30"),
    ).toHaveLength(1);
    await click("장소 e 바꾸기");

    expect(shownDay().map(([, title]) => title)).toEqual(["장소 e", "장소 b"]);
  });

  it("빼기는 한 번 확인하고, 마지막 곳까지 빼면 빈 날로 두며 저장에서는 뺀다", async () => {
    await open();
    await askRemove("장소 a");
    expect(shownDay()).toHaveLength(2);
    await userEvent.click(row("장소 a").getByRole("button", { name: "빼기" }));
    // 누른 버튼이 줄과 함께 사라진다.
    expect(timetable()).toHaveFocus();
    await remove("장소 b");

    expect(screen.getByText("이 날은 아직 비어 있어요")).toBeInTheDocument();
    expect(button("이 날에 장소 더하기")).toBeEnabled();
    expect(screen.getAllByRole("tab")).toHaveLength(2);

    await save();
    await waitUntilSaved();
    expect(savedBody().days.map((day) => day.dayIndex)).toEqual([2]);
  });

  it("모두 빼면 저장할 수 없고 까닭을 적는다", async () => {
    await open();
    for (const title of ["장소 a", "장소 b"]) await remove(title);
    await openDay(2);
    for (const title of ["장소 c", "장소 d"]) await remove(title);

    expect(button("저장하기")).toBeDisabled();
    expect(screen.getByText("저장할 장소가 없어요")).toBeInTheDocument();
  });

  it("안이 둘이면 첫 안을 바로 보이고, 바꿔 봐도 고친 것이 남는다", async () => {
    server.answers[GENERATE] = () =>
      generated([
        rawVariant("CAR", [rawDay(1, ["a", "b"]), rawDay(2, ["c", "d"])]),
        rawVariant("TRANSIT", [rawDay(1, ["d", "c"]), rawDay(2, ["b", "a"])]),
      ]);
    await open();
    const group = within(
      screen.getByRole("group", { name: "이동 수단별 일정안" }),
    );
    const car = group.getByRole("button", { name: /^자동차 힐링 루트/ });
    const transit = group.getByRole("button", { name: /^대중교통 루트/ });

    expect(car).toHaveAttribute("aria-pressed", "true");
    expect(car).toHaveTextContent("이동 1시간 · 교통비 4,200원");
    expect(transit).toHaveTextContent(
      "이동 1시간 35분 · 도보 25분 · 교통비 3,000원",
    );
    await move("장소 a", "아래로 옮기기");
    await userEvent.click(transit);
    expect(shownDay().map(([, title]) => title)).toEqual(["장소 d", "장소 c"]);
    await userEvent.click(car);
    expect(shownDay().map(([, title]) => title)).toEqual(["장소 b", "장소 a"]);
  });

  it("산출하지 못한 값은 빼고 적는다", async () => {
    const variant = rawVariant("CAR", [rawDay(1, ["a", "b"])]);
    server.answers[GENERATE] = () =>
      generated([
        {
          ...variant,
          metrics: {
            ...variant.metrics,
            totalTravelMinutes: null as never,
            totalTransitCost: null as never,
          },
        },
      ]);
    await open();

    expect(screen.queryByText(/교통비/)).not.toBeInTheDocument();
    expect(screen.queryByText(/null|NaN/)).not.toBeInTheDocument();
  });

  it("다시 만들기는 물어본 뒤 같은 요청을 한 번 더 보내고 고친 것을 버린다", async () => {
    await open();
    await move("장소 a", "아래로 옮기기");

    await click("다시 만들기");
    const dialog = screen.getByRole("alertdialog", {
      name: "일정을 다시 만들까요?",
    });
    expect(dialog).toHaveTextContent(
      "지금 일정과 바꾼 순서는 사라지고, 담은 곳과 같은 조건으로 새로 만들어요.",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(server.sent(GENERATE)).toHaveLength(1);
    expect(shownDay()[0][1]).toBe("장소 b");

    await click("다시 만들기");
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "다시 만들기",
      }),
    );
    await waitFor(() => expect(server.sent(GENERATE)).toHaveLength(2));
    expect(document.body).not.toHaveFocus();
    await waitFor(() => expect(shownDay()[0]?.[1]).toBe("장소 a"));
    expect(server.sent(GENERATE)[1].body).toEqual(OPTIONS);
    // 창이 닫히며 돌아갈 버튼은 화면과 함께 사라졌다.
    await act(async () => new Promise((resolve) => setTimeout(resolve)));
    expect(document.activeElement).toContainElement(rows()[0]);
    expect(document.body).not.toHaveFocus();
  });

  it.each([
    ["취소를 누르면", () => click("취소")],
    ["Esc를 누르면", () => userEvent.keyboard("{Escape}")],
  ])(
    "다시 만들지 묻는 창에서 %s 누르던 버튼으로 돌아온다",
    async (_, close) => {
      await open();
      await click("다시 만들기");
      await close();

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      await waitFor(() => expect(button("다시 만들기")).toHaveFocus());
    },
  );

  it("로그인이 풀렸으면 다시 만들지 않고, 만든 일정과 고친 것을 지킨다", async () => {
    await open();
    await move("장소 a", "아래로 옮기기");
    server.answers[SESSION] = () => GUEST;
    server.answers[SAVE] = failWith("AUTH_REQUIRED", "로그인이 필요해요", 401);
    await save();
    await screen.findByRole("alert");
    await click("취소");

    await click("다시 만들기");

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(useNoticeStore.getState().notice?.text).toMatch(/로그인이 풀렸어요/);
    expect(useItineraryDraftStore.getState().phase.status).toBe("preview");
    expect(shownDay().map(([, title]) => title)).toEqual(["장소 b", "장소 a"]);
    expect(server.sent(GENERATE)).toHaveLength(1);
  });

  it("열어 둔 사이 여행 날이 지났으면 다시 만들지 않고 날짜를 고르라고 한다", async () => {
    await open();
    vi.setSystemTime(new Date(2026, 7, 2, 9));
    await click("다시 만들기");

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(useNoticeStore.getState().notice?.text).toMatch(
      /이미 지난 날이에요/,
    );
    expect(useItineraryDraftStore.getState().phase.status).toBe("preview");
  });

  it("저장하기 전에 공유를 누르면 먼저 저장하라고 알리고, 거기서 바로 저장하게 한다", async () => {
    await open();
    await click("공유하기");

    const { notice } = useNoticeStore.getState();
    expect(notice?.text).toBe("공유하려면 먼저 일정을 저장해 주세요");
    expect(notice?.action?.label).toBe("저장");
    act(() => notice?.action?.onAction());
    expect(screen.getByRole("textbox", { name: "일정명" })).toHaveFocus();
  });

  it("저장하라는 알림은 화면을 떠나면 거둔다", async () => {
    const { unmount } = await open();
    await click("공유하기");
    unmount();

    expect(useNoticeStore.getState().notice).toBeNull();
  });

  it("다른 화면이 띄운 알림은 떠나도 그대로 둔다", async () => {
    const { unmount } = await open();
    await click("공유하기");
    act(() => showNotice("장소를 담았어요"));
    unmount();

    expect(useNoticeStore.getState().notice?.text).toBe("장소를 담았어요");
  });

  it("모두 뺀 채로 공유를 누르면 저장하라고 하지 않는다", async () => {
    server.answers[GENERATE] = () =>
      generated([rawVariant("CAR", [rawDay(1, ["a"])])]);
    await open();
    await remove("장소 a");
    await click("공유하기");

    const { notice } = useNoticeStore.getState();
    expect(notice?.text).toBe("저장할 장소가 없어요");
    expect(notice?.action).toBeUndefined();
  });

  it("일정명은 30자까지 받고, 지어 준 이름이 길어도 그만큼만 쓴다", async () => {
    const title = "가".repeat(40);
    server.answers[GENERATE] = () =>
      generated([rawVariant("CAR", [rawDay(1, ["a", "b"])], { title })]);
    await open();
    await click("저장하기");

    const input = screen.getByRole("textbox", { name: "일정명" });
    expect(input).toHaveValue("가".repeat(30));
    await userEvent.type(input, "나");
    expect(input).toHaveValue("가".repeat(30));
  });

  it("지어 준 이름이 없어도 저장 칸이 열리고, 이름을 적어 저장할 수 있다", async () => {
    server.answers[GENERATE] = () =>
      generated([
        rawVariant("CAR", [rawDay(1, ["a", "b"])], {
          title: null as unknown as string,
        }),
      ]);
    await open();
    await click("저장하기");

    const input = screen.getByRole("textbox", { name: "일정명" });
    expect(input).toHaveValue("");
    expect(button("저장하기")).toBeDisabled();
    await userEvent.type(input, "나");
    expect(button("저장하기")).toBeEnabled();
  });

  it("고른 안의 이동 수단을 저장 요청에 싣는다", async () => {
    server.answers[GENERATE] = () =>
      generated([
        rawVariant("CAR", [rawDay(1, ["a", "b"])]),
        rawVariant("TRANSIT", [rawDay(1, ["b", "a"])]),
      ]);
    await open();
    await click(/^대중교통 루트/);
    await save();

    await waitUntilSaved();
    expect(savedBody()).toMatchObject({
      travelMode: "TRANSIT",
      days: [{ items: [{ contentId: "b" }, { contentId: "a" }] }],
    });
  });

  it("일정명 칸을 연 채 안을 바꾸면 고치지 않은 이름은 고른 안을 따른다", async () => {
    server.answers[GENERATE] = () =>
      generated([
        rawVariant("CAR", [rawDay(1, ["a", "b"])], { title: "차 여행" }),
        rawVariant("TRANSIT", [rawDay(1, ["b", "a"])], { title: "버스 여행" }),
      ]);
    await open();
    await click("저장하기");
    const input = screen.getByRole("textbox", { name: "일정명" });
    expect(input).toHaveValue("차 여행");

    await click(/^대중교통 루트/);
    expect(input).toHaveValue("버스 여행");
    await userEvent.type(input, "!");
    await click(/^자동차 힐링 루트/);
    expect(input).toHaveValue("버스 여행!");
  });

  describe("글쇠판과 일정명 칸", () => {
    const viewport = Object.assign(new EventTarget(), { height: 0, scale: 1 });
    const scrollIntoView = vi.fn();
    let input: HTMLElement;

    const resize = (height: number, scale = 1) => {
      Object.assign(viewport, { height, scale });
      viewport.dispatchEvent(new Event("resize"));
    };
    const settle = () => act(() => vi.advanceTimersByTime(150));

    beforeEach(async () => {
      Object.assign(viewport, { height: 838, scale: 1 });
      vi.stubGlobal("visualViewport", viewport);
      scrollIntoView.mockReset();
      await open();
      await click("저장하기");
      input = screen.getByRole("textbox", { name: "일정명" });
      input.scrollIntoView = scrollIntoView;
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it("글쇠판이 다 올라온 뒤 칸을 보이는 곳으로 한 번 옮긴다", () => {
      resize(495);
      act(() => vi.advanceTimersByTime(149));
      resize(445);
      act(() => vi.advanceTimersByTime(149));
      expect(scrollIntoView).not.toHaveBeenCalled();

      act(() => vi.advanceTimersByTime(1));
      expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
        block: "nearest",
      });
    });

    it("주소창이 접히거나, 글쇠판을 닫거나, 확대할 때는 보던 곳을 그대로 둔다", () => {
      resize(445);
      settle();
      scrollIntoView.mockClear();

      for (const [height, scale] of [
        [389, 1],
        [445, 1],
        [222.5, 2],
        [445, 1],
        [838, 1],
      ]) {
        resize(height, scale);
        settle();
      }
      expect(scrollIntoView).not.toHaveBeenCalled();

      // 닫았다가 다시 열면 또 가려질 수 있다.
      resize(445);
      settle();
      expect(scrollIntoView).toHaveBeenCalledOnce();
    });

    it("기다리는 사이 칸을 떠나거나 닫으면 옮기지 않는다", () => {
      resize(445);
      act(() => input.blur());
      settle();

      resize(838);
      settle();
      act(() => input.focus());
      resize(445);
      act(() => screen.getByRole("button", { name: "취소" }).click());
      settle();
      resize(838);
      resize(445);
      settle();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  it("저장을 마치면 초점이 화면 밖으로 나가지 않는다", async () => {
    await open();
    await click("저장하기");
    await userEvent.keyboard("{Enter}");
    await waitUntilSaved();

    expect(document.body).not.toHaveFocus();
    expect(document.activeElement).toContainElement(
      screen.getByText("일정을 불러오고 있어요"),
    );
  });

  it("저장을 보낸 채 다른 화면으로 갔으면 저장했다고 알리고, 거기서 열 수 있다", async () => {
    const answer = server.hold(SAVE);
    const { unmount } = await open();
    await save();
    await waitFor(() => expect(server.sent(SAVE)).toHaveLength(1));
    unmount();
    window.history.replaceState(null, "", "/explore");
    await answer();
    await waitUntilSaved();

    // 비우지 않으면 다음에 일정 화면을 열 때 저장한 일정으로 보낸다.
    expect(useItineraryDraftStore.getState().phase.status).toBe("idle");
    expect(router.replace).not.toHaveBeenCalled();
    const { notice } = useNoticeStore.getState();
    expect(notice?.action?.label).toBe("열기");
    act(() => notice?.action?.onAction());
    expect(router.push).toHaveBeenCalledWith("/itineraries/itinerary-1");
  });

  it("일정명을 비우면 저장하지 않고, 취소하면 저장 버튼으로 돌아온다", async () => {
    await open();
    await click("저장하기");
    const input = screen.getByRole("textbox", { name: "일정명" });
    expect(input).toHaveValue("하동 여행");

    await userEvent.clear(input);
    await userEvent.type(input, "  {Enter}");
    expect(button("저장하기")).toBeDisabled();
    await click("취소");

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(button("저장하기")).toHaveFocus();
    expect(server.sent(SAVE)).toHaveLength(0);
  });

  it("저장하는 동안에는 고치거나 다시 만들지 못하고, 실패하면 고친 것을 둔 채 알린다", async () => {
    server.answers[SAVE] = failWith("INTERNAL_ERROR", "저장하지 못했어요");
    const answer = server.hold(SAVE);
    await open();
    await move("장소 a", "아래로 옮기기");
    await save();

    expect(button("저장 중...")).toBeDisabled();
    expect(
      row("장소 b").getByRole("button", { name: /아래로 옮기기$/ }),
    ).toBeDisabled();
    expect(row("장소 b").getByRole("button", { name: /고정$/ })).toBeDisabled();
    expect(button("이 날에 장소 더하기")).toBeDisabled();
    await answer();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "저장하지 못했어요",
    );
    expect(shownDay().map(([, title]) => title)).toEqual(["장소 b", "장소 a"]);
    // 적은 일정명을 둔 채 바로 다시 저장할 수 있다.
    expect(screen.getByRole("textbox", { name: "일정명" })).toBeEnabled();
    expect(button("저장하기")).toBeEnabled();
  });

  it("저장하는 동안 상세에 다녀와도 다시 만들기와 공유, 안 바꾸기가 막혀 있다", async () => {
    server.answers[GENERATE] = () =>
      generated([
        rawVariant("CAR", [rawDay(1, ["a", "b"])]),
        rawVariant("TRANSIT", [rawDay(1, ["b", "a"])]),
      ]);
    server.hold(SAVE);
    const { unmount, show } = await open();
    await save();
    unmount();
    show();

    for (const name of [
      "다시 만들기",
      "공유하기",
      "저장 중...",
      /^자동차 힐링 루트/,
      /^대중교통 루트/,
    ]) {
      expect(button(name)).toBeDisabled();
    }
  });

  it("끝까지 옮겨 누르던 버튼이 꺼지면 반대쪽 버튼으로 초점을 옮긴다", async () => {
    await open();
    await move("장소 a", "아래로 옮기기");
    expect(button("장소 a 위로 옮기기")).toHaveFocus();
    await move("장소 a", "위로 옮기기");
    expect(button("장소 a 아래로 옮기기")).toHaveFocus();
  });

  it("넣지 못한 장소는 고른 안 기준으로 알리고, 직접 더하면 뺀다", async () => {
    const unplaced = [
      {
        contentId: "c",
        title: "장소 c",
        reasonCode: "CLOSED",
        message: "여행하는 날에 쉬어요.",
      },
      {
        contentId: "d",
        title: "장소 d",
        reasonCode: "NO_TIME",
        message: "시간이 모자라요.",
      },
    ];
    server.answers[GENERATE] = () =>
      generated([rawVariant("CAR", [rawDay(1, ["a", "b"])], { unplaced })]);
    server.answers.nearby = () => ({ items: [listItem("c")] });
    await open();
    const notice = () =>
      within(screen.getByRole("region", { name: "일정에 넣지 못한 장소" }));
    expect(notice().getByText("여행하는 날에 쉬어요.")).toBeInTheDocument();

    await click("이 날에 장소 더하기");
    await userEvent.click(
      await screen.findByRole("button", { name: "장소 c 더하기" }),
    );

    expect(notice().queryByText("장소 c")).not.toBeInTheDocument();
    expect(notice().getByText("장소 d")).toBeInTheDocument();
  });

  it("조정한 내용과 밤 12시에 잘린 시간을 함께 알린다", async () => {
    const day = rawDay(1, ["a", "b"]);
    day.items[1] = { ...day.items[1], startTime: "23:00", endTime: "23:59" };
    useBasketStore
      .getState()
      .save([
        basketItem("a", { desiredStayMinutes: 60 }),
        basketItem("b", { desiredStayMinutes: 90 }),
      ]);
    server.answers[GENERATE] = () =>
      generated([
        rawVariant("CAR", [day], { adjustments: ["순서를 당겼어요."] }),
      ]);
    await open();

    expect(screen.getByText("순서를 당겼어요.")).toBeInTheDocument();
    expect(
      screen.getByText("밤 12시를 넘겨서 장소 b에 머무는 시간이 31분 줄었어요"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/장소 a에 머무는/)).not.toBeInTheDocument();
  });

  it("붐비는 시간을 피하라는 제안을 받아들이면 순서를 바꾸고 제안을 거둔다", async () => {
    server.answers[GENERATE] = () =>
      generated(undefined, {
        suggestions: [
          {
            type: "CONGESTION_REORDER",
            message: "장소 a가 붐벼요.",
            dayIndex: 1,
            contentId: "a",
            swapWithContentId: "b",
          },
        ],
      });
    await open();
    expect(screen.getByText("1일차 · 장소 a가 붐벼요.")).toBeInTheDocument();
    await click("순서 바꾸기");

    expect(shownDay().map(([, title]) => title)).toEqual(["장소 b", "장소 a"]);
    expect(screen.queryByText(/장소 a가 붐벼요/)).not.toBeInTheDocument();
    expect(timetable()).toHaveFocus();
    await save();
    await waitUntilSaved();
    expect(savedBody().days[0].items.map((i) => i.contentId)).toEqual([
      "b",
      "a",
    ]);
  });

  it("출발지로 정한 곳에만 출발 표시를 하고, 요약과 홈 링크를 둔다", async () => {
    savePendingGenerateOptions({ ...OPTIONS, startContentId: "a" });
    await open();

    expect(
      row("장소 a").getByText("출발", { selector: "span" }),
    ).toBeInTheDocument();
    expect(row("장소 b").queryByText("출발")).not.toBeInTheDocument();
    expect(screen.getByText("담은 콘텐츠").nextSibling).toHaveTextContent(
      "4개",
    );
    expect(await screen.findByText("이동 거리 합계")).toBeInTheDocument();
    // 기준이 다른 거리가 두 번 나오지 않게 한다.
    expect(screen.queryByText("총 이동 거리")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "홈으로 가기" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
  });

  it("서버와 길찾기의 시간이 달라도 구간, 하루, 여행 합계가 시각표와 같다", async () => {
    // 서버는 30분, 길찾기는 10분이라고 한다. 이동 수단을 알므로 많이 달라도 서버가 기준이다.
    await open();
    const travelOfDay = () =>
      screen.getByText("차량 이동").nextSibling?.textContent;
    const total = () => screen.getByText("총 이동 시간").nextSibling;

    expect(await screen.findByText("차로 30분 · 5km")).toBeInTheDocument();
    expect(travelOfDay()).toBe("30분 · 5km");
    expect(screen.getByText(/· 이동 1시간 · 교통비/)).toBeInTheDocument();
    expect(total()).toHaveTextContent("1시간");

    // 둘째 날만 고치면 그날만 길찾기 시간이 되고, 첫날의 30분은 그대로다.
    await openDay(2);
    await move("장소 c", "아래로 옮기기");
    expect(await screen.findByText("차로 10분 · 5km")).toBeInTheDocument();
    expect(travelOfDay()).toBe("10분 · 5km");
    expect(screen.getByText(/· 차량 이동 40분 · 10km$/)).toBeInTheDocument();
    expect(total()).toHaveTextContent("40분");
    await openDay(1);
    expect(travelOfDay()).toBe("30분 · 5km");
  });

  it("길을 찾지 못한 날이 있으면 나머지만 더한 거리를 전체처럼 적지 않는다", async () => {
    const found = server.directions.getMockImplementation();
    server.directions.mockImplementation(async (points) =>
      // 둘째 날은 c에서 출발한다.
      points[0].lat > 35.025 ? { ok: false } : found?.(points),
    );
    await open();

    expect(await screen.findByText("차로 30분 · 5km")).toBeInTheDocument();
    await waitFor(() => expect(server.directions).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(screen.queryByText("이동 거리 합계")).not.toBeInTheDocument();
  });

  describe("지도", () => {
    const scene = () => useMapStageStore.getState().scene;
    const pins = () =>
      scene()?.pins.map(({ number, content }) => [
        String(number),
        content.name,
      ]);

    it("고른 날의 핀을 줄과 같은 번호로 보이고, 순서만 바꾸면 보던 곳을 지킨다", async () => {
      const { unmount } = await open();
      await waitFor(() => expect(scene()?.fit).not.toBeNull());
      const numbersInList = () => shownDay().map(([n, title]) => [n, title]);
      expect(pins()).toEqual(numbersInList());
      const before = scene()?.fit?.key;

      await move("장소 a", "아래로 옮기기");
      expect(pins()).toEqual([
        ["1", "장소 b"],
        ["2", "장소 a"],
      ]);
      expect(pins()).toEqual(numbersInList());
      expect(scene()?.fit?.key).toBe(before);

      await openDay(2);
      expect(pins()).toEqual(numbersInList());
      expect(scene()?.fit?.key).not.toBe(before);

      unmount();
      expect(scene()).toBeNull();
    });

    it("줄을 가리키면 핀이, 핀을 고르면 줄이 함께 드러난다", async () => {
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      await open();
      await waitFor(() => expect(scene()?.pins).toHaveLength(2));
      const [first, second] = scene()?.pins ?? [];

      await userEvent.hover(row("장소 b").getByRole("link"));
      expect(useMapStageStore.getState().hotId).toBe(second.key);
      await userEvent.unhover(row("장소 b").getByRole("link"));
      expect(useMapStageStore.getState().hotId).toBeNull();
      act(() => row("장소 b").getByRole("link").focus());
      expect(useMapStageStore.getState().hotId).toBe(second.key);
      expect(scrollIntoView).not.toHaveBeenCalled();

      act(() => useMapStageStore.getState().select(first.key ?? null));
      const [firstRow, secondRow] = rows();
      expect(firstRow).toHaveAttribute("aria-current", "true");
      expect(secondRow).not.toHaveAttribute("aria-current");
      expect(scrollIntoView.mock.contexts).toEqual([firstRow]);
    });
  });

  describe("AI 설명 신고", () => {
    const REPORT = "post /api/v1/dami/reports";
    const flag = () =>
      screen.queryByRole("button", { name: "이 일정 설명 신고하기" });
    const withReasons = (mode: "CAR" | "TRANSIT", reason: string) => {
      const first = rawDay(1, ["a", "b"]);
      first.items[0].reason = reason;
      first.items[1].notes = ["계단이 많아요"];
      return rawVariant(mode, [first, rawDay(2, ["c", "d"])]);
    };

    it("화면에 남은 AI 글을 이어 보내고, 신고한 표시는 안마다 남는다", async () => {
      server.answers[GENERATE] = () =>
        generated([
          withReasons("CAR", "걷기 좋아요"),
          withReasons("TRANSIT", "버스가 서요"),
        ]);
      server.answers[REPORT] = () => "";
      await open();

      await click("이 일정 설명 신고하기");
      await passDoubleTap();
      expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
        "이 일정의 AI 설명이 PickTrip 운영팀에 전달돼요. 1년 뒤 지워요.",
      );
      await userEvent.click(
        screen.getByRole("radio", { name: "위험한 행동을 권해요" }),
      );
      await click("신고하기");

      await screen.findByRole("button", { name: "신고한 일정 설명" });
      expect(server.sent(REPORT).map(({ body }) => body)).toEqual([
        {
          target: "ITINERARY",
          reason: "DANGEROUS",
          content: "장소 a: 걷기 좋아요\n장소 b: 계단이 많아요",
          question: null,
          detail: null,
        },
      ]);

      await click(/대중교통 루트/);
      expect(flag()).toBeInTheDocument();
      await click(/자동차 힐링 루트/);
      expect(flag()).not.toBeInTheDocument();
    });

    it("다시 만든 일정에는 앞 일정을 신고한 표시가 남지 않는다", async () => {
      server.answers[GENERATE] = () =>
        generated([withReasons("CAR", "걷기 좋아요")]);
      server.answers[REPORT] = () => "";
      await open();
      await click("이 일정 설명 신고하기");
      await passDoubleTap();
      await userEvent.click(
        screen.getByRole("radio", { name: "위험한 행동을 권해요" }),
      );
      await click("신고하기");
      await screen.findByRole("button", { name: "신고한 일정 설명" });

      await click("다시 만들기");
      await click("다시 만들기");
      await waitFor(() => expect(server.sent(GENERATE)).toHaveLength(2));
      await waitFor(() => expect(flag()).toBeInTheDocument());
    });

    it("AI가 쓴 글이 없는 일정에는 두지 않는다", async () => {
      await open();
      expect(flag()).not.toBeInTheDocument();
    });

    it("비로그인 예시에는 두지 않는다", async () => {
      server.answers[SESSION] = () => GUEST;
      await open();
      expect(flag()).not.toBeInTheDocument();
    });
  });

  it("비로그인 예시에서도 똑같이 고칠 수 있다", async () => {
    server.answers[SESSION] = () => GUEST;
    await open();
    expect(screen.queryByRole("button", { name: "공유하기" })).toBeNull();
    await move("장소 a", "아래로 옮기기");

    expect(shownDay().map(([, title]) => title)).toEqual(["장소 b", "장소 a"]);
    expect(useItineraryDraftStore.getState().phase.status).toBe("loginPreview");
  });
});
