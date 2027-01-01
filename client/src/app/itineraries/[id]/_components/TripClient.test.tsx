import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ADDED_REASON } from "@/lib/itineraryEdit";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { useNoticeStore } from "@/stores/noticeStore";
import { useTripEditStore } from "@/stores/tripEditStore";
import {
  createAppFrame,
  createItineraryServer,
  failWith,
  forgetPage,
  GUEST,
  type ItineraryServer,
  listItem,
  MEMBER,
  rawDay,
  resetItineraryStores,
  SESSION,
} from "@/test/itineraryServer";
import { passDoubleTap } from "@/test/promptDialog";
import type { SaveItineraryRequest } from "@/types/itinerary";

import { TripClient } from "./TripClient";

vi.mock("@/services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const ID = "11111111-1111-4111-8111-111111111111";
const DETAIL = `get /api/v1/itineraries/${ID}`;
const PATCH = `patch /api/v1/itineraries/${ID}`;
const REPORT = "post /api/v1/dami/reports";
const TRAVEL_MISSING = "이동 시간을 모르는 구간은 빼고 이은 시각이에요";
const EDITING = "고치는 중이에요. 저장해야 일정에 남아요.";

/** 서버에 저장된 일정. 1박 2일이고 첫째 날 a·b, 둘째 날 c·d다. */
const detail = (over: Record<string, unknown> = {}) => ({
  itineraryId: ID,
  title: "하동 가족 여행",
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 2,
  lastModifiedAt: "2026-07-01T00:00:00",
  days: [
    [1, ["a", "b"]],
    [2, ["c", "d"]],
  ].map(([dayIndex, ids]) => {
    const { totalTravelMinutes, totalTravelKm, items } = rawDay(
      dayIndex as number,
      ids as string[],
    );
    return {
      dayId: `day-${dayIndex}`,
      dayIndex,
      totalTravelMinutes,
      totalTravelKm,
      items: items.map(({ notes: _, ...item }) => ({
        ...item,
        itemId: `item-${item.contentId}`,
        pinned: false,
      })),
    };
  }),
  ...over,
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const queryButton = (name: string | RegExp) =>
  screen.queryByRole("button", { name });
const click = (name: string | RegExp) => userEvent.click(button(name));
const rows = () => screen.queryAllByTestId("place");
const row = (title: string) => {
  const found = rows().find((el) => within(el).queryByText(title));
  if (!found) throw new Error(`없는 줄: ${title}`);
  return within(found);
};
const titles = () =>
  rows().map((el) => within(el).getByRole("link").textContent);
const moveDown = (title: string) =>
  userEvent.click(row(title).getByRole("button", { name: /아래로 옮기기$/ }));
const openDay = (n: number) =>
  userEvent.click(screen.getByRole("tab", { name: new RegExp(`^${n}일차`) }));
async function remove(title: string) {
  await userEvent.click(
    row(title).getByRole("button", { name: /일정에서 빼기$/ }),
  );
  await userEvent.click(row(title).getByRole("button", { name: "빼기" }));
}
const notice = () => useNoticeStore.getState().notice;
const nameInput = () => screen.getByRole("textbox", { name: "일정 이름" });

describe("TripClient", () => {
  let server: ItineraryServer;
  let stored: Record<string, unknown>;

  beforeEach(() => {
    push.mockReset();
    resetItineraryStores();
    server = createItineraryServer();
    stored = detail();
    server.answers[DETAIL] = () => stored;
    server.answers[PATCH] = (body: SaveItineraryRequest) => {
      stored = {
        ...stored,
        ...body,
        lastModifiedAt: "2026-07-02T00:00:00",
        days: body.days.map((day) => ({
          ...day,
          dayId: `day-${day.dayIndex}`,
          totalTravelMinutes: day.totalTravelMinutes ?? null,
          totalTravelKm: day.totalTravelKm ?? null,
          items: day.items.map((item) => ({
            ...item,
            itemId: `item-${item.contentId}`,
          })),
        })),
      };
      return stored;
    };
  });
  afterEach(() => vi.unstubAllGlobals());

  function show(Frame = createAppFrame(), id = ID) {
    const view = render(<TripClient id={id} />, { wrapper: Frame });
    return { ...view, again: () => show(Frame, id) };
  }
  async function open() {
    const view = show();
    await screen.findByRole("heading", { name: "1일차" });
    return view;
  }

  it("저장한 일정에 남은 AI 설명도 신고할 수 있다", async () => {
    const { days } = detail();
    days[0].items[0].reason = "걷기 좋아요";
    days[0].items[1].reason = ADDED_REASON;
    stored = detail({ days });
    server.answers[REPORT] = () => "";
    await open();

    await click("이 일정 설명 신고하기");
    await passDoubleTap();
    await userEvent.click(screen.getByRole("radio", { name: "다른 문제예요" }));
    await click("신고하기");

    await screen.findByRole("button", { name: "신고한 일정 설명" });
    expect(server.sent(REPORT)[0].body).toMatchObject({
      target: "ITINERARY",
      content: "장소 a: 걷기 좋아요",
    });
  });
  async function openEditing() {
    const view = await open();
    await click("일정 수정");
    return view;
  }
  const modified = (index = 0) =>
    server.sent(PATCH)[index].body as unknown as SaveItineraryRequest;

  describe("보기", () => {
    it("저장한 이름과 시간표를 보이고, 고치는 버튼은 두지 않는다", async () => {
      await open();

      expect(
        screen.getByRole("heading", { level: 1, name: "하동 가족 여행" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText("하동 · 8월 1일(토)~2일(일) · 1박 2일 · 4곳"),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "저장한 일정" })).toHaveAttribute(
        "href",
        "/itineraries",
      );
      expect(titles()).toEqual(["장소 a", "장소 b"]);
      expect(button("공유")).toBeEnabled();
      expect(
        queryButton(/옮기기$|고정$|곳으로 바꾸기$|빼기$|더하기$/),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(EDITING)).not.toBeInTheDocument();
      expect(await screen.findByText(/실제 도로 기준이에요/)).toHaveTextContent(
        /기준이에요\.$/,
      );
      // 서버가 주지 않는 것은 적지 않는다.
      expect(screen.queryByText("동행 조건")).not.toBeInTheDocument();
      await openDay(2);
      expect(titles()).toEqual(["장소 c", "장소 d"]);
    });

    it("서버와 길찾기의 시간이 달라도 구간과 합계가 시각표와 같다", async () => {
      server.directions.mockResolvedValue({
        ok: true,
        route: {
          totalDistanceMeters: 5000,
          totalDurationSeconds: 1200,
          segments: [{ distanceMeters: 5000, durationSeconds: 1200 }],
          path: [],
        },
      });
      await open();

      expect(await screen.findByText("차로 30분 · 5km")).toBeInTheDocument();
      expect(screen.getByText("차량 이동").nextSibling).toHaveTextContent(
        "30분 · 5km",
      );
      expect(screen.getByText("총 이동 시간").nextSibling).toHaveTextContent(
        "1시간",
      );
    });

    it("대중교통으로 저장한 날은 자동차 시간을 보이고, 저장하는 합계는 그대로 둔다", async () => {
      const [day] = detail().days;
      const [a, b] = day.items;
      server.answers[DETAIL] = () =>
        detail({
          duration: 1,
          days: [
            {
              ...day,
              totalTravelMinutes: 95,
              items: [a, { ...b, startTime: "12:35", endTime: "13:35" }],
            },
          ],
        });
      server.directions.mockResolvedValue({
        ok: true,
        route: {
          totalDistanceMeters: 5000,
          totalDurationSeconds: 1200,
          segments: [{ distanceMeters: 5000, durationSeconds: 1200 }],
          path: [],
        },
      });
      await open();

      expect(await screen.findByText("차로 20분 · 5km")).toBeInTheDocument();
      expect(screen.getByText("차량 이동").nextSibling).toHaveTextContent(
        "20분 · 5km",
      );
      expect(screen.getByText("총 이동 시간").nextSibling).toHaveTextContent(
        /^20분$/,
      );

      await click("일정 수정");
      await userEvent.click(
        row("장소 a").getByRole("button", { name: /고정$/ }),
      );
      await click("변경사항 저장");
      await screen.findByRole("button", { name: "일정 수정" });
      expect(modified().days[0]).toMatchObject({
        totalTravelMinutes: 95,
        items: [{ startTime: "10:00" }, { startTime: "12:35" }],
      });
    });

    it("이동 수단을 알면 대중교통 시간을 보이고, 고쳐 저장해도 자동차 합계를 넣지 않는다", async () => {
      stored = detail({
        travelMode: "TRANSIT",
        duration: 1,
        days: [detail().days[0]],
      });
      server.directions.mockResolvedValue({
        ok: true,
        route: {
          totalDistanceMeters: 5000,
          totalDurationSeconds: 1200,
          segments: [{ distanceMeters: 5000, durationSeconds: 1200 }],
          path: [],
        },
      });
      await open();

      expect(
        await screen.findByText("도로 5km · 차로 약 20분"),
      ).toBeInTheDocument();
      expect(screen.getByText("대중교통 이동").nextSibling).toHaveTextContent(
        "30분 · 12km",
      );
      expect(screen.queryByText("차량 이동")).not.toBeInTheDocument();

      await click("일정 수정");
      await moveDown("장소 a");
      expect(
        await screen.findByText("바꾼 곳부터는 자동차로 갈 때의 시각이에요"),
      ).toBeInTheDocument();
      await click("변경사항 저장");
      await screen.findByRole("button", { name: "일정 수정" });
      expect(modified()).not.toHaveProperty("travelMode");
      expect(modified().days[0].totalTravelMinutes).toBeUndefined();
      expect(modified().days[0].totalTravelKm).toBeUndefined();
      // 저장하면 고친 표시가 사라져도 자동차 시각이라는 말은 남아야 한다.
      expect(
        await screen.findByText("바꾼 곳부터는 자동차로 갈 때의 시각이에요"),
      ).toBeInTheDocument();
    });

    it("고른 날의 핀을 놓고, 떠나면 거둔다", async () => {
      const { unmount } = await open();
      const scene = () => useMapStageStore.getState().scene;

      await waitFor(() => expect(scene()?.fit).not.toBeNull());
      expect(scene()).toMatchObject({
        owner: "trip",
        pins: [{ number: 1 }, { number: 2 }],
      });
      unmount();
      expect(scene()).toBeNull();
    });

    it("처음 저장하고 옮겨 왔으면 만들던 일정을 비우고 초점을 받는다", async () => {
      useItineraryDraftStore.setState({
        phase: { status: "saved", data: detail() as never },
      });
      await open();

      expect(useItineraryDraftStore.getState().phase.status).toBe("idle");
      expect(document.body).not.toHaveFocus();
    });

    it("다른 일정을 만들고 있으면 그대로 둔다", async () => {
      useItineraryDraftStore.setState({ phase: { status: "loading" } });
      await open();

      expect(useItineraryDraftStore.getState().phase.status).toBe("loading");
      expect(document.body).toHaveFocus();
    });
  });

  describe("새로 고침", () => {
    function reload(view: { unmount: () => void }) {
      view.unmount();
      forgetPage();
      return show();
    }

    it("두 번 이어 고쳐도 고치던 것이 남고 저장할 수 있다", async () => {
      let view = await openEditing();
      await moveDown("장소 a");
      for (let i = 0; i < 2; i += 1) {
        view = { ...view, ...reload(view) };
        expect(await screen.findByText(EDITING)).toBeInTheDocument();
        expect(titles()).toEqual(["장소 b", "장소 a"]);
      }

      await click("변경사항 저장");
      await waitFor(() => expect(notice()?.text).toBe("변경사항을 저장했어요"));
      reload(view);
      await screen.findByRole("heading", { name: "1일차" });
      expect(screen.queryByText(EDITING)).not.toBeInTheDocument();
      expect(titles()).toEqual(["장소 b", "장소 a"]);
    });

    it("저장하는 중이었어도 잠기지 않고 다시 저장할 수 있다", async () => {
      const view = await openEditing();
      await moveDown("장소 a");
      server.hold(PATCH);
      await click("변경사항 저장");
      await waitFor(() => expect(server.sent(PATCH)).toHaveLength(1));

      reload(view);

      expect(await screen.findByText(EDITING)).toBeInTheDocument();
      expect(titles()).toEqual(["장소 b", "장소 a"]);
      expect(button("변경사항 저장")).toBeEnabled();
    });

    it("그사이 지워졌으면 없는 일정이라고 알린다", async () => {
      const view = await openEditing();
      await moveDown("장소 a");
      server.answers[DETAIL] = failWith("ITINERARY_NOT_FOUND", "없음", 404);

      reload(view);

      expect(
        await screen.findByText("지웠거나 없는 일정이에요"),
      ).toBeInTheDocument();
    });

    it("그사이 서버의 날과 장소가 바뀌었어도 고치던 것을 보이고, 그만두면 서버의 것을 보인다", async () => {
      const view = await openEditing();
      await moveDown("장소 a");
      const [first] = detail().days;
      server.answers[DETAIL] = () =>
        detail({
          duration: 1,
          days: [{ ...first, items: first.items.slice(1) }],
        });

      reload(view);

      expect(await screen.findByText(EDITING)).toBeInTheDocument();
      expect(titles()).toEqual(["장소 b", "장소 a"]);
      await click("취소");
      expect(titles()).toEqual(["장소 b"]);
    });

    it("비회원에게는 보이지 않고, 같은 회원이 돌아오면 이어진다", async () => {
      const view = await openEditing();
      await moveDown("장소 a");
      server.answers[SESSION] = () => GUEST;
      const next = reload(view);
      expect(
        await screen.findByRole("link", { name: "로그인하기" }),
      ).toBeInTheDocument();
      expect(useTripEditStore.getState().edits).toEqual({});

      server.answers[SESSION] = () => MEMBER;
      reload(next);
      expect(await screen.findByText(EDITING)).toBeInTheDocument();
      expect(titles()).toEqual(["장소 b", "장소 a"]);
    });
  });

  describe("고치기", () => {
    it("순서를 바꿔 저장하면 바뀐 날을 한 번 보내고 보기로 돌아온다", async () => {
      await openEditing();
      expect(button("수정 그만두기")).toHaveFocus();
      expect(screen.getByText(EDITING)).toHaveRole("status");
      expect(queryButton("공유")).not.toBeInTheDocument();
      expect(queryButton("일정 이름 바꾸기")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "저장한 일정" }),
      ).not.toBeInTheDocument();

      await moveDown("장소 a");
      await click("변경사항 저장");

      await waitFor(() => expect(button("일정 수정")).toHaveFocus());
      expect(server.sent(PATCH)).toHaveLength(1);
      expect(modified()).toMatchObject({
        title: "하동 가족 여행",
        duration: 2,
        days: [
          { dayIndex: 1, items: [{ contentId: "b" }, { contentId: "a" }] },
          { dayIndex: 2, items: [{ contentId: "c" }, { contentId: "d" }] },
        ],
      });
      expect(notice()?.text).toBe("변경사항을 저장했어요");
      expect(titles()).toEqual(["장소 b", "장소 a"]);
      expect(screen.queryByText(EDITING)).not.toBeInTheDocument();
    });

    it("고치고 더한 것을 저장하고, 고치지 않은 날은 그대로 보낸다", async () => {
      server.answers.nearby = () => ({ items: [listItem("e")] });
      await openEditing();
      await moveDown("장소 a");
      await userEvent.click(
        row("장소 b").getByRole("button", { name: /고정$/ }),
      );
      await click("이 날에 장소 더하기");
      await userEvent.click(
        await screen.findByRole("button", { name: "장소 e 더하기" }),
      );
      expect(screen.getByText(TRAVEL_MISSING)).toBeInTheDocument();

      await click("변경사항 저장");
      await screen.findByRole("button", { name: "일정 수정" });

      expect(modified().days).toMatchObject([
        {
          dayIndex: 1,
          totalTravelMinutes: 20,
          totalTravelKm: 10,
          items: [
            { contentId: "b", pinned: true, startTime: "10:00" },
            { contentId: "a", pinned: false, startTime: "11:10" },
            { contentId: "e", pinned: false, startTime: "12:20" },
          ],
        },
        {
          dayIndex: 2,
          totalTravelMinutes: 30,
          items: [{ startTime: "10:00" }, { startTime: "11:30" }],
        },
      ]);
      expect(titles()).toEqual(["장소 b", "장소 a", "장소 e"]);
      expect(screen.queryByText(TRAVEL_MISSING)).not.toBeInTheDocument();
      expect(screen.getByText("총 이동 시간")).toBeInTheDocument();
    });

    it("이동 시간 없이 저장된 날도 열면 이동 시간을 넣어 보인다", async () => {
      const days = detail().days.map((day) =>
        day.dayIndex === 1
          ? {
              ...day,
              totalTravelMinutes: null,
              totalTravelKm: null,
              items: day.items.map((item, i) =>
                i === 0
                  ? item
                  : { ...item, startTime: "11:00", endTime: "12:00" },
              ),
            }
          : day,
      );
      server.answers[DETAIL] = () => detail({ days });
      await open();

      expect(await row("장소 b").findByText("11:10")).toBeInTheDocument();
      expect(row("장소 a").getByText("10:00")).toBeInTheDocument();
      expect(screen.queryByText(TRAVEL_MISSING)).not.toBeInTheDocument();
    });

    it("바꾼 것이 없거나 되돌려 놓았으면 저장이 꺼져 있다", async () => {
      await openEditing();
      expect(button("변경사항 저장")).toBeDisabled();

      await moveDown("장소 a");
      expect(button("변경사항 저장")).toBeEnabled();
      await moveDown("장소 b");
      expect(button("변경사항 저장")).toBeDisabled();

      await userEvent.click(
        row("장소 a").getByRole("button", { name: /고정$/ }),
      );
      expect(button("변경사항 저장")).toBeEnabled();
    });

    it("모두 빼면 까닭을 적고 저장할 수 없다", async () => {
      await openEditing();
      for (const title of ["장소 a", "장소 b"]) await remove(title);
      expect(button("변경사항 저장")).toBeEnabled();
      await openDay(2);
      for (const title of ["장소 c", "장소 d"]) await remove(title);

      expect(screen.getByText("저장할 장소가 없어요")).toBeInTheDocument();
      expect(button("변경사항 저장")).toBeDisabled();
    });

    it("비운 날은 저장한 뒤에도 빈 날로 남고, 다시 장소를 더할 수 있다", async () => {
      await openEditing();
      for (const title of ["장소 a", "장소 b"]) await remove(title);
      await click("변경사항 저장");
      await screen.findByRole("button", { name: "일정 수정" });

      expect(modified().days.map((day) => day.dayIndex)).toEqual([2]);
      expect(screen.getAllByRole("tab")).toHaveLength(2);
      expect(screen.getByText("이 날은 아직 비어 있어요")).toBeInTheDocument();

      server.answers.nearby = () => ({ items: [listItem("e")] });
      await click("일정 수정");
      expect(button("변경사항 저장")).toBeDisabled();
      await click("이 날에 장소 더하기");
      await userEvent.click(
        await screen.findByRole("button", { name: "장소 e 더하기" }),
      );
      expect(titles()).toEqual(["장소 e"]);
      expect(button("변경사항 저장")).toBeEnabled();
    });

    it.each(["취소", "수정 그만두기"])(
      "%s를 누르면 바꾼 것을 버리고, 되돌리면 고치던 것이 돌아온다",
      async (name) => {
        await openEditing();
        await moveDown("장소 a");
        await click(name);

        expect(titles()).toEqual(["장소 a", "장소 b"]);
        expect(button("일정 수정")).toHaveFocus();
        expect(notice()).toMatchObject({
          text: "바꾼 내용을 버렸어요",
          action: { label: "되돌리기" },
        });

        act(() => notice()?.action?.onAction());
        expect(titles()).toEqual(["장소 b", "장소 a"]);
        expect(button("변경사항 저장")).toBeEnabled();
        expect(server.sent(PATCH)).toHaveLength(0);
      },
    );

    it("다른 화면으로 간 뒤 되돌리면 그 일정을 다시 연다", async () => {
      const { unmount, again } = await openEditing();
      await moveDown("장소 a");
      await click("취소");
      unmount();
      act(() => notice()?.action?.onAction());

      expect(push).toHaveBeenCalledExactlyOnceWith(`/itineraries/${ID}`);
      again();
      expect(titles()).toEqual(["장소 b", "장소 a"]);
    });

    it("바꾼 것이 없으면 알리지 않고 보기로 돌아간다", async () => {
      await openEditing();
      await click("취소");

      expect(button("일정 수정")).toHaveFocus();
      expect(notice()).toBeNull();
    });

    it("버린 뒤 새로 고치기 시작하면 되돌리기를 거둔다", async () => {
      await openEditing();
      await moveDown("장소 a");
      await click("취소");
      await click("일정 수정");

      expect(notice()).toBeNull();
    });

    it("저장하는 동안에는 고치거나 그만두지 못하고, 실패하면 고친 것을 둔 채 알린다", async () => {
      const succeed = server.answers[PATCH];
      server.answers[PATCH] = failWith("INTERNAL_ERROR", "저장하지 못했어요");
      const answer = server.hold(PATCH);
      await openEditing();
      await moveDown("장소 a");
      await click("변경사항 저장");

      expect(button("저장 중...")).toBeDisabled();
      expect(button("취소")).toBeDisabled();
      expect(button("수정 그만두기")).toBeDisabled();
      expect(
        row("장소 b").getByRole("button", { name: /일정에서 빼기$/ }),
      ).toBeDisabled();
      // 브라우저는 꺼진 버튼에서 초점을 뺀다.
      act(() => (document.activeElement as HTMLElement).blur());
      await answer();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "저장하지 못했어요",
      );
      expect(button("변경사항 저장")).toHaveFocus();
      expect(titles()).toEqual(["장소 b", "장소 a"]);

      server.answers[PATCH] = succeed;
      await click("변경사항 저장");
      await screen.findByRole("button", { name: "일정 수정" });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(titles()).toEqual(["장소 b", "장소 a"]);
    });

    it("저장을 보낸 채 떠난 뒤 실패하면 알리고, 거기서 다시 열 수 있다", async () => {
      server.answers[PATCH] = failWith("INTERNAL_ERROR", "저장하지 못했어요");
      const answer = server.hold(PATCH);
      const { unmount, again } = await openEditing();
      await moveDown("장소 a");
      await click("변경사항 저장");
      await waitFor(() => expect(server.sent(PATCH)).toHaveLength(1));
      unmount();
      await answer();

      await waitFor(() =>
        expect(notice()?.text).toBe(
          "바꾼 내용을 저장하지 못했어요. 저장한 일정에서 다시 저장해 주세요.",
        ),
      );
      expect(notice()?.action?.label).toBe("열기");
      act(() => notice()?.action?.onAction());
      expect(push).toHaveBeenCalledWith(`/itineraries/${ID}`);

      again();
      expect(titles()).toEqual(["장소 b", "장소 a"]);
      expect(button("변경사항 저장")).toBeEnabled();
    });

    it("떠난 뒤 고치던 것까지 비워졌으면 실패를 알리지 않는다", async () => {
      server.answers[PATCH] = failWith("INTERNAL_ERROR", "저장하지 못했어요");
      const answer = server.hold(PATCH);
      const { unmount } = await openEditing();
      await moveDown("장소 a");
      await click("변경사항 저장");
      await waitFor(() => expect(server.sent(PATCH)).toHaveLength(1));
      unmount();
      useTripEditStore.getState().reset();
      await answer();
      await act(async () => {});

      expect(notice()).toBeNull();
    });

    it("고치다 떠났다 돌아오면 이어서 고치고, 초점은 가져오지 않는다", async () => {
      const { unmount, again } = await openEditing();
      await moveDown("장소 a");
      unmount();
      again();

      expect(titles()).toEqual(["장소 b", "장소 a"]);
      expect(screen.getByText(EDITING)).toBeInTheDocument();
      expect(button("변경사항 저장")).toBeEnabled();
      expect(document.body).toHaveFocus();
    });

    it("저장하는 중에 떠났다 돌아오면 고칠 수 없고, 끝나면 보기가 된다", async () => {
      const answer = server.hold(PATCH);
      const { unmount, again } = await openEditing();
      await moveDown("장소 a");
      await click("변경사항 저장");
      unmount();
      again();

      expect(button("저장 중...")).toBeDisabled();
      expect(
        row("장소 b").getByRole("button", { name: /고정$/ }),
      ).toBeDisabled();
      await answer();
      expect(
        await screen.findByRole("button", { name: "일정 수정" }),
      ).toBeInTheDocument();
      expect(titles()).toEqual(["장소 b", "장소 a"]);
      expect(server.sent(PATCH)).toHaveLength(1);
    });

    it("고친 날의 이동값이 없으면, 나머지 날만 더해 전체처럼 보이지 않는다", async () => {
      server.directions.mockResolvedValue({ ok: false });
      await openEditing();
      expect(screen.getByText("총 이동 시간")).toBeInTheDocument();
      await moveDown("장소 a");
      expect(
        screen.getByText(
          "이동 시간을 모르는 구간이 있어 총 이동 시간을 적지 않았어요",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText("총 이동 시간")).not.toBeInTheDocument();

      await click("변경사항 저장");
      await screen.findByRole("button", { name: "일정 수정" });
      expect(screen.queryByText("총 이동 시간")).not.toBeInTheDocument();
    });
  });

  describe("이름 바꾸기", () => {
    it("바꾸면 새 이름을 보이고 연필로 돌아온다", async () => {
      await open();
      await click("일정 이름 바꾸기");
      expect(nameInput()).toHaveFocus();
      expect(nameInput()).toHaveValue("하동 가족 여행");

      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "  여름 하동 {Enter}");

      expect(
        await screen.findByRole("heading", { level: 1, name: "여름 하동" }),
      ).toBeInTheDocument();
      await waitFor(() => expect(button("일정 이름 바꾸기")).toHaveFocus());
      expect(modified().title).toBe("여름 하동");
      expect(modified().days[0].items).toHaveLength(2);
      expect(notice()?.text).toBe("일정 이름을 바꿨어요");
    });

    it("비우면 저장할 수 없고, 그대로면 보내지 않고 닫는다", async () => {
      await open();
      await click("일정 이름 바꾸기");
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "  {Enter}");
      expect(button("저장")).toBeDisabled();

      await userEvent.type(nameInput(), "하동 가족 여행 ");
      await click("저장");

      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(button("일정 이름 바꾸기")).toHaveFocus();
      expect(server.sent(PATCH)).toHaveLength(0);
      expect(notice()).toBeNull();
    });

    it.each([
      ["Esc", () => userEvent.keyboard("{Escape}")],
      ["취소", () => click("취소")],
    ])("%s로 닫으면 적던 것을 버리고 연필로 돌아온다", async (_, close) => {
      await open();
      await click("일정 이름 바꾸기");
      await userEvent.type(nameInput(), "!");
      await close();

      expect(button("일정 이름 바꾸기")).toHaveFocus();
      await click("일정 이름 바꾸기");
      expect(nameInput()).toHaveValue("하동 가족 여행");
      expect(server.sent(PATCH)).toHaveLength(0);
    });

    it("실패하면 칸을 연 채 까닭을 보이고 다시 보낼 수 있다", async () => {
      const succeed = server.answers[PATCH];
      server.answers[PATCH] = failWith("INTERNAL_ERROR", "바꾸지 못했어요");
      const answer = server.hold(PATCH);
      await open();
      await click("일정 이름 바꾸기");
      await userEvent.type(nameInput(), "!");
      await click("저장");
      expect(button("저장 중...")).toBeDisabled();
      // 보내는 중에는 닫거나 두 번 보내지 못한다.
      act(() => nameInput().focus());
      await userEvent.keyboard("{Enter}{Escape}");
      act(() => nameInput().blur());
      await answer();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "바꾸지 못했어요",
      );
      expect(nameInput()).toHaveValue("하동 가족 여행!");
      expect(nameInput()).toHaveFocus();
      expect(server.sent(PATCH)).toHaveLength(1);

      server.answers[PATCH] = succeed;
      await click("저장");
      expect(
        await screen.findByRole("heading", { name: "하동 가족 여행!" }),
      ).toBeInTheDocument();
    });

    it("이름을 보낸 채 떠난 뒤 실패하면 알림으로 알린다", async () => {
      server.answers[PATCH] = failWith("INTERNAL_ERROR", "실패");
      const answer = server.hold(PATCH);
      const { unmount } = await open();
      await click("일정 이름 바꾸기");
      await userEvent.type(nameInput(), "!{Enter}");
      await waitFor(() => expect(server.sent(PATCH)).toHaveLength(1));
      unmount();
      await answer();

      await waitFor(() =>
        expect(notice()?.text).toBe("일정 이름을 바꾸지 못했어요"),
      );
    });

    it("30자가 넘는 이름은 자르지 않고 보이고, 줄여야 저장할 수 있다", async () => {
      const long = "가".repeat(32);
      server.answers[DETAIL] = () => detail({ title: long });
      await open();
      await click("일정 이름 바꾸기");
      expect(nameInput()).toHaveValue(long);

      await userEvent.type(nameInput(), "나");
      expect(nameInput()).toHaveValue(long);
      await userEvent.type(nameInput(), "{Backspace}");
      expect(screen.getByText("30자까지 쓸 수 있어요")).toBeInTheDocument();
      expect(button("저장")).toBeDisabled();
      await userEvent.type(nameInput(), "{Backspace}");
      expect(button("저장")).toBeEnabled();
    });

    it("이름 칸을 연 채 고치기 시작하면 칸을 닫는다", async () => {
      await open();
      await click("일정 이름 바꾸기");
      await click("일정 수정");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(button("수정 그만두기")).toHaveFocus();

      await click("취소");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });
  });

  describe("열 수 없을 때", () => {
    const blankOwner = () => useMapStageStore.getState().blankOwner;

    it("받는 동안에는 자리를 잡고 지도 자리도 남긴다", async () => {
      const answer = server.hold(DETAIL);
      show();
      expect(screen.getByText("일정을 불러오고 있어요")).toBeInTheDocument();
      await waitFor(() => expect(server.sent(DETAIL)).toHaveLength(1));
      expect(blankOwner()).toBeNull();
      await answer();
      expect(
        await screen.findByRole("heading", { name: "1일차" }),
      ).toBeInTheDocument();
    });

    it.each([
      ["지운 일정이면", ID],
      ["잘못된 주소면", "abc"],
    ])("%s 없다고 알리고 목록으로 보낸다", async (_, id) => {
      server.answers[DETAIL] = failWith("ITINERARY_NOT_FOUND", "없어요", 404);
      show(undefined, id);

      expect(
        await screen.findByRole("heading", {
          name: "지웠거나 없는 일정이에요",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "저장한 일정 보기" }),
      ).toHaveAttribute("href", "/itineraries");
      expect(blankOwner()).toBe("trip");
    });

    it("불러오지 못하면 알리고, 다시 시도하면 다시 요청한다", async () => {
      const succeed = server.answers[DETAIL];
      server.answers[DETAIL] = failWith("INTERNAL_ERROR", "실패");
      show();
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "일정을 불러오지 못했어요",
      );
      expect(blankOwner()).toBe("trip");

      server.answers[DETAIL] = succeed;
      const answer = server.hold(DETAIL);
      await click("다시 시도");
      expect(server.sent(DETAIL)).toHaveLength(2);
      const retry = button("불러오는 중");
      expect(retry).toHaveFocus();
      await userEvent.click(retry);
      await answer();

      expect(
        await screen.findByRole("heading", { name: "1일차" }),
      ).toBeInTheDocument();
      expect(server.sent(DETAIL)).toHaveLength(2);
      expect(document.body).not.toHaveFocus();
      expect(blankOwner()).toBeNull();
    });

    it("비회원에게는 로그인을 안내하고 이 일정으로 돌아오게 한다", async () => {
      server.answers[SESSION] = () => GUEST;
      show();

      expect(
        await screen.findByText("로그인하면 저장한 일정이 보여요"),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "로그인하기" })).toHaveAttribute(
        "href",
        `/login?next=/itineraries/${ID}`,
      );
      expect(server.sent(DETAIL)).toHaveLength(0);
    });
  });

  // 목록과 다시 연 화면은 이 기록으로 지도를 바로 그린다.
  describe("지도 기록", () => {
    const kept = () =>
      useItineraryMapSnapshotStore
        .getState()
        .snapshots[ID]?.days.map((day) => day.points.map((p) => p.contentId));
    const INITIAL = [
      ["a", "b"],
      ["c", "d"],
    ];

    it("열어 길을 다 찾으면 남기고, 고정만 바꾸면 다시 찾지 않는다", async () => {
      await open();
      await waitFor(() => expect(kept()).toEqual(INITIAL));
      expect(server.directions).toHaveBeenCalledTimes(2);

      await click("일정 수정");
      await userEvent.click(
        row("장소 a").getByRole("button", { name: /고정$/ }),
      );
      await click("변경사항 저장");
      await screen.findByRole("button", { name: "일정 수정" });

      expect(kept()).toEqual(INITIAL);
      expect(server.directions).toHaveBeenCalledTimes(2);
    });

    it("고치는 동안이나 저장하지 못했을 때는 그대로 두고, 저장하면 새 순서로 남긴다", async () => {
      const succeed = server.answers[PATCH];
      server.answers[PATCH] = failWith("INTERNAL_ERROR", "실패");
      await open();
      await waitFor(() => expect(kept()).toEqual(INITIAL));
      await click("일정 수정");
      await moveDown("장소 a");
      await click("변경사항 저장");
      await screen.findByRole("alert");
      expect(kept()).toEqual(INITIAL);

      server.answers[PATCH] = succeed;
      await click("변경사항 저장");
      await screen.findByRole("button", { name: "일정 수정" });
      await waitFor(() =>
        expect(kept()).toEqual([
          ["b", "a"],
          ["c", "d"],
        ]),
      );
    });
  });
});
