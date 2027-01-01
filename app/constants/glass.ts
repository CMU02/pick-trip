// Liquid Glass 화면에서 여러 부품이 함께 쓰는 값. 시안(ios/glass.css) 기준이다.

// 하단 고정 영역의 보조 버튼·진한 유리 버튼에 섞는 흰 틴트(시안 --lg-fill-strong).
export const GLASS_STRONG_TINT = 'rgba(255,255,255,0.58)';

// 흰 바탕 대신 본문이 비치는 하단 영역 위에서 주 버튼(코랄 단색)이 떠 보이도록 주는 그림자.
export const GLASS_CTA_SHADOW = {
  shadowColor: '#DA4339',
  shadowOpacity: 0.28,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 8 },
} as const;

// 아래로 진해지는 흰 그라데이션 단계(시안 4번). 탭 바·하단 Dock·일정 하단 바 뒤에 깐다.
export const GLASS_FADE_COLORS = [
  'rgba(255,255,255,0)',
  'rgba(255,255,255,0.3)',
  'rgba(255,255,255,0.8)',
  'rgba(255,255,255,0.92)',
] as const;
export const GLASS_FADE_LOCATIONS = [0, 0.4, 0.75, 1] as const;

// 주 버튼을 얹는 하단 Dock의 그라데이션. 버튼부터 바닥까지 진하게 남아, 버튼과 탭 바 사이로 본문이
// 비치지 않는다. 위치는 dockFadeLocations(utils/glassLayout)가 Dock 높이로 정한다.
export const GLASS_DOCK_FADE_COLORS = [
  'rgba(255,255,255,0)',
  'rgba(255,255,255,0.92)',
  'rgba(255,255,255,0.96)',
] as const;
