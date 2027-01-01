import { act, renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { grantAiConsent } from "@/lib/aiConsent";
import { clearTrip } from "@/lib/dami/tripStorage";
import { ApiError } from "@/lib/errors";
import { MEMBER_HINT_KEY } from "@/lib/memberHint";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import type { DamiReply } from "@/types/dami";
import { useDamiChat } from "./useDamiChat";

const { auth, sendDamiMessage } = vi.hoisted(() => ({
  auth: { status: "authenticated", runAuthed: vi.fn() },
  sendDamiMessage: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...auth }) }));
vi.mock("@/services/damiService", () => ({ sendDamiMessage }));

const reply: DamiReply = {
  text: "답",
  mood: "happy",
  places: [],
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: null,
  companionNote: null,
  surface: null,
};
const companion = {
  type: "SET_COMPANION" as const,
  region: null,
  startDate: null,
  nights: null,
  companion: "WITH_CHILD",
  styles: null,
  travelModes: null,
  contentIds: null,
  priority: null,
  stayMinutes: null,
  departTime: null,
};

const open = () => renderHook(() => useDamiChat(), { wrapper: StrictMode });

beforeEach(() => {
  localStorage.clear();
  grantAiConsent();
  sessionStorage.clear();
  clearTrip();
  useDamiStore.setState(useDamiStore.getInitialState(), true);
  useBasketStore.setState(useBasketStore.getInitialState(), true);
  sendDamiMessage.mockClear();
  // 실제로는 세션을 확인한 useAuth가 부른다.
  useDamiStore.getState().claim("uid-1");
  auth.status = "authenticated";
  auth.runAuthed.mockImplementation((fn: (token?: string) => unknown) =>
    fn("access-1"),
  );
  sendDamiMessage.mockResolvedValue(reply);
});

describe("useDamiChat", () => {
  it("로그인 확인이 끝나야 준비되고, 그 전에 보낸 말은 회원 토큰으로 한 번만 보낸다", async () => {
    useDamiStore.setState(useDamiStore.getInitialState(), true);
    auth.status = "loading";
    const { result, rerender } = open();
    expect(result.current.ready).toBe(false);
    act(() => result.current.send("하동"));
    expect(sendDamiMessage).not.toHaveBeenCalled();

    act(() => useDamiStore.getState().claim("uid-1"));
    auth.status = "authenticated";
    rerender();

    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    expect(result.current.ready).toBe(true);
    expect(sendDamiMessage).toHaveBeenCalledTimes(1);
    expect(sendDamiMessage.mock.calls[0][1]).toBe("access-1");
  });

  it("다른 회원으로 로그인하면 확인하는 동안에도 앞사람의 대화를 보여 주지 않는다", () => {
    useDamiStore.getState().claim("앞사람");
    useDamiStore
      .getState()
      .say({ text: "앞사람 대화", mood: "neutral", actions: [] });
    auth.status = "loading";
    const { result, rerender } = open();
    expect(result.current.messages).toEqual([]);
    expect(result.current.isRestoring).toBe(true);

    act(() => useDamiStore.getState().claim("다음 사람"));
    auth.status = "authenticated";
    rerender();

    expect(result.current.ready).toBe(true);
    expect(result.current.messages).toEqual([]);
    expect(result.current.isRestoring).toBe(false);
  });

  it.each([
    ["지난번에 확인된 회원의 대화면", "uid-1", true],
    ["다른 회원이 쓰던 브라우저면", "uid-2", false],
  ])(
    "확인하는 동안 %s 이어 갈 대화가 있는지 알린다",
    async (_, hint, expected) => {
      const first = open();
      await act(async () => first.result.current.send("하나"));
      first.unmount();
      // 새로고침하면 저장소만 남는다.
      useDamiStore.setState(useDamiStore.getInitialState(), true);
      localStorage.setItem(MEMBER_HINT_KEY, hint);
      auth.status = "loading";

      const { result } = open();

      expect(result.current).toMatchObject({
        isRestoring: expected,
        messages: [],
        talks: [],
        talkId: null,
      });
    },
  );

  it("랜딩에서 넘긴 첫 문장은 StrictMode에서도 한 번만 보낸다", async () => {
    useDamiStore.getState().queueDraft("하동 당일치기");

    const { result, unmount } = open();
    await waitFor(() => expect(result.current.pending).toBe(false));
    await waitFor(() => expect(result.current.messages).toHaveLength(2));
    unmount();
    open();

    expect(sendDamiMessage).toHaveBeenCalledTimes(1);
  });

  it("앞 대화의 답을 기다리는 중이면 첫 문장은 답이 온 뒤에 보낸다", async () => {
    let answer: (value: DamiReply) => void = () => {};
    sendDamiMessage.mockReturnValueOnce(
      new Promise<DamiReply>((resolve) => {
        answer = resolve;
      }),
    );
    const { result } = open();
    act(() => result.current.send("하나"));
    act(() => useDamiStore.getState().queueDraft("둘"));
    expect(sendDamiMessage).toHaveBeenCalledTimes(1);

    await act(async () => answer(reply));

    await waitFor(() => expect(result.current.messages).toHaveLength(4));
    expect(sendDamiMessage).toHaveBeenCalledTimes(2);
  });

  it("비회원이 한도를 넘으면 로그인을 권하고, 다시 보내기로 이어 간다", async () => {
    auth.status = "unauthenticated";
    sendDamiMessage.mockRejectedValueOnce(
      new ApiError(429, "한도", "DAMI_RATE_LIMITED"),
    );
    const { result } = open();
    await act(async () => result.current.send("하나"));
    expect(result.current.messages[1]).toMatchObject({
      actions: [{ kind: "login", next: "/chat" }, { kind: "explore" }],
    });

    sendDamiMessage.mockRejectedValueOnce(new ApiError(0, "연결 확인"));
    await act(async () => result.current.send("둘"));
    const failed = result.current.messages[3];
    await act(async () => result.current.retry(failed.id));

    expect(result.current.messages.map((m) => m.role)).toEqual([
      "user",
      "local",
      "user",
      "dami",
    ]);
  });

  it("세션을 갱신했더니 다른 회원이면 앞사람의 대화를 보내지 않는다", async () => {
    useDamiStore.getState().claim("uid-1");
    auth.runAuthed.mockImplementationOnce(
      async (fn: (token?: string) => Promise<unknown>) => {
        await fn("expired").catch(() => {});
        useDamiStore.getState().claim("uid-2");
        return fn("access-2");
      },
    );
    sendDamiMessage.mockRejectedValueOnce(
      new ApiError(401, "만료", "AUTH_EXPIRED_TOKEN"),
    );
    const { result } = open();

    await act(async () => result.current.send("하나"));

    expect(sendDamiMessage).toHaveBeenCalledTimes(1);
    expect(result.current.messages).toEqual([]);
  });

  it("부품을 누르면 지금 여행 상태가 바뀌고 되돌릴 수 있다", async () => {
    const { result } = open();
    await act(async () => result.current.send("하나"));
    const { id } = result.current.messages[1];

    await act(async () => result.current.applyAction(id, companion));
    expect(result.current.snapshot.trip.companion).toBe("WITH_KIDS");
    act(() => result.current.undo(id));

    expect(result.current.snapshot.trip.companion).toBeNull();
  });

  describe("지도 범위와 조건", () => {
    const mapView = { south: 35, west: 127, north: 36, east: 128 };
    const sent = () => {
      const [input] = sendDamiMessage.mock.lastCall ?? [];
      return { message: input.message, mapView: input.mapView ?? null };
    };

    it("화면이 넘긴 범위만 싣는다", async () => {
      const { result } = open();

      await act(async () => result.current.send("이 근처", { mapView }));
      expect(sent()).toEqual({ message: "이 근처", mapView });
      await act(async () => result.current.send("또"));
      expect(sent()).toEqual({ message: "또", mapView: null });
    });

    it.each([
      ["지금 범위로", true, mapView],
      ["범위 없이", false, null],
    ])("조건을 바꾸고 %s 다시 묻는다", async (_, withMapView, expected) => {
      const { result } = open();

      await act(() =>
        result.current.applyCondition(
          {
            steps: [{ kind: "region", region: "YEONGJU" }],
            prompt: "영주에서 다시 골라 줘",
            withMapView,
          },
          mapView,
        ),
      );

      expect(sent()).toEqual({
        message: "영주에서 다시 골라 줘",
        mapView: expected,
      });
      expect(result.current.tripRegion).toBe("YEONGJU");
    });

    it("지역 변경을 그만두면 담이에게도 보내지 않는다", async () => {
      useBasketStore.getState().save([
        {
          content: {
            id: "a",
            name: "쌍계사",
            region: "HADONG",
            imageUrl: null,
            address: "경남 하동군",
          },
          addedAt: 1,
          priority: null,
          desiredStayMinutes: null,
        },
      ]);
      const { result } = open();

      await act(async () => {
        const applying = result.current.applyCondition(
          {
            steps: [{ kind: "region", region: "YEONGJU" }],
            prompt: "영주에서 다시 골라 줘",
            withMapView: false,
          },
          mapView,
        );
        await vi.waitFor(() =>
          expect(useDamiStore.getState().regionConfirm).not.toBeNull(),
        );
        useDamiStore.getState().answerRegionConfirm(false);
        await applying;
      });

      expect(sendDamiMessage).not.toHaveBeenCalled();
      expect(result.current.messages).toEqual([]);
    });
  });
});
