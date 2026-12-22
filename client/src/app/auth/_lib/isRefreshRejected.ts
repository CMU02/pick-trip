import { ApiError } from "@/lib/errors";

// 백엔드가 리프레시 토큰을 거절했는지. 장애나 끊긴 연결은 토큰이 아직 유효할 수
// 있어 거절로 보지 않는다. 거절로 보면 쿠키가 지워져 로그아웃된다.
export function isRefreshRejected(error: unknown): boolean {
  return error instanceof ApiError && [400, 401, 403].includes(error.status);
}
