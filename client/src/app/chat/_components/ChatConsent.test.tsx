import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 화면부터 서비스까지 실물을 쓰고 서버만 흉내 내, 어디서 말해도 동의 전에는 나가지 않는지 본다.
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/chat",
}));
const auth = vi.hoisted(() => ({
  status: "authenticated",
  user: { uid: "uid-1" },
  runAuthed: <T,>(fn: (token?: string) => T) => fn("token-1"),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("@/hooks/useRegionPlaces", () => ({
  useRegionPlaces: () => ({
    places: [],
    isComplete: true,
    isError: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@/hooks/useContentCoordinates", () => ({
  useContentCoordinates: () => ({ coords: new Map() }),
}));
const post = vi.hoisted(() => vi.fn());
vi.mock("@/services/apiClient", () => ({ apiClient: { post } }));

import { AiConsentHost } from "@/components/layout/AiConsentHost";
import { revokeAiConsent } from "@/lib/aiConsent";
import { saveTrips } from "@/lib/dami/tripStorage";
import { hasPendingGenerate } from "@/lib/pendingGenerate";
import { useAiConsentStore } from "@/stores/aiConsentStore";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { passDoubleTap } from "@/test/promptDialog";
import type { BasketItem } from "@/types/basket";
import type { DamiMessage, DamiReply, DamiTrip } from "@/types/dami";

import { ChatClient } from "./ChatClient";

const TRIP: DamiTrip = {
  region: "HADONG",
  tripDate: { startDate: "2099-01-05", nights: 0 },
  companion: "WITH_PARENTS",
  companionNote: null,
  styles: [],
  travelModes: ["CAR"],
  departTime: null,
};
const place = (id: string) => ({
  id,
  name: `장소 ${id}`,
  region: "HADONG" as const,
  category: "NATURE" as const,
  imageUrl: null,
  address: "",
  latitude: 35.1,
  longitude: 127.7,
});
const item = (id: string): BasketItem => ({
  content: place(id),
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
});
const reply = (over: Partial<DamiReply>): DamiReply => ({
  text: "답",
  mood: "happy",
  places: [],
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: true,
  conditions: null,
  companionNote: null,
  surface: null,
  ...over,
});
const talk = (over: Partial<DamiReply>): DamiMessage[] => [
  { id: "m1", role: "user", text: "하동 가요" },
  { id: "m2", role: "dami", reply: reply(over), changes: [], frozen: null },
];
const surface = (part: NonNullable<DamiReply["surface"]>["parts"][number]) => ({
  surface: { surfaceId: "s", parts: [part], places: {}, compareFacts: {} },
});

const input = () => screen.getByRole("textbox", { name: "담이에게 물어보기" });
const log = () => screen.getByRole("log", { name: "담이와 나눈 대화" });
const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }));
const said = () => useDamiStore.getState().messages;
const sent = () =>
  post.mock.calls.filter(([url]) => url === "/api/v1/dami/messages");

function open(messages: DamiMessage[]) {
  if (messages.length > 0) {
    saveTrips({ trip: TRIP, basketTrip: TRIP }, "uid-1");
    useDamiStore.setState({
      messages,
      talkId: "t1",
      trip: TRIP,
      basketTrip: TRIP,
    });
  }
  render(
    <>
      <ChatClient />
      <AiConsentHost />
    </>,
  );
}

async function pickDay() {
  for (const day of ["11", "12"]) {
    await userEvent.click(
      within(log()).getByText(day, { selector: "button, button *" }),
    );
  }
}

const PATHS: [string, DamiMessage[], () => Promise<unknown>][] = [
  [
    "입력창",
    [],
    async () => {
      await userEvent.clear(input());
      await userEvent.type(input(), "하동 가요{Enter}");
    },
  ],
  [
    "제안 칩",
    talk({ suggestions: ["비 오면 어디가 좋아?"] }),
    () => click("비 오면 어디가 좋아?"),
  ],
  ["달력", talk(surface({ kind: "DatePicker", id: "d" })), pickDay],
  [
    "동행 고르기",
    talk(
      surface({
        kind: "CompanionPicker",
        id: "c",
        options: ["WITH_KIDS", "WHOLE_FAMILY"],
      }),
    ),
    () => userEvent.click(within(log()).getByText("아이와 함께")),
  ],
  [
    "되묻는 버튼",
    talk(
      surface({
        kind: "AskDami",
        id: "a",
        question: "더 볼까요?",
        userMessage: "더 보여 줘",
      }),
    ),
    () => click(/더 볼까/),
  ],
  [
    "조건 칩",
    talk({ conditions: ["COMPANION"] }),
    async () => {
      if (!screen.queryByRole("button", { name: /아이/ })) {
        await click(/조건 고치기$/);
      }
      await click(/아이/);
    },
  ],
  [
    "다시 보내기",
    [
      { id: "m1", role: "user", text: "하동 가요" },
      {
        id: "m2",
        role: "local",
        mood: "sad",
        text: "못 보냈어요",
        actions: [{ kind: "retry", text: "하동 가요" }],
      },
    ],
    () => click("다시 보내기"),
  ],
];

describe("동의 전 대화", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, "", "/chat");
    revokeAiConsent();
    useAiConsentStore.setState({ request: null });
    useDamiStore.setState(useDamiStore.getInitialState(), true);
    useBasketStore.setState({ items: [], hydrated: true });
    useItineraryDraftStore.getState().reset();
    useDamiStore.getState().claim("uid-1");
    mockPush.mockReset();
    post.mockReset().mockResolvedValue({ data: { text: "새 답" } });
  });

  it.each(PATHS)(
    "%s: 거절하면 그대로고, 동의하면 한 번만 보낸다",
    async (_, messages, speak) => {
      open(messages);
      const before = said();

      await speak();
      await screen.findByRole("dialog", { name: "담이와 대화하기 전에" });
      await passDoubleTap();
      await click("나중에");
      expect(said()).toBe(before);
      if (messages.length > 0) expect(useDamiStore.getState().trip).toBe(TRIP);
      expect(post).not.toHaveBeenCalled();

      await speak();
      await passDoubleTap();
      await userEvent.dblClick(
        await screen.findByRole("button", { name: "동의하고 시작" }),
      );
      await waitFor(() => expect(sent()).toHaveLength(1));
      await waitFor(() => expect(log()).toHaveTextContent("새 답"));
      expect(sent()).toHaveLength(1);
    },
  );

  it("거절하면 적던 글이 입력창에 남고, 보낸 뒤에 비운다", async () => {
    open([]);
    await userEvent.type(input(), "하동 가요{Enter}");
    await passDoubleTap();
    await userEvent.keyboard("{Escape}");
    expect(input()).toHaveValue("하동 가요");
    expect(input()).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await passDoubleTap();
    await click("동의하고 시작");
    expect(input()).toHaveValue("");
  });

  it("다른 탭에서 동의를 거두면 다음에 보낼 때 다시 묻는다", async () => {
    open([]);
    await userEvent.type(input(), "하나{Enter}");
    await passDoubleTap();
    await click("동의하고 시작");
    await waitFor(() => expect(log()).toHaveTextContent("새 답"));
    localStorage.removeItem("ai.consent");
    await userEvent.type(input(), "둘{Enter}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(sent()).toHaveLength(1);
  });

  it("동의 없이 넘어온 첫 문장은 먼저 묻고, 거절하면 입력창에 돌려준다", async () => {
    useDamiStore.getState().queueDraft("영주 가요");
    open([]);
    await screen.findByRole("dialog");
    await passDoubleTap();
    await click("나중에");
    expect(input()).toHaveValue("영주 가요");
    expect(said()).toHaveLength(0);
    expect(post).not.toHaveBeenCalled();
    expect(useDamiStore.getState().draft).toBeNull();
  });

  it("일정 만들기를 거절하면 대화에 그대로 있고, 동의하면 한 번만 옮겨 간다", async () => {
    useBasketStore.getState().save([item("p1"), item("p2")]);
    open(talk({ places: [{ content: place("p1"), reason: "" }] }));

    await click("이대로 일정 만들기");
    await screen.findByRole("dialog", { name: "AI로 일정을 만들기 전에" });
    await passDoubleTap();
    await click("나중에");
    expect(mockPush).not.toHaveBeenCalled();
    expect(hasPendingGenerate()).toBe(false);

    await click("이대로 일정 만들기");
    await passDoubleTap();
    await click("동의하고 시작");
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    expect(mockPush.mock.lastCall?.[0]).toMatch(/^\/itinerary\?/);
  });

  it("로그인하고 계속하기도 로그인하러 가기 전에 묻는다", async () => {
    auth.status = "unauthenticated";
    useBasketStore.getState().save([item("p1"), item("p2")]);
    open(talk({ places: [{ content: place("p1"), reason: "" }] }));
    // 로그인 안내까지는 AI를 쓰지 않는다.
    await click("이대로 일정 만들기");
    await click("로그인하고 계속하기");
    await screen.findByRole("dialog", { name: "AI로 일정을 만들기 전에" });
    expect(mockPush).not.toHaveBeenCalled();
    await passDoubleTap();
    await click("동의하고 시작");
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    expect(mockPush.mock.lastCall?.[0]).toMatch(/^\/login\?/);
    act(() => {
      auth.status = "authenticated";
    });
  });
});
