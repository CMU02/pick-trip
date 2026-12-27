import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TalkIndex, TalkRecord, TalkSummary } from '../types/talk';
import { MAX_TALKS, packTalk, putTalks, sortTalks, unpackTalk } from '../utils/talks';

// 담이와 나눈 대화는 이 휴대폰에만 둔다. 대화마다 키를 나눠, 한 마디 할 때마다 전체를 다시 쓰지 않는다.
const PREFIX = 'pick-trip:talks:v1';
const indexKey = (owner: string) => `${PREFIX}:${owner}:index`;
const talkPrefix = (owner: string) => `${PREFIX}:${owner}:talk:`;
const talkKey = (owner: string, id: string) => `${talkPrefix(owner)}${id}`;

const EMPTY: TalkIndex = { currentId: null, talks: [] };

// 목록과 대화를 따로 쓰므로, 작업이 끼어들면 서로 어긋난다. 부른 순서대로 하나씩 한다.
let lastJob: Promise<unknown> = Promise.resolve();

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const result = lastJob.then(job);
  lastJob = result.catch(() => {});
  return result;
}

const isSummary = (value: unknown): value is TalkSummary => {
  const talk = value as Partial<TalkSummary> | null;
  return (
    typeof talk?.id === 'string' &&
    typeof talk.title === 'string' &&
    typeof talk.updatedAt === 'number' &&
    typeof talk.createdAt === 'number'
  );
};

function parseIndex(raw: string): TalkIndex | null {
  try {
    const value = JSON.parse(raw) as Partial<TalkIndex> | null;
    if (!Array.isArray(value?.talks) || !value.talks.every(isSummary)) return null;
    const { currentId, talks } = value;
    return { currentId: talks.find((talk) => talk.id === currentId)?.id ?? null, talks };
  } catch {
    return null;
  }
}

function parseTalk(raw: string | null): TalkRecord | null {
  if (!raw) return null;
  try {
    const value = unpackTalk(raw) as TalkRecord;
    return isSummary(value) && Array.isArray(value.messages) && Array.isArray(value.turns)
      ? value
      : null;
  } catch {
    return null;
  }
}

const toSummary = ({
  id,
  title,
  regionId,
  placeCount,
  thumb,
  createdAt,
  updatedAt,
}: TalkRecord): TalkSummary => ({ id, title, regionId, placeCount, thumb, createdAt, updatedAt });

async function talkKeys(owner: string): Promise<string[]> {
  const keys = await AsyncStorage.getAllKeys();
  return keys.filter((key) => key.startsWith(talkPrefix(owner)));
}

// 목록이 깨졌으면 남아 있는 대화들로 다시 만든다.
async function rebuildIndex(owner: string): Promise<TalkIndex> {
  const talks: TalkSummary[] = [];
  for (const key of await talkKeys(owner)) {
    const talk = parseTalk(await AsyncStorage.getItem(key));
    if (talk) talks.push(toSummary(talk));
  }
  return { currentId: null, talks: sortTalks(talks).slice(0, MAX_TALKS) };
}

async function readIndex(owner: string): Promise<TalkIndex> {
  const raw = await AsyncStorage.getItem(indexKey(owner));
  if (raw === null) return EMPTY;
  return parseIndex(raw) ?? rebuildIndex(owner);
}

const writeIndex = (owner: string, index: TalkIndex) =>
  AsyncStorage.setItem(indexKey(owner), JSON.stringify(index));

async function removeTalks(owner: string, ids: string[]) {
  if (ids.length) await AsyncStorage.multiRemove(ids.map((id) => talkKey(owner, id)));
}

export const loadTalkIndex = (owner: string) => enqueue(() => readIndex(owner));

export const saveTalkIndex = (owner: string, index: TalkIndex) =>
  enqueue(() => writeIndex(owner, index));

export const loadTalk = (owner: string, id: string) =>
  enqueue(async () => parseTalk(await AsyncStorage.getItem(talkKey(owner, id))));

// 대화를 먼저 써서, 도중에 꺼져도 목록에 열리지 않는 줄이 남지 않게 한다.
export const saveTalk = (owner: string, talk: TalkRecord, index: TalkIndex, dropped: string[]) =>
  enqueue(async () => {
    await AsyncStorage.setItem(talkKey(owner, talk.id), packTalk(talk));
    await writeIndex(owner, index);
    await removeTalks(owner, dropped);
  });

export const deleteTalk = (owner: string, id: string, index: TalkIndex) =>
  enqueue(async () => {
    await writeIndex(owner, index);
    await removeTalks(owner, [id]);
  });

export const deleteAllTalks = (owner: string) =>
  enqueue(async () => {
    await AsyncStorage.multiRemove([indexKey(owner), ...(await talkKeys(owner))]);
  });

// 로그인하기 전에 나눈 대화를 로그인한 계정으로 옮긴다. 다 옮긴 뒤에 지워, 도중에 꺼져도 잃지 않는다.
export const moveTalks = (from: string, to: string) =>
  enqueue(async () => {
    const source = await readIndex(from);
    if (!source.talks.length) return;
    const target = await readIndex(to);
    const moved: TalkSummary[] = [];
    for (const talk of source.talks) {
      const raw = await AsyncStorage.getItem(talkKey(from, talk.id));
      if (!raw) continue;
      await AsyncStorage.setItem(talkKey(to, talk.id), raw);
      moved.push(talk);
    }
    const { talks, dropped } = putTalks(target.talks, moved);
    await writeIndex(to, { currentId: target.currentId, talks });
    await removeTalks(to, dropped);
    await AsyncStorage.removeItem(indexKey(from));
    await removeTalks(
      from,
      source.talks.map((talk) => talk.id),
    );
  });
