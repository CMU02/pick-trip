import { describe, expect, it } from 'vitest';
import type { ItineraryStop } from '../types/itinerary';
import { generateItinerary } from './generateItinerary';

describe('generateItinerary', () => {
  it('우선순위가 높은 순서로 배치한다', () => {
    const { stops } = generateItinerary({
      selectedIds: ['a', 'b', 'c'],
      priorities: { a: 'optional', b: 'must', c: 'good' },
      totalDays: 1,
    });

    expect(stops.map((stop) => stop.contentId)).toEqual(['b', 'c', 'a']);
  });

  // 게스트 미리보기는 실제 AI가 판단한 것처럼 보이면 안 되므로, 우선순위와 무관하게
  // 웹 버전과 동일한 "미리보기" 안내문을 그대로 쓴다.
  it('모든 스탑에 미리보기 안내문을 그대로 쓴다', () => {
    const { stops } = generateItinerary({
      selectedIds: ['a', 'b'],
      priorities: { a: 'must', b: 'good' },
      totalDays: 1,
    });

    expect(stops[0].reason).toBe('담아주신 콘텐츠를 기반으로 만든 미리보기 일정입니다.');
    expect(stops[1].reason).toBe('담아주신 콘텐츠를 기반으로 만든 미리보기 일정입니다.');
  });

  it('우선순위가 없는 항목도 배치에는 포함된다', () => {
    const { stops } = generateItinerary({ selectedIds: ['a'], priorities: {}, totalDays: 1 });

    expect(stops).toHaveLength(1);
    expect(stops[0].contentId).toBe('a');
  });

  it('totalDays 1이면 모두 1일차', () => {
    const { stops, totalDays } = generateItinerary({
      selectedIds: ['a', 'b', 'c', 'd', 'e'],
      priorities: {},
      totalDays: 1,
    });

    expect(totalDays).toBe(1);
    expect(stops.map((stop) => stop.day)).toEqual([1, 1, 1, 1, 1]);
  });

  it('우선순위가 같으면 담은 순서를 지킨다', () => {
    const { stops } = generateItinerary({
      selectedIds: ['c', 'a', 'b'],
      priorities: { b: 'must' },
      totalDays: 1,
    });

    expect(stops.map((stop) => stop.contentId)).toEqual(['b', 'c', 'a']);
  });

  it.each([
    [1, 1, [1]],
    [2, 3, [1, 1, 0]],
    [4, 2, [2, 2]],
    [4, 3, [2, 1, 1]],
    [5, 2, [3, 2]],
    [7, 3, [3, 2, 2]],
    [20, 3, [7, 7, 6]],
  ])('%i곳을 %i일에 순서를 지켜 고르게 나눈다', (count, totalDays, sizes) => {
    const selectedIds = Array.from({ length: count }, (_, i) => String(i));
    const { stops } = generateItinerary({ selectedIds, priorities: {}, totalDays });

    expect(sizes.map((_, i) => stops.filter((stop) => stop.day === i + 1).length)).toEqual(sizes);
    expect(stops.map((stop) => stop.contentId)).toEqual(selectedIds);
    expect(stops.map((stop) => stop.day)).toEqual(stops.map((stop) => stop.day).sort());
  });

  const timesOf = (stops: ItineraryStop[]) => stops.map((stop) => [stop.startTime, stop.endTime]);

  it('머무는 시간은 정한 값, 장소의 기본값, 1시간 순으로 바구니와 같게 쓴다', () => {
    const { stops } = generateItinerary({
      selectedIds: ['a', 'b', 'c'],
      priorities: {},
      totalDays: 1,
      stayMinutes: { a: 40, b: null },
      stayDurations: { a: '120분', b: '120분', c: null },
    });

    expect(timesOf(stops)).toEqual([
      ['09:00', '09:40'],
      ['09:40', '11:40'],
      ['11:40', '12:40'],
    ]);
  });

  it('날마다 정한 출발 시각에서 시작하고, 정하지 않은 날은 바구니처럼 09:00이다', () => {
    const { stops } = generateItinerary({
      selectedIds: ['a', 'b'],
      priorities: {},
      totalDays: 2,
      dayStartTimes: { 1: '10:30' },
    });

    expect(stops.map((stop) => stop.startTime)).toEqual(['10:30', '09:00']);
  });

  it('자정을 넘긴 시각은 되감지 않고 비운다', () => {
    const { stops } = generateItinerary({
      selectedIds: ['a', 'b', 'c'],
      priorities: {},
      totalDays: 1,
      stayMinutes: { a: 120, b: 120, c: 30 },
      dayStartTimes: { 1: '20:30' },
    });

    expect(timesOf(stops)).toEqual([
      ['20:30', '22:30'],
      ['22:30', ''],
      ['', ''],
    ]);
  });
});
