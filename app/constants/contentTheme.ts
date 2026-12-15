// 탐색·콘텐츠 상세 시안에만 쓰는 값. 공용 토큰(colors.ts)에 없는 것만 둔다.
export const CONTENT_THEME = {
  // 비활성 칩 테두리·글자 (시안 .chip, .seg-btn)
  chipBorder: '#E5E5E5',
  chipText: '#555555',
  // 사진 위에 얹는 원형 담기 버튼 (시안 .fest-card .add-btn)
  photoButtonBg: 'rgba(255, 255, 255, 0.78)',
  photoButtonBorder: 'rgba(255, 255, 255, 0.9)',
  // 사진 아래쪽 글자를 읽히게 하는 그늘 (시안 .fest-open::after)
  photoShadeBottom: 'rgba(0, 0, 0, 0.62)',
  photoMetaText: 'rgba(255, 255, 255, 0.86)',
  // 상세 사진 위쪽 그늘 (시안 .hero::before)
  heroShadeTop: 'rgba(0, 0, 0, 0.38)',
  heroDot: 'rgba(255, 255, 255, 0.55)',
} as const;
