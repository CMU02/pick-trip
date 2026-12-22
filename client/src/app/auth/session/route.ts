import { type NextRequest, NextResponse } from "next/server";
import { isRefreshRejected } from "@/app/auth/_lib/isRefreshRejected";
import {
  AUTH_COOKIE_PATH,
  REFRESH_TOKEN_COOKIE,
  refreshTokenCookieOptions,
} from "@/lib/authCookies";
import { ApiError } from "@/lib/errors";
import { getCurrentUser, refreshAccessToken } from "@/services/authService";
import type { TokenRefreshResponse, UserMeResponse } from "@/types/auth";

function guestResponse() {
  const response = NextResponse.json({ accessToken: null, user: null });
  response.cookies.delete({
    name: REFRESH_TOKEN_COOKIE,
    path: AUTH_COOKIE_PATH,
  });
  return response;
}

// 회원인지 아직 모른다는 답. 비회원(200)과 구분해야 화면이 로그인 상태를 버리지 않는다.
function unavailableResponse() {
  return NextResponse.json(
    { message: "로그인 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요." },
    { status: 503 },
  );
}

function withRefreshToken(response: NextResponse, refreshToken: string) {
  response.cookies.set(
    REFRESH_TOKEN_COOKIE,
    refreshToken,
    refreshTokenCookieOptions(),
  );
  return response;
}

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  if (!refreshToken) {
    return NextResponse.json({ accessToken: null, user: null });
  }

  let tokens: TokenRefreshResponse;
  try {
    tokens = await refreshAccessToken({ refreshToken });
  } catch (error) {
    return isRefreshRejected(error) ? guestResponse() : unavailableResponse();
  }

  let user: UserMeResponse;
  try {
    user = await getCurrentUser(tokens.accessToken);
  } catch (error) {
    if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
      return guestResponse();
    }
    // 토큰은 이미 바뀌었으므로 새 토큰을 남겨야 다음 확인에서 로그인이 이어진다.
    return withRefreshToken(unavailableResponse(), tokens.refreshToken);
  }

  return withRefreshToken(
    NextResponse.json({ accessToken: tokens.accessToken, user }),
    tokens.refreshToken,
  );
}
