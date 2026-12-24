import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'pick-trip.access-token';
const REFRESH_TOKEN_KEY = 'pick-trip.refresh-token';

// 로그인·로그아웃할 때마다 바뀌는 번호. 요청을 보낸 뒤 세션이 바뀌었는지 가려낸다.
// 토큰 값은 같은 세션에서도 갱신으로 바뀌어 기준이 되지 못한다.
let session = 0;

// 로그아웃을 시작한 세션. 토큰은 서버 응답 뒤에 지우므로, 그사이에는 세션 번호가 그대로다.
let leaving: number | null = null;

// 키 두 개를 따로 쓰므로, 한 작업이 끝나기 전에 다른 작업이 끼어들면 두 세션의 토큰이 섞인다.
let lastJob: Promise<unknown> = Promise.resolve();

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const result = lastJob.then(job);
  // 앞 작업의 실패가 다음 작업을 막지 않게 한다.
  lastJob = result.catch(() => {});
  return result;
}

async function writeTokens(accessToken: string, refreshToken: string): Promise<void> {
  // 리프레시 토큰부터 저장한다. 새 액세스 토큰만 남으면 그 토큰이 만료될 때까지 갱신을
  // 하지 않아, 옛 리프레시 토큰을 받아 주는 유예(60초)를 놓치고 로그아웃된다.
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
}

async function endSession(): Promise<void> {
  // 삭제가 실패해도 옛 세션의 갱신 결과는 받지 않도록 번호부터 바꾼다.
  session += 1;
  await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

export function getSession(): number {
  return session;
}

// 로그아웃을 시작한다고 알리고, 나중에 지울 세션 번호를 돌려준다.
export function leaveSession(): number {
  leaving = session;
  return session;
}

// 사용자가 이미 로그아웃을 누른 세션인지. 이 세션의 만료는 알릴 필요가 없다.
export function isLeaving(target: number): boolean {
  return leaving === target;
}

// 새로 로그인한 토큰을 저장한다. 갱신한 토큰은 replaceTokens로 저장한다.
export function saveTokens(accessToken: string, refreshToken: string): Promise<void> {
  return enqueue(() => {
    session += 1;
    return writeTokens(accessToken, refreshToken);
  });
}

// 그 세션이 아직 이어질 때만 토큰을 바꾼다. 세션이 바뀌었으면 false.
export function replaceTokens(
  expected: number,
  accessToken: string,
  refreshToken: string,
): Promise<boolean> {
  return enqueue(async () => {
    if (session !== expected) return false;
    await writeTokens(accessToken, refreshToken);
    return true;
  });
}

// 액세스 토큰과 그 토큰의 세션 번호를 함께 읽는다. 읽는 사이 세션이 바뀌면 둘이 어긋나므로 다시 읽는다.
export async function readAccessToken(): Promise<{ accessToken: string | null; session: number }> {
  await lastJob;
  const current = session;
  const accessToken = await getAccessToken();
  return current === session ? { accessToken, session } : readAccessToken();
}

export function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

// 앱을 다시 켰을 때 로그인 상태를 복원할지 판단한다.
// 토큰이 유효한지까지는 보지 않는다. 만료됐다면 첫 API 호출이 401을 받고
// apiClient의 재발급 → 실패 시 onSessionExpired 경로가 게스트로 되돌린다.
export async function hasStoredSession(): Promise<boolean> {
  try {
    return (await getAccessToken()) !== null;
  } catch {
    // SecureStore 읽기 실패는 로그인 정보가 없는 것으로 간주한다.
    return false;
  }
}

export function clearTokens(): Promise<void> {
  return enqueue(endSession);
}

// 그 세션이 아직 이어질 때만 토큰을 지운다. 세션이 바뀌었으면 false.
export function clearTokensOf(expected: number): Promise<boolean> {
  return enqueue(async () => {
    if (session !== expected) return false;
    await endSession();
    return true;
  });
}
