import { Platform } from 'react-native';
import { COLORS } from './colors';

// Android는 반투명 바탕에 elevation 그림자를 주면 그림자가 비쳐 회색 얼룩이 진다.
// 그림자를 두는 유리 알약·버튼은 Android에서 불투명 흰색으로 그린다(시안 Android 탭바와 같은 판단).
const onAndroidOpaque = (translucent: string) =>
  Platform.OS === 'android' ? '#FFFFFF' : translucent;

// 홈 대시보드·담이 채팅·지도 홈 시안에만 쓰는 값. 공용 색(constants/colors.ts)에 없는 것만 둔다.
export const HOME_THEME = {
  // 그림자를 두는 유리 알약(칩·지도 위 알약). iOS는 시안의 반투명 흰색(COLORS.glass와 같다).
  glassFill: onAndroidOpaque('rgba(255, 255, 255, 0.78)'),
  // 사진 슬라이드 아래쪽 그림자(시안 slide::after). 지역 카드는 COLORS.photoShade(0.55)를 쓴다.
  slideShade: 'rgba(0, 0, 0, 0.62)',
  // 사진·지도 위 유리 알약 테두리
  glassLine: 'rgba(255, 255, 255, 0.9)',
  // 담이 말풍선 바탕과 답을 쓰는 중 점
  damiBubbleBg: '#F2F2F2',
  typingDot: '#BBBBBB',
  // 보낼 글이 없을 때의 보내기 아이콘
  sendIdle: '#AAAAAA',
  // 지도 홈
  mapBg: '#F2F2F2',
  mapControlIcon: '#777777',
  mapTopFade: 'rgba(255, 255, 255, 0.72)',
  // 지도 요약 막대: 많은 분류부터 진한 색
  summaryShades: [COLORS.coral700, COLORS.coral500, COLORS.coral300, COLORS.coral100],
} as const;

// 지도 홈에서 대화 전체를 볼 때 까는 흰 바탕의 그림자. elevation은 주지 않는다 — Android는 그리는 순서와
// 상관없이 elevation이 높은 형제에게 터치를 먼저 줘서, 바탕이 끌기를 가로채 위의 대화가 스크롤되지 않는다.
export const MAP_SHEET_SHADOW = {
  shadowColor: '#000000',
  shadowOpacity: 0.14,
  shadowRadius: 24,
  shadowOffset: { width: 0, height: -6 },
} as const;
