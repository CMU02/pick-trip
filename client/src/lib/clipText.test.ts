import { describe, expect, it } from "vitest";
import { clipText } from "./clipText";

describe("clipText", () => {
  it("짧으면 그대로 둔다", () => {
    expect(clipText("하동", 2)).toBe("하동");
  });

  it.each([
    ["한글", "가나다라", 3, "가나다"],
    ["두 칸짜리 이모지", "가나😀", 3, "가나"],
    ["이어 붙인 이모지", "가👨‍👩‍👧나", 5, "가"],
    ["국기", "🇰🇷🇰🇷", 6, "🇰🇷"],
  ])("%s를 반으로 쪼개지 않는다", (_, text, max, expected) => {
    expect(clipText(text, max)).toBe(expected);
  });

  it("글자 하나가 길이를 넘으면 깨진 반쪽만 뺀다", () => {
    expect(clipText("👨‍👩‍👧", 4)).toBe("👨‍");
  });
});
