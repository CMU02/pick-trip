// iOS의 ScrollView가 자기 자리에서 터치를 잡지 않게, 누름 영역을 폭은 그대로 둔 채 창 오른쪽 밖으로 옮긴다.
// 왼쪽만 당기면 스크롤이 창보다 좁을 때 폭이 음수가 되고, iOS는 그것을 뒤집어 스크롤 오른쪽 띠로 읽는다.
export const passThroughHitSlop = (windowWidth: number) => ({
  left: -2 * windowWidth,
  right: 2 * windowWidth,
});
