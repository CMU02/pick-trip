import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/errors";
import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";

import { getFirstContents, getStaticFirstContents } from "./firstContents";

vi.mock("@/services/contentService", () => ({ getContents: vi.fn() }));

const params = { regions: ["HADONG"], startDate: "2026-12-23", nights: 0 };

describe("getFirstContents", () => {
  it("첫 화면에 그릴 20개를 요청한다", async () => {
    const contents = [{ id: "1" }] as Content[];
    vi.mocked(getContents).mockResolvedValueOnce({ contents, total: 41 });

    const result = await getFirstContents(params);

    expect(getContents).toHaveBeenCalledWith({ ...params, size: 20 });
    expect(result).toEqual({ contents, total: 41, error: null });
  });

  it("실패하면 예외 대신 안내 문구를 돌려준다", async () => {
    vi.mocked(getContents).mockRejectedValueOnce(
      new ApiError(500, "서버 오류입니다."),
    );

    expect(await getFirstContents(params)).toEqual({
      contents: [],
      total: 0,
      error: "서버 오류입니다.",
    });
  });
});

describe("getStaticFirstContents", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.mocked(getContents).mockReset();
  });

  it("받으면 그대로 돌려준다", async () => {
    vi.mocked(getContents).mockResolvedValueOnce({ contents: [], total: 0 });

    expect(await getStaticFirstContents(params)).toEqual({
      contents: [],
      total: 0,
      error: null,
    });
  });

  it("다시 만들다 실패하면 던져서 앞서 만든 화면이 남게 한다", async () => {
    vi.mocked(getContents).mockRejectedValueOnce(
      new ApiError(500, "서버 오류입니다."),
    );

    await expect(getStaticFirstContents(params)).rejects.toThrow(
      "서버 오류입니다.",
    );
  });

  it("운영이 아닌 빌드에서는 던지지 않고 안내 문구를 돌려준다", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    vi.mocked(getContents).mockRejectedValue(
      new ApiError(500, "서버 오류입니다."),
    );

    const result = getStaticFirstContents(params);
    await vi.advanceTimersByTimeAsync(45_000);

    expect((await result).error).toBe("서버 오류입니다.");
  });

  it("운영 배포 빌드에서 끝내 못 받으면 던져서 앞서 배포한 화면을 남긴다", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    vi.stubEnv("VERCEL_ENV", "production");
    vi.mocked(getContents).mockRejectedValue(
      new ApiError(500, "서버 오류입니다."),
    );

    const result = expect(getStaticFirstContents(params)).rejects.toThrow(
      "서버 오류입니다.",
    );
    await vi.advanceTimersByTimeAsync(45_000);

    await result;
  });
});
