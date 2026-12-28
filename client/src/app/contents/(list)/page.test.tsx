import { describe, expect, it } from "vitest";

import ForYouPage from "../../(moved)/dashboard/for-you/page";
import ContentsPage from "./page";

// redirect()가 던지는 오류의 digest는 "NEXT_REDIRECT;replace;주소;307;"이다.
async function destinationOf(
  page: Promise<unknown>,
): Promise<string | undefined> {
  const error = await page.then(
    () => null,
    (reason: { digest?: string }) => reason,
  );
  return error?.digest?.split(";")[2];
}

describe("옛 목록 주소", () => {
  it.each([
    ["/contents", ContentsPage],
    ["/dashboard/for-you", ForYouPage],
  ])("%s는 조건을 지키며 탐색으로 옮겨 간다", async (_, Page) => {
    const searchParams = Promise.resolve({
      regions: "YEONGJU",
      cat: "FOOD",
      startDate: "2027-01-09",
    });

    expect(await destinationOf(Page({ searchParams }))).toBe(
      "/explore?cat=FOOD&region=YEONGJU",
    );
    expect(
      await destinationOf(Page({ searchParams: Promise.resolve({}) })),
    ).toBe("/explore");
  });
});
