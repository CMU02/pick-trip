import { describe, expect, it } from 'vitest';
import type { ContentCategory } from '../types/content';
import {
  bottomAvoidsKeyboard,
  dDayLabel,
  isInBounds,
  summarizePlaces,
  tripSpanLabel,
} from './mapHome';

const place = (category: ContentCategory, latitude = 35, longitude = 127.7) => ({
  category,
  latitude,
  longitude,
});

describe('isInBounds', () => {
  const bounds = { south: 35, west: 127, north: 36, east: 128 };

  it('경계 위의 점도 안에 있는 것으로 본다', () => {
    expect(isInBounds({ latitude: 35, longitude: 128 }, bounds)).toBe(true);
  });

  it('범위 밖의 점은 걸러진다', () => {
    expect(isInBounds({ latitude: 36.5, longitude: 127.5 }, bounds)).toBe(false);
    expect(isInBounds({ latitude: 35.5, longitude: 126.9 }, bounds)).toBe(false);
  });
});

describe('summarizePlaces', () => {
  it('범위가 없으면 불러온 장소를 모두 분류별로 많은 순으로 센다', () => {
    const summary = summarizePlaces(
      [place('food'), place('culture'), place('food'), place('nature')],
      null,
    );
    expect(summary.total).toBe(4);
    expect(summary.groups[0]).toEqual({ category: 'food', count: 2 });
    expect(summary.groups).toHaveLength(3);
  });

  it('지도 범위 안의 장소만 센다', () => {
    const summary = summarizePlaces([place('food', 35.1), place('food', 37)], {
      south: 35,
      west: 127,
      north: 36,
      east: 128,
    });
    expect(summary).toEqual({ total: 1, groups: [{ category: 'food', count: 1 }] });
  });

  it('분류가 많으면 상위 세 개만 두고 나머지를 그 외로 묶는다', () => {
    const summary = summarizePlaces(
      [
        place('food'),
        place('food'),
        place('food'),
        place('culture'),
        place('culture'),
        place('nature'),
        place('festival'),
        place('experience'),
      ],
      null,
    );
    expect(summary.groups).toEqual([
      { category: 'food', count: 3 },
      { category: 'culture', count: 2 },
      expect.objectContaining({ count: 1 }),
      { category: null, count: 2 },
    ]);
    expect(summary.total).toBe(8);
  });

  it('보이는 장소가 없으면 빈 묶음을 돌려준다', () => {
    expect(summarizePlaces([], null)).toEqual({ total: 0, groups: [] });
  });
});

describe('tripSpanLabel', () => {
  it('박 수를 일정 이름으로 바꾼다', () => {
    expect(tripSpanLabel(0)).toBe('당일치기');
    expect(tripSpanLabel(1)).toBe('1박 2일');
    expect(tripSpanLabel(3)).toBe('3박 4일');
  });
});

describe('dDayLabel', () => {
  const today = new Date(2026, 11, 15, 22, 30);

  it('시작일까지 남은 날을 센다', () => {
    expect(dDayLabel(new Date(2026, 11, 24), today)).toBe('D-9');
  });

  it('시각과 관계없이 오늘 시작이면 D-DAY다', () => {
    expect(dDayLabel(new Date(2026, 11, 15, 0, 0), today)).toBe('D-DAY');
  });

  it('달·해가 바뀌어도 날짜 차이로 센다', () => {
    expect(dDayLabel(new Date(2027, 0, 1), today)).toBe('D-17');
  });

  it('이미 지난 시작일은 배지를 숨긴다', () => {
    expect(dDayLabel(new Date(2026, 11, 14), today)).toBeNull();
  });
});

describe('bottomAvoidsKeyboard', () => {
  it('홈 탭이 안 보일 때(다른 탭에서 키보드를 띄움)는 지도 하단을 올리지 않는다', () => {
    expect(
      bottomAvoidsKeyboard({
        screenFocused: false,
        askFocused: false,
        searchOpen: false,
        searchKeyboardLingering: false,
      }),
    ).toBe(false);
  });

  it('검색을 쓰지 않을 때는 키보드를 피한다', () => {
    expect(
      bottomAvoidsKeyboard({
        screenFocused: true,
        askFocused: false,
        searchOpen: false,
        searchKeyboardLingering: false,
      }),
    ).toBe(true);
  });

  it('앱 바 검색이 열려 있으면 피하지 않는다', () => {
    expect(
      bottomAvoidsKeyboard({
        screenFocused: true,
        askFocused: false,
        searchOpen: true,
        searchKeyboardLingering: true,
      }),
    ).toBe(false);
  });

  it('검색을 닫았어도 그 키보드가 남아 있으면 피하지 않는다', () => {
    expect(
      bottomAvoidsKeyboard({
        screenFocused: true,
        askFocused: false,
        searchOpen: false,
        searchKeyboardLingering: true,
      }),
    ).toBe(false);
  });

  it('질문 입력창에 포커스하면 검색이 열려 있어도 피한다', () => {
    expect(
      bottomAvoidsKeyboard({
        screenFocused: true,
        askFocused: true,
        searchOpen: true,
        searchKeyboardLingering: true,
      }),
    ).toBe(true);
  });
});
