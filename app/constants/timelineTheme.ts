// 바구니 예상 시간표·일정 결과 타임라인 시안에만 있는 값. 공용 색(COLORS)에 없는 단계라
// 이 두 화면이 같이 쓰는 파일로 둔다.
export const TIMELINE_COLORS = {
  // 펼친 장소 줄 바탕(시안 --fill-2)
  surfaceSoft: '#FAFAFA',
  // 칩 테두리·시트 손잡이(시안 #e5e5e5)
  chipBorder: '#E5E5E5',
  // 칩·세그먼트의 선택 안 된 글자(시안 #555)
  chipText: '#555555',
  // 메뉴에서 누를 수 없는 항목 글자(시안 #c4c4c4)
  disabledText: '#C4C4C4',
  // 메뉴 항목 사이 선(시안 --line-soft)
  lineSoft: '#F4F4F4',
  // 길게 누름 메뉴 뒤 어둡게 까는 막(시안 .ctx-dim)
  menuDim: 'rgba(0, 0, 0, 0.22)',
  // 주 버튼 안 보조 글자(시안 .btn-sub)
  buttonSubText: 'rgba(255, 255, 255, 0.6)',
  buttonSubTextDisabled: 'rgba(255, 255, 255, 0.85)',
  // 지도 위 상단을 밝게 덮는 막(시안 .map::after)
  mapFadeTop: 'rgba(255, 255, 255, 0.78)',
  mapFadeBottom: 'rgba(255, 255, 255, 0)',
  segmentSubActive: 'rgba(255, 255, 255, 0.7)',
} as const;

// 타임라인 칸 너비(시안 grid-template-columns: 40px 22px 1fr auto; column-gap: 8px).
// 시각 칸만 시안보다 6px 넓다 — 40px이면 13px SemiBold "12:30"이 큰 글씨에서 말줄임된다
// (예전 일정 화면 ItineraryDaySchedule도 46px였다). 레일·본문 위치는 모두 이 값에서 계산한다.
export const TIMELINE_TIME_WIDTH = 46;
export const TIMELINE_RAIL_WIDTH = 22;
export const TIMELINE_COLUMN_GAP = 8;
// 본문이 시작하는 x 위치. "이 날에 장소 더하기"처럼 본문 칸에 맞춰 들여 쓰는 요소가 쓴다.
export const TIMELINE_BODY_INSET =
  TIMELINE_TIME_WIDTH + TIMELINE_RAIL_WIDTH + TIMELINE_COLUMN_GAP * 2;
