import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";

import { getRegionContents, getStaticRegionContents } from "./regionContents";

vi.mock("next/cache", () => ({ unstable_cache: <T>(load: T) => load }));
vi.mock("@/services/contentService", () => ({ getContents: vi.fn() }));

const mockGetContents = vi.mocked(getContents);

const makeContents = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `c-${from + i}`,
  })) as Content[];

describe("getRegionContents", () => {
  beforeEach(() => {
    mockGetContents.mockReset();
  });

  it("그 지역만 최대 개수로 한 번 요청하고, 다 받았으면 끝낸다", async () => {
    mockGetContents.mockResolvedValueOnce({
      contents: makeContents(0, 40),
      total: 40,
    });

    expect(await getRegionContents("HADONG")).toHaveLength(40);
    expect(mockGetContents).toHaveBeenCalledTimes(1);
    expect(mockGetContents).toHaveBeenCalledWith(
      expect.objectContaining({ regions: ["HADONG"], page: 0, size: 40 }),
    );
  });

  it("남은 묶음을 모두 받아 순서대로 잇는다", async () => {
    mockGetContents.mockImplementation(async ({ page = 0 }) => ({
      contents: makeContents(page * 40, page === 2 ? 5 : 40),
      total: 85,
    }));

    const contents = await getRegionContents("YEONGJU");

    expect(mockGetContents).toHaveBeenCalledTimes(3);
    expect(contents.map(({ id }) => id)).toEqual(
      makeContents(0, 85).map(({ id }) => id),
    );
  });

  it("두 묶음에 걸쳐 온 콘텐츠는 한 번만 남긴다", async () => {
    mockGetContents
      .mockResolvedValueOnce({ contents: makeContents(0, 40), total: 41 })
      .mockResolvedValueOnce({ contents: makeContents(39, 2), total: 41 });

    expect(await getRegionContents("YECHEON")).toHaveLength(41);
  });

  it("쓰지 않는 긴 소개 글과 방문자 수는 저장하지 않는다", async () => {
    mockGetContents.mockResolvedValueOnce({
      contents: [
        {
          ...makeContents(0, 1)[0],
          name: "쌍계사",
          summary: "긴 글",
          visitorStats: null,
        },
      ],
      total: 1,
    });

    expect(await getRegionContents("HADONG")).toEqual([
      { id: "c-0", name: "쌍계사" },
    ]);
  });

  it("한 묶음이라도 실패하면 던진다", async () => {
    mockGetContents
      .mockResolvedValueOnce({ contents: makeContents(0, 40), total: 80 })
      .mockRejectedValueOnce(new Error("network down"));

    await expect(getRegionContents("HADONG")).rejects.toThrow("network down");
  });
});

describe("getStaticRegionContents", () => {
  beforeEach(() => {
    mockGetContents.mockReset().mockRejectedValue(new Error("network down"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("운영이 아닌 빌드에서 끝내 못 받으면 null을 준다", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);

    const result = getStaticRegionContents("HADONG");
    await vi.advanceTimersByTimeAsync(45_000);

    expect(await result).toBeNull();
  });

  it("운영 배포 빌드에서 끝내 못 받으면 던져서 앞서 배포한 화면을 남긴다", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    vi.stubEnv("VERCEL_ENV", "production");

    const result = expect(getStaticRegionContents("HADONG")).rejects.toThrow(
      "network down",
    );
    await vi.advanceTimersByTimeAsync(45_000);

    await result;
  });

  it("실행 중에 실패하면 던져서 앞서 만든 화면을 남긴다", async () => {
    await expect(getStaticRegionContents("HADONG")).rejects.toThrow(
      "network down",
    );
  });
});
