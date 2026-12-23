import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/errors";
import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";

import { getFirstContents } from "./firstContents";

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
