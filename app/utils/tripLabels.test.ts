import { describe, expect, it } from 'vitest';
import {
  formatKoreanDay,
  formatKoreanTripRange,
  formatNightsLabel,
  formatSegmentDay,
  formatShortTripRange,
} from './tripLabels';

describe('formatKoreanDay', () => {
  it('"12월 20일 (일)" 형태다', () => {
    expect(formatKoreanDay(new Date(2026, 11, 20))).toBe('12월 20일 (일)');
  });
});

describe('formatKoreanTripRange', () => {
  it('당일치기는 하루만 보여 준다', () => {
    expect(formatKoreanTripRange(new Date(2026, 11, 20), 0)).toBe('12월 20일 (일)');
  });

  it('같은 달이면 끝 날짜에 달을 빼고 붙인다', () => {
    expect(formatKoreanTripRange(new Date(2026, 11, 20), 1)).toBe('12월 20일 (일) – 21일 (월)');
  });

  it('달이 바뀌면 끝 날짜에도 달을 붙인다', () => {
    expect(formatKoreanTripRange(new Date(2026, 11, 31), 1)).toBe('12월 31일 (목) – 1월 1일 (금)');
  });
});

describe('formatNightsLabel', () => {
  it('0박은 당일치기, 그 밖은 N박 N+1일이다', () => {
    expect(formatNightsLabel(0)).toBe('당일치기');
    expect(formatNightsLabel(2)).toBe('2박 3일');
  });
});

describe('formatShortTripRange', () => {
  it('짧은 날짜에 요일을 붙인다', () => {
    expect(formatShortTripRange('2026-12-20', 0)).toBe('12.20(일)');
    expect(formatShortTripRange('2026-12-20', 1)).toBe('12.20(일) – 12.21(월)');
    expect(formatShortTripRange('2026-12-20', null)).toBe('12.20(일)');
  });
});

describe('formatSegmentDay', () => {
  it('일차에 맞는 날짜와 요일을 준다', () => {
    expect(formatSegmentDay('2026-12-20', 1)).toBe('12.20 일');
    expect(formatSegmentDay('2026-12-20', 2)).toBe('12.21 월');
  });
});
