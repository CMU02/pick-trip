/** 서버가 받는 길이(UTF-16 단위)로 자른다. 이모지 같은 글자를 반으로 쪼개지 않는다. */
export function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  const end =
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("ko").segment(text).containing(max)?.index
      : undefined;
  // 글자 하나가 상한보다 길거나 나누는 기능이 없으면 깨진 반쪽만 뺀다.
  return text.slice(0, end || max).replace(/[\uD800-\uDBFF]$/, "");
}
