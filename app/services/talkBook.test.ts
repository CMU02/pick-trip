import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { TalkIndex, TalkRecord } from '../types/talk';
import { type ChatSnapshot, createTalkBook } from './talkBook';

vi.mock('./authStorage', () => ({ readAccessToken: vi.fn() }));
vi.mock('./apiClient', () => ({ apiClient: {} }));

const user = (text: string): DamiChatMessage => ({ role: 'user', text });

// 실제 저장소처럼 부른 순서대로 처리하는 메모리 저장소
function memoryStorage() {
  const indexes = new Map<string, TalkIndex>();
  const records = new Map<string, TalkRecord>();
  let last: Promise<unknown> = Promise.resolve();
  const run = <T>(job: () => T): Promise<T> => {
    const result = last.then(job);
    last = result.catch(() => {});
    return result;
  };
  const indexOf = (owner: string) => indexes.get(owner) ?? { currentId: null, talks: [] };
  const flags = { failSave: false, failLoad: false, failMove: false };
  return {
    flags,
    indexOf,
    records,
    settle: async () => {
      for (let i = 0; i < 10; i++) await last.then(() => {});
    },
    api: {
      loadTalkIndex: (owner: string) =>
        run(() => {
          if (flags.failLoad) throw new Error('load');
          return indexOf(owner);
        }),
      saveTalkIndex: (owner: string, index: TalkIndex) => run(() => void indexes.set(owner, index)),
      loadTalk: (owner: string, id: string) => run(() => records.get(`${owner}/${id}`) ?? null),
      saveTalk: (owner: string, talk: TalkRecord, index: TalkIndex, dropped: string[]) =>
        run(() => {
          if (flags.failSave) throw new Error('full');
          records.set(`${owner}/${talk.id}`, talk);
          indexes.set(owner, index);
          for (const id of dropped) records.delete(`${owner}/${id}`);
        }),
      deleteTalk: (owner: string, id: string, index: TalkIndex) =>
        run(() => {
          indexes.set(owner, index);
          records.delete(`${owner}/${id}`);
        }),
      deleteAllTalks: (owner: string) =>
        run(() => {
          indexes.delete(owner);
          for (const key of [...records.keys()]) {
            if (key.startsWith(`${owner}/`)) records.delete(key);
          }
        }),
      moveTalks: (from: string, to: string) =>
        run(() => {
          if (flags.failMove) throw new Error('move');
          const source = indexOf(from);
          for (const { id } of source.talks) {
            const found = records.get(`${from}/${id}`);
            if (found) records.set(`${to}/${id}`, found);
            records.delete(`${from}/${id}`);
          }
          indexes.set(to, {
            currentId: indexOf(to).currentId,
            talks: [...source.talks, ...indexOf(to).talks],
          });
          indexes.delete(from);
        }),
    },
  };
}

function setup() {
  const storage = memoryStorage();
  let time = 1000;
  let ids = 0;
  const env = { epoch: 0, owner: 'me' as string | Error };
  const onSaveFailed = vi.fn();
  const book = createTalkBook({
    storage: storage.api,
    readOwner: async () => {
      if (env.owner instanceof Error) throw env.owner;
      return env.owner;
    },
    liveEpoch: () => env.epoch,
    now: () => {
      time += 1;
      return time;
    },
    newId: () => {
      ids += 1;
      return `t${ids}`;
    },
    onSaveFailed,
  });
  const chat = (messages: DamiChatMessage[], over: Partial<ChatSnapshot> = {}): ChatSnapshot => ({
    epoch: env.epoch,
    messages,
    turns: [],
    companionNote: null,
    decided: {},
    ...over,
  });
  const reset = () => {
    env.epoch += 1;
    book.record(chat([]));
  };
  const titles = () => book.getState().talks.map((talk) => talk.title);
  return { storage, env, book, chat, reset, titles, onSaveFailed };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('talkBook', () => {
  it('말이 이어지면 한 대화로 저장하고, 새로 시작하면 새 대화가 된다', async () => {
    const { storage, book, chat, reset, titles } = setup();
    await book.switchOwner('guest');
    book.record(chat([user('하나')]));
    book.record(chat([user('하나'), user('둘')]));
    expect(titles()).toEqual(['하나']);
    reset();
    expect(book.getState().currentId).toBeNull();
    book.record(chat([user('셋')]));
    expect(titles()).toEqual(['셋', '하나']);
    await storage.settle();
    expect(storage.records.get('guest/t1')?.messages).toHaveLength(2);
    expect(storage.indexOf('guest').currentId).toBe('t2');
  });

  it('새 대화를 시작한 채 앱을 끄면 다음에 앞 대화를 이어 놓지 않는다', async () => {
    const { storage, book, chat, reset } = setup();
    await book.switchOwner('guest');
    book.record(chat([user('하나')]));
    reset();
    await storage.settle();
    expect(storage.indexOf('guest').currentId).toBeNull();
  });

  it('계정을 확인하기 전에 나눈 말도 확인한 뒤 저장하고, 앱을 켠 직후의 빈 대화는 이어 갈 대화를 지우지 않는다', async () => {
    const { storage, book, chat } = setup();
    await storage.api.saveTalkIndex('me', { currentId: 'old', talks: [] });
    book.record(chat([]));
    const switching = book.switchOwner('member');
    expect(await switching).toBe('old');
    await storage.settle();
    expect(storage.indexOf('me').currentId).toBe('old');

    const other = setup();
    const pending = other.book.switchOwner('member');
    other.book.record(other.chat([user('먼저 한 말')]));
    expect(other.titles()).toEqual([]);
    await pending;
    expect(other.titles()).toEqual(['먼저 한 말']);
  });

  it('로그아웃하면 앞 계정의 대화를 비로그인 자리에 남기지 않는다', async () => {
    const { storage, env, book, chat, titles } = setup();
    await book.switchOwner('member');
    const mine = chat([user('내 말')]);
    book.record(mine);
    // 화면이 대화를 비우기 전에 계정이 먼저 바뀐 순간
    env.epoch += 1;
    const switching = book.switchOwner('guest');
    book.record(mine);
    await switching;
    await storage.settle();
    expect(titles()).toEqual([]);
    expect(storage.indexOf('guest').talks).toEqual([]);
    expect(storage.indexOf('me').talks).toHaveLength(1);
  });

  it('탈퇴로 지운 계정에 목록을 다시 쓰지 않는다', async () => {
    const { storage, env, book, chat } = setup();
    await book.switchOwner('member');
    book.record(chat([user('내 말')]));
    env.epoch += 1;
    storage.api.deleteAllTalks('me');
    const switching = book.switchOwner('guest');
    book.record(chat([]));
    await switching;
    await storage.settle();
    expect(storage.indexOf('me').talks).toEqual([]);
    expect(storage.records.size).toBe(0);
  });

  it('로그인하면 나누던 대화를 그 계정에서 이어 가고 순서는 그대로 둔다', async () => {
    const { storage, book, chat, titles } = setup();
    await book.switchOwner('guest');
    const talking = chat([user('하나')]);
    book.record(talking);
    const { updatedAt } = book.getState().talks[0];
    await book.switchOwner('member');
    expect(titles()).toEqual(['하나']);
    expect(book.getState().currentId).toBe('t1');
    expect(book.getState().talks[0].updatedAt).toBe(updatedAt);
    book.record(chat([...talking.messages, user('둘')]));
    await storage.settle();
    expect(storage.records.get('me/t1')?.messages).toHaveLength(2);
    expect(storage.indexOf('guest').talks).toEqual([]);
  });

  it('로그인 전 대화를 옮기지 못해도 계정의 목록은 보여 준다', async () => {
    const { storage, book } = setup();
    storage.flags.failMove = true;
    await book.switchOwner('member');
    expect(book.getState().status).toBe('ready');
  });

  it('계정이 연달아 바뀌면 마지막 계정만 따른다', async () => {
    const { storage, env, book, chat, titles } = setup();
    await book.switchOwner('member');
    book.record(chat([user('내 말')]));
    await storage.settle();
    env.epoch += 1;
    const first = book.switchOwner('member');
    const second = book.switchOwner('guest');
    expect(await first).toBeNull();
    await second;
    expect(book.getState().status).toBe('ready');
    expect(titles()).toEqual([]);
  });

  it('불러오지 못하면 목록을 덮어쓰지 않고, 다시 불러오면 지금 대화까지 저장한다', async () => {
    const { storage, book, chat, titles } = setup();
    await book.switchOwner('guest');
    book.record(chat([user('하나')]));
    await storage.settle();
    storage.flags.failLoad = true;
    await book.switchOwner('guest');
    expect(book.getState().status).toBe('error');
    book.record(chat([user('하나'), user('둘')]));
    await storage.settle();
    expect(storage.records.get('guest/t1')?.messages).toHaveLength(1);
    storage.flags.failLoad = false;
    await book.switchOwner('guest');
    expect(titles()).toEqual(['하나']);
    expect(book.getState().currentId).not.toBeNull();
    await storage.settle();
    expect(storage.records.get(`guest/${book.getState().currentId}`)?.messages).toHaveLength(2);
  });

  it('저장하지 못하면 한 번만 알리고, 이번 실행에서는 그 대화를 다시 열 수 있다', async () => {
    const { storage, book, chat, reset, onSaveFailed } = setup();
    await book.switchOwner('guest');
    storage.flags.failSave = true;
    book.record(chat([user('하나')]));
    await storage.settle();
    book.record(chat([user('하나'), user('둘')]));
    await storage.settle();
    expect(onSaveFailed).toHaveBeenCalledTimes(1);
    expect((await book.load('t1'))?.messages).toHaveLength(2);
    // 열리지 않을 줄을 저장소의 목록에 남기지 않는다.
    reset();
    await storage.settle();
    expect(storage.indexOf('guest').talks).toEqual([]);
  });

  it('실패한 뒤 다시 저장되면 옛 내용을 버리고 목록에도 남긴다', async () => {
    const { storage, book, chat, reset } = setup();
    await book.switchOwner('guest');
    storage.flags.failSave = true;
    book.record(chat([user('하나')]));
    await storage.settle();
    storage.flags.failSave = false;
    book.record(chat([user('하나'), user('둘')]));
    await storage.settle();
    expect((await book.load('t1'))?.messages).toHaveLength(2);
    reset();
    await storage.settle();
    expect(storage.indexOf('guest').talks.map((talk) => talk.id)).toEqual(['t1']);
  });

  it('저장돼 있던 대화는 이어 말한 내용을 저장하지 못해도 다음에 켰을 때 목록에 남는다', async () => {
    const { storage, book, chat, reset } = setup();
    await book.switchOwner('guest');
    book.record(chat([user('하나')]));
    await storage.settle();
    storage.flags.failSave = true;
    book.record(chat([user('하나'), user('둘')]));
    await storage.settle();
    reset();
    await storage.settle();
    expect(storage.indexOf('guest').talks.map((talk) => talk.id)).toEqual(['t1']);
    await book.switchOwner('guest');
    expect((await book.load('t1'))?.messages).toHaveLength(1);
  });

  it('저장하지 못하는 동안 지웠다 되돌려도 그 대화를 바로 열 수 있다', async () => {
    const { storage, book, chat } = setup();
    await book.switchOwner('guest');
    storage.flags.failSave = true;
    book.record(chat([user('하나')]));
    book.record(chat([user('하나'), user('둘')]));
    await storage.settle();
    book.remove('t1');
    expect(await book.undoRemove()).toBe('t1');
    expect((await book.load('t1'))?.messages).toHaveLength(2);
  });

  it('되돌리는 사이에 모두 지우면 되살리지 않는다', async () => {
    const { storage, book, chat, reset } = setup();
    await book.switchOwner('guest');
    book.record(chat([user('하나')]));
    reset();
    book.remove('t1');
    const undoing = book.undoRemove();
    book.removeAll();
    expect(await undoing).toBeNull();
    await storage.settle();
    expect(book.getState().talks).toEqual([]);
    expect(storage.records.size).toBe(0);
  });

  it('연 대화는 말하기 전까지 다시 저장하지 않고, 이어 말하면 같은 대화로 맨 위에 오른다', async () => {
    const { storage, env, book, chat, reset, titles } = setup();
    await book.switchOwner('guest');
    book.record(chat([user('하나')]));
    reset();
    book.record(chat([user('둘')]));
    await storage.settle();
    const found = await book.load('t1');
    if (!found) throw new Error('없음');
    env.epoch += 1;
    const opened = chat(found.messages);
    book.adopt(found, opened);
    book.record(opened);
    expect(titles()).toEqual(['둘', '하나']);
    expect(book.getState().currentId).toBe('t1');
    book.record(chat([...found.messages, user('이어서')]));
    expect(titles()).toEqual(['하나', '둘']);
    expect(book.getState().talks).toHaveLength(2);
  });

  it('지운 대화를 되돌리면 원래 자리에 돌아온다', async () => {
    const { storage, book, chat, reset, titles } = setup();
    await book.switchOwner('guest');
    book.record(chat([user('하나')]));
    reset();
    book.record(chat([user('둘')]));
    book.remove('t1');
    expect(titles()).toEqual(['둘']);
    expect(book.getState().removed).toMatchObject({ wasCurrent: false });
    await storage.settle();
    expect(storage.records.has('guest/t1')).toBe(false);
    expect(await book.undoRemove()).toBe('t1');
    expect(titles()).toEqual(['둘', '하나']);
    await storage.settle();
    expect(storage.records.has('guest/t1')).toBe(true);
    expect(await book.undoRemove()).toBeNull();
  });

  it('지금 대화를 지운 뒤 늦게 온 저장이 되살리지 않는다', async () => {
    const { storage, env, book, chat, titles } = setup();
    await book.switchOwner('guest');
    const talking = chat([user('하나')]);
    book.record(talking);
    book.remove('t1');
    env.epoch += 1;
    book.record({ ...talking, messages: [...talking.messages] });
    await storage.settle();
    expect(titles()).toEqual([]);
    expect(storage.records.size).toBe(0);
  });

  it('모두 지우면 목록과 저장소가 함께 빈다', async () => {
    const { storage, env, book, chat, reset } = setup();
    await book.switchOwner('guest');
    book.record(chat([user('하나')]));
    reset();
    book.record(chat([user('둘')]));
    book.removeAll();
    env.epoch += 1;
    book.record(chat([]));
    await storage.settle();
    expect(book.getState().talks).toEqual([]);
    expect(storage.records.size).toBe(0);
    expect(storage.indexOf('guest').talks).toEqual([]);
  });

  it('다시 연 직후에는 저장하지 않아, 저장한 정한 값을 빈 값으로 덮지 않는다', async () => {
    const { storage, env, book, chat, reset } = setup();
    await book.switchOwner('guest');
    const decided = { region: 'yeongju' };
    book.record(chat([user('하나')], { decided }));
    reset();
    await storage.settle();
    const found = await book.load('t1');
    if (!found) throw new Error('없음');
    expect(found.decided).toEqual(decided);
    env.epoch += 1;
    // 지난 날짜처럼 지금 앱과 달라 일부가 빠진 값으로 연다.
    const opened = chat(found.messages, { decided: {} });
    const save = vi.spyOn(storage.api, 'saveTalk');
    book.adopt(found, opened);
    book.record({ ...opened, decided: {} });
    await storage.settle();
    expect(save).not.toHaveBeenCalled();
    expect(storage.records.get('guest/t1')?.decided).toEqual(decided);
  });

  it('말이 같아도 정한 값이 달라지면 다시 저장하고 목록 순서는 그대로 둔다', async () => {
    const { storage, book, chat, reset, titles } = setup();
    await book.switchOwner('guest');
    const talking = chat([user('하나')]);
    book.record(talking);
    const { updatedAt } = book.getState().talks[0];
    book.record({ ...talking, decided: { companion: 'whole_family' } });
    await storage.settle();
    expect(storage.records.get('guest/t1')?.decided).toEqual({ companion: 'whole_family' });
    expect(book.getState().talks[0].updatedAt).toBe(updatedAt);
    reset();
    book.record(chat([user('둘')]));
    expect(titles()).toEqual(['둘', '하나']);
  });
});
