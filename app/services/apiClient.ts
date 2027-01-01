import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import { API_BASE_URL, API_PREFIX } from '../constants/api';
import type { ApiErrorResponse } from '../types/apiError';
import {
  clearTokensOf,
  getRefreshToken,
  getSession,
  readAccessToken,
  replaceTokens,
} from './authStorage';

const NETWORK_ERROR: ApiErrorResponse = {
  code: 'NETWORK_ERROR',
  message: '인터넷 연결을 확인해주세요.',
  traceId: '',
};

// 토큰 갱신이 일시적으로 실패했을 때 쓴다. 원래 401 문구를 그대로 두면 로그인이 풀린 것처럼 보인다.
const REFRESH_UNAVAILABLE: ApiErrorResponse = {
  code: 'TOKEN_REFRESH_FAILED',
  message: '일시적인 오류가 발생했어요. 잠시 후 다시 시도해주세요.',
  traceId: '',
};

// 서버가 리프레시 토큰을 거절한 응답. 그 밖의 실패는 토큰이 아직 유효할 수 있다.
const REFRESH_REJECTED_STATUSES = [400, 401, 403];

// reject 값은 Error 여야 스택이 남는다. 호출부(toErrorMessage, favoriteApi 등)는 서버 응답의
// code·message·traceId 를 프로퍼티로 읽으므로 그 필드만 Error 에 얹는다(name·stack 등은 덮지 않는다).
// 본문이 객체가 아니거나 message 가 문자열이 아니면 빈 message 로 둬 호출부 기본 문구가 쓰이게 한다.
export function toApiError(data: unknown): Error & Partial<ApiErrorResponse> {
  const fields = data && typeof data === 'object' ? (data as Partial<ApiErrorResponse>) : {};
  const message = typeof fields.message === 'string' ? fields.message : '';
  return Object.assign(new Error(message), { code: fields.code, traceId: fields.traceId });
}

export const apiClient = axios.create({
  baseURL: `${API_BASE_URL}${API_PREFIX}`,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let onSessionExpired: (() => void) | null = null;

export function setOnSessionExpired(callback: () => void): void {
  onSessionExpired = callback;
}

interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

type SessionRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
  _session?: number;
  _anonymous?: boolean;
};

async function requestRefresh(refreshToken: string): Promise<RefreshResponse> {
  const { data } = await axios.post<RefreshResponse>(
    `${API_BASE_URL}${API_PREFIX}/auth/token/refresh`,
    { refreshToken },
    { timeout: apiClient.defaults.timeout },
  );
  if (!data?.accessToken || !data.refreshToken) {
    throw toApiError(REFRESH_UNAVAILABLE);
  }
  return data;
}

function requestLogout(accessToken: string) {
  return axios.delete(`${API_BASE_URL}${API_PREFIX}/auth/logout`, {
    // biome-ignore lint/style/useNamingConvention: HTTP 헤더 이름은 표준 표기를 따른다
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: apiClient.defaults.timeout,
  });
}

// 저장소에서 꺼낸 토큰으로 서버의 로그인을 끝낸다. 저장소를 읽고 쓰는 apiClient를 거치면
// 갱신한 토큰이 다시 저장되거나 새로 로그인한 계정의 토큰이 붙을 수 있어 따로 보낸다.
export async function revokeSession(
  accessToken: string | null,
  refreshToken: string | null,
): Promise<void> {
  if (accessToken) {
    try {
      await requestLogout(accessToken);
      return;
    } catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 401) throw error;
    }
  }
  if (!refreshToken) return;
  // 서버는 유효한 액세스 토큰을 요구한다. 진행 중이던 갱신이 토큰을 먼저 바꿨어도 60초 유예로 받아 준다.
  const refreshed = await requestRefresh(refreshToken);
  await requestLogout(refreshed.accessToken);
}

let refreshing: { session: number; promise: Promise<string | null> } | null = null;

// 새 액세스 토큰을 돌려준다. null 은 다시 로그인해야 하거나, 그사이 세션이 바뀌었다는 뜻이다.
// 일시적 실패는 호출부에 넘길 Error 를 던진다.
async function refreshAccessToken(session: number): Promise<string | null> {
  try {
    const refreshToken = await getRefreshToken();
    // 세션이 바뀌었으면 방금 읽은 것은 새 계정의 토큰일 수 있다.
    if (!refreshToken || getSession() !== session) return null;
    const data = await requestRefresh(refreshToken);
    // 서버는 이미 토큰을 바꿨다. 새 토큰을 놓치면 유예(60초) 뒤 로그아웃되므로 한 번 더 저장한다.
    const save = () => replaceTokens(session, data.accessToken, data.refreshToken);
    const saved = await save().catch(save);
    return saved ? data.accessToken : null;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (!error.response) throw toApiError(NETWORK_ERROR);
      if (REFRESH_REJECTED_STATUSES.includes(error.response.status)) return null;
    }
    throw toApiError(REFRESH_UNAVAILABLE);
  }
}

// 같은 세션의 요청은 갱신 하나를 함께 기다린다. 다른 세션의 갱신 결과는 쓸 수 없다.
function shareRefresh(session: number): Promise<string | null> {
  if (refreshing?.session === session) return refreshing.promise;
  const promise = refreshAccessToken(session).finally(() => {
    if (refreshing?.promise === promise) refreshing = null;
  });
  refreshing = { session, promise };
  return promise;
}

apiClient.interceptors.request.use(async (config: SessionRequestConfig) => {
  // 다시 보내는 요청에는 갱신한 토큰이 이미 붙어 있다. 여기서 또 읽으면 새 계정의 토큰이 붙을 수 있다.
  if (config._retry || config._anonymous) return config;
  try {
    const { accessToken, session } = await readAccessToken();
    config._session = session;
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
  } catch {
    // 토큰 조회 실패는 무시하고 인증 헤더 없이 요청을 진행한다.
  }
  return config;
});

// 저장된 토큰을 붙이지 않고 보낸다. 로그인 요청의 401은 로그인 실패일 뿐이라, 기기에 남은 토큰을
// 갱신하거나 지우면 안 된다.
export function postAnonymously<T>(url: string, body: unknown) {
  const config: AxiosRequestConfig & Pick<SessionRequestConfig, '_anonymous'> = {
    _anonymous: true,
  };
  return apiClient.post<T>(url, body, config);
}

// 401을 '세션 만료'로 볼지 판단한다.
// 요청 인터셉터는 토큰이 있을 때만 Authorization을 붙인다. 헤더 없이 나간 요청이
// 401을 받았다면 로그인한 적 없는 게스트가 보호된 엔드포인트를 부른 것이므로,
// 만료가 아니다. 이 경우 토큰을 지우거나 만료 알림을 띄우면 안 된다.
export function wasAuthenticatedRequest(config?: InternalAxiosRequestConfig): boolean {
  return Boolean(config?.headers?.Authorization);
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorResponse>) => {
    const original = error.config as SessionRequestConfig | undefined;

    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      wasAuthenticatedRequest(original) &&
      // 이미 끝난 세션의 401 로 지금 세션을 갱신하거나 만료시키지 않는다.
      original._session === getSession()
    ) {
      original._retry = true;
      const accessToken = await shareRefresh(original._session);
      if (accessToken) {
        original.headers.Authorization = `Bearer ${accessToken}`;
        return apiClient(original);
      }
      const cleared = await clearTokensOf(original._session);
      if (cleared) onSessionExpired?.();
    }

    if (error.response?.data) {
      // 개발 빌드에서만 어느 요청이 실패했는지 남긴다. 요청 본문(대화 내용 등)은 로그에 남기지 않는다.
      if (__DEV__) {
        console.warn(
          '[apiClient] 요청 실패',
          original?.method?.toUpperCase(),
          original?.url,
          error.response.data,
        );
      }
      return Promise.reject(toApiError(error.response.data));
    }
    return Promise.reject(toApiError(NETWORK_ERROR));
  },
);
