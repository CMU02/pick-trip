import { Platform } from 'react-native';

// 내 정보 시안에만 있는 값. 공용 색(constants/colors.ts)에 없는 회색 단계와 카드 그림자를 둔다.
export const PROFILE_COLORS = {
  chipBorder: '#E5E5E5',
  chipText: '#555555',
  chevron: '#C4C4C4',
  rowPressed: '#FAFAFA',
  switchOff: '#E5E5E5',
  // Android Material 3 스위치의 꺼진 상태 테두리·손잡이
  switchOffAndroid: '#8A8A8A',
  // 카카오 로그인 디자인 가이드: 노란 배경 + 85% 검정 글자
  kakaoBg: '#FEE500',
  kakaoText: 'rgba(0, 0, 0, 0.85)',
  // 구글 브랜딩 가이드: 흰 배경 + 회색 테두리 + 진한 글자
  googleBorder: '#747775',
  googleText: '#1F1F1F',
};

// 시안 카드 그림자 0 2px 6px rgba(0,0,0,0.06). RN의 shadowRadius는 CSS blur의 절반쯤이다.
export const PROFILE_CARD_SHADOW = Platform.select({
  ios: {
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
  },
  default: { elevation: 1 },
});

// 다가오는 여행(검정 카드) 그림자 0 6px 20px rgba(0,0,0,0.10)
export const PROFILE_TRIP_CARD_SHADOW = Platform.select({
  ios: {
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  default: { elevation: 4 },
});

export const PROFILE_CARD_RADIUS = 22;
