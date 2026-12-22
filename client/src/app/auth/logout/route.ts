import { type NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_PATH, REFRESH_TOKEN_COOKIE } from "@/lib/authCookies";
import { ApiError } from "@/lib/errors";
import { logoutUser, refreshAccessToken } from "@/services/authService";

// 탭을 오래 열어 두면 액세스 토큰이 만료돼 백엔드가 401로 거절한다. 그대로 끝내면
// 서버에 이 브라우저의 로그인이 남으므로, 리프레시 쿠키로 갱신해 한 번 더 부른다.
async function endServerSession(accessToken?: string, refreshToken?: string) {
  try {
    await logoutUser(accessToken);
  } catch (error) {
    const isUnauthorized = error instanceof ApiError && error.status === 401;
    if (!isUnauthorized || !refreshToken) throw error;
    const tokens = await refreshAccessToken({ refreshToken });
    await logoutUser(tokens.accessToken);
  }
}

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const accessToken = authHeader?.replace(/^Bearer\s+/i, "");
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  try {
    await endServerSession(accessToken, refreshToken);
  } catch {
    // 백엔드 로그아웃 호출이 실패해도 로컬 세션(쿠키)은 정리한다 (best-effort).
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.delete({
    name: REFRESH_TOKEN_COOKIE,
    path: AUTH_COOKIE_PATH,
  });
  return response;
}
