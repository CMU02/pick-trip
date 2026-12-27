import { describe, expect, it } from "vitest";

import { CONTENT_CATEGORIES, CONTENT_CATEGORY_ORDER } from "./content";

describe("CONTENT_CATEGORY_ORDER", () => {
  it("음식 → 축제 → 관광지 → 문화 → 자연 → 체험 순서다", () => {
    expect([...CONTENT_CATEGORY_ORDER]).toEqual([
      "FOOD",
      "FESTIVAL",
      "ATTRACTION",
      "CULTURE",
      "NATURE",
      "EXPERIENCE",
    ]);
  });

  it("CONTENT_CATEGORIES는 CONTENT_CATEGORY_ORDER와 같은 순서다", () => {
    expect(CONTENT_CATEGORIES).toEqual([...CONTENT_CATEGORY_ORDER]);
  });
});
