import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { savePendingGenerateOptions } from "@/lib/pendingGenerate";
import { useBasketStore } from "@/stores/basketStore";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import { useNoticeStore } from "@/stores/noticeStore";
import { useSavedItinerariesStore } from "@/stores/savedItinerariesStore";
import {
  basketItem,
  createAppFrame,
  createItineraryServer,
  failWith,
  GENERATE,
  type ItineraryServer,
  listItem,
  MODIFY,
  resetItineraryStores,
  SAVE,
} from "@/test/itineraryServer";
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
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => userEvent.click(button(name));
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
const askRemove = (title: string) =>
  userEvent.click(row(title).getByRole("button", { name: /일정에서 빼기$/ }));
async function remove(title: string) {
  await askRemove(title);
  await userEvent.click(row(title).getByRole("button", { name: "빼기" }));
}

describe("SavedView", () => {
  let server: ItineraryServer;

  beforeEach(() => {
    resetItineraryStores();
    server = createItineraryServer();
    useBasketStore
      .getState()
      .save(["a", "b", "c", "d"].map((id) => basketItem(id)));
    savePendingGenerateOptions({ mode: "STRICT", travelModes: ["CAR"] });
  });

  // 길까지 다 찾은 뒤에 저장한다.
  async function openSaved({ waitForRoute = true } = {}) {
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
    if (waitForRoute) await screen.findByText("이동 거리 합계");
    await click("저장하기");
    await click("저장하기");
    await screen.findByText(/일정을 저장했어요/);
    return { ...view, show };
  }
  const modified = () =>
    server.sent(MODIFY)[0].body as unknown as SaveItineraryRequest;

  it("저장하면 목록에 남고, 고치기 전에는 저장할 것이 없다", async () => {
    await openSaved();

    expect(button("변경사항 저장")).toBeDisabled();
    expect(button("공유하기")).toBeEnabled();
    expect(
      screen.getByRole("link", { name: "홈으로 가기" }),
    ).toBeInTheDocument();
    expect(useSavedItinerariesStore.getState().items).toEqual([
      expect.objectContaining({
        itineraryId: "itinerary-1",
        title: "하동 여행",
        duration: 1,
      }),
    ]);
    expect(
      screen.queryByRole("region", { name: "일정에 넣지 못한 장소" }),
    ).not.toBeInTheDocument();
  });

  it("고치고 더한 것을 저장하고, 하지 않은 날은 그대로 보낸다", async () => {
    server.answers.nearby = () => ({ items: [listItem("e")] });
    await openSaved();
    await moveDown("장소 a");
    await userEvent.click(row("장소 b").getByRole("button", { name: /고정$/ }));
    await click("이 날에 장소 더하기");
    await userEvent.click(
      await screen.findByRole("button", { name: "장소 e 더하기" }),
    );
    expect(
      screen.getByText("머무는 시간만 이어 본 시각이에요"),
    ).toBeInTheDocument();

    await click("변경사항 저장");
    await waitFor(() => expect(button("변경사항 저장")).toBeDisabled());

    expect(server.sent(MODIFY)).toHaveLength(1);
    expect(modified().days).toMatchObject([
      {
        dayIndex: 1,
        items: [
          { contentId: "b", pinned: true, startTime: "10:00" },
          { contentId: "a", pinned: false, startTime: "11:00" },
          { contentId: "e", pinned: false, startTime: "12:00" },
        ],
      },
      {
        dayIndex: 2,
        totalTravelMinutes: 30,
        items: [{ startTime: "10:00" }, { startTime: "11:30" }],
      },
    ]);
    expect(titles()).toEqual(["장소 b", "장소 a", "장소 e"]);
    // 저장해도 이동 시간을 넣어 다시 계산한 시각이 되지는 않는다.
    expect(
      screen.getByText("머무는 시간만 이어 본 시각이에요"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /^2일차/ }));
    expect(
      screen.queryByText("머무는 시간만 이어 본 시각이에요"),
    ).not.toBeInTheDocument();
  });

  it("고치면 저장하지 않았다고, 저장하면 저장했다고 알린다", async () => {
    await openSaved();
    await moveDown("장소 a");
    expect(screen.getByText(/저장하지 않은 변경이 있어요/)).toHaveRole(
      "status",
    );
    expect(screen.queryByText(/일정을 저장했어요/)).not.toBeInTheDocument();

    await click("변경사항 저장");
    const banner = await screen.findByText(/일정을 저장했어요/);
    expect(useNoticeStore.getState().notice?.text).toBe(
      "변경사항을 저장했어요",
    );
    // 누른 버튼은 꺼졌다.
    expect(banner).toHaveFocus();
  });

  it("저장을 기다리다 다른 화면으로 갔을 때 실패하면 알림으로 알리고, 돌아오면 고친 것이 남아 있다", async () => {
    server.answers[MODIFY] = failWith("INTERNAL_ERROR", "저장하지 못했어요");
    const answer = server.hold(MODIFY);
    const { unmount, show } = await openSaved();
    await moveDown("장소 a");
    await click("변경사항 저장");
    unmount();
    await answer();

    await waitFor(() =>
      expect(useNoticeStore.getState().notice?.text).toMatch(
        /바꾼 내용을 저장하지 못했어요/,
      ),
    );
    show();
    expect(screen.getByText(/저장하지 않은 변경이 있어요/)).toBeInTheDocument();
    expect(button("변경사항 저장")).toBeEnabled();
  });

  it("상세에 다녀와도 고치던 순서가 남고, 만들기와 저장을 다시 부르지 않는다", async () => {
    const { unmount, show } = await openSaved();
    await moveDown("장소 a");

    unmount();
    show();

    expect(titles()).toEqual(["장소 b", "장소 a"]);
    expect(button("변경사항 저장")).toBeEnabled();
    expect(server.sent(GENERATE)).toHaveLength(1);
    expect(server.sent(SAVE)).toHaveLength(1);
  });

  it("고친 날의 이동값이 없으면, 나머지 날만 더해 전체처럼 보이지 않는다", async () => {
    server.directions.mockImplementation(() => new Promise(() => {}));
    await openSaved({ waitForRoute: false });
    expect(screen.getByText("총 이동 시간")).toBeInTheDocument();
    await moveDown("장소 a");
    expect(
      screen.getByText("일정을 바꿔 이동 시간을 다시 계산해야 해요"),
    ).toBeInTheDocument();
    expect(screen.queryByText("총 이동 시간")).not.toBeInTheDocument();

    await click("변경사항 저장");
    await waitFor(() => expect(button("변경사항 저장")).toBeDisabled());
    expect(screen.queryByText("총 이동 시간")).not.toBeInTheDocument();
  });

  it("모두 빼면 저장할 수 없다", async () => {
    await openSaved();
    for (const title of ["장소 a", "장소 b"]) await remove(title);
    expect(button("변경사항 저장")).toBeEnabled();
    await userEvent.click(screen.getByRole("tab", { name: /^2일차/ }));
    for (const title of ["장소 c", "장소 d"]) await remove(title);

    expect(button("변경사항 저장")).toBeDisabled();
    expect(screen.getByText("저장할 장소가 없어요")).toBeInTheDocument();
  });

  it("저장하는 동안에는 고치지 못하고, 실패하면 고친 것을 둔 채 알린다", async () => {
    server.answers[MODIFY] = failWith("INTERNAL_ERROR", "저장하지 못했어요");
    const answer = server.hold(MODIFY);
    await openSaved();
    await moveDown("장소 a");
    await click("변경사항 저장");

    expect(button("저장 중...")).toBeDisabled();
    expect(
      row("장소 b").getByRole("button", { name: /일정에서 빼기$/ }),
    ).toBeDisabled();
    await answer();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "저장하지 못했어요",
    );
    expect(titles()).toEqual(["장소 b", "장소 a"]);
    expect(button("변경사항 저장")).toBeEnabled();
  });

  it("공유하기를 누르면 이 사이트의 공유 주소를 보인다", async () => {
    server.answers["post /api/v1/itineraries/itinerary-1/share"] = () => ({
      token: "share-1",
      shareUrl: "https://api.example.com/share/share-1",
    });
    await openSaved();
    await click("공유하기");

    expect(
      await screen.findByRole("textbox", { name: "공유 링크" }),
    ).toHaveValue(`${window.location.origin}/share/share-1`);
  });

  describe("고치고 저장하지 않았을 때의 공유", () => {
    const SHARE = "post /api/v1/itineraries/itinerary-1/share";
    const notice = () => useNoticeStore.getState().notice;

    beforeEach(() => {
      server.answers[SHARE] = () => ({ token: "share-1", shareUrl: "" });
    });

    it("링크를 만들지 않고 먼저 저장하게 하며, 저장하면 공유할 수 있다", async () => {
      await openSaved();
      await moveDown("장소 a");
      await click("공유하기");

      expect(server.sent(SHARE)).toHaveLength(0);
      expect(notice()?.text).toBe("공유하려면 먼저 바꾼 내용을 저장해 주세요");
      expect(notice()?.action?.label).toBe("저장");
      act(() => notice()?.action?.onAction());
      await screen.findByText(/일정을 저장했어요/);
      expect(modified().days[0].items.map((i) => i.contentId)).toEqual([
        "b",
        "a",
      ]);

      await click("공유하기");
      expect(
        await screen.findByRole("textbox", { name: "공유 링크" }),
      ).toBeInTheDocument();
    });

    it("알림이 떠 있는 동안 모두 빼면 저장을 눌러도 빈 일정을 보내지 않는다", async () => {
      await openSaved();
      await remove("장소 a");
      await click("공유하기");
      const save = notice()?.action?.onAction;
      await remove("장소 b");
      await userEvent.click(screen.getByRole("tab", { name: /^2일차/ }));
      for (const title of ["장소 c", "장소 d"]) await remove(title);
      act(() => save?.());

      expect(server.sent(MODIFY)).toHaveLength(0);
    });

    it("만들어 둔 링크는 고치는 동안 감췄다가 저장하면 다시 보인다", async () => {
      await openSaved();
      await click("공유하기");
      await screen.findByRole("textbox", { name: "공유 링크" });

      await moveDown("장소 a");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      await click("변경사항 저장");
      expect(
        await screen.findByRole("textbox", { name: "공유 링크" }),
      ).toBeInTheDocument();
      expect(server.sent(SHARE)).toHaveLength(1);
    });

    it("저장하는 동안에는 누를 수 없고, 모두 뺐으면 저장하라고 하지 않는다", async () => {
      const answer = server.hold(MODIFY);
      await openSaved();
      for (const title of ["장소 a", "장소 b"]) await remove(title);
      await click("변경사항 저장");
      expect(button("공유하기")).toBeDisabled();
      await answer();
      await screen.findByText(/일정을 저장했어요/);

      await userEvent.click(screen.getByRole("tab", { name: /^2일차/ }));
      for (const title of ["장소 c", "장소 d"]) await remove(title);
      await click("공유하기");
      expect(notice()?.text).toBe("저장할 장소가 없어요");
      expect(notice()?.action).toBeUndefined();
    });
  });

  // 저장한 일정 목록은 이 스냅샷으로 지도를 바로 그린다.
  describe("지도 스냅샷", () => {
    const snapshotDays = () =>
      useItineraryMapSnapshotStore
        .getState()
        .snapshots["itinerary-1"]?.days.map((day) =>
          day.points.map((point) => point.contentId),
        );
    const waitForRoutes = (count: number) =>
      waitFor(() => expect(server.directions).toHaveBeenCalledTimes(count), {
        timeout: 2000,
      });

    it("처음 저장할 때 길까지 알면 남긴다", async () => {
      await openSaved();
      expect(snapshotDays()).toEqual([
        ["a", "b"],
        ["c", "d"],
      ]);
    });

    it("길을 찾는 중이면 남기지 않는다", async () => {
      server.directions.mockImplementation(() => new Promise(() => {}));
      await openSaved({ waitForRoute: false });
      expect(snapshotDays()).toBeUndefined();
    });

    it("빈 날이 있어도 장소가 있는 날은 남긴다", async () => {
      await openSaved();
      for (const title of ["장소 a", "장소 b"]) await remove(title);
      await click("변경사항 저장");

      await waitFor(() => expect(snapshotDays()).toEqual([["c", "d"]]));
    });

    it("순서를 바꾸고 길을 다 찾은 뒤 저장하면 새 순서로 남긴다", async () => {
      await openSaved();
      await moveDown("장소 a");
      await waitForRoutes(3);
      await act(async () => {});
      await click("변경사항 저장");

      await waitFor(() =>
        expect(snapshotDays()).toEqual([
          ["b", "a"],
          ["c", "d"],
        ]),
      );
    });

    it("새 순서의 길을 아직 모르면 앞의 것을 지운다", async () => {
      await openSaved();
      server.directions.mockImplementation(() => new Promise(() => {}));
      await moveDown("장소 a");
      await click("변경사항 저장");

      await waitFor(() => expect(snapshotDays()).toBeUndefined());
    });

    it("저장하는 동안 길을 다 찾으면 그것으로 남긴다", async () => {
      const answer = server.hold(MODIFY);
      await openSaved();
      await moveDown("장소 a");
      await click("변경사항 저장");
      await waitForRoutes(3);
      await answer();

      await waitFor(() =>
        expect(snapshotDays()).toEqual([
          ["b", "a"],
          ["c", "d"],
        ]),
      );
    });

    it("고정만 바꿔 저장하면 있던 것을 지킨다", async () => {
      const { unmount, show } = await openSaved();
      unmount();
      show();
      await userEvent.click(
        row("장소 a").getByRole("button", { name: /고정$/ }),
      );
      await click("변경사항 저장");
      await waitFor(() => expect(button("변경사항 저장")).toBeDisabled());

      expect(snapshotDays()).toEqual([
        ["a", "b"],
        ["c", "d"],
      ]);
    });

    it("고친 것을 저장하지 못하면 건드리지 않는다", async () => {
      server.answers[MODIFY] = failWith("INTERNAL_ERROR", "저장하지 못했어요");
      await openSaved();
      await moveDown("장소 a");
      await click("변경사항 저장");
      await screen.findByRole("alert");

      expect(snapshotDays()).toEqual([
        ["a", "b"],
        ["c", "d"],
      ]);
    });
  });
});
