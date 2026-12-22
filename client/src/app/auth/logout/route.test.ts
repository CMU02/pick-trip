import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/authService", () => ({
  logoutUser: vi.fn(),
  refreshAccessToken: vi.fn(),
}));

import { ApiError } from "@/lib/errors";
import { logoutUser, refreshAccessToken } from "@/services/authService";
import { POST } from "./route";

const mockLogout = vi.mocked(logoutUser);
const mockRefresh = vi.mocked(refreshAccessToken);

const REFRESH_COOKIE = "pt_refresh_token=refresh-1";

function post(headers: Record<string, string>): NextRequest {
  return new NextRequest("http://localhost/auth/logout", {
    method: "POST",
    headers,
  });
}

async function expectSessionCleared(response: Response) {
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ ok: true });
  // 발급할 때와 Path가 다르면 브라우저가 쿠키를 지우지 않는다.
  expect(response.headers.get("set-cookie")).toMatch(
    /^pt_refresh_token=; Path=\/auth; Expires=Thu, 01 Jan 1970/,
  );
}

describe("POST /auth/logout", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("액세스 토큰이 유효하면 갱신하지 않고 로그아웃한다", async () => {
    const result = await POST(
      post({ authorization: "Bearer access-1", cookie: REFRESH_COOKIE }),
    );

    expect(mockLogout).toHaveBeenCalledExactlyOnceWith("access-1");
    expect(mockRefresh).not.toHaveBeenCalled();
    await expectSessionCleared(result);
  });

  it.each([
    ["만료됐으면", { authorization: "Bearer access-1" }, "access-1"],
    ["없으면", {}, undefined],
  ])(
    "액세스 토큰이 %s 리프레시 쿠키로 갱신해 다시 로그아웃한다",
    async (_, headers, firstToken) => {
      mockLogout.mockRejectedValueOnce(new ApiError(401, "인증 필요"));
      mockRefresh.mockResolvedValueOnce({
        accessToken: "access-2",
        refreshToken: "refresh-2",
      });

      const result = await POST(post({ ...headers, cookie: REFRESH_COOKIE }));

      expect(mockRefresh).toHaveBeenCalledExactlyOnceWith({
        refreshToken: "refresh-1",
      });
      expect(mockLogout.mock.calls).toEqual([[firstToken], ["access-2"]]);
      await expectSessionCleared(result);
    },
  );

  it("리프레시 쿠키가 없으면 갱신하지 않고 로컬 세션만 정리한다", async () => {
    mockLogout.mockRejectedValueOnce(new ApiError(401, "인증 필요"));

    const result = await POST(post({ authorization: "Bearer access-1" }));

    expect(mockRefresh).not.toHaveBeenCalled();
    await expectSessionCleared(result);
  });

  it("401이 아닌 실패면 갱신하지 않고 로컬 세션을 정리한다", async () => {
    mockLogout.mockRejectedValueOnce(new ApiError(503, "점검 중"));

    const result = await POST(
      post({ authorization: "Bearer access-1", cookie: REFRESH_COOKIE }),
    );

    expect(mockRefresh).not.toHaveBeenCalled();
    await expectSessionCleared(result);
  });

  it("갱신이 거절돼도 로컬 세션을 정리한다", async () => {
    mockLogout.mockRejectedValueOnce(new ApiError(401, "만료"));
    mockRefresh.mockRejectedValueOnce(new ApiError(401, "거절"));

    const result = await POST(
      post({ authorization: "Bearer access-1", cookie: REFRESH_COOKIE }),
    );

    expect(mockLogout).toHaveBeenCalledTimes(1);
    await expectSessionCleared(result);
  });

  it("다시 부른 로그아웃이 실패해도 한 번만 다시 부르고 로컬 세션을 정리한다", async () => {
    mockLogout.mockRejectedValue(new ApiError(401, "만료"));
    mockRefresh.mockResolvedValueOnce({
      accessToken: "access-2",
      refreshToken: "refresh-2",
    });

    const result = await POST(
      post({ authorization: "Bearer access-1", cookie: REFRESH_COOKIE }),
    );

    expect(mockLogout).toHaveBeenCalledTimes(2);
    await expectSessionCleared(result);
  });
});
