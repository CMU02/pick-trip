import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/errors";
import { getContentById } from "@/services/contentService";

import ContentDetailPage, { generateMetadata } from "./page";

vi.mock("@/services/contentService", () => ({ getContentById: vi.fn() }));

const props = (id: string) => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve({}),
});

describe("콘텐츠 상세의 조회 실패", () => {
  it("없는 콘텐츠면 본문과 메타데이터 모두 404로 끝난다", async () => {
    vi.mocked(getContentById).mockRejectedValue(
      new ApiError(404, "콘텐츠를 찾을 수 없습니다.", "CONTENT_NOT_FOUND"),
    );

    const notFound = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };
    await expect(generateMetadata(props("1"))).rejects.toMatchObject(notFound);
    await expect(ContentDetailPage(props("1"))).rejects.toMatchObject(notFound);
  });

  it("일시적인 오류는 없는 콘텐츠로 처리하지 않는다", async () => {
    vi.mocked(getContentById).mockRejectedValue(
      new ApiError(502, "제공자 오류", "CONTENT_PROVIDER_FAILED"),
    );

    await expect(generateMetadata(props("2"))).resolves.toMatchObject({
      title: "여행 콘텐츠",
    });
    await expect(ContentDetailPage(props("2"))).resolves.toBeTruthy();
  });
});
