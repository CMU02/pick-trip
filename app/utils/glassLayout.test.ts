import { describe, expect, it } from 'vitest';
import {
  dockFadeLocations,
  floatingDockBottom,
  floatingDockScrollBottom,
  glassBottomClearance,
  glassTopContentInset,
  isScrolledUnderBar,
  measuredScrollBottom,
  scrollBottomAboveDock,
} from './glassLayout';

describe('glassTopContentInset', () => {
  it('상태 표시줄, 앱 바, 화면별 여백을 더해 본문이 앱 바 아래에서 시작하게 한다', () => {
    expect(glassTopContentInset(59, 64, 6)).toBe(129);
  });
});

describe('glassBottomClearance', () => {
  it('화면별 아래 여백에 홈 인디케이터 영역을 더한다', () => {
    expect(glassBottomClearance(75, 34)).toBe(109);
  });
});

describe('floatingDockBottom', () => {
  it('키보드를 따라가는 입력창은 키보드 바로 위에 놓인다', () => {
    expect(
      floatingDockBottom({
        keyboardHeight: 336,
        followKeyboard: true,
        insetBottom: 83,
      }),
    ).toBe(336);
  });

  it('키보드를 따라가지 않으면 키보드가 떠 있어도 탭 바 위에 머문다', () => {
    // 유리 탭 화면의 insetBottom은 홈 인디케이터와 시스템 탭 바를 합한 값이다.
    expect(
      floatingDockBottom({
        keyboardHeight: 336,
        followKeyboard: false,
        insetBottom: 83,
      }),
    ).toBe(83);
  });

  it('키보드가 없으면 탭 바 위에 놓인다', () => {
    expect(
      floatingDockBottom({
        keyboardHeight: 0,
        followKeyboard: true,
        insetBottom: 83,
      }),
    ).toBe(83);
  });
});

describe('floatingDockBottom — 하드웨어 키보드', () => {
  it('키보드가 탭 바보다 낮게 올라와도(단축키 막대만 뜨는 하드웨어 키보드) 탭 바 아래로 내려가지 않는다', () => {
    expect(
      floatingDockBottom({
        keyboardHeight: 55,
        followKeyboard: true,
        insetBottom: 83,
      }),
    ).toBe(83);
  });
});

describe('floatingDockScrollBottom', () => {
  it('떠 있는 입력창의 높이와 위치에 여유를 더해 마지막 내용이 가려지지 않게 한다', () => {
    expect(floatingDockScrollBottom(120, 97, 12)).toBe(229);
  });
});

describe('measuredScrollBottom', () => {
  it('바 높이를 잰 뒤에는 잰 높이에 여유를 더한다', () => {
    // 일정 하단 바: 페이드 18 + 버튼 52 + 안전 영역 34 = 104, 여유 32. 어림값(110)은 쓰지 않는다.
    expect(measuredScrollBottom(104, 110, 32)).toBe(136);
  });

  it('큰 글씨로 바가 커지면 그만큼 여백도 커진다', () => {
    expect(measuredScrollBottom(150, 110, 32)).toBe(182);
  });

  it('첫 화면에서 아직 재지 못했으면 어림값을 쓴다', () => {
    expect(measuredScrollBottom(0, 110, 32)).toBe(142);
    expect(measuredScrollBottom(-1, 110, 32)).toBe(142);
  });
});

describe('scrollBottomAboveDock', () => {
  it('기본 글씨에서는 지금 여백을 그대로 쓴다(잰 Dock + 여유가 더 작을 때)', () => {
    expect(scrollBottomAboveDock(148, 120, 28)).toBe(148);
  });

  it('큰 글씨로 Dock이 커지면 잰 높이 + 여유를 쓴다', () => {
    expect(scrollBottomAboveDock(148, 210, 28)).toBe(238);
  });

  it('아직 재지 못했으면(0) 지금 여백을 쓴다', () => {
    expect(scrollBottomAboveDock(148, 0, 28)).toBe(148);
    // 지금 여백이 여유보다 작아도 재기 전에는 지금 여백 그대로다.
    expect(scrollBottomAboveDock(16, 0, 28)).toBe(16);
  });

  it('잰 Dock + 여유가 지금 여백과 같으면 그대로다', () => {
    expect(scrollBottomAboveDock(196, 168, 28)).toBe(196);
  });
});

describe('isScrolledUnderBar', () => {
  it('맨 위에서는 본문이 앱 바 밑에 없다', () => {
    expect(isScrolledUnderBar(0)).toBe(false);
  });

  it('위로 튕기거나 당겨서 새로 고칠 때(음수)도 아니다', () => {
    expect(isScrolledUnderBar(-0.5)).toBe(false);
    expect(isScrolledUnderBar(-120)).toBe(false);
  });

  it('맨 위로 돌아올 때 남는 1포인트 이하의 오차는 맨 위로 본다', () => {
    expect(isScrolledUnderBar(0.33)).toBe(false);
    expect(isScrolledUnderBar(1)).toBe(false);
  });

  it('조금이라도 내리면 본문이 앱 바 밑으로 들어간다', () => {
    expect(isScrolledUnderBar(2)).toBe(true);
    expect(isScrolledUnderBar(800)).toBe(true);
  });
});

describe('dockFadeLocations', () => {
  it('아래에서 잰 높이부터 진해지도록 위에서의 비율로 바꾼다', () => {
    expect(dockFadeLocations(200, 150)).toEqual([0, 0.25, 1]);
  });

  it('안내 문구로 Dock이 커져도 진해지는 자리는 아래에서 같은 높이다', () => {
    const [, solidAt] = dockFadeLocations(250, 150);
    expect(250 * (1 - solidAt)).toBeCloseTo(150);
  });

  it('아직 재지 못했거나 Dock이 더 낮으면 맨 위부터 진하게 둔다', () => {
    expect(dockFadeLocations(0, 150)).toEqual([0, 0, 1]);
    expect(dockFadeLocations(100, 150)).toEqual([0, 0, 1]);
  });
});
