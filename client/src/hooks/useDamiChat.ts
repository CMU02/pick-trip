"use client";

import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import { useAuth } from "@/hooks/useAuth";
import type { ConditionChange } from "@/lib/dami/conditionEdit";
import { EMPTY_TRIP, tripRegionOf } from "@/lib/dami/snapshot";
import { readCurrentTalk } from "@/lib/dami/talkStorage";
import { readMemberHint } from "@/lib/memberHint";
import { sendDamiMessage } from "@/services/damiService";
import { requestAiConsent } from "@/stores/aiConsentStore";
import { useBasketStore } from "@/stores/basketStore";
import {
  type DamiRequester,
  type DamiSendOptions,
  useDamiStore,
} from "@/stores/damiStore";
import type { DamiMapView, DamiMessage, DamiSnapshot } from "@/types/dami";
import type { TalkSummary } from "@/types/talk";

const NO_MESSAGES: DamiMessage[] = [];
const NO_TALKS: TalkSummary[] = [];
const EMPTY_SNAPSHOT: DamiSnapshot = { trip: EMPTY_TRIP, basket: [] };

type RunAuthed = ReturnType<typeof useAuth>["runAuthed"];

const createRequester = (
  runAuthed: RunAuthed,
  isGuest: boolean,
): DamiRequester => ({
  request: (input) => {
    const { epoch } = useDamiStore.getState();
    return runAuthed(async (token) => {
      // 세션을 갱신했더니 다른 회원이면 앞사람의 대화를 그 회원으로 보내지 않는다.
      if (useDamiStore.getState().epoch !== epoch) {
        throw new Error("대화가 비워졌습니다");
      }
      return sendDamiMessage(input, token);
    });
  },
  isGuest,
});

const subscribeNothing = () => () => {};

// 이 탭에서 보던 대화가 지난번에 확인된 사람의 것인지. <head>의 스크립트가 대화 패널
// 자리를 잡는 조건과 같다.
function hasTalkToRestore(): boolean {
  const current = readCurrentTalk();
  return current !== null && current.owner === readMemberHint();
}

/**
 * 담이 대화 화면이 쓰는 상태와 동작. 상태는 스토어에 있어 화면을 옮겨도 이어진다.
 * 다른 화면에서 넘어온 첫 문장을 AI로 보내는 데 동의하지 않으면 onDraftDeclined로 돌려준다.
 */
export function useDamiChat(onDraftDeclined?: (text: string) => void) {
  const { status, runAuthed } = useAuth();
  const chat = useDamiStore();
  const basket = useBasketStore((s) => s.items);
  const basketHydrated = useBasketStore((s) => s.hydrated);
  const hasStoredTalk = useSyncExternalStore(
    subscribeNothing,
    hasTalkToRestore,
    () => false,
  );
  const { sendDraft, draft, pending } = chat;

  // 로그인 확인 전에 보내면 회원인데도 비회원 한도를 쓴다.
  const ready = chat.hydrated && basketHydrated && status !== "loading";

  useEffect(() => {
    useBasketStore.getState().hydrate();
  }, []);

  const isGuest = status !== "authenticated";

  const returnDraft = useEffectEvent(() => {
    const { draft: text } = useDamiStore.getState();
    // 이 화면을 떠나 거절된 것이면 돌려줄 입력창이 없다. 다음에 들어올 때 다시 묻는다.
    if (text === null || window.location.pathname !== "/chat") return;
    useDamiStore.setState({ draft: null });
    onDraftDeclined?.(text);
  });

  // 랜딩에서 넘긴 첫 문장. 앞 대화의 답을 기다리는 중이면 끝난 뒤에 보낸다. 넘긴 화면에서
  // 이미 물었으므로, 그사이 다른 탭에서 동의를 거뒀을 때만 여기서 다시 묻는다.
  useEffect(() => {
    if (!ready || pending || draft === null) return;
    requestAiConsent(
      "talk",
      () => void sendDraft(createRequester(runAuthed, isGuest)),
      returnDraft,
    );
  }, [ready, pending, draft, sendDraft, runAuthed, isGuest]);

  // 누구의 대화를 보여 줄지는 세션을 확인해야 안다. 그 전에는 내주지 않는다.
  const messages = ready ? chat.messages : NO_MESSAGES;
  const snapshot = ready ? { trip: chat.trip, basket } : EMPTY_SNAPSHOT;

  const sendNow = (text: string, options?: DamiSendOptions) => {
    if (ready) {
      return chat.send(text, createRequester(runAuthed, isGuest), options);
    }
    // 준비되기 전에 보낸 말은 준비되면 보낸다.
    chat.queueDraft(text);
  };

  return {
    ready,
    // 저장된 대화가 있지만 아직 보여 줄 수 없다.
    isRestoring: !ready && (hasStoredTalk || chat.messages.length > 0),
    talkId: ready ? chat.talkId : null,
    messages,
    talks: ready ? chat.talks : NO_TALKS,
    snapshot,
    tripRegion: tripRegionOf(snapshot),
    isReopened: ready && chat.isReopened,
    // 다시 연 대화의 날짜·동행·미리보기는 이 값으로 그린다.
    frozenSnapshot: ready ? chat.frozenSnapshot : null,
    pending,
    awaitingReply: chat.awaitingReply,
    regionConfirm: chat.regionConfirm,
    // 마지막 답이 지역을 바꾸려는 중. 바구니에 담다가 묻는 것은 아니다.
    isMoving: chat.isMoving,
    answerRegionConfirm: chat.answerRegionConfirm,
    send: (text: string, options?: DamiSendOptions) => {
      requestAiConsent("talk", () => void sendNow(text, options));
    },
    retry: (messageId: string) => {
      if (!ready) return;
      requestAiConsent(
        "talk",
        () => void chat.retry(messageId, createRequester(runAuthed, isGuest)),
      );
    },
    undo: chat.undo,
    applyAction: chat.applyAction,
    markReported: chat.markReported,
    changeConditions: chat.changeConditions,
    // 조건을 바꾸고 담이에게 다시 골라 달라고 한다. 바꾸지 않았으면 묻지도 않는다.
    applyCondition: async (
      change: ConditionChange,
      mapView: DamiMapView | null,
    ) => {
      if (!ready || !(await chat.changeConditions(change.steps))) return;
      await sendNow(change.prompt, {
        mapView: change.withMapView ? mapView : null,
      });
    },
    toggleBasket: chat.toggleBasket,
    addAll: chat.addAll,
    prepareRegion: chat.prepareRegion,
    say: chat.say,
    reset: chat.reset,
    newTalk: chat.newTalk,
  };
}
