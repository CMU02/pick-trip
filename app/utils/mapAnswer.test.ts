import { describe, expect, it, vi } from 'vitest';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { Content } from '../types/content';
import type { DamiReply } from '../types/dami';
import type { DamiPart } from '../types/damiSurface';
import {
  answerPins,
  latestExchange,
  latestMapAnswer,
  mapAnswerOf,
  mentionedPlaces,
} from './mapAnswer';

vi.mock('../services/apiClient', () => ({ apiClient: {} }));

const content = (id: string, latitude = 35.2, longitude = 127.7): Content =>
  ({ id, regionId: 'hadong', name: `장소${id}`, latitude, longitude }) as Content;
const place = (id: string, latitude?: number, longitude?: number) => ({
  content: content(id, latitude, longitude),
  reason: `이유${id}`,
});

const reply = (
  places: DamiReply['places'],
  parts?: DamiPart[],
  surfacePlaces: DamiReply['places'] = [],
): DamiReply => ({
  text: '답',
  mood: 'neutral',
  places,
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: [],
  step: null,
  companionNote: null,
  surface: parts
    ? {
        surfaceId: 's',
        parts,
        places: Object.fromEntries(surfacePlaces.map((p) => [p.content.id, p])),
        compareFacts: {},
        trip: { startDate: null, nights: null, companion: null, travelModes: [] },
      }
    : null,
});

const card = (...placeIds: string[]): DamiPart => ({ kind: 'PlaceCard', id: 'c', placeIds });
const compare = (a: string, b: string): DamiPart => ({
  kind: 'PlaceCompare',
  id: 'p',
  placeIds: [a, b],
  recommendId: null,
  reason: null,
});
// 변경 카드는 여기서 읽지 않는다.
const dami = (value: DamiReply) => ({ role: 'dami', reply: value }) as DamiChatMessage;
const failure: DamiChatMessage = { role: 'dami-local', text: '실패', mood: 'sad', actions: [] };
const user = (text: string): DamiChatMessage => ({ role: 'user', text });

const summary = (list: { content: Content; number: number | null }[] | undefined) =>
  list?.map((p) => [p.content.id, p.number]);

describe('mapAnswerOf', () => {
  it('고정 목록, PlaceCard, 비교 순으로 번호를 매기고 좌표 없는 곳은 건너뛴다', () => {
    const all = [place('a'), place('b', 0, 0), place('c'), place('d'), place('e', Number.NaN)];
    const answer = mapAnswerOf(
      reply(all, [card('c', 'b', 'c'), compare('d', 'c'), compare('e', 'x')], all),
    );
    expect(summary(answer?.cards)).toEqual([
      ['a', 1],
      ['c', 2],
      ['b', null],
    ]);
    expect(summary(answer?.compared)).toEqual([
      ['d', 3],
      ['c', 2],
      ['e', null],
    ]);
    expect(answerPins(answer).map((p) => [p.id, p.number])).toEqual([
      ['a', 1],
      ['c', 2],
      ['d', 3],
    ]);
  });

  it('surface가 없으면 답의 장소를 쓰고, 범위 밖 좌표에는 번호를 주지 않는다', () => {
    const answer = mapAnswerOf(reply([place('a', 95, 127), place('b'), place('b')]));
    expect(summary(answer?.cards)).toEqual([
      ['a', null],
      ['b', 1],
    ]);
    expect(answer?.compared).toEqual([]);
  });

  it('장소가 없으면 null', () => {
    expect(mapAnswerOf(reply([]))).toBeNull();
    expect(answerPins(null)).toEqual([]);
  });
});

describe('latestMapAnswer', () => {
  const hadong = { mapRegionId: 'hadong' };

  it('뒤에 장소 없는 답이나 실패가 와도 마지막 장소 답을 남긴다', () => {
    const withPlace = reply([place('a')]);
    const messages = [dami(withPlace), user('또'), dami(reply([])), failure];
    expect(latestMapAnswer(messages, hadong)?.reply).toBe(withPlace);
    expect(latestMapAnswer([user('안녕')], hadong)).toBeNull();
  });

  const inRegion = (id: string, regionId: string) => {
    const { content: base, reason } = place(id);
    return { content: { ...base, regionId }, reason };
  };
  const first = reply([inRegion('a', 'hadong')]);
  const second = reply([inRegion('b', 'yeongju')]);
  const answered = (value: DamiReply, regionId: string | null, change?: [string, string]) =>
    ({
      role: 'dami',
      reply: value,
      regionId,
      change: change && {
        before: { selectedRegions: [change[0]] },
        after: { selectedRegions: [change[1]] },
      },
    }) as unknown as DamiChatMessage;
  const start = [user('추천'), answered(first, 'hadong'), user('영주로 바꿔 줘')];
  const shown = (messages: DamiChatMessage[], mapRegionId: string, moving = false) =>
    latestMapAnswer(messages, { mapRegionId, moving })?.reply;

  it('지역을 옮길지 묻는 동안과 그대로 두기로 한 뒤에는 앞 답의 핀을 지킨다', () => {
    const asked = [...start, answered(second, 'hadong')];
    const kept: DamiChatMessage = {
      role: 'dami-local',
      text: '그대로 둘게요.',
      mood: 'neutral',
      actions: [],
    };
    expect(shown(asked, 'hadong', true)).toBe(first);
    expect(shown([...asked, kept], 'hadong')).toBe(first);
    expect(shown([...asked, kept, user('또'), answered(second, 'hadong')], 'hadong')).toBe(second);
  });

  it('지역이 바뀌면 앞 지역의 답은 걷고, 되돌리면 그 지역의 답이 다시 나온다', () => {
    expect(shown(start, 'yeongju')).toBeUndefined();
    expect(shown(start, 'hadong')).toBe(first);
    const moved = [...start, answered(second, 'hadong', ['hadong', 'yeongju'])];
    expect(shown(moved, 'yeongju')).toBe(second);
    expect(shown(moved, 'hadong')).toBe(first);
  });

  it('지역이 그대로면 담이가 다른 지역을 추천한 답도 띄운다', () => {
    expect(shown([answered(second, 'hadong')], 'hadong')).toBe(second);
    // 여행 지역을 정하기 전에는 지도가 첫 지역을 보여 준다.
    expect(shown([answered(second, null)], 'hadong')).toBe(second);
  });

  it('지역이 바뀌어도 새 지역의 곳이 섞여 있으면 남긴다', () => {
    const mixed = reply([inRegion('a', 'hadong'), inRegion('b', 'yeongju')]);
    expect(shown([answered(mixed, 'hadong')], 'yeongju')).toBe(mixed);
  });
});

describe('latestExchange', () => {
  it('마지막 사용자 말과 그 뒤의 말풍선을 돌려준다', () => {
    const last = dami(reply([]));
    expect(latestExchange([user('1'), failure, user('2'), last, failure])).toEqual({
      question: '2',
      replies: [last, failure],
    });
  });

  it('사용자 말이 없으면 전부 답이다', () => {
    expect(latestExchange([failure])).toEqual({ question: null, replies: [failure] });
  });
});

describe('mentionedPlaces', () => {
  it('답의 장소와 부품에만 나온 장소를 모두 모은다', () => {
    const places = mentionedPlaces([
      { role: 'user', text: '질문' },
      dami(reply([place('1')], [compare('2', '3')], [place('2'), place('3')])),
      failure,
      dami(reply([place('4')])),
    ]);
    expect([...places.keys()]).toEqual(['1', '2', '3', '4']);
  });
});
