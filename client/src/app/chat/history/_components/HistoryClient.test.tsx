import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import {
  listTalks,
  removeTalk,
  saveTalk,
  writeCurrentTalk,
} from "@/lib/dami/talkStorage";
import { summarizeTalk } from "@/lib/dami/talks";
import { clearTrip } from "@/lib/dami/tripStorage";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { dismissNotice, useNoticeStore } from "@/stores/noticeStore";
import type { DamiMessage, DamiPlace, DamiReply } from "@/types/dami";
import type { Region } from "@/types/region";
import type { TalkOwner } from "@/types/talk";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { HistoryClient } from "./HistoryClient";

const NOW = new Date(2026, 11, 26, 18, 0);
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();

const place = (id: string, region: Region = "HADONG", lat = 35): DamiPlace => ({
  content: {
    id,
    name: `장소${id}`,
    region,
    category: "CULTURE",
    imageUrl: null,
    address: "",
    latitude: lat,
    longitude: 128,
  },
  reason: `${id} 이유`,
});

const replyWith = (places: DamiPlace[]): DamiReply => ({
  text: "골라 봤어요",
  mood: "happy",
  places,
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: null,
  companionNote: null,
  surface: null,
});

function save(
  id: string,
  title: string,
  updatedAt: number,
  places: DamiPlace[] = [],
  owner: TalkOwner = null,
  over: Partial<Extract<DamiMessage, { role: "dami" }>> = {},
) {
  const messages: DamiMessage[] = [
    { id: `${id}-u`, role: "user", text: title },
    {
      id: `${id}-d`,
      role: "dami",
      reply: replyWith(places),
      changes: [],
      frozen: null,
      tripRegion: null,
      ...over,
    },
  ];
  const summary = summarizeTalk(messages);
  if (!summary) throw new Error("요약할 수 없다");
  saveTalk(owner, {
    ...summary,
    id,
    createdAt: updatedAt,
    updatedAt,
    messages,
    turns: [],
    snapshot: { trip: EMPTY_TRIP, basket: [] },
  });
}

function saveThree() {
  save("a", "하동 이틀 일정", at(26, 15, 10), [place("a1"), place("a2")]);
  save("b", "영주 사찰", at(25, 20, 42), [place("b1", "YEONGJU", 36.8)]);
  save("c", "안녕", at(20, 9));
}

const waiting = { request: () => new Promise<never>(() => {}), isGuest: true };
const chat = () => useDamiStore.getState();
const stage = () => useMapStageStore.getState();
const notice = () => useNoticeStore.getState().notice;
const row = (title: string) =>
  screen.getByRole("button", {
    name: (name) => name.startsWith(title) && !name.endsWith("지우기"),
  });
const removeButton = (title: string) =>
  screen.getByRole("button", { name: `${title} 대화 지우기` });
const savedIds = () => listTalks(null).map((talk) => talk.id);

function open() {
  chat().startGuest();
  return render(<HistoryClient />);
}

const undoRemoval = () =>
  act(() => {
    notice()?.action?.onAction();
  });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearTrip();
  push.mockClear();
  useDamiStore.setState(useDamiStore.getInitialState(), true);
  useBasketStore.setState({ items: [], hydrated: true });
  useMapStageStore.setState(useMapStageStore.getInitialState(), true);
  dismissNotice();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("목록", () => {
  it("오늘, 어제, 이전으로 묶고 지역·추천 수·시각을 적는다", () => {
    saveThree();
    open();

    const group = (name: string) =>
      within(screen.getByRole("region", { name })).getAllByRole("listitem");
    expect(group("오늘")).toHaveLength(1);
    expect(group("오늘")[0]).toHaveTextContent(
      "하동 이틀 일정하동 · 추천 2곳 · 오후 3:10",
    );
    expect(group("어제")[0]).toHaveTextContent(
      "영주 사찰영주 · 추천 1곳 · 오후 8:42",
    );
    expect(group("이전")[0]).toHaveTextContent("안녕추천 없음 · 12월 20일");
    expect(
      screen.getByText("이 브라우저에만 저장돼요. 최근 30개까지 남아요."),
    ).toBeInTheDocument();
  });

  it("지금 대화를 표시한다", () => {
    saveThree();
    writeCurrentTalk({ owner: null, id: "b", isReopened: false });
    open();

    expect(row("영주 사찰")).toHaveAttribute("aria-current", "true");
    expect(row("하동 이틀 일정")).not.toHaveAttribute("aria-current");
  });

  it("회원에게는 그 회원의 대화만 보인다", () => {
    save("m", "회원의 말", at(26, 10), [], "u1");
    save("x", "다른 회원의 말", at(26, 11), [], "u2");
    chat().claim("u1");
    render(<HistoryClient />);

    expect(row("회원의 말")).toBeInTheDocument();
    expect(screen.queryByText("다른 회원의 말")).not.toBeInTheDocument();
  });

  it("불러오기 전에는 비었다고 하지 않고 자리표시를 그린다", () => {
    saveThree();
    render(<HistoryClient />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "대화를 불러오고 있어요",
    );
    expect(
      screen.queryByText("아직 나눈 대화가 없어요"),
    ).not.toBeInTheDocument();

    act(() => chat().startGuest());
    expect(row("하동 이틀 일정")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("다른 탭에서 나눈 대화도 들어올 때와 보는 동안 목록에 넣는다", () => {
    chat().startGuest();
    save("a", "들어오기 전", at(26, 15));
    render(<HistoryClient />);
    expect(row("들어오기 전")).toBeInTheDocument();

    save("b", "보는 동안", at(26, 16));
    act(() => void window.dispatchEvent(new StorageEvent("storage")));
    expect(row("보는 동안")).toBeInTheDocument();
  });

  it("비었으면 물어보러 가는 링크를 둔다", () => {
    open();

    expect(screen.getByText("아직 나눈 대화가 없어요")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "담이에게 물어보기" }),
    ).toHaveAttribute("href", "/chat");
    expect(
      screen.queryByRole("button", { name: "모두 지우기" }),
    ).not.toBeInTheDocument();
  });
});

describe("지도 미리보기", () => {
  it("처음에는 맨 위 대화를, 포커스를 두거나 마우스를 올리면 그 대화를 놓는다", () => {
    saveThree();
    open();
    expect(stage().scene).toMatchObject({
      owner: "history",
      pins: [
        { number: 1, content: { id: "a1" }, reason: "a1 이유", lat: 35 },
        { number: 2, content: { id: "a2" } },
      ],
      fit: { key: "a:a1,a2", points: [{ lat: 35, lng: 128 }, {}] },
    });

    act(() => row("영주 사찰").focus());
    expect(stage().scene).toMatchObject({
      pins: [{ number: 1, content: { id: "b1" } }],
      fit: { key: "b:b1" },
    });

    fireEvent.mouseEnter(row("하동 이틀 일정"));
    expect(stage().scene?.fit?.key).toBe("a:a1,a2");
  });

  it("추천이 없는 대화는 핀 없이 보던 곳을 지킨다", () => {
    saveThree();
    open();

    act(() => row("안녕").focus());

    expect(stage().scene).toEqual({ owner: "history", pins: [], fit: null });
  });

  it("좌표가 없는 곳은 빼되 번호는 차지한다", () => {
    save("a", "하동", at(26, 15), [
      place("a1"),
      place("a2", "HADONG", 0),
      place("a3"),
    ]);
    open();

    expect(
      stage().scene?.pins.map((p) => [p.number, p.content.id]),
    ).toStrictEqual([
      [1, "a1"],
      [3, "a3"],
    ]);
  });

  it("담은 곳을 표시하고, 담기만 바뀌면 지도를 다시 맞추지 않는다", () => {
    saveThree();
    open();
    expect(stage().scene?.pins[0].isInBasket).toBe(false);
    const key = stage().scene?.fit?.key;

    act(() =>
      useBasketStore.setState({
        items: [
          {
            content: place("a1").content,
            addedAt: 1,
            priority: null,
            desiredStayMinutes: null,
          },
        ],
      }),
    );

    expect(stage().scene?.pins.map((p) => p.isInBasket)).toEqual([true, false]);
    expect(key).toBeDefined();
    expect(stage().scene?.fit?.key).toBe(key);
  });

  it("다른 지역을 여행하는 중에도 지난 추천이 보이고, 그만둔 추천은 보이지 않는다", () => {
    save("a", "영주", at(26, 15), [place("a1", "YEONGJU", 36.8)], null, {
      tripRegion: "YEONGJU",
    });
    save("b", "그만둔 말", at(26, 14), [place("b1")], null, { declined: true });
    localStorage.setItem(
      "pick-trip-trip",
      JSON.stringify({ ...EMPTY_TRIP, region: "HADONG" }),
    );
    open();
    expect(stage().scene?.pins).toHaveLength(1);

    act(() => row("그만둔 말").focus());
    expect(stage().scene?.pins).toEqual([]);
  });

  it("나누던 대화는 대화 화면처럼, 떠나온 지역의 추천을 올리지 않는다", () => {
    save("a", "영주", at(26, 15), [place("a1", "YEONGJU", 36.8)], null, {
      tripRegion: "YEONGJU",
    });
    localStorage.setItem(
      "pick-trip-trip",
      JSON.stringify({ ...EMPTY_TRIP, region: "HADONG" }),
    );
    writeCurrentTalk({ owner: null, id: "a", isReopened: false });
    open();

    expect(stage().scene?.pins).toEqual([]);
  });

  it("보는 동안 답이 오면 그 추천으로 바꾼다", async () => {
    open();
    let answer: (reply: DamiReply) => void = () => {};
    const request = () =>
      new Promise<DamiReply>((resolve) => {
        answer = resolve;
      });
    act(() => void chat().send("기다리는 말", { request, isGuest: true }));
    expect(stage().scene?.pins).toEqual([]);

    await act(async () => answer(replyWith([place("n1")])));

    expect(stage().scene?.pins).toMatchObject([{ content: { id: "n1" } }]);
  });

  it("같은 대화에 새 추천이 오면 지도를 새로 맞춘다", async () => {
    open();
    const ask = (id: string) =>
      act(() =>
        chat().send(id, {
          request: async () => replyWith([place(id)]),
          isGuest: true,
        }),
      );
    await ask("n1");
    const before = stage().scene?.fit?.key;
    await ask("n2");

    expect(before).toBeDefined();
    expect(stage().scene?.fit?.key).not.toBe(before);
  });

  it("떠날 때 자기 장면만 지운다", () => {
    saveThree();
    const { unmount } = open();
    unmount();
    expect(stage().scene).toBeNull();

    const next = render(<HistoryClient />);
    const chatScene = { owner: "chat" as const, pins: [], fit: null };
    act(() => stage().setScene(chatScene));
    next.unmount();
    expect(stage().scene).toBe(chatScene);
  });
});

describe("열기", () => {
  it("지난 대화를 다시 열고 대화 화면으로 간다", async () => {
    saveThree();
    open();

    await userEvent.click(row("영주 사찰"));

    expect(chat()).toMatchObject({ talkId: "b", isReopened: true });
    expect(push).toHaveBeenCalledWith("/chat");
  });

  it("지금 대화는 다시 연 것으로 바꾸지 않는다", async () => {
    saveThree();
    writeCurrentTalk({ owner: null, id: "b", isReopened: false });
    open();

    await userEvent.click(row("영주 사찰"));

    expect(chat()).toMatchObject({ talkId: "b", isReopened: false });
    expect(push).toHaveBeenCalledWith("/chat");
  });

  it("답을 기다리는 동안 다른 대화는 열지 않고 까닭을 알린다. 지금 대화로는 돌아간다", async () => {
    saveThree();
    open();
    act(() => void chat().send("기다리는 말", waiting));
    const { talkId } = chat();

    await userEvent.click(row("영주 사찰"));
    expect(notice()?.text).toBe(
      "답을 기다리는 중이에요. 답이 오면 다른 대화를 열 수 있어요.",
    );
    expect(push).not.toHaveBeenCalled();

    await userEvent.click(row("기다리는 말"));
    expect(push).toHaveBeenCalledWith("/chat");
    expect(chat()).toMatchObject({ talkId, pending: true });
  });

  it("지역을 바꿀지 묻는 동안에도 열 수 없는 줄로 보인다", async () => {
    saveThree();
    open();
    act(() =>
      useBasketStore.getState().save([
        {
          content: place("a1").content,
          addedAt: 1,
          priority: null,
          desiredStayMinutes: null,
        },
      ]),
    );
    act(
      () =>
        void chat().changeConditions([{ kind: "region", region: "YEONGJU" }]),
    );
    expect(chat().regionConfirm).not.toBeNull();

    expect(row("영주 사찰")).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(row("영주 사찰"));
    expect(push).not.toHaveBeenCalled();

    await act(async () => chat().answerRegionConfirm(false));
    expect(row("영주 사찰")).not.toHaveAttribute("aria-disabled");
  });

  it("다른 탭에서 지운 대화는 목록에서 빼고 알린다", async () => {
    saveThree();
    open();
    removeTalk(null, "b");

    await userEvent.click(row("영주 사찰"));

    expect(push).not.toHaveBeenCalled();
    expect(notice()?.text).toBe("이 대화는 이제 남아 있지 않아요.");
    expect(screen.queryByText("영주 사찰")).not.toBeInTheDocument();
    expect(row("안녕")).toHaveFocus();
  });
});

describe("새 대화", () => {
  it("새로 시작하고 대화 화면으로 간다", async () => {
    saveThree();
    writeCurrentTalk({ owner: null, id: "b", isReopened: false });
    open();

    await userEvent.click(screen.getByRole("button", { name: "새 대화" }));

    expect(chat().messages).toEqual([]);
    expect(savedIds()).toEqual(["a", "b", "c"]);
    expect(push).toHaveBeenCalledWith("/chat");
  });

  it("답을 기다리는 동안에는 옮기지 않고 까닭을 알린다", async () => {
    open();
    act(() => void chat().send("기다리는 말", waiting));

    await userEvent.click(screen.getByRole("button", { name: "새 대화" }));

    expect(push).not.toHaveBeenCalled();
    expect(notice()?.text).toBe(
      "답을 기다리는 중이에요. 답이 오면 새로 시작할 수 있어요.",
    );
  });
});

describe("지우기", () => {
  it("지우면 다음 줄로 포커스가 가고, 되돌리면 그 줄로 돌아온다", async () => {
    saveThree();
    open();

    await userEvent.click(removeButton("영주 사찰"));

    expect(savedIds()).toEqual(["a", "c"]);
    expect(screen.queryByText("영주 사찰")).not.toBeInTheDocument();
    expect(row("안녕")).toHaveFocus();
    expect(notice()).toMatchObject({
      text: "대화를 지웠어요",
      action: { label: "되돌리기" },
    });

    undoRemoval();
    expect(savedIds()).toEqual(["a", "b", "c"]);
    expect(row("영주 사찰")).toHaveFocus();
  });

  it("마지막 줄을 지우면 앞 줄로, 하나 남은 줄을 지우면 물어보기로 포커스가 간다", async () => {
    save("a", "첫 줄", at(26, 15));
    save("b", "끝 줄", at(26, 14));
    open();

    await userEvent.click(removeButton("끝 줄"));
    expect(row("첫 줄")).toHaveFocus();

    await userEvent.click(removeButton("첫 줄"));
    expect(
      screen.getByRole("link", { name: "담이에게 물어보기" }),
    ).toHaveFocus();
    expect(stage().scene).toBeNull();
  });

  it("지금 대화를 지우면 화면도 새 대화가 되고, 되돌리면 이어진다", async () => {
    saveThree();
    writeCurrentTalk({ owner: null, id: "b", isReopened: false });
    open();

    await userEvent.click(removeButton("영주 사찰"));
    expect(chat().messages).toEqual([]);

    undoRemoval();
    expect(chat().talkId).toBe("b");
    expect(row("영주 사찰")).toHaveAttribute("aria-current", "true");
  });

  it("다른 탭에서 이미 지운 대화면 되돌리기 없이 알리고 목록에서 뺀다", async () => {
    saveThree();
    open();
    removeTalk(null, "b");

    await userEvent.click(removeButton("영주 사찰"));

    expect(notice()).toMatchObject({
      text: "이 대화는 이제 남아 있지 않아요.",
      action: undefined,
    });
    expect(screen.queryByText("영주 사찰")).not.toBeInTheDocument();
    expect(row("안녕")).toHaveFocus();
  });

  it("답을 기다리는 지금 대화는 지우지 않고 까닭을 알린다", async () => {
    saveThree();
    open();
    act(() => void chat().send("기다리는 말", waiting));

    await userEvent.click(removeButton("기다리는 말"));

    expect(row("기다리는 말")).toBeInTheDocument();
    expect(notice()).toMatchObject({
      text: "답을 기다리는 중이에요. 답이 오면 지울 수 있어요.",
      action: undefined,
    });
  });
});

describe("모두 지우기", () => {
  const clearButton = () => screen.getByRole("button", { name: "모두 지우기" });

  it("먼저 묻고, 그만두면 그대로 두고 버튼으로 돌아온다", async () => {
    saveThree();
    open();

    await userEvent.click(clearButton());
    const dialog = screen.getByRole("alertdialog", {
      name: "지난 대화를 모두 지울까요?",
    });
    expect(dialog).toHaveTextContent("되돌릴 수 없어요");
    expect(savedIds()).toHaveLength(3);

    await userEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(savedIds()).toHaveLength(3);
    await vi.waitFor(() => expect(clearButton()).toHaveFocus());
  });

  it("지우면 빈 목록이 되고 물어보기로 포커스가 간다", async () => {
    saveThree();
    open();

    await userEvent.click(clearButton());
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "모두 지우기",
      }),
    );

    expect(savedIds()).toEqual([]);
    expect(screen.getByText("아직 나눈 대화가 없어요")).toBeInTheDocument();
    expect(notice()?.text).toBe("대화를 모두 지웠어요");
    await vi.waitFor(() =>
      expect(
        screen.getByRole("link", { name: "담이에게 물어보기" }),
      ).toHaveFocus(),
    );
  });

  it("답을 기다리는 동안에는 묻지 않고 까닭을 알린다", async () => {
    saveThree();
    open();
    act(() => void chat().send("기다리는 말", waiting));

    await userEvent.click(clearButton());

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(savedIds()).toHaveLength(4);
    expect(notice()?.text).toBe(
      "답을 기다리는 중이에요. 답이 오면 지울 수 있어요.",
    );
  });

  it("답이 아니라 다른 변경을 적용하는 중이면 그렇게 알린다", async () => {
    saveThree();
    open();
    act(() => useDamiStore.setState({ pending: true, awaitingReply: false }));

    await userEvent.click(clearButton());

    expect(notice()?.text).toBe(
      "다른 변경을 적용하는 중이에요. 잠시 뒤에 다시 눌러 주세요.",
    );
    act(() => useDamiStore.setState({ pending: false }));
  });
});
