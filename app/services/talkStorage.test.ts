import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TalkRecord } from '../types/talk';

const store = new Map<string, string>();
const setItem = vi.fn(async (key: string, value: string) => {
  store.set(key, value);
});
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => setItem(key, value),
    removeItem: async (key: string) => {
      store.delete(key);
    },
    multiRemove: async (keys: string[]) => {
      for (const key of keys) store.delete(key);
    },
    getAllKeys: async () => [...store.keys()],
  },
}));

vi.mock('./apiClient', () => ({ apiClient: {} }));

const { deleteAllTalks, deleteTalk, loadTalk, loadTalkIndex, moveTalks, saveTalk } = await import(
  './talkStorage'
);

const record = (id: string, updatedAt: number): TalkRecord => ({
  id,
  title: `제목 ${id}`,
  regionId: null,
  placeCount: 0,
  thumb: null,
  createdAt: updatedAt,
  updatedAt,
  messages: [{ role: 'user', text: id }],
  turns: [],
  companionNote: null,
});
const summaryOf = ({ messages, turns, companionNote, ...summary }: TalkRecord) => summary;

async function put(owner: string, ...records: TalkRecord[]) {
  for (const [i, item] of records.entries()) {
    const talks = records.slice(0, i + 1).map(summaryOf);
    await saveTalk(owner, item, { currentId: item.id, talks }, []);
  }
}

beforeEach(() => {
  store.clear();
  setItem.mockImplementation(async (key, value) => {
    store.set(key, value);
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('talkStorage', () => {
  it('저장한 대화를 다시 읽고, 계정마다 따로 둔다', async () => {
    await put('a', record('1', 10));
    expect(await loadTalk('a', '1')).toEqual(record('1', 10));
    expect((await loadTalkIndex('a')).currentId).toBe('1');
    expect(await loadTalkIndex('b')).toEqual({ currentId: null, talks: [] });
    expect(await loadTalk('b', '1')).toBeNull();
  });

  it('목록이 깨졌으면 남은 대화로 다시 만들고, 깨진 대화는 건너뛴다', async () => {
    await put('a', record('1', 10), record('2', 20));
    const indexKey = [...store.keys()].find((key) => key.endsWith(':index')) ?? '';
    store.set(indexKey, '{"talks":');
    store.set(indexKey.replace(':index', ':talk:3'), '깨짐');
    expect((await loadTalkIndex('a')).talks.map((t) => t.id)).toEqual(['2', '1']);
    expect(await loadTalk('a', '3')).toBeNull();
  });

  it('지우면 목록과 대화가 함께 사라진다', async () => {
    await put('a', record('1', 10), record('2', 20));
    await deleteTalk('a', '1', { currentId: null, talks: [summaryOf(record('2', 20))] });
    expect((await loadTalkIndex('a')).talks.map((t) => t.id)).toEqual(['2']);
    expect(await loadTalk('a', '1')).toBeNull();
    await put('ab', record('9', 1));
    await deleteAllTalks('a');
    expect([...store.keys()].every((key) => key.includes(':ab:'))).toBe(true);
    expect(store.size).toBe(2);
  });

  it('로그인 전 대화를 계정으로 옮기고 원래 자리는 비운다', async () => {
    await put('me', record('1', 10));
    await put('guest', record('2', 20));
    await moveTalks('guest', 'me');
    expect((await loadTalkIndex('me')).talks.map((t) => t.id)).toEqual(['2', '1']);
    expect(await loadTalk('me', '2')).toEqual(record('2', 20));
    expect([...store.keys()].some((key) => key.includes(':guest:'))).toBe(false);
  });

  it('본문이 없는 대화는 옮기지 않고, 목록에 없는 대화를 이어 갈 대화로 두지 않는다', async () => {
    await put('guest', record('2', 20), record('3', 30));
    store.delete([...store.keys()].find((key) => key.endsWith(':talk:2')) ?? '');
    await moveTalks('guest', 'me');
    expect((await loadTalkIndex('me')).talks.map((t) => t.id)).toEqual(['3']);
    await deleteTalk('me', '9', { currentId: '9', talks: [] });
    expect((await loadTalkIndex('me')).currentId).toBeNull();
  });

  it('옮기다 실패하면 원래 대화를 지우지 않는다', async () => {
    await put('guest', record('2', 20));
    setItem.mockRejectedValue(new Error('full'));
    await expect(moveTalks('guest', 'me')).rejects.toThrow('full');
    expect(await loadTalk('guest', '2')).toEqual(record('2', 20));
    expect((await loadTalkIndex('guest')).talks).toHaveLength(1);
  });

  it('대화를 쓰지 못하면 목록도 바꾸지 않는다', async () => {
    setItem.mockRejectedValue(new Error('full'));
    await expect(put('a', record('1', 10))).rejects.toThrow('full');
    expect(await loadTalkIndex('a')).toEqual({ currentId: null, talks: [] });
  });
});
