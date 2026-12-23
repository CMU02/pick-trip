// 화면마다 카드와 버튼이 함께 쓰는 모양. 자리표시도 같은 값을 써서 확인 뒤 튀지 않는다.
export const CARD_CLASS =
  "overflow-hidden rounded-xl border border-border bg-card shadow-xs";

export const CARD_HEAD_CLASS =
  "flex flex-none items-center gap-3 px-5 py-[18px] @sm:px-6 @sm:py-5";

export const FOCUS_CLASS =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground";

// 데스크톱은 시안의 32px, 모바일과 터치 화면은 44px.
export const SMALL_BUTTON_CLASS = `inline-flex h-8 flex-none items-center justify-center gap-1.5 rounded-md border border-input bg-background px-3 text-[13px] leading-5 font-medium whitespace-nowrap shadow-xs transition-colors hover:bg-accent max-md:h-11 max-md:min-w-11 pointer-coarse:h-11 pointer-coarse:min-w-11 ${FOCUS_CLASS}`;
