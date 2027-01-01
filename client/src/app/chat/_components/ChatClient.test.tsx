import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

const mockUseAuth = vi.fn();
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => mockUseAuth() }));

const mockUseDamiChat = vi.fn();
vi.mock("@/hooks/useDamiChat", () => ({
  useDamiChat: () => mockUseDamiChat(),
}));

const mockUseRegionPlaces = vi.fn();
vi.mock("@/hooks/useRegionPlaces", () => ({
  useRegionPlaces: (region: string) => mockUseRegionPlaces(region),
}));
vi.mock("@/hooks/useContentCoordinates", () => ({
  useContentCoordinates: () => ({ coords: new Map() }),
}));

const mockReport = vi.hoisted(() => vi.fn());
vi.mock("@/services/reportService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/reportService")>()),
  sendAiReport: mockReport,
}));

import { grantAiConsent } from "@/lib/aiConsent";
import { tripRegionOf } from "@/lib/dami/snapshot";
import { hasPendingGenerate, takePendingGenerate } from "@/lib/pendingGenerate";
import { useDamiStore } from "@/stores/damiStore";
import { tripKeyOf, useDayStartStore } from "@/stores/dayStartStore";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { useNoticeStore } from "@/stores/noticeStore";
import { passDoubleTap } from "@/test/promptDialog";
import type { BasketItem } from "@/types/basket";
import type {
  DamiChange,
  DamiContent,
  DamiMessage,
  DamiReply,
  DamiSnapshot,
  DamiTrip,
} from "@/types/dami";
import { REGIONS } from "@/types/region";

import { ChatClient } from "./ChatClient";
import styles from "./chat.module.css";

const content = (id: string, over: Partial<DamiContent> = {}): DamiContent => ({
  id,
  name: `장소 ${id}`,
  region: "HADONG",
  category: "NATURE",
  imageUrl: null,
  address: "경남 하동군",
  latitude: 35.1,
  longitude: 127.7,
  ...over,
});
const VIEW = { south: 35, west: 127, north: 36, east: 128 };
const item = (id: string): BasketItem => ({
  content: content(id),
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
});
const READY_TRIP: DamiTrip = {
  region: "HADONG",
  tripDate: { startDate: "2027-01-09", nights: 0 },
  companion: "WITH_KIDS",
  companionNote: null,
  styles: [],
  travelModes: ["CAR"],
  departTime: null,
};
const EMPTY_TRIP: DamiTrip = {
  region: null,
  tripDate: null,
  companion: null,
  companionNote: null,
  styles: [],
  travelModes: [],
  departTime: null,
};
const READY: DamiSnapshot = {
  trip: READY_TRIP,
  basket: [item("p1"), item("p2")],
};
const reply = (over: Partial<DamiReply> = {}): DamiReply => ({
  text: "두 곳을 골랐어요.",
  mood: "happy",
  places: [
    { content: content("p1"), reason: "걷기 좋아요" },
    { content: content("p2"), reason: "" },
  ],
  actions: [],
  suggestions: ["비 오면 어디가 좋아?"],
  missing: [],
  readyToPlan: true,
  conditions: null,
  companionNote: null,
  surface: null,
  ...over,
});
const user = (id: string, text = "하동 가요"): DamiMessage => ({
  id,
  role: "user",
  text,
});
const dami = (
  id: string,
  over: Partial<DamiReply> = {},
  changes: DamiChange[] = [],
): DamiMessage => ({
  id,
  role: "dami",
  reply: reply(over),
  changes,
  frozen: null,
});

function makeChat(over: Record<string, unknown> = {}) {
  const snapshot = (over.snapshot ?? {
    trip: EMPTY_TRIP,
    basket: [],
  }) as DamiSnapshot;
  return {
    ready: true,
    isRestoring: false,
    talkId: "t1",
    talks: [],
    messages: [] as DamiMessage[],
    snapshot,
    tripRegion: tripRegionOf(snapshot),
    isReopened: false,
    frozenSnapshot: null,
    pending: false,
    awaitingReply: false,
    regionConfirm: null,
    isMoving: false,
    answerRegionConfirm: vi.fn(),
    send: vi.fn(),
    retry: vi.fn(),
    undo: vi.fn(),
    applyAction: vi.fn(async () => true),
    applyCondition: vi.fn(async () => {}),
    changeConditions: vi.fn(async () => true),
    toggleBasket: vi.fn(async () => "장소 p1을 바구니에 담았어요"),
    addAll: vi.fn(async () => "2곳을 바구니에 담았어요"),
    prepareRegion: vi.fn(async () => true),
    say: vi.fn(),
    newTalk: vi.fn(() => true),
    ...over,
  };
}

function setup(over: Record<string, unknown> = {}, status = "unauthenticated") {
  const chat = makeChat(over);
  mockUseAuth.mockReturnValue({ status });
  mockUseDamiChat.mockReturnValue(chat);
  const view = render(<ChatClient />);
  return {
    ...chat,
    unmount: view.unmount,
    update: (next: Record<string, unknown>) => {
      mockUseDamiChat.mockReturnValue({ ...chat, ...next });
      view.rerender(<ChatClient />);
    },
  };
}
const scene = () => useMapStageStore.getState().scene;
const notice = () => useNoticeStore.getState().notice?.text;
const input = () => screen.getByRole("textbox", { name: "담이에게 물어보기" });
const log = () => screen.getByRole("log", { name: "담이와 나눈 대화" });
const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

describe("ChatClient", () => {
  beforeEach(() => {
    mockPush.mockClear();
    sessionStorage.clear();
    grantAiConsent();
    useItineraryDraftStore.getState().reset();
    useDayStartStore.getState().reset();
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
    useNoticeStore.setState({ notice: null });
    mockUseRegionPlaces.mockReturnValue({
      places: [],
      isComplete: true,
      isError: false,
      retry: vi.fn(),
    });
  });

  it("처음의 예시 문장은 보내지 않고 입력창에 채운다", async () => {
    const chat = setup();
    await click("하동 당일치기, 아이와 함께");
    expect(chat.send).not.toHaveBeenCalled();
    expect(input()).toHaveValue("하동 당일치기, 아이와 함께");
    expect(input()).toHaveFocus();
    await click("보내기");
    expect(chat.send).toHaveBeenCalledWith("하동 당일치기, 아이와 함께");
    expect(
      screen.queryByRole("button", { name: "새 대화" }),
    ).not.toBeInTheDocument();
  });

  it("저장된 대화를 불러오기 전에는 보낼 수 없다", async () => {
    setup({ ready: false });
    await click("하동 당일치기, 아이와 함께");
    expect(screen.getByRole("button", { name: "보내기" })).toBeDisabled();
  });

  it("담이가 고른 곳을 담고 결과를 알려 준다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")] });
    expect(log()).toHaveTextContent("두 곳을 골랐어요.");
    await click(/^장소 p1.*담기$/);
    expect(chat.toggleBasket).toHaveBeenCalledWith(content("p1"));
    expect(notice()).toBe("장소 p1을 바구니에 담았어요");
    await click("모두 바구니에 담기");
    expect(chat.addAll).toHaveBeenCalledWith([content("p1"), content("p2")]);
  });

  it("제안 문장은 가장 최근 답에만 있고 누르면 그대로 보낸다", async () => {
    const chat = setup({
      messages: [
        user("1"),
        dami("2", { suggestions: ["지난 제안"] }),
        user("3"),
        dami("4"),
      ],
    });
    expect(
      screen.queryByRole("button", { name: "지난 제안" }),
    ).not.toBeInTheDocument();
    await click("비 오면 어디가 좋아?");
    expect(chat.send).toHaveBeenCalledWith("비 오면 어디가 좋아?");
  });

  it("담이의 답마다 신고 깃발이 있고, 앱이 만든 말에는 없다", async () => {
    setup({
      messages: [
        user("1", "비 오면?"),
        dami("2"),
        {
          id: "3",
          role: "local",
          text: "못 보냈어요",
          mood: "sad",
          actions: [{ kind: "retry", text: "비 오면?" }],
        },
        user("4"),
        { ...dami("5"), reported: true } as DamiMessage,
      ],
    });
    expect(
      within(log()).getAllByRole("button", { name: /신고하기$/ }),
    ).toHaveLength(1);
    await click("신고한 답");
    expect(notice()).toBe("이미 신고한 답이에요.");
  });

  it("답과 바로 앞 질문을 신고하고, 그 대화에 표시를 남긴다", async () => {
    const markReported = vi.fn();
    setup({ messages: [user("1", "비 오면?"), dami("2")], markReported });
    await click("이 답 신고하기");
    await passDoubleTap();
    await userEvent.click(screen.getByRole("radio", { name: "사실과 달라요" }));
    await click("신고하기");
    expect(mockReport).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        target: "DAMI_REPLY",
        content: "두 곳을 골랐어요.\n장소 p1: 걷기 좋아요",
        question: "비 오면?",
      }),
    );
    await waitFor(() =>
      expect(markReported).toHaveBeenCalledExactlyOnceWith("t1", "2"),
    );
  });

  it("답을 기다리는 동안 살펴보는 중임을 알린다", () => {
    setup({ messages: [user("1")], pending: true, awaitingReply: true });
    expect(log()).toHaveTextContent("갈 만한 곳을 살펴보고 있어요");
    expect(log()).toHaveAttribute("aria-busy", "true");
  });

  it("조건이 모자라면 담이가 무엇이 필요한지 말한다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")] });
    await click("이대로 일정 만들기");
    expect(chat.say).toHaveBeenCalledWith(
      expect.objectContaining({ mood: "thinking", actions: [] }),
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("로그인했으면 정한 조건으로 바로 일정을 만든다", async () => {
    const chat = setup(
      { messages: [user("1"), dami("2")], snapshot: READY },
      "authenticated",
    );
    await click("이대로 일정 만들기");
    expect(chat.prepareRegion).toHaveBeenCalledWith("HADONG");
    expect(mockPush).toHaveBeenCalledExactlyOnceWith(
      "/itinerary?regions=HADONG&startDate=2027-01-09&nights=0&companions=WITH_KIDS&resume=1",
    );
    expect(takePendingGenerate()).toEqual({
      mode: "STRICT",
      travelModes: ["CAR"],
    });
  });

  // 일정 화면은 남은 일정보다 새로 만들어 달라는 것을 먼저 본다.
  it("옮기기 직전에 앞서 만든 일정을 비운다", async () => {
    useItineraryDraftStore.setState({
      phase: { status: "error", error: { message: "앞 일정" } },
    });
    setup(
      { messages: [user("1"), dami("2")], snapshot: READY },
      "authenticated",
    );
    await click("이대로 일정 만들기");
    expect(useItineraryDraftStore.getState().phase.status).toBe("idle");
  });

  describe("저장하지 않은 일정이 있으면", () => {
    const DRAFT = {
      title: "",
      region: "HADONG" as const,
      travelDate: "2027-01-09",
      duration: 0,
      days: [],
      adjustments: [],
      variants: [],
      suggestions: [],
    };
    const phase = () => useItineraryDraftStore.getState().phase.status;
    const open = () =>
      setup(
        { messages: [user("1"), dami("2")], snapshot: READY },
        "authenticated",
      );

    beforeEach(() => {
      useItineraryDraftStore.setState({
        phase: { status: "preview", data: DRAFT },
      });
    });

    it("새로 만들어도 되는지 묻고, 취소하면 그대로 둔다", async () => {
      const chat = open();
      await click("이대로 일정 만들기");

      expect(
        screen.getByRole("alertdialog", { name: "일정을 새로 만들까요?" }),
      ).toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
      await click("취소");

      expect(phase()).toBe("preview");
      expect(hasPendingGenerate()).toBe(false);
      expect(chat.prepareRegion).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "이대로 일정 만들기" }),
        ).toHaveFocus(),
      );
    });

    it("그러겠다고 하면 비우고 만들러 간다", async () => {
      open();
      await click("이대로 일정 만들기");
      await click("새로 만들기");

      await waitFor(() => expect(mockPush).toHaveBeenCalledOnce());
      expect(phase()).toBe("idle");
      expect(hasPendingGenerate()).toBe(true);
    });

    it("저장하는 중이면 비우지 않고 기다려 달라고 한다", async () => {
      useItineraryDraftStore.setState({
        phase: { status: "saving", data: DRAFT },
      });
      open();
      await click("이대로 일정 만들기");

      expect(mockPush).not.toHaveBeenCalled();
      expect(hasPendingGenerate()).toBe(false);
      expect(phase()).toBe("saving");
      expect(useNoticeStore.getState().notice?.text).toBe(
        "일정을 저장하는 중이에요. 저장이 끝나면 만들 수 있어요.",
      );
    });

    it("저장을 마쳤으면 묻지 않는다", async () => {
      const saved = { ...DRAFT, itineraryId: "i1", lastModifiedAt: "" };
      useItineraryDraftStore.setState({
        phase: { status: "saved", data: saved },
      });
      open();
      await click("이대로 일정 만들기");

      expect(mockPush).toHaveBeenCalledOnce();
    });
  });

  it("둘째 날부터의 출발 시각은 지금 여행의 것일 때만 넘긴다", async () => {
    const trip = {
      ...READY_TRIP,
      tripDate: { startDate: "2027-01-09", nights: 1 },
    };
    setup(
      { messages: [user("1"), dami("2")], snapshot: { ...READY, trip } },
      "authenticated",
    );
    useDamiStore.setState({ basketTrip: trip });
    useDayStartStore.getState().set(tripKeyOf(trip), ["11:00"]);
    await click("이대로 일정 만들기");
    expect(takePendingGenerate()).toMatchObject({
      dayStartTimes: [null, "11:00"],
    });

    useDayStartStore.getState().set(tripKeyOf(READY_TRIP), ["11:00"]);
    await click("이대로 일정 만들기");
    expect(takePendingGenerate()).not.toHaveProperty("dayStartTimes");
  });

  it("담이와 지역을 말하지 않았어도 바구니에서 정한 출발 시각을 넘긴다", async () => {
    const basketTrip = {
      ...READY_TRIP,
      tripDate: { startDate: "2027-01-09", nights: 1 },
    };
    setup(
      {
        messages: [user("1"), dami("2")],
        snapshot: { ...READY, trip: { ...basketTrip, region: null } },
      },
      "authenticated",
    );
    useDamiStore.setState({ basketTrip });
    useDayStartStore.getState().set(tripKeyOf(basketTrip), ["11:00"]);
    await click("이대로 일정 만들기");

    expect(takePendingGenerate()).toMatchObject({
      dayStartTimes: [null, "11:00"],
    });
  });

  it("다른 지역에서 담은 곳을 빼지 않겠다고 하면 만들지 않는다", async () => {
    const chat = setup(
      {
        messages: [user("1"), dami("2")],
        snapshot: READY,
        prepareRegion: vi.fn(async () => false),
      },
      "authenticated",
    );
    await click("이대로 일정 만들기");
    expect(mockPush).not.toHaveBeenCalled();
    expect(chat.say).not.toHaveBeenCalled();
  });

  it("비회원이면 로그인이 필요하다고 말하고 이어 갈 곳을 알려 준다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")], snapshot: READY });
    useItineraryDraftStore.setState({
      phase: { status: "error", error: { message: "앞 일정" } },
    });
    await click("이대로 일정 만들기");
    // 말만 했을 뿐이다. 남기면 일정 화면을 열기만 해도 만들고, 비우면 앞 일정을 잃는다.
    expect(hasPendingGenerate()).toBe(false);
    expect(useItineraryDraftStore.getState().phase.status).toBe("error");
    expect(mockPush).not.toHaveBeenCalled();
    expect(chat.say).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("로그인이 필요해요"),
        actions: [
          {
            kind: "login",
            next: expect.stringMatching(/^\/itinerary\?.*resume=1$/),
          },
        ],
      }),
    );
  });

  const loginBubble: DamiMessage = {
    id: "9",
    role: "local",
    text: "일정을 만들려면 로그인이 필요해요.",
    mood: "happy",
    actions: [{ kind: "login", next: "/itinerary?startDate=2020-01-01" }],
  };

  it("로그인 버튼은 안내한 뒤 바꾼 조건까지 담아 간다", async () => {
    setup({
      messages: [user("1"), loginBubble],
      snapshot: { ...READY, trip: { ...READY_TRIP, departTime: "10:00" } },
    });
    await click("로그인하고 계속하기");
    const url = new URL(mockPush.mock.calls[0][0], "https://example.com");
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("next")).toContain("startDate=2027-01-09");
    expect(url.searchParams.get("next")).toContain("resume=1");
    expect(takePendingGenerate()).toMatchObject({ dayStartTimes: ["10:00"] });
    expect(useItineraryDraftStore.getState().phase.status).toBe("idle");
  });

  it("안내를 본 뒤 장소를 빼서 모자라면 로그인으로 보내지 않는다", async () => {
    const chat = setup({
      messages: [user("1"), loginBubble],
      snapshot: { ...READY, basket: [item("p1")] },
    });
    await click("로그인하고 계속하기");
    expect(mockPush).not.toHaveBeenCalled();
    expect(chat.say).toHaveBeenCalledWith(
      expect.objectContaining({ mood: "thinking" }),
    );
  });

  it("하루 횟수를 넘으면 로그인하고 대화로 돌아올 수 있다", () => {
    const limited: DamiMessage = {
      ...loginBubble,
      actions: [{ kind: "login", next: "/chat" }],
    };
    setup({ messages: [user("1"), limited] });
    expect(
      screen.getByRole("link", { name: "로그인하고 계속하기" }),
    ).toHaveAttribute("href", "/login?next=%2Fchat");
  });

  it("저장된 대화를 확인하는 동안 첫 화면을 보여 주지 않는다", () => {
    setup({ ready: false, isRestoring: true });
    expect(log()).not.toHaveTextContent("누구와 가세요?");
    expect(
      screen.queryByRole("button", { name: "새 대화" }),
    ).not.toBeInTheDocument();
  });

  it("로그인하고 돌아왔으면 로그인 대신 일정 만들기를 보여 준다", async () => {
    setup(
      { messages: [user("1"), loginBubble], snapshot: READY },
      "authenticated",
    );
    expect(
      screen.queryByRole("button", { name: "로그인하고 계속하기" }),
    ).not.toBeInTheDocument();
    await click("이 일정으로 만들기");
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("실패하면 다시 보내거나 직접 둘러볼 수 있다", async () => {
    const chat = setup({
      messages: [
        user("1"),
        {
          id: "2",
          role: "local",
          text: "답이 늦어지고 있어요.",
          mood: "sad",
          actions: [{ kind: "retry", text: "하동 가요" }, { kind: "explore" }],
        },
      ],
    });
    await click("다시 보내기");
    expect(chat.retry).toHaveBeenCalledWith("2");
    expect(
      within(log()).getByRole("link", { name: "직접 둘러보기" }),
    ).toHaveAttribute("href", "/explore");
  });

  const change: DamiChange = {
    rows: [{ label: "동행", before: "정하지 않음", after: "아이와 함께" }],
    before: { trip: EMPTY_TRIP, basket: [] },
    after: READY,
    undo: "available",
  };

  it("바뀐 조건을 보여 주고 되돌릴 수 있다", async () => {
    const chat = setup({ messages: [user("1"), dami("2", {}, [change])] });
    const card = screen.getByRole("region", { name: "바뀐 여행 조건" });
    expect(card).toHaveTextContent("동행");
    expect(card).toHaveTextContent("아이와 함께");
    await click("되돌리기");
    expect(chat.undo).toHaveBeenCalledWith("2");
  });

  it("지난 변경은 되돌릴 수 없고, 되돌린 것은 그렇게 표시한다", () => {
    setup({
      messages: [
        user("1"),
        dami("2", {}, [change]),
        user("3"),
        dami("4", {}, [{ ...change, undo: "undone" }]),
      ],
    });
    expect(
      screen.queryByRole("button", { name: "되돌리기" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("되돌렸어요")).toBeInTheDocument();
  });

  it("날짜와 동행 부품을 누르면 그 답에 적용한다", async () => {
    const chat = setup({
      messages: [
        user("1"),
        dami("2", {
          places: [],
          surface: {
            surfaceId: "s",
            parts: [
              { kind: "CompanionPicker", id: "c", options: ["WITH_PARENTS"] },
              {
                kind: "AskDami",
                id: "a",
                question: "주차는 어때?",
                userMessage: "주차는 어때?",
              },
            ],
            places: {},
            compareFacts: {},
          },
        }),
      ],
    });
    await userEvent.click(
      within(log()).getByText("부모님과 함께", {
        selector: "button, button *",
      }),
    );
    expect(chat.applyAction).toHaveBeenCalledWith(
      "2",
      expect.objectContaining({
        type: "SET_COMPANION",
        companion: "WITH_PARENTS",
      }),
    );
    // 고른 값을 말로도 보내야 담이가 이어 간다.
    expect(chat.send).toHaveBeenCalledWith("부모님과 함께");
    await click(/주차는 어때\?/);
    expect(chat.send).toHaveBeenCalledWith("주차는 어때?");
  });

  const datePicker = {
    places: [],
    surface: {
      surfaceId: "s",
      parts: [{ kind: "DatePicker" as const, id: "d" }],
      places: {},
      compareFacts: {},
    },
  };
  const pickDays = async () => {
    for (const day of ["11", "12"]) {
      await userEvent.click(
        within(log()).getByText(day, { selector: "button, button *" }),
      );
    }
  };

  it("달력에서 고른 날짜를 담이에게 보낸다", async () => {
    const snapshot = {
      trip: { ...READY_TRIP, tripDate: { startDate: "2099-01-05", nights: 0 } },
      basket: [],
    };
    const chat = setup({
      snapshot,
      messages: [user("1"), dami("2", datePicker)],
    });
    await pickDays();
    expect(chat.applyAction).toHaveBeenCalledWith(
      "2",
      expect.objectContaining({ startDate: "2099-01-11", nights: 1 }),
    );
    expect(chat.send).toHaveBeenCalledExactlyOnceWith("1월 11일부터 1박 2일");
  });

  it("고른 날짜를 적용하지 못하면 보내지 않는다", async () => {
    const snapshot = {
      trip: { ...READY_TRIP, tripDate: { startDate: "2099-01-05", nights: 0 } },
      basket: [],
    };
    const chat = setup({
      snapshot,
      messages: [user("1"), dami("2", datePicker)],
      applyAction: vi.fn(async () => false),
    });
    await pickDays();
    expect(chat.applyAction).toHaveBeenCalledOnce();
    expect(chat.send).not.toHaveBeenCalled();
  });

  it("대화를 접었다 펴도 쓰던 문장이 남고, 접은 채 물으면 다시 열린다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")] });
    act(() => useMapStageStore.getState().setBounds(VIEW));
    expect(useMapStageStore.getState().panel).toBe("open");
    const field = input();
    await userEvent.type(field, "쓰던 문장");
    const scroller = log();
    scroller.scrollTop = 40;
    fireEvent.scroll(scroller);

    await click("대화 접기");
    // 숨긴 요소의 스크롤 위치를 버리는 브라우저처럼 군다.
    scroller.scrollTop = 0;
    expect(useMapStageStore.getState().panel).toBe("floating");
    expect(screen.queryByRole("log")).not.toBeInTheDocument();
    const bar = screen.getByRole("button", { name: /이어 보기/ });
    expect(bar).toHaveTextContent("추천한 2곳을 지도에 표시했어요");
    expect(bar).toHaveFocus();
    expect(input()).toBe(field);
    expect(field).toHaveValue("쓰던 문장");

    await userEvent.click(bar);
    expect(log()).toBe(scroller);
    expect(scroller.scrollTop).toBe(40);
    expect(screen.getByRole("button", { name: "대화 접기" })).toHaveFocus();
    expect(field).toHaveValue("쓰던 문장");

    await click("대화 접기");
    await userEvent.type(field, "{Enter}");
    expect(chat.send).toHaveBeenCalledWith("쓰던 문장", { mapView: VIEW });
    expect(log()).toBeInTheDocument();
  });

  it("새로 온 말만 떠오르고, 불러온 대화나 접었다 편 대화는 움직이지 않는다", async () => {
    const messages = [user("1"), dami("2")];
    const chat = setup({ messages });
    const rising = () => log().getElementsByClassName(styles.message).length;
    expect(rising()).toBe(0);
    chat.update({ messages: [...messages, user("3", "또 물어요")] });
    expect(rising()).toBe(1);
    await click("대화 접기");
    await click(/이어 보기/);
    expect(rising()).toBe(0);
  });

  it("접어 둔 채 새 대화를 시작하면 그 대화는 열린 채 시작한다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")] });
    await click("대화 접기");
    chat.update({ talkId: "t2", messages: [] });
    expect(screen.queryByRole("log")).not.toBeInTheDocument();
    chat.update({ talkId: "t2", messages: [user("3")] });
    expect(log()).toBeInTheDocument();
  });

  it("머리글에 정한 조건을 보여 주고 새 대화와 지난 대화로 갈 수 있다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")], snapshot: READY });
    expect(
      screen.getByRole("heading", { name: "하동 당일치기" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "지난 대화" })).toHaveAttribute(
      "href",
      "/chat/history",
    );
    await click("새 대화");
    expect(chat.newTalk).toHaveBeenCalled();
    expect(notice()).toBeUndefined();
  });

  it("답을 기다리는 중에 새 대화를 누르면 까닭을 알린다", async () => {
    setup({
      messages: [user("1")],
      pending: true,
      awaitingReply: true,
      newTalk: vi.fn(() => false),
    });
    await click("새 대화");
    expect(notice()).toBe(
      "답을 기다리는 중이에요. 답이 오면 새로 시작할 수 있어요.",
    );
  });

  it("날짜 없이 일정을 만들려 하면 대화에서 날짜를 묻는다", async () => {
    const chat = setup(
      {
        messages: [user("1"), dami("2")],
        snapshot: { ...READY, trip: { ...READY_TRIP, tripDate: null } },
      },
      "authenticated",
    );
    await click("이대로 일정 만들기");
    expect(chat.say).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "일정을 만들려면 언제, 며칠 갈지 알려 주세요.",
      }),
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("말한 기간은 다시 묻지 않고, 담지 않은 추천이 있으면 담으라고 한다", async () => {
    const trip = { ...READY_TRIP, tripDate: null };
    const messages = [user("1", "하동 1박 2일, 부모님과"), dami("2")];
    const chat = setup({ messages, snapshot: { trip, basket: [] } });
    await click("이대로 일정 만들기");
    expect(chat.say).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: "일정을 만들려면 추천한 곳에서 두 곳 이상 담고, 언제 떠나는지 알려 주세요.",
      }),
    );
    expect(chat.addAll).not.toHaveBeenCalled();

    chat.update({ snapshot: { trip, basket: [item("p1")] } });
    await click("이대로 일정 만들기");
    expect(chat.say).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: "일정을 만들려면 추천한 곳에서 한 곳 더 담고, 언제 떠나는지 알려 주세요.",
      }),
    );
  });
});

describe("ChatClient와 지도", () => {
  beforeEach(() => {
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
    useNoticeStore.setState({ notice: null });
    mockUseRegionPlaces.mockReturnValue({
      places: [content("a"), content("b", { latitude: 38 })],
      isComplete: true,
      isError: false,
      retry: vi.fn(),
    });
  });

  it("묻기 전에는 여행 지역의 장소를 작은 핀으로 놓고 보이는 수를 말한다", () => {
    setup();
    expect(mockUseRegionPlaces).toHaveBeenLastCalledWith(REGIONS[0]);
    expect(useMapStageStore.getState().panel).toBe("floating");
    expect(scene()).toMatchObject({
      owner: "chat",
      fit: { key: `region:${REGIONS[0]}`, points: [{}, {}] },
      pins: [{ number: null }, { number: null }],
    });
    expect(screen.queryByText(/지금 지도에 보이는 곳/)).not.toBeInTheDocument();
    act(() => useMapStageStore.getState().setBounds(VIEW));
    expect(
      screen.getByText("지금 지도에 보이는 곳은 1곳이에요"),
    ).toBeInTheDocument();
  });

  it("지도를 맞출 곳이 없으면 앞 지역의 범위로 수를 말하지 않는다", () => {
    mockUseRegionPlaces.mockReturnValue({
      places: [],
      isComplete: true,
      isError: false,
      retry: vi.fn(),
    });
    setup();
    act(() => useMapStageStore.getState().setBounds(VIEW));
    expect(screen.queryByText(/지금 지도/)).not.toBeInTheDocument();
  });

  it("다 받기 전에는 보이는 수를 말하지 않는다", () => {
    mockUseRegionPlaces.mockReturnValue({
      places: [content("a")],
      isComplete: false,
      isError: false,
      retry: vi.fn(),
    });
    setup();
    act(() => useMapStageStore.getState().setBounds(VIEW));
    expect(screen.queryByText(/지금 지도에 보이는 곳/)).not.toBeInTheDocument();
  });

  it("여행 지역이 없으면 첫 지역의 핀을 놓되 고른 것으로 보이지 않는다", async () => {
    const chat = setup();
    const select = screen.getByRole("combobox", { name: "여행 지역" });
    expect(select).toHaveDisplayValue("지역 고르기");
    await userEvent.selectOptions(select, REGIONS[0]);
    expect(chat.changeConditions).toHaveBeenCalledExactlyOnceWith([
      { kind: "region", region: REGIONS[0] },
    ]);
  });

  it("요약에서 여행 지역을 바꾼다", async () => {
    const chat = setup();
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "여행 지역" }),
      "YEONGJU",
    );
    expect(chat.changeConditions).toHaveBeenCalledExactlyOnceWith([
      { kind: "region", region: "YEONGJU" },
    ]);
  });

  it("좌표 없는 추천이 끼어 있어도 카드와 핀의 번호가 같다", () => {
    const places = [
      { content: content("p1"), reason: "" },
      { content: content("p2", { latitude: 0, longitude: 0 }), reason: "" },
      { content: content("p3"), reason: "강이 보여요" },
    ];
    setup({ messages: [user("1"), dami("2", { places })] });

    const numberOf = (name: string) => {
      const card = screen
        .getByRole("link", { name })
        .closest("[role=listitem]");
      return card?.querySelector("[data-slot=number]")?.textContent;
    };
    expect(["장소 p1", "장소 p2", "장소 p3"].map(numberOf)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(
      scene()
        ?.pins.filter((pin) => pin.number !== null)
        .map((pin) => [pin.content.id, pin.number]),
    ).toEqual([
      ["p1", 1],
      ["p3", 3],
    ]);
    expect(scene()?.fit).toMatchObject({
      key: "t1:p1,p2,p3",
      points: [{}, {}],
    });
  });

  it("보낼 때 보이는 범위를 넘기고, 지도를 쓸 수 없으면 넘기지 않는다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")] });
    await click("비 오면 어디가 좋아?");
    expect(chat.send).toHaveBeenLastCalledWith("비 오면 어디가 좋아?");
    act(() => useMapStageStore.getState().setBounds(VIEW));
    await click("비 오면 어디가 좋아?");
    expect(chat.send).toHaveBeenLastCalledWith("비 오면 어디가 좋아?", {
      mapView: VIEW,
    });
  });

  it("지도를 아직 새 지역에 맞추지 못했으면 앞 지역의 범위를 넘기지 않는다", async () => {
    const placesOf = (places: DamiContent[]) =>
      mockUseRegionPlaces.mockReturnValue({
        places,
        isComplete: places.length > 0,
        isError: places.length === 0,
        retry: vi.fn(),
      });
    placesOf([]);
    const chat = setup({
      snapshot: { trip: { ...EMPTY_TRIP, region: "YEONGJU" }, basket: [] },
    });
    act(() => useMapStageStore.getState().setBounds(VIEW));
    await userEvent.type(input(), "이 근처 맛집{Enter}");
    expect(chat.send).toHaveBeenLastCalledWith("이 근처 맛집");

    placesOf([content("y1", { region: "YEONGJU" })]);
    chat.update({});
    await userEvent.type(input(), "이 근처 맛집{Enter}");
    expect(chat.send).toHaveBeenLastCalledWith("이 근처 맛집", {
      mapView: VIEW,
    });
  });

  it("낮은 화면에서 대화가 지도를 가리면 범위를 넘기지 않는다", async () => {
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query === "(max-width: 767px) and (max-height: 560px)",
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    const chat = setup({ messages: [user("1"), dami("2")] });
    act(() => useMapStageStore.getState().setBounds(VIEW));
    await click("비 오면 어디가 좋아?");
    expect(chat.send).toHaveBeenLastCalledWith("비 오면 어디가 좋아?");
    await click("대화 접기");
    await userEvent.type(input(), "여기 근처{Enter}");
    expect(chat.send).toHaveBeenLastCalledWith("여기 근처", { mapView: VIEW });
    matchMedia.mockRestore();
  });

  it("누구의 대화인지 알기 전에는 장면과 패널을 정하지 않는다", () => {
    const chat = setup({ ready: false, talkId: null });
    expect(scene()).toBeNull();
    expect(useMapStageStore.getState().panel).toBeNull();
    chat.update({ ready: true, talkId: "t1" });
    expect(scene()?.owner).toBe("chat");
    expect(useMapStageStore.getState().panel).toBe("floating");
  });

  it("지역을 바꿀지 묻는 동안에는 그 답의 추천을 번호 핀으로 올리지 않는다", () => {
    const messages = [user("1"), dami("2")];
    const chat = setup({ messages, isMoving: true, pending: true });
    const numbered = () => scene()?.pins.filter((pin) => pin.number !== null);
    expect(numbered()).toEqual([]);
    chat.update({ isMoving: false, pending: false });
    expect(numbered()).toHaveLength(2);
  });

  it("카드에 포커스를 두면 핀을 강조하고, 핀을 고르면 짝이 되는 카드로 옮긴다", () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    setup({ messages: [user("1"), dami("2")] });
    const link = screen.getByRole("link", { name: "장소 p2" });
    act(() => link.focus());
    expect(useMapStageStore.getState().hotId).toBe("p2");
    act(() => link.blur());
    expect(useMapStageStore.getState().hotId).toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();

    act(() => useMapStageStore.getState().select("p2"));
    const card = link.closest("[role=listitem]");
    expect(card).toHaveAttribute("aria-current", "true");
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
      block: "nearest",
    });
    expect(scrollIntoView.mock.contexts[0]).toBe(card);
  });

  it("떠나면 자기 장면을 지우고, 다음 화면의 장면은 남긴다", () => {
    const first = setup();
    first.unmount();
    expect(scene()).toBeNull();

    const second = setup();
    const next = { owner: "history" as const, pins: [], fit: null };
    act(() => useMapStageStore.getState().setScene(next));
    second.unmount();
    expect(scene()).toBe(next);
  });

  it("회원에게만 대시보드와 지도를 오가는 전환을 보여 준다", () => {
    const guest = setup();
    expect(
      screen.queryByRole("navigation", { name: "홈 보기" }),
    ).not.toBeInTheDocument();
    guest.unmount();
    setup({}, "authenticated");
    expect(screen.getByRole("link", { name: "지도" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("비로그인에 저장된 대화가 있으면 첫 화면에서도 지난 대화로 갈 수 있다", () => {
    const talks = [{ id: "old" }];
    const guest = setup({ talks });
    expect(screen.getByRole("link", { name: "지난 대화" })).toBeInTheDocument();
    guest.unmount();
    setup({ talks }, "authenticated");
    expect(
      screen.queryByRole("link", { name: "지난 대화" }),
    ).not.toBeInTheDocument();
  });
});

describe("ChatClient의 조건 칩", () => {
  const CONDITIONS = { conditions: ["MAP_AREA", "COMPANION"] } as const;
  const asked = (): DamiMessage[] => [
    user("1"),
    dami("2", { conditions: [...CONDITIONS.conditions] }),
  ];

  beforeEach(() => {
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
    useMapStageStore.getState().setBounds(VIEW);
  });

  it("부모님을 고르면 조건을 바꾸고 다시 골라 달라고 한다", async () => {
    const chat = setup({ messages: asked(), snapshot: READY });
    expect(
      screen.getByRole("button", { name: "지도에 보이는 곳 조건 고치기" }),
    ).toBeInTheDocument();
    await click("아이와 함께 조건 고치기");
    await click("부모님과 함께");
    expect(chat.applyCondition).toHaveBeenCalledExactlyOnceWith(
      {
        steps: [{ kind: "companion", companion: "WITH_PARENTS" }],
        prompt: "부모님과 함께 갈 만한 곳으로 다시 골라 줘",
        withMapView: true,
      },
      VIEW,
    );
    expect(input()).toHaveFocus();
  });

  it("손으로 누르는 화면에서는 키보드가 올라오지 않게 패널로 포커스를 옮긴다", async () => {
    const original = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...original(query),
      matches: query === "(pointer: coarse)",
    }));
    setup({ messages: asked(), snapshot: READY });
    await click("아이와 함께 조건 고치기");
    await click("부모님과 함께");
    expect(screen.getByRole("region", { name: "담이와 대화" })).toHaveFocus();
  });

  it("지난 답과 다시 연 대화에는 없고, 기다리는 중에는 누를 수 없다", () => {
    const chat = setup({
      messages: [...asked(), user("3"), dami("4")],
      snapshot: READY,
    });
    const chips = () =>
      screen.queryAllByRole("button", { name: /조건 고치기$/ });
    expect(chips()).toHaveLength(0);
    chat.update({ messages: asked(), isReopened: true, frozenSnapshot: READY });
    expect(chips()).toHaveLength(0);
    chat.update({ messages: asked(), pending: true });
    expect(chips()).toHaveLength(2);
    for (const button of chips()) expect(button).toBeDisabled();
  });
});

describe("다시 연 대화", () => {
  const place = {
    content: content("y1", { region: "YEONGJU" }),
    reason: "",
  };
  const messages: DamiMessage[] = [
    user("1", "영주 가요"),
    dami("2", {
      places: [place],
      surface: {
        surfaceId: "s",
        parts: [
          { kind: "DatePicker", id: "d" },
          { kind: "PlaceCard", id: "p", placeIds: ["y1"] },
          { kind: "PlanPreview", id: "v" },
          { kind: "PrimaryButton", id: "b" },
        ],
        places: { y1: place },
        compareFacts: {},
      },
    }),
  ];
  const frozenSnapshot: DamiSnapshot = {
    trip: {
      ...EMPTY_TRIP,
      region: "YEONGJU",
      tripDate: { startDate: "2027-03-06", nights: 0 },
    },
    basket: [],
  };
  const reopened = {
    messages,
    snapshot: READY,
    isReopened: true,
    frozenSnapshot,
  };

  beforeEach(() => {
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
    mockUseRegionPlaces.mockClear();
  });

  it("그때의 날짜를 보여 주되 누를 수 없고, 담기는 된다", async () => {
    const chat = setup(reopened);
    expect(screen.getByRole("button", { name: /3월 6일 / })).toBeDisabled();
    expect(screen.getByText("3월 6일(토) · 당일치기")).toBeInTheDocument();
    await click("장소 y1 담기");
    expect(chat.toggleBasket).toHaveBeenCalledWith(place.content);
  });

  it("머리글은 그때의 지역과 기간을 보이고, 이어서 물으면 지금 여행으로 돌아온다", () => {
    const chat = setup(reopened);
    expect(
      screen.getByRole("heading", { name: "영주 당일치기" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("아이와 함께")).not.toBeInTheDocument();
    chat.update({ isReopened: false, frozenSnapshot: null });
    expect(
      screen.getByRole("heading", { name: "하동 당일치기" }),
    ).toBeInTheDocument();
  });

  it("일정 만들기는 그리지 않는다", () => {
    const next = { kind: "login" as const, next: "/itinerary?resume=1" };
    setup({
      ...reopened,
      messages: [
        ...messages,
        {
          id: "3",
          role: "local",
          text: "로그인",
          mood: "happy",
          actions: [next],
        },
      ],
    });
    expect(
      screen.queryByRole("button", { name: /일정|로그인하고/ }),
    ).not.toBeInTheDocument();
  });

  it("지금 여행과 지역이 다르면 알리고 그 지역으로 바꿀 수 있다", async () => {
    const chat = setup(reopened);
    expect(screen.getByRole("note")).toHaveTextContent(
      "이어서 물으면 하동 여행으로 답해요.",
    );
    expect(mockUseRegionPlaces).toHaveBeenLastCalledWith("YEONGJU");
    await click("영주로 바꾸기");
    expect(chat.changeConditions).toHaveBeenCalledExactlyOnceWith([
      { kind: "region", region: "YEONGJU" },
    ]);
    chat.update({ tripRegion: "YEONGJU" });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("지금 여행 지역이 없으면 지역 안내를 그리지 않는다", () => {
    setup({ ...reopened, snapshot: { trip: EMPTY_TRIP, basket: [] } });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});
