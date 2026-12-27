import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/apiClient', () => ({ apiClient: {} }));

import type { Content } from '../types/content';
import type { AnswerPlace, MapAnswer } from './mapAnswer';
import {
  findPeekPlace,
  formatEventPeriod,
  peekBackLabel,
  peekFacts,
  peekLeftBehind,
  peekMeta,
} from './placePeek';

const TODAY = '2026-12-26';

const content = (id: string, fields: Partial<Content> = {}): Content => ({
  id,
  regionId: 'hadong',
  name: id,
  category: 'culture',
  summary: '',
  address: '',
  imageUrl: null,
  images: [],
  indoor: false,
  latitude: 35,
  longitude: 127,
  useTime: null,
  restDate: null,
  parking: null,
  stayDuration: null,
  reservationRequired: null,
  visitorStats: null,
  eventStartDate: null,
  eventEndDate: null,
  ...fields,
});

const texts = (fields: Partial<Content>) =>
  peekFacts(content('a', fields), TODAY).map((fact) => fact.text);

describe('peekFacts 운영시간', () => {
  it.each([
    ['09:00~18:00', '09:00–18:00'],
    ['09:00 - 18:00', '09:00–18:00'],
    ['<b>이용시간</b> : 09:00～18:00', '09:00–18:00'],
    ['<p>운영시간<br/>10:00 ~ 19:00</p>', '10:00–19:00'],
    ['- 11:00~17:00 - 마지막 주문 16:45', '11:00–17:00 …'],
    ['하절기 09:00~18:00 / 동절기 09:00~17:00', '하절기 09:00–18:00 …'],
    ['상시 개방', '상시 개방'],
    ['가게마다 다름', '가게마다 다름'],
  ])('%s → %s', (raw, expected) => {
    expect(texts({ useTime: raw })).toEqual([expected]);
  });

  it('철마다 다르면 들어가는 만큼만 두고 더 있다고 알린다', () => {
    const [fact] = peekFacts(
      content('a', {
        useTime: '- 하절기(3월~10월) 10:00~18:00 (입장 마감 17:30) - 동절기(11월~2월) 10:00~17:00',
      }),
      TODAY,
    );
    expect(fact.text).toBe('하절기(3월~10월) 10:00–18:00 (입장 마감 17:30) …');
    expect(fact.accessibilityLabel).toContain('동절기(11월~2월) 10:00–17:00');
  });

  it('구분은 바로 뒤 시간에 붙인다', () => {
    expect(
      texts({ useTime: '[화요일~목요일]  - 11:30~14:00 [금요일] - 11:30~20:00[주말] - 휴게 있음' }),
    ).toEqual(['화요일~목요일 11:30–14:00 …']);
    expect(texts({ useTime: '09:00~18:00<br>※ 문의 필수' })).toEqual(['09:00–18:00 · ※ 문의 필수']);
  });

  it('빈 값은 사실로 치지 않는다', () => {
    expect(texts({ useTime: ' <br> ', restDate: '-', parking: '정보 없음' })).toEqual([]);
  });
});

describe('peekFacts 휴무·주차', () => {
  it.each([
    ['연중무휴', '연중무휴'],
    ['휴무일 없음', '연중무휴'],
    ['없음', '연중무휴'],
    ['매주 월요일', '매주 월요일 휴무'],
    ['휴무일 : 매주 월요일, 화요일', '매주 월요일, 화요일 휴무'],
    ['매월 첫째 주 월요일', '휴무: 매월 첫째 주 월요일'],
    ['월요일 휴무', '월요일 휴무'],
    ['매주 월요일(공휴일이면 다음 날)', '휴무: 매주 월요일(공휴일이면 다음 날)'],
  ])('휴무 %s → %s', (raw, expected) => {
    expect(texts({ restDate: raw })).toEqual([expected]);
  });

  it.each([
    ['가능', '주차 가능'],
    ['주차 가능', '주차 가능'],
    ['가능 (30대)', '주차 가능 (30대)'],
    ['불가', '주차 불가'],
    ['없음', '주차장 없음'],
    ['인근 공영 이용', '주차: 인근 공영 이용'],
  ])('주차 %s → %s', (raw, expected) => {
    expect(texts({ parking: raw })).toEqual([expected]);
  });
});

describe('formatEventPeriod', () => {
  it.each([
    ['2026-12-20', '2026-12-31', '12월 20–31일'],
    ['2026-12-24', '2027-01-05', '12월 24일–1월 5일'],
    ['2027-04-03', '2027-04-11', '2027년 4월 3–11일'],
    ['2026-04-03', '2026-04-11', '4월 3–11일 · 종료'],
    ['2026-12-26', '2026-12-26', '12월 26일'],
    ['2027-04-03', null, '2027년 4월 3일부터'],
    [null, '2026-12-31', '12월 31일까지'],
    [null, '2026-12-01', '12월 1일까지 · 종료'],
    ['20270403', null, null],
    [null, null, null],
  ])('%s ~ %s → %s', (start, end, expected) => {
    expect(formatEventPeriod(start, end, TODAY)).toBe(expected);
  });

  it('축제는 여는 기간을 맨 앞에 둔다', () => {
    expect(
      texts({
        eventStartDate: '2027-04-03',
        eventEndDate: '2027-04-11',
        useTime: '10:00~21:00',
        parking: '가능',
      }),
    ).toEqual(['2027년 4월 3–11일', '10:00–21:00', '주차 가능']);
  });
});

it('peekMeta는 분류와 읍면동을 잇고, 모르면 뺀다', () => {
  expect(peekMeta({ category: 'culture', address: '경남 하동군 악양면 평사리길 66' })).toBe(
    '문화 · 악양면',
  );
  expect(peekMeta({ category: 'nature', address: '' })).toBe('자연');
});

const place = (id: string, number: number | null, reason = `${id} 이유`): AnswerPlace => ({
  content: content(id),
  number,
  reason,
});
// 자리만 채운다. 간단 정보는 답의 카드와 비교만 본다.
const answerOf = (cards: AnswerPlace[], compared: AnswerPlace[] = []): MapAnswer => ({
  reply: {
    text: '',
    mood: 'happy',
    places: [],
    actions: [],
    suggestions: [],
    missing: [],
    readyToPlan: false,
    conditions: null,
    step: null,
    companionNote: null,
    surface: null,
  },
  cards,
  compared,
});

describe('findPeekPlace', () => {
  const answer = answerOf([place('a', 1), place('b', null), place('c', 2)]);

  it('번호 핀이면 번호·이유와 앞뒤 장소를 준다', () => {
    expect(findPeekPlace({ contentId: 'b', fromAnswer: true }, answer, [])).toMatchObject({
      number: null,
      reason: 'b 이유',
      steps: { position: 2, total: 3, prevId: 'a', nextId: 'c' },
    });
    expect(findPeekPlace({ contentId: 'c', fromAnswer: true }, answer, [])?.steps).toEqual({
      position: 3,
      total: 3,
      prevId: 'b',
      nextId: null,
    });
  });

  it('추천이 아닌 곳은 지도에 올린 장소에서 찾고 번호를 붙이지 않는다', () => {
    expect(
      findPeekPlace({ contentId: 'x', fromAnswer: false }, answer, [content('x')]),
    ).toMatchObject({ number: null, reason: null, steps: null });
  });

  it('한 곳만 추천했거나 비교 중인 곳이면 넘기지 않는다', () => {
    const one = answerOf([place('a', 1)], [place('p', 2), place('q', 3)]);
    expect(findPeekPlace({ contentId: 'a', fromAnswer: true }, one, [])?.steps).toBeNull();
    expect(findPeekPlace({ contentId: 'q', fromAnswer: true }, one, [])).toMatchObject({
      number: 3,
      steps: null,
    });
  });

  it('새 답이 와서 추천에서 빠졌으면 지도 장소로, 거기에도 없으면 null', () => {
    const peek = { contentId: 'z', fromAnswer: true };
    expect(findPeekPlace(peek, answer, [content('z')])?.number).toBeNull();
    expect(findPeekPlace(peek, answer, [])).toBeNull();
  });
});

describe('peekLeftBehind', () => {
  const seen = (regionId: string) =>
    findPeekPlace({ contentId: 'x', fromAnswer: false }, null, [content('x', { regionId })]);

  it('지역이 바뀌면 앞 지역의 장소만 닫는다', () => {
    expect(peekLeftBehind(seen('hadong'), 'hadong', 'yeongju')).toBe(true);
    expect(peekLeftBehind(seen('yeongju'), 'hadong', 'yeongju')).toBe(false);
    expect(peekLeftBehind(null, 'hadong', 'yeongju')).toBe(false);
  });

  it('지역이 그대로면 담이가 추천한 다른 지역 장소도 계속 본다', () => {
    expect(peekLeftBehind(seen('yeongju'), 'hadong', 'hadong')).toBe(false);
  });
});

describe('peekBackLabel', () => {
  const steps = { position: 3, total: 4, prevId: 'b', nextId: 'd' };
  const label = (over: Partial<Parameters<typeof peekBackLabel>[0]>) =>
    peekBackLabel({
      returnTo: 'answer',
      place: { steps: null, number: null },
      recommendedCount: 4,
      replyBarShown: false,
      ...over,
    });

  it('돌아갈 곳마다 문구가 다르다', () => {
    expect(label({ place: { steps, number: 3 } })).toBe('추천 4곳');
    expect(label({})).toBe('추천 4곳으로 돌아가기');
    expect(label({ returnTo: 'full', place: { steps, number: 3 } })).toBe('전체 대화로 돌아가기');
    expect(label({ returnTo: 'compare' })).toBe('비교로 돌아가기');
    expect(label({ returnTo: 'date' })).toBe('날짜 고르기로 돌아가기');
  });

  it('요약·접은 대화에서 열었거나, 한 곳만 추천했거나, 담이 줄이 위에 있으면 닫기만 둔다', () => {
    expect(label({ returnTo: 'summary' })).toBeNull();
    expect(label({ returnTo: 'folded', place: { steps, number: 3 } })).toBeNull();
    expect(label({ place: { steps: null, number: 1 }, recommendedCount: 1 })).toBeNull();
    expect(label({ recommendedCount: 0 })).toBeNull();
    expect(label({ replyBarShown: true })).toBeNull();
  });
});
