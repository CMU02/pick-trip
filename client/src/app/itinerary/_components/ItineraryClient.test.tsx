import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiConsentHost } from "@/components/layout/AiConsentHost";
import { grantAiConsent, revokeAiConsent } from "@/lib/aiConsent";
import { MEMBER_HINT_KEY } from "@/lib/memberHint";
import {
  hasPendingGenerate,
  savePendingGenerateOptions,
} from "@/lib/pendingGenerate";
import { useAiConsentStore } from "@/stores/aiConsentStore";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { useNoticeStore } from "@/stores/noticeStore";
import {
  basketItem,
  createAppFrame,
  createItineraryServer,
  failWith,
  forgetPage,
  GENERATE,
  GUEST,
  type ItineraryServer,
  MEMBER,
  resetItineraryStores,
  SAVE,
  SESSION,
} from "@/test/itineraryServer";

import { passDoubleTap } from "@/test/promptDialog";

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
const replace = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push }),
  usePathname: () => "/itinerary",
}));

const OPTIONS = { mode: "STRICT" as const, travelModes: ["CAR" as const] };
const TRIP = {
  regions: "HADONG",
  startDate: "2026-08-01",
  nights: "1",
  companions: "WITH_KIDS",
};
const phase = () => useItineraryDraftStore.getState().phase.status;

describe("ItineraryClient", () => {
  let server: ItineraryServer;

  beforeEach(() => {
    replace.mockReset();
    push.mockReset();
    useAiConsentStore.setState({ request: null });
    window.history.replaceState(null, "", "/itinerary");
    resetItineraryStores();
    server = createItineraryServer();
    useBasketStore
      .getState()
      .save(["a", "b", "c", "d"].map((id) => basketItem(id)));
  });

  afterEach(() => window.history.replaceState(null, "", "/"));

  function open(props: Partial<typeof TRIP> = {}, Frame = createAppFrame()) {
    const show = () =>
      render(<ItineraryClient {...TRIP} {...props} />, { wrapper: Frame });
    return { ...show(), Frame, show };
  }
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));
  const findDay = () => screen.findByRole("heading", { name: "1일차" });

  describe("들어왔을 때", () => {
    it("만들어 달라고 남긴 것이 있으면 로그인을 확인한 뒤 그 옵션으로 한 번만 만든다", async () => {
      const answerSession = server.hold(SESSION);
      savePendingGenerateOptions({ ...OPTIONS, startContentId: "a" });
      render(
        <StrictMode>
          <ItineraryClient {...TRIP} />
        </StrictMode>,
        { wrapper: createAppFrame() },
      );
      await settle();

      expect(hasPendingGenerate()).toBe(true);
      expect(phase()).toBe("idle");
      expect(screen.getByRole("status")).toHaveTextContent("불러오고 있어요");
      expect(replace).not.toHaveBeenCalled();

      await answerSession();
      await findDay();
      expect(server.sent(GENERATE)).toEqual([
        expect.objectContaining({ body: { ...OPTIONS, startContentId: "a" } }),
      ]);
      expect(hasPendingGenerate()).toBe(false);
      expect(useItineraryDraftStore.getState().request).toMatchObject({
        region: "HADONG",
        startDate: "2026-08-01",
        nights: 1,
        companions: ["WITH_KIDS"],
      });
      expect(replace).not.toHaveBeenCalled();
      // 아무것도 누르지 않았으면 초점을 가져오지 않는다.
      expect(document.body).toHaveFocus();
    });

    it("만들고 있거나 만든 것이 있으면 그것을 보이고 다시 만들지 않는다", async () => {
      savePendingGenerateOptions(OPTIONS);
      const answer = server.hold(GENERATE);
      const { unmount, show } = open();
      expect(
        await screen.findByRole("heading", { name: "일정을 만들고 있어요" }),
      ).toBeInTheDocument();

      unmount();
      show();
      expect(
        screen.getByRole("heading", { name: "일정을 만들고 있어요" }),
      ).toBeInTheDocument();
      await answer();

      await findDay();
      expect(server.sent(GENERATE)).toHaveLength(1);
      expect(replace).not.toHaveBeenCalled();
    });

    it("조건 없는 주소로 들어와도 보던 일정이 있으면 그것을 보인다", async () => {
      savePendingGenerateOptions(OPTIONS);
      const { unmount, Frame } = open();
      await findDay();
      unmount();

      savePendingGenerateOptions(OPTIONS);
      open({ regions: "", startDate: "" }, Frame);
      await findDay();
      expect(replace).not.toHaveBeenCalled();
      expect(server.sent(GENERATE)).toHaveLength(1);
    });

    it("둘 다 없으면 바구니로 보내고, 주소에 resume=1이 남아 있어도 만들지 않는다", async () => {
      window.history.replaceState(null, "", "/itinerary?resume=1");
      open();

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
      await settle();
      expect(server.sent(GENERATE)).toHaveLength(0);
    });

    it.each<[string, Partial<typeof TRIP>, string[]]>([
      ["지역이 없으면", { regions: "" }, ["a", "b"]],
      ["모르는 지역이면", { regions: "SEOUL" }, ["a", "b"]],
      ["날짜가 없으면", { startDate: "" }, ["a", "b"]],
      ["없는 날짜면", { startDate: "2026-02-31" }, ["a", "b"]],
      ["지난 날짜면", { startDate: "2026-07-19" }, ["a", "b"]],
      ["담은 곳이 두 곳이 안 되면", {}, ["a"]],
    ])(
      "%s 바구니로 보내고, 다시 들어와도 만들지 않는다",
      async (_, props, ids) => {
        useBasketStore.getState().save(ids.map((id) => basketItem(id)));
        savePendingGenerateOptions(OPTIONS);
        const { unmount, Frame } = open(props);
        await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
        expect(hasPendingGenerate()).toBe(false);

        unmount();
        useBasketStore.getState().save(["a", "b"].map((id) => basketItem(id)));
        open({}, Frame);
        await settle();

        expect(server.sent(GENERATE)).toHaveLength(0);
        expect(phase()).toBe("idle");
      },
    );
  });

  describe("비로그인", () => {
    beforeEach(() => {
      server.answers[SESSION] = () => GUEST;
      savePendingGenerateOptions({ ...OPTIONS, startContentId: "a" });
    });

    it("예시를 보이고, 로그인하고 돌아오면 같은 옵션으로 만든다", async () => {
      const { unmount } = open();
      expect(
        await screen.findByText(/담은 곳을 순서대로 놓은 예시예요/),
      ).toBeInTheDocument();
      expect(server.sent(GENERATE)).toHaveLength(0);
      // 예시는 여기서 출발하도록 짠 것이 아니다.
      expect(screen.queryByText("출발")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "홈으로 가기" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "저장하기" }),
      ).not.toBeInTheDocument();
      expect(hasPendingGenerate()).toBe(false);

      const link = screen.getByRole("link", { name: "로그인하고 일정 만들기" });
      const url = new URL(
        link.getAttribute("href") ?? "",
        "https://example.com",
      );
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe(
        "/itinerary?regions=HADONG&startDate=2026-08-01&nights=1&companions=WITH_KIDS&resume=1",
      );
      link.addEventListener("click", (event) => event.preventDefault());
      await userEvent.click(link);
      expect(hasPendingGenerate()).toBe(true);

      // 로그인은 페이지를 새로 연다. 바구니와 남긴 옵션만 이어진다.
      unmount();
      useItineraryDraftStore.getState().reset();
      server.answers[SESSION] = () => MEMBER;
      open();

      expect(
        await screen.findByRole("button", { name: "저장하기" }),
      ).toBeInTheDocument();
      expect(server.sent(GENERATE)).toEqual([
        expect.objectContaining({ body: { ...OPTIONS, startContentId: "a" } }),
      ]);
    });

    it("예시에서 상세에 다녀와도 고친 것이 남고 다시 만들지 않는다", async () => {
      const { unmount, show } = open();
      await findDay();
      // 네 곳을 두 날에 두 곳씩 놓는다.
      await userEvent.click(
        screen.getAllByRole("button", { name: /아래로 옮기기$/ })[0],
      );
      const { phase: before } = useItineraryDraftStore.getState();
      unmount();
      show();

      await findDay();
      expect(
        screen
          .getAllByRole("link", { name: /^장소/ })
          .map((a) => a.textContent),
      ).toEqual(["장소 b", "장소 a"]);
      expect(useItineraryDraftStore.getState().phase).toBe(before);
    });

    it.each([
      ["출발 시각을 정했으면 예시에 보인다", ["10:30", null], "10:30"],
      ["출발 시각을 정하지 않았으면 지어내지 않는다", undefined, undefined],
    ])("%s", async (_, dayStartTimes, shown) => {
      savePendingGenerateOptions({ ...OPTIONS, dayStartTimes });
      open();
      await findDay();

      const [first] = screen.getAllByTestId("place");
      expect(/\d\d:\d\d/.exec(first.textContent ?? "")?.[0]).toBe(shown);
    });

    it("로그인하지 않고 되돌아오면 고치던 예시를 그대로 둔다", async () => {
      const { unmount, show } = open();
      await findDay();
      await userEvent.click(
        screen.getAllByRole("button", { name: /아래로 옮기기$/ })[0],
      );
      const { phase: before } = useItineraryDraftStore.getState();
      savePendingGenerateOptions(OPTIONS);
      unmount();
      show();

      await findDay();
      expect(useItineraryDraftStore.getState().phase).toBe(before);
      expect(hasPendingGenerate()).toBe(false);
    });

    it("다른 탭에서 로그인하고 돌아오면 그 자리에서 만들 수 있다", async () => {
      open();
      await findDay();
      server.answers[SESSION] = () => MEMBER;
      act(() => {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: MEMBER_HINT_KEY,
            newValue: "uid-1",
          }),
        );
      });
      const button = await screen.findByRole("button", { name: "일정 만들기" });
      expect(screen.queryByText(/로그인하면/)).not.toBeInTheDocument();
      await userEvent.click(button);

      expect(
        await screen.findByRole("button", { name: "저장하기" }),
      ).toBeInTheDocument();
      expect(server.sent(GENERATE)).toHaveLength(1);
    });

    it("담이와 나누던 대화는 그대로 둔다", async () => {
      const newTalk = vi.spyOn(useDamiStore.getState(), "newTalk");
      open();
      await findDay();

      expect(newTalk).not.toHaveBeenCalled();
    });
  });

  describe("AI 이용 동의", () => {
    const show = () => {
      const Frame = createAppFrame();
      return render(
        <StrictMode>
          <Frame>
            <ItineraryClient {...TRIP} />
            <AiConsentHost />
          </Frame>
        </StrictMode>,
      );
    };
    const dialog = () =>
      screen.findByRole("dialog", { name: "AI로 일정을 만들기 전에" });
    const click = (name: string) =>
      userEvent.click(screen.getByRole("button", { name }));
    const sentToServer = () => [
      ...server.sent(GENERATE),
      ...server.sent("put /api/v1/baskets/conditions"),
    ];

    it("저절로 만들기 시작하는 길도 먼저 묻고, 동의하면 한 번만 만든다", async () => {
      revokeAiConsent();
      savePendingGenerateOptions(OPTIONS);
      show();
      await dialog();
      expect(sentToServer()).toHaveLength(0);
      expect(replace).not.toHaveBeenCalled();
      await passDoubleTap();
      await click("동의하고 시작");
      await screen.findByRole("heading", { name: "1일차" });
      expect(server.sent(GENERATE)).toHaveLength(1);
    });

    it("저절로 만들려다 거절하면 아무것도 보내지 않고 바구니로 간다", async () => {
      revokeAiConsent();
      savePendingGenerateOptions(OPTIONS);
      show();
      await dialog();
      await passDoubleTap();
      await click("나중에");
      expect(replace).toHaveBeenCalledExactlyOnceWith("/basket");
      expect(sentToServer()).toHaveLength(0);
    });

    it("다시 만들기를 거절하면 보던 일정이 그대로 남고, 동의하면 이어서 확인을 묻는다", async () => {
      savePendingGenerateOptions(OPTIONS);
      show();
      await screen.findByRole("heading", { name: "1일차" });
      revokeAiConsent();

      await click("다시 만들기");
      await dialog();
      await passDoubleTap();
      await click("나중에");
      expect(phase()).toBe("preview");
      expect(server.sent(GENERATE)).toHaveLength(1);

      await click("다시 만들기");
      await passDoubleTap();
      await click("동의하고 시작");
      await screen.findByRole("alertdialog", { name: "일정을 다시 만들까요?" });
      await click("다시 만들기");
      await waitFor(() => expect(server.sent(GENERATE)).toHaveLength(2));
    });

    it("새로 고친 뒤 누구인지 확인하기 전에 만들러 와 거절하면 보던 일정이 남는다", async () => {
      savePendingGenerateOptions(OPTIONS);
      const { unmount } = show();
      await screen.findByRole("heading", { name: "1일차" });
      unmount();
      forgetPage();
      revokeAiConsent();
      const answerSession = server.hold(SESSION);
      savePendingGenerateOptions(OPTIONS);
      show();
      await settle();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await answerSession();
      await dialog();
      await passDoubleTap();
      await click("나중에");

      expect(screen.getByRole("heading", { name: "1일차" })).toBeVisible();
      expect(replace).not.toHaveBeenCalled();
      expect(server.sent(GENERATE)).toHaveLength(1);
    });

    it("만들지 못해 다시 시도할 때도 묻는다", async () => {
      server.answers[GENERATE] = failWith("AI_TIMEOUT");
      savePendingGenerateOptions(OPTIONS);
      show();
      await screen.findByRole("button", { name: "다시 시도" });
      revokeAiConsent();
      await click("다시 시도");
      await dialog();
      expect(server.sent(GENERATE)).toHaveLength(1);
      await passDoubleTap();
      await click("동의하고 시작");
      await waitFor(() => expect(server.sent(GENERATE)).toHaveLength(2));
    });

    it("비로그인 예시는 묻지 않고, 로그인하고 만들 때는 로그인하러 가기 전에 묻는다", async () => {
      server.answers[SESSION] = () => GUEST;
      revokeAiConsent();
      savePendingGenerateOptions(OPTIONS);
      show();
      const link = await screen.findByRole("link", {
        name: "로그인하고 일정 만들기",
      });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      await userEvent.click(link);
      await dialog();
      await passDoubleTap();
      await click("나중에");
      expect(hasPendingGenerate()).toBe(false);
      expect(push).not.toHaveBeenCalled();

      await userEvent.click(link);
      await passDoubleTap();
      await click("동의하고 시작");
      expect(hasPendingGenerate()).toBe(true);
      expect(push).toHaveBeenCalledExactlyOnceWith(link.getAttribute("href"));
    });

    it("저장한 일정이나 만들어 둔 일정을 보는 것은 막지 않는다", async () => {
      savePendingGenerateOptions(OPTIONS);
      const { unmount } = show();
      await screen.findByRole("heading", { name: "1일차" });
      unmount();
      revokeAiConsent();
      show();
      await screen.findByRole("heading", { name: "1일차" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      grantAiConsent();
    });
  });

  it("만들기 시작하면 담이 대화를 새로 시작하고, 앞 대화는 지난 대화에 남긴다", async () => {
    const Frame = createAppFrame();
    const { unmount } = render(<p>대화 화면</p>, { wrapper: Frame });
    await waitFor(() => expect(useDamiStore.getState().owner).toBe("uid-1"));
    // 답을 기다리던 중이어도 새로 시작한다.
    act(() => {
      void useDamiStore.getState().send("하동 가요", {
        request: () => new Promise(() => {}),
        isGuest: false,
      });
    });
    const { talkId } = useDamiStore.getState();
    unmount();

    savePendingGenerateOptions(OPTIONS);
    open({}, Frame);
    await findDay();

    const { messages, pending, talks, talkId: now } = useDamiStore.getState();
    expect(now).not.toBe(talkId);
    expect(messages).toEqual([]);
    expect(pending).toBe(false);
    expect(talks.map((talk) => talk.id)).toContain(talkId);
  });

  it("담이의 여행을 불러오기 전에는 만들지도, 대화를 새로 시작하지도 않는다", async () => {
    const { claim, newTalk } = useDamiStore.getState();
    const spy = vi.fn(newTalk);
    useDamiStore.setState({ claim: () => {}, newTalk: spy, hydrated: false });
    savePendingGenerateOptions(OPTIONS);
    open();
    await settle();

    expect(server.sent(SESSION)).toHaveLength(1);
    expect(server.sent(GENERATE)).toHaveLength(0);
    expect(spy).not.toHaveBeenCalled();
    expect(hasPendingGenerate()).toBe(true);

    act(() => useDamiStore.setState({ hydrated: true }));
    await findDay();
    expect(server.sent(GENERATE)).toHaveLength(1);
    expect(spy).toHaveBeenCalledOnce();
    useDamiStore.setState({ claim, newTalk });
  });

  it("만들거나 저장하면 맨 위부터 보인다", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    savePendingGenerateOptions(OPTIONS);
    open();
    await findDay();
    // 바구니를 내려 보다 만들어도 제목부터 보인다.
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);
    scrollTo.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
    expect(scrollTo).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "저장하기" }));

    await waitFor(() => expect(phase()).toBe("saved"));
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);
    scrollTo.mockRestore();
  });

  describe("저장", () => {
    const notice = () => useNoticeStore.getState().notice?.text;
    async function openAndSave() {
      savePendingGenerateOptions(OPTIONS);
      const view = open();
      await findDay();
      await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
      await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
      await waitFor(() => expect(replace).toHaveBeenCalled());
      return view;
    }

    it("마치면 알리고 저장한 일정의 화면으로 옮긴다", async () => {
      await openAndSave();

      expect(replace).toHaveBeenCalledExactlyOnceWith(
        "/itineraries/itinerary-1",
      );
      expect(notice()).toBe("일정을 저장했어요");
      expect(screen.getByText("일정을 불러오고 있어요")).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "1일차" }),
      ).not.toBeInTheDocument();
      // 여기서 비우면 바구니로 보낸다. 비우는 것은 옮겨 간 화면이 한다.
      expect(phase()).toBe("saved");
    });

    it("옮기기 전에 떠났다 다시 들어와도, 조건 없이 만들라고 해도 그 일정으로 옮긴다", async () => {
      const { unmount, show, Frame } = await openAndSave();
      act(() => useNoticeStore.setState({ notice: null }));
      unmount();
      replace.mockReset();
      const { unmount: leave } = show();
      await waitFor(() =>
        expect(replace).toHaveBeenCalledExactlyOnceWith(
          "/itineraries/itinerary-1",
        ),
      );
      expect(notice()).toBeUndefined();

      leave();
      replace.mockReset();
      savePendingGenerateOptions(OPTIONS);
      open({ regions: "", startDate: "" }, Frame);
      await waitFor(() =>
        expect(replace).toHaveBeenCalledExactlyOnceWith(
          "/itineraries/itinerary-1",
        ),
      );
    });

    it("저장한 뒤 새로 만들어 달라고 들어오면 옮기지 않고 만든다", async () => {
      const { unmount, Frame } = await openAndSave();
      unmount();
      replace.mockReset();
      useBasketStore
        .getState()
        .save(["a", "b", "c", "d"].map((id) => basketItem(id)));
      savePendingGenerateOptions(OPTIONS);
      open({}, Frame);

      await findDay();
      expect(server.sent(GENERATE)).toHaveLength(2);
      expect(replace).not.toHaveBeenCalled();
    });
  });

  describe("새로 고침", () => {
    const notice = () => useNoticeStore.getState().notice?.text;
    const names = () =>
      screen.getAllByRole("link", { name: /^장소/ }).map((a) => a.textContent);
    const moveFirstDown = () =>
      userEvent.click(
        screen.getAllByRole("button", { name: /아래로 옮기기$/ })[0],
      );

    /** 화면을 거두고 메모리를 비운 뒤 같은 주소를 다시 연다. */
    function reload(view: { unmount: () => void }) {
      view.unmount();
      forgetPage();
      replace.mockReset();
      return open();
    }
    async function openPreview() {
      savePendingGenerateOptions(OPTIONS);
      const view = open();
      await findDay();
      await moveFirstDown();
      expect(names()).toEqual(["장소 b", "장소 a"]);
      return view;
    }

    it("두 번 이어 고쳐도 만든 일정과 바꾼 순서를 보이고 다시 만들지 않는다", async () => {
      let view = await openPreview();
      for (let i = 0; i < 2; i += 1) {
        const answerSession = server.hold(SESSION);
        view = reload(view);
        await settle();
        // 확인하기 전에는 보이지도, 바구니로 보내지도 않는다.
        expect(screen.getByRole("status")).toHaveTextContent("불러오고 있어요");
        await answerSession();
        await findDay();
        expect(names()).toEqual(["장소 b", "장소 a"]);
        expect(replace).not.toHaveBeenCalled();
      }
      expect(server.sent(GENERATE)).toHaveLength(1);

      await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
      await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith("/itineraries/itinerary-1"),
      );
      expect(server.sent(SAVE)).toHaveLength(1);
    });

    it("남은 것이 없으면 세션을 기다리지 않고 바구니로 보낸다", async () => {
      server.hold(SESSION);
      open();

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
      expect(notice()).toBeUndefined();
    });

    it("만드는 중이었으면 알리고 바구니로 보낸다. 저절로 다시 만들지 않는다", async () => {
      savePendingGenerateOptions(OPTIONS);
      server.hold(GENERATE);
      const view = open();
      await screen.findByRole("heading", { name: "일정을 만들고 있어요" });
      await waitFor(() => expect(server.sent(GENERATE)).toHaveLength(1));

      const show = vi.spyOn(useNoticeStore, "setState");
      const next = reload(view);

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
      await settle();
      expect(
        show.mock.calls.filter(([state]) => "notice" in state && state.notice),
      ).toHaveLength(1);
      expect(notice()).toBe(
        "만드는 중에 화면이 새로 고쳐졌어요. 일정 만들기를 다시 눌러 주세요.",
      );
      expect(server.sent(GENERATE)).toHaveLength(1);

      // 한 번 알렸으면 다시 알리지 않는다.
      reload(next);
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
      await settle();
      expect(notice()).toBeUndefined();
    });

    it("저장하는 중이었으면 일정을 다시 보이고, 이미 저장됐을 수 있다고 적는다", async () => {
      const view = await openPreview();
      const answerSave = server.hold(SAVE);
      await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
      await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
      await waitFor(() => expect(server.sent(SAVE)).toHaveLength(1));

      reload(view);
      await findDay();
      await answerSave();

      expect(screen.getByRole("alert")).toHaveTextContent(
        "저장하는 중에 화면이 새로 고쳐졌어요. 이미 저장됐을 수 있으니 내 일정을 먼저 확인해 주세요.",
      );
      expect(names()).toEqual(["장소 b", "장소 a"]);
      expect(screen.getByRole("button", { name: "저장하기" })).toBeEnabled();
    });

    it("저장을 마치고 옮겨 가기 전이었으면 저장한 일정으로 보낸다", async () => {
      const view = await openPreview();
      await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
      await userEvent.click(screen.getByRole("button", { name: "저장하기" }));
      await waitFor(() => expect(replace).toHaveBeenCalled());

      const next = reload(view);

      await waitFor(() =>
        expect(replace).toHaveBeenCalledWith("/itineraries/itinerary-1"),
      );
      await settle();
      expect(replace).not.toHaveBeenCalledWith("/basket");

      // 로그인까지 풀렸으면 이미 저장했다고 알린다.
      server.answers[SESSION] = () => GUEST;
      reload(next);
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
      expect(notice()).toBe(
        "이미 저장한 일정이에요. 다시 로그인하면 내 일정에서 볼 수 있어요.",
      );
    });

    it("만드는 중에 다른 화면에서 새로 고쳤으면 그 자리에서 알리고, 일정 화면에서 또 알리지 않는다", async () => {
      savePendingGenerateOptions(OPTIONS);
      server.hold(GENERATE);
      const view = open();
      await waitFor(() => expect(server.sent(GENERATE)).toHaveLength(1));
      view.unmount();
      forgetPage();

      const Frame = createAppFrame();
      const other = render(<p>바구니</p>, { wrapper: Frame });
      await waitFor(() => expect(notice()).toMatch(/^만드는 중에/));
      act(() => useNoticeStore.setState({ notice: null }));
      other.unmount();
      open({}, Frame);

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
      expect(notice()).toBeUndefined();
    });

    it("로그인이 풀렸으면 까닭을 알리고, 다시 로그인하면 이어서 보인다", async () => {
      const view = await openPreview();
      server.answers[SESSION] = () => GUEST;
      const next = reload(view);
      await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
      expect(notice()).toBe(
        "다시 로그인하면 만들던 일정을 이어서 볼 수 있어요.",
      );

      server.answers[SESSION] = () => MEMBER;
      reload(next);
      await findDay();
      expect(names()).toEqual(["장소 b", "장소 a"]);
      expect(replace).not.toHaveBeenCalled();
    });

    it("다른 회원이면 보이지 않고 바구니로 보낸다", async () => {
      const view = await openPreview();
      server.answers[SESSION] = () => ({
        ...MEMBER,
        user: { ...MEMBER.user, uid: "uid-2" },
      });

      reload(view);

      await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
      expect(notice()).toBeUndefined();
      expect(phase()).toBe("idle");
    });

    it("비회원의 예시도 남고, 로그인하고 돌아오면 앞의 예시 대신 새로 만든다", async () => {
      server.answers[SESSION] = () => GUEST;
      const view = await openPreview();
      const next = reload(view);
      await findDay();
      expect(names()).toEqual(["장소 b", "장소 a"]);
      expect(server.sent(GENERATE)).toHaveLength(0);

      savePendingGenerateOptions(OPTIONS);
      server.answers[SESSION] = () => MEMBER;
      reload(next);

      expect(
        await screen.findByRole("button", { name: "저장하기" }),
      ).toBeInTheDocument();
      expect(names()).toEqual(["장소 a", "장소 b"]);
      expect(server.sent(GENERATE)).toHaveLength(1);
    });

    describe("세션을 확인하지 못하면", () => {
      afterEach(() => {
        delete document.documentElement.dataset.member;
      });

      it("비회원의 예시는 보인다", async () => {
        server.answers[SESSION] = () => GUEST;
        const view = await openPreview();
        server.answers[SESSION] = failWith("DOWN", "실패", 503);

        reload(view);

        // 한 번 더 물어보기를 기다리지 않는다.
        await findDay();
        expect(replace).not.toHaveBeenCalled();
      });

      it("회원의 일정은 확인될 때까지 기다렸다가 보인다", async () => {
        const view = await openPreview();
        document.documentElement.dataset.member = "";
        server.answers[SESSION] = failWith("DOWN", "실패", 503);
        reload(view);
        await waitFor(
          () => expect(server.sent(SESSION).length).toBeGreaterThan(2),
          { timeout: 5000 },
        );
        expect(phase()).toBe("idle");
        expect(replace).not.toHaveBeenCalled();

        server.answers[SESSION] = () => MEMBER;
        await screen.findByRole(
          "heading",
          { name: "1일차" },
          { timeout: 6000 },
        );
        expect(names()).toEqual(["장소 b", "장소 a"]);
      }, 15_000);

      it("만드는 중이었으면 확인되지 않아도 기다리지 않고 바구니로 보낸다", async () => {
        savePendingGenerateOptions(OPTIONS);
        server.hold(GENERATE);
        const view = open();
        await waitFor(() => expect(server.sent(GENERATE)).toHaveLength(1));
        document.documentElement.dataset.member = "";
        server.answers[SESSION] = failWith("DOWN", "실패", 503);

        reload(view);

        await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"));
        expect(notice()).toMatch(/^만드는 중에/);
      });

      it("회원이던 표시도 없으면 비회원으로 보고 바구니로 보내되 일정은 남긴다", async () => {
        const view = await openPreview();
        delete document.documentElement.dataset.member;
        server.answers[SESSION] = failWith("DOWN", "실패", 503);
        const next = reload(view);
        await waitFor(() => expect(replace).toHaveBeenCalledWith("/basket"), {
          timeout: 3000,
        });
        expect(notice()).toMatch(/^다시 로그인하면/);

        server.answers[SESSION] = () => MEMBER;
        reload(next);
        await findDay();
      });
    });
  });

  it("다른 탭에서 바구니의 출발지를 뺐으면 출발지 없이 만든다", async () => {
    savePendingGenerateOptions({ ...OPTIONS, startContentId: "gone" });
    open();
    await findDay();

    expect(server.sent(GENERATE)[0].body).toEqual(OPTIONS);
  });

  it("만드는 동안에는 담은 곳의 핀을 지도에 그대로 둔다", async () => {
    savePendingGenerateOptions(OPTIONS);
    server.hold(GENERATE);
    const { unmount } = open();

    await waitFor(() =>
      expect(
        useMapStageStore
          .getState()
          .scene?.pins.map(({ content, number }) => [content.id, number]),
      ).toEqual([
        ["a", 1],
        ["b", 2],
        ["c", 3],
        ["d", 4],
      ]),
    );
    unmount();
    expect(useMapStageStore.getState().scene).toBeNull();
  });

  it("만들지 못하면 까닭을 알리고, 다시 시도하면 같은 요청을 보낸다", async () => {
    savePendingGenerateOptions(OPTIONS);
    const succeed = server.answers[GENERATE];
    server.answers[GENERATE] = failWith(
      "AI_PROVIDER_FAILED",
      "만들지 못했어요",
    );
    open();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "만들지 못했어요",
    );
    expect(
      screen.getByRole("link", { name: "바구니로 돌아가기" }),
    ).toHaveAttribute("href", "/basket");

    server.answers[GENERATE] = succeed;
    const answer = server.hold(GENERATE);
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    // 누른 버튼이 사라져도 초점은 화면 안에 남고, 끝나면 읽어 준다.
    expect(document.activeElement).toContainElement(
      screen.getByRole("heading", { name: "일정을 만들고 있어요" }),
    );
    expect(document.body).not.toHaveFocus();
    await answer();
    const heading = await findDay();
    expect(document.body).not.toHaveFocus();
    expect(document.activeElement).toContainElement(heading);
    expect(screen.getByText("일정을 만들었어요")).toHaveRole("status");
    expect(server.sent(GENERATE).map((call) => call.body)).toEqual([
      OPTIONS,
      OPTIONS,
    ]);
  });
});
