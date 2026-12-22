import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/authService", () => ({
  refreshAccessToken: vi.fn(),
  getCurrentUser: vi.fn(),
}));

import { ApiError } from "@/lib/errors";
import { getCurrentUser, refreshAccessToken } from "@/services/authService";
import type { UserMeResponse } from "@/types/auth";
import { POST } from "./route";

const mockRefresh = vi.mocked(refreshAccessToken);
const mockGetUser = vi.mocked(getCurrentUser);

const user: UserMeResponse = {
  uid: "uid-1",
  email: "user@example.com",
  nickname: "김여행",
  profileImageUrl: "https://example.com/profile.png",
  provider: "KAKAO",
  createdAt: "2026-01-01T00:00:00Z",
};
const GUEST = { accessToken: null, user: null };

function post(cookie?: string): NextRequest {
  return new NextRequest("http://localhost/auth/session", {
    method: "POST",
    headers: cookie ? { cookie } : undefined,
  });
}

const postAsMember = () => POST(post("pt_refresh_token=refresh-1"));

function expectCookieDeleted(response: Response) {
  const setCookie = response.headers.get("set-cookie") ?? "";
  expect(setCookie).toContain("pt_refresh_token=;");
  expect(setCookie).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
}

describe("POST /auth/session", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockRefresh.mockResolvedValue({
      accessToken: "access-2",
      refreshToken: "refresh-2",
    });
    mockGetUser.mockResolvedValue(user);
  });

  it("쿠키가 없으면 백엔드 호출 없이 비회원으로 답한다", async () => {
    const response = await POST(post());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(GUEST);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("갱신하면 회원 정보로 답하고 새 토큰 쿠키를 심는다", async () => {
    const response = await postAsMember();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      accessToken: "access-2",
      user,
    });
    expect(response.headers.get("set-cookie")).toContain(
      "pt_refresh_token=refresh-2",
    );
  });

  it.each([400, 401, 403])(
    "갱신이 %i로 거절되면 쿠키를 지우고 비회원으로 답한다",
    async (status) => {
      mockRefresh.mockRejectedValue(new ApiError(status, "거절"));

      const response = await postAsMember();

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual(GUEST);
      expectCookieDeleted(response);
    },
  );

  it.each([0, 429, 500, 503])(
    "갱신이 %i로 실패하면 쿠키를 건드리지 않고 503으로 답한다",
    async (status) => {
      mockRefresh.mockRejectedValue(new ApiError(status, "실패"));

      const response = await postAsMember();

      expect(response.status).toBe(503);
      expect(response.headers.get("set-cookie")).toBeNull();
    },
  );

  it.each([401, 403, 404])(
    "갱신한 뒤 회원 조회가 %i면 쿠키를 지우고 비회원으로 답한다",
    async (status) => {
      mockGetUser.mockRejectedValue(new ApiError(status, "없는 회원"));

      const response = await postAsMember();

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual(GUEST);
      expectCookieDeleted(response);
    },
  );

  it.each([0, 429, 500])(
    "갱신한 뒤 회원 조회가 %i로 실패하면 새 토큰 쿠키를 심고 503으로 답한다",
    async (status) => {
      mockGetUser.mockRejectedValue(new ApiError(status, "실패"));

      const response = await postAsMember();

      expect(response.status).toBe(503);
      expect(response.headers.get("set-cookie")).toContain(
        "pt_refresh_token=refresh-2",
      );
    },
  );
});
