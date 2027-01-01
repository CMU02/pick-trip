// 두 줄 이상이 될 수 있는 한글 문장에 쓴다. 아이폰은 기본이 글자 단위 줄바꿈이라 "한옥 마/당과"처럼 끊긴다.
// 안드로이드는 이미 단어 단위로 끊어서 이 값을 쓰지 않는다.
export const WORD_WRAP = { lineBreakStrategyIOS: 'hangul-word' } as const;
