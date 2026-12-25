import { describe, expect, it } from 'vitest';
import { type MapMode, mapChatHeight, mapHomeBottomInset, mapModeReducer } from './mapHomeMode';

const open = { type: 'open' } as const;
const close = { type: 'close' } as const;
const ended = (phase: 'opening' | 'closing') => ({ type: 'revealEnd', phase }) as const;

describe('mapModeReducer', () => {
  it.each<[MapMode, Parameters<typeof mapModeReducer>[1], MapMode]>([
    ['closed', open, 'opening'],
    ['opening', ended('opening'), 'open'],
    ['open', close, 'closing'],
    ['opening', close, 'closing'],
    ['closing', ended('closing'), 'closed'],
  ])('%s + %o → %s', (mode, event, next) => {
    expect(mapModeReducer(mode, event)).toBe(next);
  });

  it.each<[MapMode, Parameters<typeof mapModeReducer>[1]]>([
    // 닫는 중 연타·홈 탭 재탭은 한 번만 처리한다.
    ['closing', close],
    // 이미 닫혀 있으면 닫기는 아무 일도 없다.
    ['closed', close],
    // 닫기로 뒤집은 뒤 늦게 온 "다 열림" 신호는 무시한다.
    ['closing', ended('opening')],
    // 열려 있거나 닫는 중에 다시 열기는 무시한다.
    ['open', open],
    ['closing', open],
  ])('%s + %o 는 그대로', (mode, event) => {
    expect(mapModeReducer(mode, event)).toBe(mode);
  });
});

describe('mapHomeBottomInset', () => {
  it('유리 탭 화면은 하단 안전 영역에 시스템 탭 바가 들어 있어 그 값을 쓴다', () => {
    expect(mapHomeBottomInset({ glass: true, insetBottom: 83, tabBarTotal: 80 })).toBe(83);
  });

  it('캡슐 탭 바 화면은 시스템 버튼 위에서 끝나므로 탭 바 높이만큼만 띄운다', () => {
    expect(mapHomeBottomInset({ glass: false, insetBottom: 48, tabBarTotal: 80 })).toBe(80);
  });
});

describe('mapChatHeight', () => {
  it('화면의 3분의 1쯤을 쓴다', () => {
    expect(mapChatHeight(874)).toBe(297);
  });

  it('작은 화면에서도 말풍선 몇 줄은 보이고, 큰 화면에서 지도를 덮지 않는다', () => {
    expect(mapChatHeight(480)).toBe(200);
    expect(mapChatHeight(1200)).toBe(320);
  });
});
