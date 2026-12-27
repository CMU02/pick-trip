import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { DamiHistoryTurn } from '../types/dami';
import type { DecidedValues, TalkIndex, TalkRecord, TalkSummary } from '../types/talk';
import { putTalks, summarizeTalk } from '../utils/talks';
import { GUEST_OWNER } from './talkOwner';

// 지난 대화 목록과 저장을 맡는다. 화면과 떨어져 있어, 계정이 바뀌는 순간의 순서를 테스트로 지킨다.

export interface ChatSnapshot {
  epoch: number;
  messages: DamiChatMessage[];
  turns: DamiHistoryTurn[];
  companionNote: string | null;
  decided: DecidedValues;
}

export interface TalkBookState {
  status: 'loading' | 'ready' | 'error';
  talks: TalkSummary[];
  currentId: string | null;
  // 방금 지운 대화. 되돌리기를 보여 주는 동안만 있다.
  removed: { talk: TalkSummary; wasCurrent: boolean } | null;
}

export interface TalkBookDeps {
  storage: {
    loadTalkIndex: (owner: string) => Promise<TalkIndex>;
    saveTalkIndex: (owner: string, index: TalkIndex) => Promise<void>;
    loadTalk: (owner: string, id: string) => Promise<TalkRecord | null>;
    saveTalk: (
      owner: string,
      talk: TalkRecord,
      index: TalkIndex,
      dropped: string[],
    ) => Promise<void>;
    deleteTalk: (owner: string, id: string, index: TalkIndex) => Promise<void>;
    deleteAllTalks: (owner: string) => Promise<void>;
    moveTalks: (from: string, to: string) => Promise<void>;
  };
  readOwner: () => Promise<string>;
  // 지금 대화 세대. 로그아웃·새 대화 순간 바로 올라, 늦게 온 앞 대화를 저장하지 않게 한다.
  liveEpoch: () => number;
  now: () => number;
  newId: () => string;
  // 저장하지 못했을 때. 이번 실행에서 한 번만 부른다.
  onSaveFailed: () => void;
}

interface ActiveTalk extends Omit<ChatSnapshot, 'turns'> {
  id: string;
  createdAt: number;
  updatedAt: number;
  // 어느 계정에 저장했는지. 로그인하면 같은 대화를 그 계정에도 저장한다.
  owner: string | null;
}

export function createTalkBook(deps: TalkBookDeps) {
  const { storage } = deps;
  let state: TalkBookState = { status: 'loading', talks: [], currentId: null, removed: null };
  const listeners = new Set<() => void>();
  // null이면 계정을 확인하는 중이거나 목록을 읽지 못한 것이다. 그동안은 아무 데도 쓰지 않는다.
  let owner: string | null = null;
  let switches = 0;
  let latest: ChatSnapshot | null = null;
  let active: ActiveTalk | null = null;
  // 저장하지 못한 대화. 이번 실행에서는 여기서 다시 연다.
  const unsaved = new Map<string, TalkRecord>();
  // 휴대폰에 한 번이라도 저장된 대화. 이어 말한 내용을 저장하지 못해도 앞 내용은 남아 있다.
  const stored = new Set<string>();
  let removedRecord: Promise<TalkRecord | null> = Promise.resolve(null);
  let failureTold = false;
  let clears = 0;

  const set = (next: Partial<TalkBookState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };

  // 한 번도 저장하지 못한 대화가 목록에만 남으면 다음에 켰을 때 열리지 않는 줄이 된다.
  const indexOf = (saving?: string): TalkIndex => ({
    currentId: state.currentId,
    talks: state.talks.filter(({ id }) => id === saving || stored.has(id) || !unsaved.has(id)),
  });

  const warn = (label: string) => (error: unknown) => console.warn(`[talks] ${label} 실패`, error);

  const save = (record: TalkRecord, dropped: string[]) => {
    if (!owner) return;
    const savedTo = owner;
    storage
      .saveTalk(savedTo, record, indexOf(record.id), dropped)
      .then(() => {
        // 저장소는 부른 순서대로 하므로, 남아 있는 것은 이보다 먼저 실패한 옛 내용이다.
        unsaved.delete(record.id);
        if (owner === savedTo) stored.add(record.id);
      })
      .catch((error) => {
        warn('저장')(error);
        if (owner === savedTo && state.talks.some((talk) => talk.id === record.id)) {
          unsaved.set(record.id, record);
        }
        if (failureTold) return;
        failureTold = true;
        deps.onSaveFailed();
      });
  };

  // 대화가 바뀔 때마다 부른다. 같은 내용이면 아무것도 하지 않는다.
  const record = (chat: ChatSnapshot) => {
    latest = chat;
    if (chat.epoch !== deps.liveEpoch()) return;
    if (active?.epoch !== chat.epoch) active = null;
    const summary = summarizeTalk(chat.messages);
    if (!owner) return;
    if (!summary) {
      if (!active && state.currentId) {
        set({ currentId: null });
        storage.saveTalkIndex(owner, indexOf()).catch(warn('목록 저장'));
      }
      return;
    }
    const sameTalk =
      active?.messages === chat.messages &&
      active.companionNote === chat.companionNote &&
      JSON.stringify(active.decided) === JSON.stringify(chat.decided);
    if (sameTalk && active?.owner === owner) return;
    const now = deps.now();
    // 카드를 되돌리는 것처럼 말이 늘지 않은 변화로는 목록 순서를 바꾸지 않는다.
    const spoke = !active || chat.messages.length > active.messages.length;
    active = {
      epoch: chat.epoch,
      messages: chat.messages,
      companionNote: chat.companionNote,
      decided: chat.decided,
      id: active?.id ?? deps.newId(),
      createdAt: active?.createdAt ?? now,
      updatedAt: active && !spoke ? active.updatedAt : now,
      owner,
    };
    const { id, createdAt, updatedAt } = active;
    const talk: TalkSummary = { id, createdAt, updatedAt, ...summary };
    const { talks, dropped } = putTalks(state.talks, [talk]);
    for (const old of dropped) unsaved.delete(old);
    set({ talks, currentId: id });
    save(
      {
        ...talk,
        messages: chat.messages,
        turns: chat.turns,
        companionNote: chat.companionNote,
        decided: chat.decided,
      },
      dropped,
    );
  };

  // 계정이 바뀌면 부른다. 앱을 켰을 때 이어 갈 대화의 id를 돌려준다.
  const switchOwner = async (kind: 'guest' | 'member'): Promise<string | null> => {
    switches += 1;
    const turn = switches;
    owner = null;
    // 목록을 다시 읽은 뒤 지금 대화를 한 번 더 저장하게 한다.
    if (active) active = { ...active, owner: null };
    unsaved.clear();
    stored.clear();
    set({ status: 'loading', talks: [], currentId: null, removed: null });
    try {
      const next = kind === 'guest' ? GUEST_OWNER : await deps.readOwner();
      if (turn !== switches) return null;
      if (kind === 'member') {
        // 옮기지 못해도 그 계정의 목록은 보여 준다. 다음에 켤 때 다시 옮긴다.
        await storage.moveTalks(GUEST_OWNER, next).catch(warn('로그인 전 대화 옮기기'));
      }
      const index = await storage.loadTalkIndex(next);
      if (turn !== switches) return null;
      owner = next;
      for (const talk of index.talks) stored.add(talk.id);
      set({ status: 'ready', talks: index.talks });
      if (latest) record(latest);
      return index.currentId;
    } catch (error) {
      warn('불러오기')(error);
      if (turn === switches) set({ status: 'error' });
      return null;
    }
  };

  const load = async (id: string): Promise<TalkRecord | null> => {
    const stored = owner ? await storage.loadTalk(owner, id) : null;
    // 읽기는 앞선 저장이 끝난 뒤에 돌아온다. 그 저장이 실패했으면 들고 있는 쪽이 더 새 내용이다.
    return unsaved.get(id) ?? stored;
  };

  // 저장한 대화를 지금 대화로 삼는다. chat은 화면에 넘긴 것과 같은 객체여야 다시 저장하지 않는다.
  const adopt = (talk: TalkSummary, chat: ChatSnapshot) => {
    if (!owner) return;
    const { id, createdAt, updatedAt } = talk;
    const { epoch, messages, companionNote, decided } = chat;
    active = { epoch, messages, companionNote, decided, id, createdAt, updatedAt, owner };
    set({ currentId: id });
    storage.saveTalkIndex(owner, indexOf()).catch(warn('목록 저장'));
  };

  const remove = (id: string) => {
    const talk = state.talks.find((item) => item.id === id);
    if (!owner || !talk) return;
    const wasCurrent = state.currentId === id;
    stored.delete(id);
    // 지우기 전에 읽도록 먼저 부른다. 저장소는 부른 순서대로 한다.
    removedRecord = load(id)
      .catch(() => null)
      .finally(() => unsaved.delete(id));
    if (wasCurrent) active = null;
    set({
      talks: state.talks.filter((item) => item.id !== id),
      currentId: wasCurrent ? null : state.currentId,
      removed: { talk, wasCurrent },
    });
    storage.deleteTalk(owner, id, indexOf()).catch(warn('지우기'));
  };

  // 되돌린 대화의 id. 이미 읽을 수 없으면 null.
  const undoRemove = async (): Promise<string | null> => {
    const { removed } = state;
    const turn = switches;
    const cleared = clears;
    if (!removed) return null;
    set({ removed: null });
    const found = await removedRecord;
    // 기다리는 사이에 모두 지웠으면 되살리지 않는다.
    if (!found || !owner || turn !== switches || cleared !== clears) return null;
    const { talks, dropped } = putTalks(state.talks, [removed.talk]);
    set({ talks });
    save(found, dropped);
    return dropped.includes(found.id) ? null : found.id;
  };

  const removeAll = () => {
    if (!owner) return;
    clears += 1;
    active = null;
    unsaved.clear();
    stored.clear();
    set({ talks: [], currentId: null, removed: null });
    storage.deleteAllTalks(owner).catch(warn('모두 지우기'));
  };

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    record,
    switchOwner,
    load,
    adopt,
    remove,
    undoRemove,
    dismissRemoved: () => {
      if (state.removed) set({ removed: null });
    },
    removeAll,
  };
}
