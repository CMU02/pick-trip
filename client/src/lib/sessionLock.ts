const LOCK_NAME = "pick-trip:session";
// 앞 탭의 요청이 멈춰 있으면 끝없이 기다리지 않는다.
const MAX_WAIT_MS = 10_000;

// 세션 확인을 탭끼리 한 번에 하나씩만 하게 한다. 갱신 토큰은 한 번 쓰면 바뀌고 서버는
// 바로 앞 토큰만 60초 받아 준다. 여러 탭이 동시에 확인하면 그보다 옛 토큰을 보낸 탭이
// 거절되고 쿠키까지 지워져 모두 로그아웃될 수 있다.
export async function withSessionLock<T>(run: () => Promise<T>): Promise<T> {
  // 오래된 브라우저와 http 환경에는 없다.
  if (!navigator.locks) return run();

  let isStarted = false;
  try {
    return await navigator.locks.request(
      LOCK_NAME,
      { signal: AbortSignal.timeout(MAX_WAIT_MS) },
      () => {
        isStarted = true;
        return run();
      },
    );
  } catch (error) {
    if (isStarted) throw error;
    return run();
  }
}
