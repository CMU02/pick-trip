"use client";

import { useEffect } from "react";

import { useAuth } from "@/hooks/useAuth";
import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import { sendDamiMessage } from "@/services/damiService";
import { useBasketStore } from "@/stores/basketStore";
import { type DamiRequester, useDamiStore } from "@/stores/damiStore";
import type { DamiAction, DamiMessage, DamiSnapshot } from "@/types/dami";

const NO_MESSAGES: DamiMessage[] = [];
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

// 담이 대화 화면이 쓰는 상태와 동작. 상태는 스토어에 있어 화면을 옮겨도 이어진다.
export function useDamiChat() {
  const { status, runAuthed } = useAuth();
  const chat = useDamiStore();
  const basket = useBasketStore((s) => s.items);
  const basketHydrated = useBasketStore((s) => s.hydrated);
  const { hydrate, sendDraft, draft, pending } = chat;

  // 로그인 확인 전에 보내면 회원인데도 비회원 한도를 쓴다.
  const ready = chat.hydrated && basketHydrated && status !== "loading";

  useEffect(() => {
    useBasketStore.getState().hydrate();
    hydrate();
  }, [hydrate]);

  const isGuest = status !== "authenticated";

  // 랜딩에서 넘긴 첫 문장. 앞 대화의 답을 기다리는 중이면 끝난 뒤에 보낸다.
  useEffect(() => {
    if (!ready || pending || draft === null) return;
    void sendDraft(createRequester(runAuthed, isGuest));
  }, [ready, pending, draft, sendDraft, runAuthed, isGuest]);

  // 저장된 대화가 다른 회원의 것인지는 세션을 확인해야 안다. 그 전에는 내주지 않는다.
  const messages = ready ? chat.messages : NO_MESSAGES;
  const snapshot = ready ? { trip: chat.trip, basket } : EMPTY_SNAPSHOT;

  return {
    ready,
    // 저장된 대화가 있지만 아직 보여 줄 수 없다.
    isRestoring: !ready && chat.messages.length > 0,
    messages,
    snapshot,
    pending,
    awaitingReply: chat.awaitingReply,
    regionConfirm: chat.regionConfirm,
    answerRegionConfirm: chat.answerRegionConfirm,
    send: (text: string) => {
      if (ready) void chat.send(text, createRequester(runAuthed, isGuest));
      // 준비되기 전에 보낸 말은 준비되면 보낸다.
      else chat.queueDraft(text);
    },
    retry: (messageId: string) => {
      if (ready)
        void chat.retry(messageId, createRequester(runAuthed, isGuest));
    },
    undo: chat.undo,
    applyAction: (messageId: string, action: DamiAction) => {
      void chat.applyAction(messageId, action);
    },
    toggleBasket: chat.toggleBasket,
    addAll: chat.addAll,
    prepareRegion: chat.prepareRegion,
    say: chat.say,
    reset: chat.reset,
  };
}
