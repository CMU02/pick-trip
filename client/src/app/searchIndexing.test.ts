import { existsSync, globSync } from "node:fs";
import path from "node:path";

import type { Metadata } from "next";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { PUBLIC_PATHS, SITE_URL } from "@/lib/site";

// next/font는 빌드 때만 함수로 바뀌어 테스트에서는 부를 수 없다.
vi.mock("next/font/google", () => ({ Roboto: () => ({ className: "" }) }));

const APP_DIR = import.meta.dirname;

// "contents/(list)/page.tsx" → "/contents". 주소가 데이터마다 달라지는 동적
// 라우트는 generateMetadata를 쓰므로 뺀다.
const staticPages = globSync("**/page.tsx", { cwd: APP_DIR })
  .filter((file) => !file.includes("["))
  .map((file) => {
    const segments = path
      .dirname(file)
      .split(path.sep)
      .filter((segment) => segment !== "." && !segment.startsWith("("));
    return { route: `/${segments.join("/")}`, file: path.join(APP_DIR, file) };
  });

async function metadataOf(file: string): Promise<Metadata> {
  return (await import(file)).metadata;
}

const publicPages = staticPages.filter(({ route }) =>
  PUBLIC_PATHS.includes(route),
);
const privatePages = staticPages.filter(
  ({ route }) => !PUBLIC_PATHS.includes(route),
);

describe("검색 노출", () => {
  // 처음 불러올 때 화면 전체를 변환하느라 오래 걸린다. 한 번에 불러 두어 뒤의
  // 검사가 시간 제한에 걸리지 않게 한다.
  beforeAll(async () => {
    await Promise.all(staticPages.map(({ file }) => import(file)));
  }, 60_000);

  it("공개 목록의 주소마다 페이지가 있다", () => {
    expect(publicPages.map(({ route }) => route).sort()).toEqual(
      [...PUBLIC_PATHS].sort(),
    );
  });

  it.each(publicPages)(
    "$route: 자기 주소를 canonical로 알린다",
    async ({ route, file }) => {
      const metadata = await metadataOf(file);

      expect(metadata.alternates?.canonical).toBe(
        new URL(route, SITE_URL).toString(),
      );
      expect(metadata.robots).toBeUndefined();
    },
  );

  it.each(privatePages)(
    "$route: 공개 목록에 없으므로 noindex다",
    async ({ file }) => {
      expect((await metadataOf(file)).robots).toMatchObject({ index: false });
    },
  );

  it("조건 없는 콘텐츠 목록은 색인하지 않되 링크는 따라가게 한다", async () => {
    const { robots, alternates } = await metadataOf(
      path.join(APP_DIR, "contents/(list)/page.tsx"),
    );

    expect(robots).toEqual({ index: false, follow: true });
    expect(alternates?.canonical).toBeUndefined();
  });

  // 브랜드는 루트 layout의 title.template이 붙인다.
  it.each(staticPages)(
    "$route: 제목에 브랜드를 직접 적지 않는다",
    async ({ file }) => {
      expect(
        JSON.stringify((await metadataOf(file)).title ?? ""),
      ).not.toContain("PickTrip");
    },
  );

  // 상위 폴더의 loading.tsx도 하위 라우트를 감싸므로 함께 본다.
  it.each([
    "loading.tsx",
    "contents/loading.tsx",
    "contents/[id]/loading.tsx",
    "regions/loading.tsx",
    "regions/[region]/loading.tsx",
    "regions/[region]/page/loading.tsx",
    "regions/[region]/page/[page]/loading.tsx",
  ])("없는 주소가 404로 응답하도록 %s를 두지 않는다", (file) => {
    expect(existsSync(path.join(APP_DIR, file))).toBe(false);
  });
});
