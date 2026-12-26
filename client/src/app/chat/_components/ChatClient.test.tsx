import { render, screen, within } from "@testing-library/react";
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

// 지도는 ChatMap 테스트에서 따로 본다.
vi.mock("./ChatMap", () => ({
  ChatMap: ({ onSelect }: { onSelect: (id: string) => void }) => (
    <button type="button" onClick={() => onSelect("p1")}>
      지도 핀
    </button>
  ),
}));

import { PENDING_GENERATE_OPTIONS_KEY } from "@/lib/pendingGenerate";
import type { BasketItem } from "@/types/basket";
import type {
  DamiChange,
  DamiContent,
  DamiMessage,
  DamiReply,
  DamiSnapshot,
  DamiTrip,
} from "@/types/dami";

import { ChatClient } from "./ChatClient";

const content = (id: string): DamiContent => ({
  id,
  name: `장소 ${id}`,
  region: "HADONG",
  category: "NATURE",
  imageUrl: null,
  address: "경남 하동군",
  latitude: 35.1,
  longitude: 127.7,
});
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
  surface: null,
  conditions: null,
  companionNote: null,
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

function setup(over: Record<string, unknown> = {}, status = "unauthenticated") {
  const chat = {
    ready: true,
    isRestoring: false,
    messages: [] as DamiMessage[],
    snapshot: { trip: EMPTY_TRIP, basket: [] } as DamiSnapshot,
    pending: false,
    awaitingReply: false,
    regionConfirm: null,
    answerRegionConfirm: vi.fn(),
    send: vi.fn(),
    retry: vi.fn(),
    undo: vi.fn(),
    applyAction: vi.fn(),
    toggleBasket: vi.fn(async () => "장소 p1을 바구니에 담았어요"),
    addAll: vi.fn(async () => "2곳을 바구니에 담았어요"),
    prepareRegion: vi.fn(async () => true),
    say: vi.fn(),
    reset: vi.fn(),
    ...over,
  };
  mockUseAuth.mockReturnValue({ status });
  mockUseDamiChat.mockReturnValue(chat);
  render(<ChatClient />);
  return chat;
}
const log = () => screen.getByRole("log", { name: "담이와 나눈 대화" });
const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));

describe("ChatClient", () => {
  beforeEach(() => {
    mockPush.mockClear();
    sessionStorage.clear();
  });

  it("처음에는 보낼 수 있는 예시 문장을 보여 준다", async () => {
    const chat = setup();
    await click("하동 당일치기, 아이와 함께");
    expect(chat.send).toHaveBeenCalledWith("하동 당일치기, 아이와 함께");
    expect(
      screen.queryByRole("button", { name: "새 대화" }),
    ).not.toBeInTheDocument();
  });

  it("저장된 대화를 불러오기 전에는 보낼 수 없다", () => {
    setup({ ready: false });
    expect(
      screen.getByRole("button", { name: "하동 당일치기, 아이와 함께" }),
    ).toBeDisabled();
  });

  it("담이가 고른 곳을 담고 결과를 알려 준다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")] });
    expect(log()).toHaveTextContent("두 곳을 골랐어요.");
    await click(/^장소 p1.*담기$/);
    expect(chat.toggleBasket).toHaveBeenCalledWith(content("p1"));
    expect(screen.getByRole("status")).toHaveTextContent(
      "장소 p1을 바구니에 담았어요",
    );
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
    expect(sessionStorage.getItem(PENDING_GENERATE_OPTIONS_KEY)).toBe(
      '{"travelModes":["CAR"]}',
    );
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
    await click("이대로 일정 만들기");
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
    expect(sessionStorage.getItem(PENDING_GENERATE_OPTIONS_KEY)).toContain(
      '"dayStartTimes":["10:00"]',
    );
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
    await click(/주차는 어때\?/);
    expect(chat.send).toHaveBeenCalledWith("주차는 어때?");
  });

  it("대화를 접어도 쓰던 문장이 남는다", async () => {
    setup();
    const input = screen.getByRole("textbox", { name: "담이에게 물어보기" });
    await userEvent.type(input, "쓰던 문장");
    await click("대화 접기");
    const open = screen.getByRole("button", { name: "대화 펼치기" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(open);
    expect(input).toHaveValue("쓰던 문장");
  });

  it("머리글에 정한 조건을 보여 주고 새 대화를 시작할 수 있다", async () => {
    const chat = setup({ messages: [user("1"), dami("2")], snapshot: READY });
    expect(
      screen.getByRole("heading", { name: "하동 당일치기" }),
    ).toBeInTheDocument();
    await click("새 대화");
    expect(chat.reset).toHaveBeenCalled();
  });

  it("지도 핀을 누르면 그 장소를 연다", async () => {
    setup();
    await click("지도 핀");
    expect(mockPush).toHaveBeenCalledWith("/contents/p1");
  });
});
