import { describe, expect, it } from 'vitest';
import {
  formatDayDistance,
  formatDistanceKm,
  formatLegLabel,
  formatRoadDistance,
  hasDayWithRoute,
} from './itineraryLegLabel';

describe('formatLegLabel', () => {
  it('자동차 안의 실도로 구간은 "차로" 거리와 "약" 붙은 시간을 보여 준다', () => {
    expect(
      formatLegLabel({ distanceKm: 3.24, durationMinutes: 12, basis: 'ROAD', travelMode: 'CAR' }),
    ).toBe('차로 3.2km · 약 12분');
  });

  it('대중교통 안이면 자동차 시간임을 밝혀 대중교통 시간처럼 보이지 않게 한다', () => {
    expect(
      formatLegLabel({
        distanceKm: 3.2,
        durationMinutes: 12,
        basis: 'ROAD',
        travelMode: 'TRANSIT',
      }),
    ).toBe('도로 3.2km · 차로 약 12분');
  });

  it('이동수단을 모르면(게스트) 대중교통과 같은 규칙을 쓴다', () => {
    expect(
      formatLegLabel({ distanceKm: 1, durationMinutes: 5, basis: 'ROAD', travelMode: null }),
    ).toBe('도로 1.0km · 차로 약 5분');
  });

  it('실도로 시간이 없으면 거리만 보여 준다', () => {
    expect(
      formatLegLabel({ distanceKm: 2, durationMinutes: null, basis: 'ROAD', travelMode: 'CAR' }),
    ).toBe('차로 2.0km');
    expect(
      formatLegLabel({ distanceKm: 2, durationMinutes: null, basis: 'ROAD', travelMode: null }),
    ).toBe('도로 2.0km');
  });

  it('직선거리 폴백은 이동수단과 상관없이 "직선 약"으로 쓰고 시간을 만들지 않는다', () => {
    expect(
      formatLegLabel({
        distanceKm: 4.56,
        durationMinutes: null,
        basis: 'STRAIGHT',
        travelMode: 'CAR',
      }),
    ).toBe('직선 약 4.6km');
    expect(
      formatLegLabel({
        distanceKm: 4.56,
        durationMinutes: 9,
        basis: 'STRAIGHT',
        travelMode: 'TRANSIT',
      }),
    ).toBe('직선 약 4.6km');
  });
});

describe('아주 가까운 구간', () => {
  it('0분이면 시간을 빼고 거리만, 1m도 안 되면 바로 옆이라고 한다', () => {
    const near = { durationMinutes: 0, basis: 'ROAD', travelMode: 'CAR' } as const;
    expect(formatLegLabel({ ...near, distanceKm: 0.15 })).toBe('차로 0.1km');
    expect(formatLegLabel({ ...near, distanceKm: 0.02 })).toBe('차로 0.1km');
    expect(formatLegLabel({ ...near, distanceKm: 0 })).toBe('바로 옆');
    expect(
      formatLegLabel({ ...near, durationMinutes: null, distanceKm: 0.0004, basis: 'STRAIGHT' }),
    ).toBe('바로 옆');
  });

  it('근처 장소도 같은 규칙을 쓴다', () => {
    const text = (km: number, minutes: number | null) =>
      formatRoadDistance(km, minutes, { minutes: '차로 ' });
    expect(text(1.24, 3)).toBe('1.2km · 차로 3분');
    expect(text(1.24, null)).toBe('1.2km');
    expect(text(0.2, 0)).toBe('0.2km');
    expect(text(0, 0)).toBe('바로 옆');
  });

  it('합계도 0.0km로 적지 않는다', () => {
    expect(formatDistanceKm(0.02)).toBe('0.1km');
    expect(
      formatDayDistance({ routeKm: 0.02, isRoad: true, straightHopKms: [], stopCount: 2 }),
    ).toBe('0.1km');
  });
});

describe('hasDayWithRoute', () => {
  it('어느 날이든 2곳 이상이면 true', () => {
    expect(hasDayWithRoute([{ day: 1 }, { day: 2 }, { day: 2 }])).toBe(true);
  });

  it('날마다 1곳 이하이거나 비어 있으면 false', () => {
    expect(hasDayWithRoute([{ day: 1 }, { day: 2 }])).toBe(false);
    expect(hasDayWithRoute([])).toBe(false);
  });
});

describe('formatDayDistance', () => {
  it('실도로 경로가 있으면 그 총거리를 그대로 보여 준다', () => {
    expect(
      formatDayDistance({ routeKm: 12.34, isRoad: true, straightHopKms: [], stopCount: 3 }),
    ).toBe('12.3km');
  });

  it('경로가 직선거리 폴백이면 "직선 약"을 붙인다', () => {
    expect(formatDayDistance({ routeKm: 8, isRoad: false, straightHopKms: [], stopCount: 2 })).toBe(
      '직선 약 8.0km',
    );
  });

  it('경로가 없으면 모든 구간 직선거리를 더한다', () => {
    expect(
      formatDayDistance({ routeKm: null, isRoad: false, straightHopKms: [1.2, 3.4], stopCount: 3 }),
    ).toBe('직선 약 4.6km');
  });

  it('잴 수 없는 구간이 있으면 부분 합이나 0km 대신 거리를 숨긴다', () => {
    expect(
      formatDayDistance({ routeKm: null, isRoad: false, straightHopKms: [], stopCount: 3 }),
    ).toBeNull();
    expect(
      formatDayDistance({ routeKm: null, isRoad: false, straightHopKms: [2], stopCount: 3 }),
    ).toBeNull();
  });

  it('장소가 2곳 미만이면 거리를 보여 주지 않는다', () => {
    expect(
      formatDayDistance({ routeKm: 5, isRoad: true, straightHopKms: [], stopCount: 1 }),
    ).toBeNull();
  });
});
