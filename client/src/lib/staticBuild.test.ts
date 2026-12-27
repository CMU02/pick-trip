import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canBuildWithoutContents, retryDuringBuild } from "./staticBuild";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("retryDuringBuild", () => {
  it("빌드 중에 잠깐 끊기면 다시 시도해서 받는다", async () => {
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("502"))
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValueOnce("장소");

    const result = retryDuringBuild(load);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await result).toBe("장소");
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("빌드 중에 계속 실패하면 45초 안에 그만두고 던진다", async () => {
    vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
    const load = vi.fn().mockRejectedValue(new Error("502"));

    const result = expect(retryDuringBuild(load)).rejects.toThrow("502");
    await vi.advanceTimersByTimeAsync(45_000);

    await result;
    expect(load).toHaveBeenCalledTimes(10);
  });

  it("빌드가 아니면 한 번만 부르고 던진다", async () => {
    const load = vi.fn().mockRejectedValue(new Error("502"));

    await expect(retryDuringBuild(load)).rejects.toThrow("502");
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("canBuildWithoutContents", () => {
  it.each([
    ["운영이 아닌 빌드", PHASE_PRODUCTION_BUILD, "preview", true],
    ["운영 배포 빌드", PHASE_PRODUCTION_BUILD, "production", false],
    ["실행 중", "", "preview", false],
  ])("%s", (_, phase, vercelEnv, expected) => {
    vi.stubEnv("NEXT_PHASE", phase);
    vi.stubEnv("VERCEL_ENV", vercelEnv);

    expect(canBuildWithoutContents()).toBe(expected);
  });
});
