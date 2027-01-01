import { describe, expect, it, vi } from 'vitest';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { Content } from '../types/content';
import type { DamiReply } from '../types/dami';
import type { TalkRecord, TalkSummary } from '../types/talk';
import type { DamiChange, DamiSnapshot } from './damiChanges';
import {
  decidedFrom,
  decidedValuesOf,
  groupTalks,
  INTERRUPTED_TEXT,
  MAX_TALKS,
  otherTalkRegion,
  packTalk,
  putTalks,
  restoreTalk,
  summarizeTalk,
  talkMetaLabel,
  talkStartLabel,
  unpackTalk,
} from './talks';
import { type Decided, NOTHING_DECIDED } from './tripDecided';

vi.mock('../services/apiClient', () => ({ apiClient: {} }));

const place = (id: string, regionId = 'hadong', imageUrl: string | null = null) =>
  ({ id, regionId, name: `장소${id}`, category: 'culture', imageUrl }) as Content;

const reply = (...contents: Content[]) =>
  ({
    text: '좋아요',
    mood: 'happy',
    places: contents.map((content) => ({ content, reason: '' })),
    surface: null,
  }) as unknown as DamiReply;

const user = (text: string): DamiChatMessage => ({ role: 'user', text });
const dami = (
  value: DamiReply,
  over: Partial<Extract<DamiChatMessage, { role: 'dami' }>> = {},
): DamiChatMessage => ({ role: 'dami', reply: value, change: null, ...over });

const talk = (id: string, updatedAt: number, over: Partial<TalkSummary> = {}): TalkSummary => ({
  id,
  title: id,
  regionId: 'hadong',
  placeCount: 3,
  thumb: null,
  createdAt: updatedAt,
  updatedAt,
  ...over,
});

const at = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, day, hour, minute).getTime();

describe('summarizeTalk', () => {
  it('사용자가 말하지 않은 대화는 남기지 않는다', () => {
    expect(summarizeTalk([])).toBeNull();
    expect(
      summarizeTalk([{ role: 'dami-local', text: '언제요?', mood: 'thinking', actions: [] }]),
    ).toBeNull();
  });

  it('처음 보낸 말을 한 줄 제목으로 쓰고 추천한 곳을 겹치지 않게 센다', () => {
    const summary = summarizeTalk([
      user('비 오는 날\n갈 만한 곳'),
      dami(reply(place('1'), place('2', 'hadong', 'https://a/2.jpg'))),
      user('더 있어?'),
      dami(reply(place('2', 'hadong', 'https://a/2.jpg'), place('3'))),
    ]);
    expect(summary).toEqual({
      title: '비 오는 날 갈 만한 곳',
      regionId: 'hadong',
      placeCount: 3,
      // 사진이 있는 곳을 앞세운다
      thumb: { imageUrl: 'https://a/2.jpg', category: 'culture' },
    });
  });

  it('지역은 한 지역만 추천한 가장 최근 답을 따르고, 추천이 없으면 비운다', () => {
    expect(
      summarizeTalk([
        user('a'),
        dami(reply(place('1', 'hadong'))),
        dami(reply(place('2', 'yeongju'))),
        dami(reply(place('3', 'hadong'), place('4', 'yecheon'))),
        dami(reply()),
      ])?.regionId,
    ).toBe('yeongju');
    expect(summarizeTalk([user('a'), dami(reply())])).toMatchObject({
      regionId: null,
      placeCount: 0,
      thumb: null,
    });
  });
});

it('사진은 목록에 적는 지역의 것을 쓴다', () => {
  const summary = summarizeTalk([
    user('a'),
    dami(reply(place('1', 'hadong', 'https://a/1.jpg'))),
    dami(reply(place('2', 'yeongju', 'https://a/2.jpg'))),
  ]);
  expect(summary).toMatchObject({ regionId: 'yeongju', thumb: { imageUrl: 'https://a/2.jpg' } });
});

describe('putTalks', () => {
  it('같은 대화는 바꿔 넣고 최근 것부터 30개만 남긴다', () => {
    const talks = Array.from({ length: MAX_TALKS }, (_, i) => talk(`t${i}`, 100 - i));
    const same = putTalks(talks, [talk('t5', 500)]);
    expect(same.talks).toHaveLength(MAX_TALKS);
    expect(same.talks[0].id).toBe('t5');
    expect(same.dropped).toEqual([]);

    const added = putTalks(talks, [talk('new', 500)]);
    expect(added.talks).toHaveLength(MAX_TALKS);
    expect(added.dropped).toEqual([`t${MAX_TALKS - 1}`]);
  });
});

describe('restoreTalk', () => {
  const change = (undo: DamiChange['undo']) => ({ undo, rows: [] }) as unknown as DamiChange;
  const restore = (messages: DamiChatMessage[], region: string | null = 'hadong') =>
    restoreTalk({ messages, turns: [], companionNote: null }, region);

  it('되돌리기는 걷고, 이미 되돌린 카드는 그대로 둔다', () => {
    const { messages } = restore([
      user('a'),
      dami(reply(), { change: change('available') }),
      dami(reply(), { change: change('undone') }),
    ]);
    expect(messages.map((m) => (m.role === 'dami' ? m.change?.undo : null))).toEqual([
      null,
      'expired',
      'undone',
    ]);
  });

  it('마지막 답은 대화 안의 답과 같은 객체다', () => {
    const { messages, lastReply } = restore([user('a'), dami(reply(place('1'))), dami(reply())]);
    const last = messages.at(-1);
    expect(last?.role === 'dami' && last.reply).toBe(lastReply);
  });

  it('답을 받지 못한 말에는 다시 보내기를 붙인다', () => {
    const { messages } = restore([user('a'), dami(reply()), user('b')]);
    expect(messages.at(-1)).toEqual({
      role: 'dami-local',
      mood: 'sad',
      text: INTERRUPTED_TEXT,
      actions: [{ kind: 'retry', text: 'b' }],
    });
  });

  it('답의 지역을 지금 여행에 맞춘다', () => {
    const { messages } = restore([user('a'), dami(reply(), { regionId: 'yeongju' })], 'hadong');
    expect(messages[1]).toMatchObject({ regionId: 'hadong' });
  });
});

describe('시간 표시', () => {
  const now = at(12, 26, 15, 30);

  it('오늘·어제·이전으로 묶고 빈 묶음은 뺀다', () => {
    const groups = groupTalks(
      [
        talk('a', at(12, 26, 0, 1)),
        talk('b', at(12, 25, 23, 59)),
        talk('c', at(12, 25, 0, 0)),
        talk('d', at(12, 24, 23, 59)),
      ],
      now,
    );
    expect(groups.map((g) => [g.title, g.talks.map((t) => t.id)])).toEqual([
      ['오늘', ['a']],
      ['어제', ['b', 'c']],
      ['이전', ['d']],
    ]);
    expect(groupTalks([talk('d', at(1, 1))], now).map((g) => g.title)).toEqual(['이전']);
  });

  it('휴대폰 시계를 뒤로 돌려 앞선 시간이 되어도 오늘로 묶는다', () => {
    expect(groupTalks([talk('a', at(12, 28))], now).map((g) => g.title)).toEqual(['오늘']);
  });

  it('오늘·어제는 시각, 그 전은 날짜, 다른 해는 연도까지 적는다', () => {
    const meta = (updatedAt: number, over: Partial<TalkSummary> = {}) =>
      talkMetaLabel(talk('a', updatedAt, over), { now, waiting: false });
    expect(meta(at(12, 26, 15, 10))).toBe('하동 · 추천 3곳 · 오후 3:10');
    expect(meta(at(12, 25, 0, 5))).toBe('하동 · 추천 3곳 · 오전 12:05');
    expect(meta(at(12, 26, 12, 0))).toBe('하동 · 추천 3곳 · 오후 12:00');
    expect(meta(at(12, 9), { regionId: null, placeCount: 0 })).toBe('추천 없음 · 12월 9일');
    expect(meta(at(12, 9, 0, 0, 2025))).toBe('하동 · 추천 3곳 · 2025년 12월 9일');
  });

  it('답을 기다리는 대화는 시간 대신 그렇게 적는다', () => {
    expect(talkMetaLabel(talk('a', now), { now, waiting: true })).toBe('하동 · 답을 기다리는 중');
  });

  it('연 대화 맨 위에는 날짜와 시각을 함께 적는다', () => {
    expect(talkStartLabel(at(12, 25, 11, 5), now)).toBe('어제 오전 11:05');
    expect(talkStartLabel(at(12, 9, 20, 42), now)).toBe('12월 9일 오후 8:42');
  });
});

describe('otherTalkRegion', () => {
  const messages = [user('a'), dami(reply(place('1', 'yeongju')))];

  it('지금 여행과 다른 지역만 알려 준다', () => {
    expect(otherTalkRegion(messages, 'hadong')).toEqual({ id: 'yeongju', name: '영주' });
    expect(otherTalkRegion(messages, 'yeongju')).toBeNull();
  });

  it('여행 지역이나 추천이 없으면 다른 지역이 아니다', () => {
    expect(otherTalkRegion(messages, null)).toBeNull();
    expect(otherTalkRegion([user('a'), dami(reply())], 'hadong')).toBeNull();
  });
});

describe('packTalk', () => {
  const full = (id: string) => ({ ...place(id), latitude: 35, longitude: 127 });
  const record = (messages: DamiChatMessage[]): TalkRecord => ({
    ...talk('a', 1),
    messages,
    turns: [],
    companionNote: '친구들과',
  });

  it('깊이 든 Date와 겹쳐 실린 장소까지 그대로 되살린다', () => {
    const shared = full('1');
    const saved = record([
      user('2026-12-26T00:00:00.000Z'),
      dami(reply(shared, full('2')), {
        frozenConditions: {
          tripDate: { startDate: new Date(2026, 11, 26), nights: 1, durationType: '1night' },
        } as never,
      }),
      {
        role: 'dami-local',
        text: '두 곳',
        mood: 'thinking',
        actions: [{ kind: 'addPlaces', contents: [shared] }],
      },
    ]);
    const text = packTalk(saved);
    expect(unpackTalk(text)).toEqual(saved);
    expect(text.split('장소1')).toHaveLength(2);
  });

  it('신고 표시는 저장했다 다시 열어도 남고, 표시가 없는 옛 대화도 그대로 열린다', () => {
    const reopen = (messages: DamiChatMessage[]) =>
      restoreTalk(unpackTalk(packTalk(record(messages))) as TalkRecord, 'hadong').messages;
    const [, reported] = reopen([user('a'), dami(reply(), { reported: true })]);
    expect(reported).toMatchObject({ role: 'dami', reported: true });
    const [, old] = reopen([user('a'), dami(reply())]);
    expect(old).toMatchObject({ role: 'dami', reply: { text: '좋아요' } });
    expect(old).not.toHaveProperty('reported');
  });

  it('되돌리는 데만 쓰는 바구니 사본은 빼고, 되돌린 카드의 것은 남긴다', () => {
    const snapshot = { selectedRegions: ['hadong'], basketItems: [{ contentId: 'b1' }] };
    const of = (undo: DamiChange['undo']) =>
      dami(reply(), {
        change: { undo, rows: [], before: snapshot, after: snapshot } as unknown as DamiChange,
      });
    const { messages } = unpackTalk(
      packTalk(record([of('available'), of('undone')])),
    ) as TalkRecord;
    const kept = messages.map((m) => m.role === 'dami' && m.change?.before.basketItems.length);
    expect(kept).toEqual([0, 1]);
  });
});

describe('정한 값 저장', () => {
  const all: Decided = { region: true, tripDate: true, companion: true, departTime: true };
  const trip = (over: Partial<DamiSnapshot> = {}): DamiSnapshot => ({
    selectedRegions: ['yeongju'],
    tripDate: { startDate: new Date(2027, 0, 11), nights: 1, durationType: '1night' },
    dayStartTimesByDay: { 1: '10:00' },
    companion: 'whole_family',
    stylePrefs: [],
    travelModes: ['CAR'],
    startContentId: null,
    basketItems: [],
    ...over,
  });

  it('정한 것만 담고 날짜는 문자열로 적는다', () => {
    expect(decidedValuesOf(trip(), all)).toEqual({
      region: 'yeongju',
      tripDate: { startDate: '2027-01-11', nights: 1 },
      companion: 'whole_family',
      departTimes: { 1: '10:00' },
    });
    expect(decidedValuesOf(trip(), NOTHING_DECIDED)).toEqual({});
    expect(
      decidedValuesOf(
        trip({ selectedRegions: [], tripDate: null, companion: null, dayStartTimesByDay: {} }),
        all,
      ),
    ).toEqual({});
  });

  it('저장한 값이 지금 앱의 값과 같은 것만 정한 것으로 본다', () => {
    const saved = JSON.parse(JSON.stringify(decidedValuesOf(trip(), all)));
    expect(decidedFrom(saved, trip())).toEqual(all);
    const later = trip({
      tripDate: { startDate: new Date(2027, 0, 12), nights: 1, durationType: '1night' },
    });
    expect(decidedFrom(saved, later)).toEqual({ ...all, tripDate: false });
    expect(decidedFrom(saved, trip({ dayStartTimesByDay: {} }))).toEqual({
      ...all,
      departTime: false,
    });
  });

  it('restore_withoutDecided_none: 기록이 없거나 깨졌으면 아무것도 정하지 않은 것으로 본다', () => {
    const empty = trip({
      selectedRegions: [],
      tripDate: null,
      companion: null,
      dayStartTimesByDay: {},
    });
    for (const saved of [undefined, null, 'x', {}, { tripDate: null, departTimes: null }]) {
      expect(decidedFrom(saved as never, trip())).toEqual(NOTHING_DECIDED);
      expect(decidedFrom(saved as never, empty)).toEqual(NOTHING_DECIDED);
    }
  });
});
