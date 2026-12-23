import type { Content } from "@/types/content";

const OTHER_SIZE = 6;

// 늘 앞의 몇 곳만 보여주면 나머지 상세는 링크를 받지 못한다. 자기 다음부터 골라
// 모든 상세가 고르게 링크를 받게 한다.
export function pickOtherContents(
  contents: Content[],
  currentId: string,
): Content[] {
  const index = contents.findIndex(({ id }) => id === currentId);
  const others =
    index < 0
      ? contents
      : [...contents.slice(index + 1), ...contents.slice(0, index)];
  return others.slice(0, OTHER_SIZE);
}
