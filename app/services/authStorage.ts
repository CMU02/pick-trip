import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'pick-trip.access-token';
const REFRESH_TOKEN_KEY = 'pick-trip.refresh-token';

// 로그인·로그아웃할 때마다 바뀌는 번호. 요청을 보낸 뒤 세션이 바뀌었는지 가려낸다.
// 토큰 값은 같은 세션에서도 갱신으로 바뀌어 기준이 되지 못한다.
let session = 0;

// 로그아웃·만료로 세션이 끝났는지. 토큰을 지우지 못해 저장소에 남아도 쓰지 않게 한다.
// 앱을 켠 직후에는 저장된 세션이 이어지는 것으로 본다.
let ended = false;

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

async function deleteTokens(): Promise<void> {
  // hasStoredSession이 보는 액세스 토큰부터 지운다. 도중에 앱이 종료돼도 로그인으로 복원되지 않는다.
  try {
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
  } finally {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  }
}

// 삭제가 실패해도 세션은 끝난 것이므로, 던지지 않고 한 번 더 지워 본 뒤 경고만 남긴다.
async function endSession(): Promise<void> {
  session += 1;
  ended = true;
  await deleteTokens()
    .catch(deleteTokens)
    .catch((error) => console.warn('[auth] 토큰 삭제 실패', error));
}

export function getSession(): number {
  return session;
}

interface TakenTokens {
  accessToken: string | null;
  refreshToken: string | null;
}

// 로그아웃할 때 토큰을 꺼내고 저장소를 비운다. 이미 끝난 세션이면 null.
export function takeTokens(): Promise<TakenTokens | null> {
  return enqueue(async () => {
    if (ended) return null;
    // 읽지 못해도 저장소는 비운다.
    const [accessToken, refreshToken] = await Promise.all([
      getAccessToken().catch(() => null),
      getRefreshToken().catch(() => null),
    ]);
    await endSession();
    return { accessToken, refreshToken };
  });
}

// 새로 로그인한 토큰을 저장한다. 갱신한 토큰은 replaceTokens로 저장한다.
export function saveTokens(accessToken: string, refreshToken: string): Promise<void> {
  return enqueue(async () => {
    session += 1;
    await writeTokens(accessToken, refreshToken);
    // 저장에 실패하면 로그인도 실패한 것이므로, 다 저장한 뒤에 바꾼다.
    ended = false;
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
  if (ended) return { accessToken: null, session };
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
