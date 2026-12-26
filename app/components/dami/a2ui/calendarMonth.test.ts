import {
  calendarWeeks,
  DAY_SIZE,
  dayAccessibilityLabel,
  dayMark,
  daySideSlop,
  formatMonthTitle,
  monthStart,
  shiftMonth,
} from './calendarMonth';

describe('daySideSlop', () => {
  // 지도 카드(옆 여백 합 64px)에 놓인 달력의 한 칸
  it.each([402, 360, 320])('폭 %i에서 옆 날과 겹치지 않는다', (width) => {
    const cell = (width - 64) / 7;
    expect(DAY_SIZE + daySideSlop(cell) * 2).toBeLessThanOrEqual(cell);
  });

  it('칸이 넉넉하면 44px까지 넓히고, 아직 재지 못했으면 넓히지 않는다', () => {
    expect(daySideSlop(48)).toBe(5);
    expect(daySideSlop(0)).toBe(0);
  });
});

describe('monthStart', () => {
  it('returns the first day of the month', () => {
    expect(monthStart('2027-05-17')).toBe('2027-05-01');
  });
});

describe('shiftMonth', () => {
  it('moves forward and back across years', () => {
    expect(shiftMonth('2027-05-01', 1)).toBe('2027-06-01');
    expect(shiftMonth('2027-12-01', 1)).toBe('2028-01-01');
    expect(shiftMonth('2027-01-01', -1)).toBe('2026-12-01');
  });
});

describe('calendarWeeks', () => {
  it('fills whole weeks from Sunday with neighbouring days marked outside the month', () => {
    const weeks = calendarWeeks('2027-05-01');
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0][0]).toEqual({ date: '2027-04-25', inMonth: false });
    expect(weeks[0][6]).toEqual({ date: '2027-05-01', inMonth: true });
    expect(weeks[5][1]).toEqual({ date: '2027-05-31', inMonth: true });
    expect(weeks[5][6]).toEqual({ date: '2027-06-05', inMonth: false });
  });

  it('always uses six weeks so the calendar height never changes', () => {
    const february = calendarWeeks('2026-02-01');
    expect(february).toHaveLength(6);
    expect(february[0][0]).toEqual({ date: '2026-02-01', inMonth: true });
    expect(february[3][6]).toEqual({ date: '2026-02-28', inMonth: true });
    expect(february[4][0]).toEqual({ date: '2026-03-01', inMonth: false });
    expect(february[5][6]).toEqual({ date: '2026-03-14', inMonth: false });

    for (const month of ['2026-12-01', '2027-01-01']) {
      const weeks = calendarWeeks(month);
      expect(weeks).toHaveLength(6);
      expect(weeks.every((week) => week.length === 7)).toBe(true);
    }
    expect(calendarWeeks('2026-12-01')[5][6]).toEqual({ date: '2027-01-09', inMonth: false });
    expect(calendarWeeks('2027-01-01')[5][0]).toEqual({ date: '2027-01-31', inMonth: true });
  });
});

describe('labels', () => {
  it('formats the month title and the day label', () => {
    expect(formatMonthTitle('2027-05-01')).toBe('2027년 5월');
    expect(dayAccessibilityLabel('2027-05-01')).toBe('5월 1일 토요일');
  });
});

describe('dayMark', () => {
  const trip = { startDate: '2027-05-01', nights: 2 };

  it('marks only the pending start while choosing the end', () => {
    expect(dayMark('2027-05-03', { pendingStart: '2027-05-03', tripDate: trip })).toBe('single');
    expect(dayMark('2027-05-01', { pendingStart: '2027-05-03', tripDate: trip })).toBeNull();
  });

  it('marks the trip range ends and the days between', () => {
    const selection = { pendingStart: null, tripDate: trip };
    expect(dayMark('2027-04-30', selection)).toBeNull();
    expect(dayMark('2027-05-01', selection)).toBe('start');
    expect(dayMark('2027-05-02', selection)).toBe('middle');
    expect(dayMark('2027-05-03', selection)).toBe('end');
    expect(dayMark('2027-05-04', selection)).toBeNull();
  });

  it('marks a day trip as a single day', () => {
    const selection = { pendingStart: null, tripDate: { startDate: '2027-05-01', nights: 0 } };
    expect(dayMark('2027-05-01', selection)).toBe('single');
  });

  it('marks nothing without a date', () => {
    expect(dayMark('2027-05-01', { pendingStart: null, tripDate: null })).toBeNull();
  });
});
