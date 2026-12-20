import { describe, expect, it } from 'vitest';
import { timelineMenuTop } from './timelineMenu';

// Galaxy(1080x2400, 2.625배): 화면 높이 약 914dp, 상태 바 약 24, 3버튼 바 48
const GALAXY = { windowHeight: 914, insetTop: 24, insetBottom: 48 };
const MENU = 4 * 46;
const GAP = 18;

describe('timelineMenuTop', () => {
  it('누른 곳 아래에 자리가 있으면 그 아래에 띄운다', () => {
    expect(timelineMenuTop({ anchorY: 300, menuHeight: MENU, gap: GAP, ...GALAXY })).toBe(318);
  });

  it('아래에 띄우면 3버튼 바와 겹치는 곳에서는 위로 올린다', () => {
    // 아래 끝 640 + 18 + 184 = 842 는 바 경계 854(=914 - 48 - 12) 안이라 아래에 띄운다
    expect(timelineMenuTop({ anchorY: 640, menuHeight: MENU, gap: GAP, ...GALAXY })).toBe(658);
    // 아래 끝 680 + 18 + 184 = 882 는 바 경계 854를 넘는다 → 누른 곳 위로
    expect(timelineMenuTop({ anchorY: 680, menuHeight: MENU, gap: GAP, ...GALAXY })).toBe(
      680 - GAP - MENU,
    );
  });

  it('지금 기준(창 높이 - 40)으로는 들어가지만 3버튼 바와 겹치는 위치도 위로 올린다', () => {
    // 아래 끝 = 660 + 18 + 184 = 862: 예전 경계 874 안이지만 바 경계 854(=914-48-12)를 넘는다
    expect(timelineMenuTop({ anchorY: 660, menuHeight: MENU, gap: GAP, ...GALAXY })).toBe(
      660 - GAP - MENU,
    );
  });

  it('위로 올려도 상태 바 아래에서 멈춘다', () => {
    expect(
      timelineMenuTop({ anchorY: 150, menuHeight: 800, gap: GAP, ...GALAXY }),
    ).toBeGreaterThanOrEqual(GALAXY.insetTop + 8);
    // iPhone(상태 바 59): 예전 40은 다이내믹 아일랜드와 겹쳤다
    expect(
      timelineMenuTop({
        anchorY: 150,
        menuHeight: 800,
        gap: GAP,
        windowHeight: 874,
        insetTop: 59,
        insetBottom: 34,
      }),
    ).toBe(67);
  });

  it('안전 영역이 작은 기기에서도 위아래 최소 40은 비운다', () => {
    expect(
      timelineMenuTop({
        anchorY: 5,
        menuHeight: 800,
        gap: GAP,
        windowHeight: 700,
        insetTop: 0,
        insetBottom: 0,
      }),
    ).toBe(40);
    // 아래 끝 = 470 + 18 + 184 = 672 > 700 - 40 → 위로
    expect(
      timelineMenuTop({
        anchorY: 470,
        menuHeight: MENU,
        gap: GAP,
        windowHeight: 700,
        insetTop: 0,
        insetBottom: 0,
      }),
    ).toBe(470 - GAP - MENU);
  });
});
