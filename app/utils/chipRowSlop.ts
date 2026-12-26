const CHIP_HEIGHT = 32;
const ROW_GAP = 6;
// 화면 밀도에 따라 두 줄 높이가 70보다 조금 작게 재질 수 있다.
const TWO_ROWS = CHIP_HEIGHT * 2;

// 높이 32px 칩 줄의 위아래 누름 영역. 두 줄로 감기면 줄 사이 6px을 반씩 나눠 위아래 칩이 겹치지 않게 한다.
export const chipRowSlop = (rowHeight: number) => (rowHeight >= TWO_ROWS ? ROW_GAP / 2 : 6);
