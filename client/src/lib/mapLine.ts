// 핀은 빨간 원, 길은 검정이다. 핀은 HTML이라 CSS 변수를 그대로 쓰지만, 길의 색은 SDK에
// 값으로 넘겨야 해서 같은 변수를 읽어 온다.
export function lineColor(): string {
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue("--foreground")
      .trim() || "black"
  );
}
