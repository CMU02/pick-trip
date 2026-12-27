import { REGIONS } from '../constants/regions';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { Content } from '../types/content';
import type { DamiHistoryTurn, DamiReply } from '../types/dami';
import type { DecidedValues, TalkRecord, TalkSummary } from '../types/talk';
import type { DamiSnapshot } from './damiChanges';
import { mentionedPlaces } from './mapAnswer';
import { toDateString } from './tripDate';
import type { Decided } from './tripDecided';

// 지난 대화를 저장하고 다시 열 때의 판단만 모았다.

export const MAX_TALKS = 30;

export const INTERRUPTED_TEXT = '답을 받지 못했어요. 다시 보내 주세요.';

// 사용자가 한 마디도 하지 않은 대화는 목록에 남기지 않는다.
export function summarizeTalk(
  messages: DamiChatMessage[],
): Omit<TalkSummary, 'id' | 'createdAt' | 'updatedAt'> | null {
  const first = messages.find((message) => message.role === 'user');
  if (first?.role !== 'user') return null;
  const places = [...mentionedPlaces(messages).values()];
  const regionId = talkRegionId(messages);
  // 옆에 적는 지역과 어긋나지 않게 그 지역의 사진을 쓴다.
  const local = regionId ? places.filter((place) => place.regionId === regionId) : places;
  const cover = local.find((place) => place.imageUrl?.trim()) ?? local[0];
  return {
    title: first.text.replace(/\s+/g, ' ').trim(),
    regionId,
    placeCount: places.length,
    thumb: cover ? { imageUrl: cover.imageUrl, category: cover.category } : null,
  };
}

// 이 대화가 이야기한 지역. 가장 최근에 한 지역만 추천한 답을 따른다.
export function talkRegionId(messages: DamiChatMessage[]): string | null {
  for (const message of messages.toReversed()) {
    const regions = new Set([...mentionedPlaces([message]).values()].map((c) => c.regionId));
    if (regions.size === 1) return [...regions][0];
  }
  return null;
}

export const sortTalks = (talks: TalkSummary[]): TalkSummary[] =>
  [...talks].sort((a, b) => b.updatedAt - a.updatedAt);

// 새로 넣거나 바꾼 뒤 최근 것부터 30개만 남긴다. dropped는 저장소에서도 지울 대화다.
export function putTalks(
  talks: TalkSummary[],
  added: TalkSummary[],
): { talks: TalkSummary[]; dropped: string[] } {
  const ids = new Set(added.map((talk) => talk.id));
  const sorted = sortTalks([...added, ...talks.filter((talk) => !ids.has(talk.id))]);
  return {
    talks: sorted.slice(0, MAX_TALKS),
    dropped: sorted.slice(MAX_TALKS).map((talk) => talk.id),
  };
}

// 대화에 함께 저장할 정한 값
export function decidedValuesOf(s: DamiSnapshot, decided: Decided): DecidedValues {
  const [region] = s.selectedRegions;
  const { tripDate, companion, dayStartTimesByDay: times } = s;
  return {
    ...(decided.region && region ? { region } : {}),
    ...(decided.tripDate && tripDate
      ? { tripDate: { startDate: toDateString(tripDate.startDate), nights: tripDate.nights } }
      : {}),
    ...(decided.companion && companion ? { companion } : {}),
    ...(decided.departTime && Object.keys(times).length ? { departTimes: times } : {}),
  };
}

// 다시 연 대화에서 정한 값. 그 뒤로 바뀐 값은 정한 것으로 보지 않는다.
export function decidedFrom(saved: DecidedValues | undefined, now: DamiSnapshot): Decided {
  const current = decidedValuesOf(now, {
    region: true,
    tripDate: true,
    companion: true,
    departTime: true,
  });
  // 저장본이 깨졌어도 다르다고만 본다.
  const same = (key: keyof DecidedValues) =>
    current[key] !== undefined && JSON.stringify(saved?.[key]) === JSON.stringify(current[key]);
  return {
    region: same('region'),
    tripDate: same('tripDate'),
    companion: same('companion'),
    departTime: same('departTimes'),
  };
}

export interface RestoredTalk {
  messages: DamiChatMessage[];
  turns: DamiHistoryTurn[];
  companionNote: string | null;
  lastReply: DamiReply | null;
}

// 저장한 대화를 다시 열 때의 모양. 그 뒤로 여행이 달라졌을 수 있어 되돌리기는 걷고,
// 지금 지역의 지도에서도 추천한 곳이 핀으로 남도록 답의 지역을 지금 여행에 맞춘다.
export function restoreTalk(
  { messages, turns, companionNote }: Pick<TalkRecord, 'messages' | 'turns' | 'companionNote'>,
  tripRegionId: string | null,
): RestoredTalk {
  const restored = messages.map((message): DamiChatMessage => {
    if (message.role !== 'dami') return message;
    const { change } = message;
    return {
      ...message,
      regionId: tripRegionId,
      change: change && change.undo !== 'undone' ? { ...change, undo: 'expired' } : change,
    };
  });
  // 답을 받다가 앱이 꺼졌거나 새 일정으로 넘어간 대화다.
  const last = restored.at(-1);
  if (last?.role === 'user') {
    restored.push({
      role: 'dami-local',
      mood: 'sad',
      text: INTERRUPTED_TEXT,
      actions: [{ kind: 'retry', text: last.text }],
    });
  }
  const lastReply = restored.findLast((message) => message.role === 'dami');
  return {
    messages: restored,
    turns,
    companionNote,
    lastReply: lastReply?.role === 'dami' ? lastReply.reply : null,
  };
}

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

// 서머타임이 있는 곳에서도 어긋나지 않게 하루 차이를 반올림한다.
const daysAgo = (time: number, now: number) =>
  Math.round((startOfDay(now) - startOfDay(time)) / (24 * 60 * 60 * 1000));

export interface TalkGroup {
  title: '오늘' | '어제' | '이전';
  talks: TalkSummary[];
}

export function groupTalks(talks: TalkSummary[], now: number): TalkGroup[] {
  const titleOf = (talk: TalkSummary): TalkGroup['title'] => {
    const days = daysAgo(talk.updatedAt, now);
    if (days <= 0) return '오늘';
    return days === 1 ? '어제' : '이전';
  };
  return (['오늘', '어제', '이전'] as const).flatMap((title) => {
    const group = talks.filter((talk) => titleOf(talk) === title);
    return group.length ? [{ title, talks: group }] : [];
  });
}

function clock(time: number): string {
  const date = new Date(time);
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours < 12 ? '오전' : '오후'} ${hours % 12 || 12}:${minutes}`;
}

function dayOf(time: number, now: number): string {
  const date = new Date(time);
  const day = `${date.getMonth() + 1}월 ${date.getDate()}일`;
  return date.getFullYear() === new Date(now).getFullYear()
    ? day
    : `${date.getFullYear()}년 ${day}`;
}

// 목록 한 줄의 시간. 묶음 제목이 날짜를 말해 주는 오늘·어제는 시각만 적는다.
export const talkTimeLabel = (time: number, now: number): string =>
  daysAgo(time, now) <= 1 ? clock(time) : dayOf(time, now);

// 연 대화 맨 위의 시간. "어제 오전 11:05"
export function talkStartLabel(time: number, now: number): string {
  const days = daysAgo(time, now);
  const day = days <= 0 ? '오늘' : days === 1 ? '어제' : dayOf(time, now);
  return `${day} ${clock(time)}`;
}

export const regionNameOf = (regionId: string | null | undefined): string | null =>
  REGIONS.find((region) => region.id === regionId)?.name ?? null;

// "하동 · 추천 6곳 · 오후 3:10"
export function talkMetaLabel(
  talk: TalkSummary,
  { now, waiting }: { now: number; waiting: boolean },
): string {
  const region = regionNameOf(talk.regionId);
  const parts = waiting
    ? [region, '답을 기다리는 중']
    : [
        region,
        talk.placeCount ? `추천 ${talk.placeCount}곳` : '추천 없음',
        talkTimeLabel(talk.updatedAt, now),
      ];
  return parts.filter(Boolean).join(' · ');
}

// 연 대화가 지금 여행과 다른 지역이면 그 지역. 여행 지역을 아직 정하지 않았으면 다른 지역이 아니다.
export function otherTalkRegion(
  messages: DamiChatMessage[],
  tripRegionId: string | null,
): { id: string; name: string } | null {
  const id = talkRegionId(messages);
  const name = regionNameOf(id);
  return id && name && tripRegionId && id !== tripRegionId ? { id, name } : null;
}

// Date는 JSON에서 문자열이 되어 되살릴 수 없으므로 표시를 달아 둔다.
const DATE_KEY = '$date';
// 같은 장소가 답·부품·버튼에 겹쳐 실린다. 휴대폰 저장 공간이 좁아 한 번만 적고 id로 가리킨다.
const PLACE_KEY = '$place';

const isContent = (value: unknown): value is Content =>
  value !== null &&
  typeof value === 'object' &&
  ['id', 'regionId', 'name', 'latitude', 'longitude'].every((key) => key in value);

// 다시 연 대화는 되돌리지 않으므로, 되돌리는 데만 쓰는 바구니 사본은 저장하지 않는다.
const withoutUndoCopy = (message: DamiChatMessage): DamiChatMessage => {
  if (message.role !== 'dami' || !message.change || message.change.undo === 'undone') {
    return message;
  }
  const { before, after } = message.change;
  return {
    ...message,
    change: {
      ...message.change,
      before: { ...before, basketItems: [] },
      after: { ...after, basketItems: [] },
    },
  };
};

export function packTalk(talk: TalkRecord): string {
  const places: Record<string, Content> = {};
  const body = JSON.stringify(
    { ...talk, messages: talk.messages.map(withoutUndoCopy) },
    function (this: Record<string, unknown>, key, encoded) {
      // toJSON을 거치기 전의 값은 this에만 남아 있다.
      const raw = this[key];
      if (raw instanceof Date) return { [DATE_KEY]: raw.getTime() };
      if (!isContent(raw)) return encoded;
      places[raw.id] ??= raw;
      return { [PLACE_KEY]: raw.id };
    },
  );
  return JSON.stringify({ places, body });
}

export function unpackTalk(text: string): unknown {
  const { places, body } = JSON.parse(text) as { places: Record<string, Content>; body: string };
  return JSON.parse(body, (_key, value) => {
    if (value === null || typeof value !== 'object') return value;
    if (DATE_KEY in value) return new Date(value[DATE_KEY]);
    return PLACE_KEY in value ? places[value[PLACE_KEY]] : value;
  });
}
