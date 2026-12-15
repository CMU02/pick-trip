import { describe, expect, it } from 'vitest';
import type { SavedItinerarySummary } from '../services/itineraryHistoryStorage';
import {
  formatDurationLabel,
  formatFavoriteSummary,
  formatPreferenceSummary,
  formatSavedTripMeta,
  formatTripDateRange,
  formatUpcomingTripMeta,
  getDaysUntil,
  pickUpcomingTrip,
} from './profileSummary';

function summary(overrides: Partial<SavedItinerarySummary>): SavedItinerarySummary {
  return {
    itineraryId: 'id',
    title: '여행',
    region: 'hadong',
    travelDate: null,
    duration: null,
    savedAt: '2026-12-01T00:00:00',
    ...overrides,
  };
}

// 오후 시각으로 둬서, 날짜만 비교하는지(시각을 버리는지) 함께 확인한다.
const TODAY = new Date(2026, 11, 11, 15, 30);

describe('getDaysUntil', () => {
  it('오늘 출발이면 0, 내일이면 1, 어제면 -1이다', () => {
    expect(getDaysUntil('2026-12-11', TODAY)).toBe(0);
    expect(getDaysUntil('2026-12-12', TODAY)).toBe(1);
    expect(getDaysUntil('2026-12-10', TODAY)).toBe(-1);
  });

  it('해를 넘겨도 날 수를 센다', () => {
    expect(getDaysUntil('2027-01-01', TODAY)).toBe(21);
  });
});

describe('pickUpcomingTrip', () => {
  it('오늘 이후 출발일이 가장 가까운 일정을 고른다', () => {
    const history = [
      summary({ itineraryId: 'far', travelDate: '2026-12-30' }),
      summary({ itineraryId: 'near', travelDate: '2026-12-20' }),
      summary({ itineraryId: 'past', travelDate: '2026-12-01' }),
    ];
    expect(pickUpcomingTrip(history, TODAY)).toEqual({
      trip: history[1],
      daysUntil: 9,
      label: 'D-9',
    });
  });

  it('오늘 출발하는 일정도 다가오는 여행이다', () => {
    const history = [
      summary({ itineraryId: 'later', travelDate: '2026-12-12' }),
      summary({ itineraryId: 'today', travelDate: '2026-12-11' }),
    ];
    expect(pickUpcomingTrip(history, TODAY)).toEqual({
      trip: history[1],
      daysUntil: 0,
      label: 'D-DAY',
    });
  });

  it('출발일이 같으면 목록에서 앞에 있는 일정을 고른다', () => {
    const history = [
      summary({ itineraryId: 'first', travelDate: '2026-12-20' }),
      summary({ itineraryId: 'second', travelDate: '2026-12-20' }),
    ];
    expect(pickUpcomingTrip(history, TODAY)?.trip.itineraryId).toBe('first');
  });

  it('이미 출발했지만 아직 끝나지 않은 일정은 여행 중으로 고른다', () => {
    // 12.10 출발 1박 2일 → 오늘(12.11)이 둘째 날
    const history = [summary({ itineraryId: 'ongoing', travelDate: '2026-12-10', duration: 1 })];
    expect(pickUpcomingTrip(history, TODAY)).toEqual({
      trip: history[0],
      daysUntil: -1,
      label: '여행 중',
    });
  });

  it('종료일이 오늘이면 아직 여행 중이고, 종료일이 지났으면 뺀다', () => {
    // 12.09 출발 2박 3일 → 오늘(12.11)이 마지막 날
    const lastDay = summary({ itineraryId: 'last-day', travelDate: '2026-12-09', duration: 2 });
    expect(pickUpcomingTrip([lastDay], TODAY)?.label).toBe('여행 중');
    // 12.08 출발 2박 3일 → 어제(12.10) 끝남
    const ended = summary({ itineraryId: 'ended', travelDate: '2026-12-08', duration: 2 });
    expect(pickUpcomingTrip([ended], TODAY)).toBeNull();
  });

  it('어제 다녀온 당일치기는 지난 여행이라 뺀다', () => {
    expect(
      pickUpcomingTrip(
        [
          summary({ travelDate: '2026-12-10', duration: 0 }),
          summary({ travelDate: '2026-12-10', duration: null }),
        ],
        TODAY,
      ),
    ).toBeNull();
  });

  it('여행 중인 일정이 오늘 출발이나 미래 일정보다 먼저다', () => {
    const history = [
      summary({ itineraryId: 'today', travelDate: '2026-12-11' }),
      summary({ itineraryId: 'future', travelDate: '2026-12-20' }),
      summary({ itineraryId: 'ongoing', travelDate: '2026-12-10', duration: 1 }),
    ];
    expect(pickUpcomingTrip(history, TODAY)?.trip.itineraryId).toBe('ongoing');
  });

  it('여행 중인 일정이 여럿이면 먼저 출발한 일정을 고른다', () => {
    const history = [
      summary({ itineraryId: 'later', travelDate: '2026-12-10', duration: 2 }),
      summary({ itineraryId: 'earlier', travelDate: '2026-12-09', duration: 3 }),
    ];
    expect(pickUpcomingTrip(history, TODAY)?.trip.itineraryId).toBe('earlier');
  });

  it('날짜가 없거나 모두 지난 일정뿐이면 null이다', () => {
    expect(pickUpcomingTrip([], TODAY)).toBeNull();
    expect(
      pickUpcomingTrip(
        [summary({ travelDate: null }), summary({ travelDate: '2026-12-10' })],
        TODAY,
      ),
    ).toBeNull();
  });
});

describe('formatTripDateRange', () => {
  it('1박 이상이면 시작일과 끝나는 날을 요일과 함께 잇는다', () => {
    expect(formatTripDateRange('2026-12-20', 1)).toBe('12.20(일) – 12.21(월)');
  });

  it('해를 넘기는 여행도 끝나는 날을 맞게 센다', () => {
    expect(formatTripDateRange('2026-12-31', 1)).toBe('12.31(목) – 1.1(금)');
  });

  it('당일치기나 기간을 모르면 시작일만 쓴다', () => {
    expect(formatTripDateRange('2026-12-20', 0)).toBe('12.20(일)');
    expect(formatTripDateRange('2026-12-20', null)).toBe('12.20(일)');
  });
});

describe('formatDurationLabel', () => {
  it('박 수를 "N박 N+1일"로, 0박은 당일치기로 쓴다', () => {
    expect(formatDurationLabel(2)).toBe('2박 3일');
    expect(formatDurationLabel(0)).toBe('당일치기');
  });
});

describe('formatUpcomingTripMeta', () => {
  it('날짜 범위와 지역 이름을 잇는다', () => {
    expect(formatUpcomingTripMeta(summary({ travelDate: '2026-12-20', duration: 1 }))).toBe(
      '12.20(일) – 12.21(월) · 하동',
    );
  });

  it('모르는 지역이나 날짜는 빼고 쓴다', () => {
    expect(formatUpcomingTripMeta(summary({ region: 'unknown', travelDate: '2026-12-20' }))).toBe(
      '12.20(일)',
    );
    expect(formatUpcomingTripMeta(summary({ region: 'yeongju' }))).toBe('영주');
  });
});

describe('formatSavedTripMeta', () => {
  it('지역, 출발일, 기간을 잇는다', () => {
    expect(formatSavedTripMeta(summary({ travelDate: '2026-12-20', duration: 1 }))).toBe(
      '하동 · 12.20 · 1박 2일',
    );
    expect(formatSavedTripMeta(summary({ travelDate: '2026-11-08', duration: 0 }))).toBe(
      '하동 · 11.8 · 당일치기',
    );
  });

  it('날짜·기간이 없으면 지역만 쓴다', () => {
    expect(formatSavedTripMeta(summary({}))).toBe('하동');
  });
});

describe('formatFavoriteSummary', () => {
  it('찜이 없으면 빈 상태 문구를 쓴다', () => {
    expect(formatFavoriteSummary([], 0)).toBe('아직 찜한 장소가 없어요');
  });

  it('하나면 그 이름만, 둘이면 두 이름을 쓴다', () => {
    expect(formatFavoriteSummary(['쌍계사'], 1)).toBe('쌍계사');
    expect(formatFavoriteSummary(['쌍계사', '최참판댁'], 2)).toBe('쌍계사, 최참판댁');
  });

  it('셋 이상이면 앞의 두 이름과 나머지 개수를 쓴다', () => {
    expect(formatFavoriteSummary(['쌍계사', '최참판댁', '화개장터'], 6)).toBe(
      '쌍계사, 최참판댁 외 4곳',
    );
  });

  it('이름을 아직 못 불러왔으면 개수만 쓴다', () => {
    expect(formatFavoriteSummary([], 5)).toBe('5곳');
  });

  it('일부만 불러왔으면 불러온 이름과 나머지 개수를 쓴다', () => {
    expect(formatFavoriteSummary(['쌍계사'], 4)).toBe('쌍계사 외 3곳');
  });
});

describe('formatPreferenceSummary', () => {
  it('동행, 스타일, 지역을 칩 순서대로 잇는다', () => {
    expect(
      formatPreferenceSummary('whole_family', ['nature_focused', 'less_walking'], ['hadong']),
    ).toBe('가족 전체 · 걷기 적게 · 자연 위주 · 하동');
  });

  it('고른 값이 없으면 안내 문구를 쓴다', () => {
    expect(formatPreferenceSummary(null, [], [])).toBe('아직 고른 취향이 없어요');
  });
});
