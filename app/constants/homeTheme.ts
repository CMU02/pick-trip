// 홈 대시보드·담이 채팅·지도 홈 시안에만 쓰는 값. 공용 색(constants/colors.ts)에 없는 것만 둔다.
export const HOME_THEME = {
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
  mapControlBg: 'rgba(255, 255, 255, 0.9)',
  mapCardLine: '#F4F4F4',
  mapTopFade: 'rgba(255, 255, 255, 0.72)',
  // 지도 요약 막대: 많은 분류부터 진한 색
  summaryShades: ['#000000', '#555555', '#A8A8A8', '#D9D9D9'],
} as const;
