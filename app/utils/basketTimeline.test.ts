import { describe, expect, it } from 'vitest';
import { buildBasketTimeline, formatClockWithinDay } from './basketTimeline';

const HADONG = { latitude: 35.067, longitude: 127.751 };
const HWAGAE = { latitude: 35.188, longitude: 127.623 };

describe('buildBasketTimeline', () => {
  it('출발 시각에 머무는 시간만 차례로 더한다(이동 시간은 더하지 않는다)', () => {
    const timeline = buildBasketTimeline(9 * 60, [
      { id: 'a', stayMinutes: 60, coordinate: HADONG },
      { id: 'b', stayMinutes: 90, coordinate: HWAGAE },
    ]);
    expect(timeline.stops.map((s) => s.startMinutes)).toEqual([540, 600]);
    expect(timeline.endMinutes).toBe(690);
    expect(timeline.totalStayMinutes).toBe(150);
  });

  it('첫 장소에는 앞 구간 거리가 없고, 다음 장소부터 좌표로 잰 직선거리를 준다', () => {
    const timeline = buildBasketTimeline(9 * 60, [
      { id: 'a', stayMinutes: 60, coordinate: HADONG },
      { id: 'b', stayMinutes: 60, coordinate: HWAGAE },
    ]);
    expect(timeline.stops[0].straightKmFromPrevious).toBeNull();
    expect(timeline.stops[1].straightKmFromPrevious).toBeGreaterThan(15);
    expect(timeline.stops[1].straightKmFromPrevious).toBeLessThan(20);
  });

  it('못 불러온 장소는 시각을 비우고 시간 계산에서 빠지며, 이웃 구간 거리도 비운다', () => {
    const timeline = buildBasketTimeline(10 * 60, [
      { id: 'a', stayMinutes: 30, coordinate: HADONG },
      { id: 'missing', stayMinutes: null, coordinate: null },
      { id: 'c', stayMinutes: 30, coordinate: HWAGAE },
    ]);
    expect(timeline.stops.map((s) => s.startMinutes)).toEqual([600, null, 630]);
    expect(timeline.stops[1].straightKmFromPrevious).toBeNull();
    expect(timeline.stops[2].straightKmFromPrevious).toBeNull();
    expect(timeline.endMinutes).toBe(660);
  });

  it('담은 곳이 없으면 출발 시각에 끝난다', () => {
    const timeline = buildBasketTimeline(9 * 60, []);
    expect(timeline.stops).toEqual([]);
    expect(timeline.endMinutes).toBe(540);
    expect(timeline.totalStayMinutes).toBe(0);
  });
});

describe('formatClockWithinDay', () => {
  it('하루 안의 분을 HH:MM으로 바꾼다', () => {
    expect(formatClockWithinDay(9 * 60 + 5)).toBe('09:05');
    expect(formatClockWithinDay(23 * 60 + 59)).toBe('23:59');
  });

  it('자정을 넘기거나 음수면 null이다', () => {
    expect(formatClockWithinDay(24 * 60)).toBeNull();
    expect(formatClockWithinDay(-1)).toBeNull();
  });
});
