interface KeyboardLiftInput {
  keyboardHeight: number;
  // 키보드가 없을 때와 지금의 창 높이
  fullHeight: number;
  height: number;
}

// 아래에 붙은 창을 키보드 위로 얼마나 올릴지. Modal 창은 기기에 따라 키보드만큼 스스로 줄기도 하고
// (edge-to-edge가 아닌 Android) 그대로이기도 해서, 이미 줄어든 만큼은 빼고 올린다.
export const keyboardLift = ({ keyboardHeight, fullHeight, height }: KeyboardLiftInput): number =>
  Math.max(0, keyboardHeight - Math.max(0, fullHeight - height));
