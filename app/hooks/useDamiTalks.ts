import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { markDrawn } from '../components/dami/entranceRules';
import { useAppState } from '../contexts/AppStateContext';
import { createTalkBook } from '../services/talkBook';
import { readTalkOwner } from '../services/talkOwner';
import * as talkStorage from '../services/talkStorage';
import { decidedFrom, decidedValuesOf, restoreTalk } from '../utils/talks';
import type { useDamiChat } from './useDamiChat';

const NEW_TALK = '새 대화예요. 앞 대화는 대화 탭에 있어요';
const WAIT_FOR_NEW = '담이가 답한 뒤에 새 대화를 시작할 수 있어요';
const WAIT_FOR_OPEN = '담이가 답한 뒤에 다른 대화를 열 수 있어요';
const OPEN_FAILED = '이 대화를 열지 못했어요';
const UNDO_FAILED = '대화를 되돌리지 못했어요';
const SAVE_FAILED = '대화를 저장하지 못했어요. 지금 대화는 계속할 수 있어요';

const newTalkId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// 지금 대화를 저장하고, 지난 대화를 열고 지운다. 지금 대화 자체는 useDamiChat이 맡는다.
export function useDamiTalks(chat: ReturnType<typeof useDamiChat>, notify: (text: string) => void) {
  const app = useAppState();
  const { isGuest, isAuthLoading, isBasketLoading } = app;
  const now = useRef({ app, chat, notify });
  now.current = { app, chat, notify };

  const [book] = useState(() =>
    createTalkBook({
      storage: talkStorage,
      readOwner: readTalkOwner,
      liveEpoch: () => now.current.app.getDamiEpoch(),
      now: Date.now,
      newId: newTalkId,
      onSaveFailed: () => now.current.notify(SAVE_FAILED),
    }),
  );
  const state = useSyncExternalStore(book.subscribe, book.getState);

  const { epoch, messages, turns, companionNote } = chat;
  // 렌더마다 새 객체라 문자열로 비교한다.
  const decidedKey = JSON.stringify(decidedValuesOf(app.damiSnapshot, app.decided));
  useEffect(() => {
    const decided = JSON.parse(decidedKey);
    book.record({ epoch, messages, turns, companionNote, decided });
  }, [book, epoch, messages, turns, companionNote, decidedKey]);

  // 연 대화의 세대를 돌려준다. 열지 못하면 null.
  const openSeq = useRef(0);
  const open = useCallback(
    async (id: string, { silent = false } = {}): Promise<number | null> => {
      openSeq.current += 1;
      const seq = openSeq.current;
      if (book.getState().currentId === id) return now.current.chat.epoch;
      if (now.current.chat.isPending()) {
        now.current.notify(WAIT_FOR_OPEN);
        return null;
      }
      const startedAt = now.current.app.getDamiEpoch();
      const said = now.current.chat.messages;
      const record = await book.load(id).catch((error) => {
        console.warn('[talks] 대화 열기 실패', error);
        return null;
      });
      const { app: latest, chat: current } = now.current;
      // 읽는 사이에 다른 대화를 열었거나, 새로 말했거나, 계정이 바뀌었으면 그쪽을 따른다.
      if (seq !== openSeq.current || latest.getDamiEpoch() !== startedAt) return null;
      if (current.isPending() || current.messages !== said) return null;
      // 지웠거나 계정이 바뀌는 중이면 목록에 없다.
      if (!book.getState().talks.some((talk) => talk.id === id)) return null;
      if (!record) {
        if (!silent) now.current.notify(OPEN_FAILED);
        return null;
      }
      const restored = restoreTalk(record, latest.selectedRegions[0] ?? null);
      const decided = decidedFrom(record.decided, latest.damiSnapshot);
      const next = latest.resetDamiChat();
      // 초기화가 정한 값을 비우므로 그 뒤에 되돌린다.
      latest.setDecided(decided);
      // 저장본이 아니라 되돌린 결과를 넘겨야 연 것만으로 다시 저장하지 않는다.
      book.adopt(record, {
        epoch: next,
        ...restored,
        decided: decidedValuesOf(latest.damiSnapshot, decided),
      });
      // 이미 본 말이라 새 답처럼 하나씩 나타나지 않게 한다.
      markDrawn(restored.messages);
      current.open(next, restored);
      return next;
    },
    [book],
  );

  // 앱을 켰을 때만 하던 대화를 이어 놓는다. 여행 지역을 알아야 핀을 맞출 수 있어 바구니를 기다린다.
  const [resumeId, setResumeId] = useState<string | null>(null);
  const launched = useRef(false);
  useEffect(() => {
    if (isAuthLoading) return;
    const atLaunch = !launched.current;
    launched.current = true;
    setResumeId(null);
    let cancelled = false;
    book.switchOwner(isGuest ? 'guest' : 'member').then((currentId) => {
      if (atLaunch && !cancelled) setResumeId(currentId);
    });
    return () => {
      cancelled = true;
    };
  }, [book, isAuthLoading, isGuest]);
  useEffect(() => {
    if (!resumeId || isBasketLoading) return;
    setResumeId(null);
    if (now.current.chat.messages.length || now.current.chat.isPending()) return;
    open(resumeId, { silent: true });
  }, [resumeId, isBasketLoading, open]);

  // 새 대화를 시작했으면 true. 지역·날짜·바구니는 그대로 둔다.
  const startNew = (): boolean => {
    if (chat.isPending()) {
      notify(WAIT_FOR_NEW);
      return false;
    }
    if (chat.messages.length) {
      app.resetDamiChat();
      if (chat.messages.some((message) => message.role === 'user')) notify(NEW_TALK);
    }
    return true;
  };

  const remove = (id: string) => {
    if (chat.isPending()) return;
    const wasCurrent = state.currentId === id;
    book.remove(id);
    // 홈은 새 대화로 시작한다.
    if (wasCurrent) app.resetDamiChat();
  };

  const undoRemove = () => {
    // 빠르게 두 번 누르면 두 번째에는 되돌릴 것이 없다.
    const { removed } = book.getState();
    if (!removed) return;
    const { wasCurrent } = removed;
    book
      .undoRemove()
      .then((id) => {
        const { chat: current } = now.current;
        if (!id) now.current.notify(UNDO_FAILED);
        if (id && wasCurrent && !current.messages.length && !current.isPending()) open(id);
      })
      .catch((error) => console.warn('[talks] 되돌리기 실패', error));
  };

  const removeAll = () => {
    if (chat.isPending()) return;
    book.removeAll();
    if (chat.messages.length) app.resetDamiChat();
  };

  return {
    ...state,
    reload: () => {
      book.switchOwner(isGuest ? 'guest' : 'member');
    },
    open,
    startNew,
    remove,
    undoRemove,
    dismissRemoved: book.dismissRemoved,
    removeAll,
  };
}
