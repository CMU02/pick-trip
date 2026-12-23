import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

const { apiClient, setOnSessionExpired, toApiError, wasAuthenticatedRequest } = await import(
  './apiClient'
);

function config(headers: Record<string, string>): InternalAxiosRequestConfig {
  return { headers } as unknown as InternalAxiosRequestConfig;
}

describe('wasAuthenticatedRequest', () => {
  it('Authorization 헤더를 달고 나간 요청이면 true를 반환한다', () => {
    // biome-ignore lint/style/useNamingConvention: HTTP 헤더 이름은 표준 표기를 따른다
    expect(wasAuthenticatedRequest(config({ Authorization: 'Bearer token' }))).toBe(true);
  });

  // 게스트는 토큰이 없어 헤더 없이 요청한다. 이 401은 만료가 아니므로
  // 토큰 정리·세션 만료 알림으로 이어지면 안 된다.
  it('Authorization 헤더가 없으면 false를 반환한다', () => {
    expect(wasAuthenticatedRequest(config({ 'Content-Type': 'application/json' }))).toBe(false);
  });

  it('config가 없으면 false를 반환한다', () => {
    expect(wasAuthenticatedRequest(undefined)).toBe(false);
  });
});

describe('toApiError', () => {
  it('서버 오류 본문의 필드를 그대로 얹은 Error를 만든다', () => {
    const error = toApiError({
      code: 'FAVORITE_DUPLICATE',
      message: '이미 찜했어요',
      traceId: 't',
    });
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      code: 'FAVORITE_DUPLICATE',
      message: '이미 찜했어요',
      traceId: 't',
    });
  });

  it('본문이 객체가 아니면 필드 없이 빈 message로 둔다', () => {
    const error = toApiError('<html>502</html>');
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('');
    expect(error.code).toBeUndefined();
  });

  it('message가 문자열이 아니면 빈 message로 두고 name은 덮지 않는다', () => {
    const error = toApiError({ code: 'ERR', message: null, name: 'Hacked' });
    expect(error.message).toBe('');
    expect(error.name).toBe('Error');
    expect(error.code).toBe('ERR');
  });
});

describe('액세스 토큰 갱신', () => {
  const ACCESS = 'pick-trip.access-token';
  const REFRESH = 'pick-trip.refresh-token';
  const store = new Map<string, string>();
  const expired = vi.fn();

  function respond(config: InternalAxiosRequestConfig, status: number, data: unknown) {
    const response = { config, status, data, headers: {}, statusText: '' } as AxiosResponse;
    if (status < 400) return Promise.resolve(response);
    return Promise.reject(new AxiosError('fail', undefined, config, null, response));
  }

  function refreshFails(status: number) {
    return vi
      .spyOn(axios, 'post')
      .mockImplementation(() => respond({} as InternalAxiosRequestConfig, status, {}));
  }

  function refreshSucceeds() {
    return vi
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { accessToken: 'new-a', refreshToken: 'new-r' } });
  }

  beforeEach(() => {
    store.clear();
    store.set(ACCESS, 'old-a');
    store.set(REFRESH, 'old-r');
    vi.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => store.get(key) ?? null);
    vi.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
      store.set(key, value);
    });
    vi.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => {
      store.delete(key);
    });
    expired.mockClear();
    setOnSessionExpired(expired);
    // 새 액세스 토큰만 통과시키는 서버
    apiClient.defaults.adapter = (config) =>
      config.headers.Authorization === 'Bearer new-a'
        ? respond(config, 200, 'ok')
        : respond(config, 401, { code: 'AUTH_EXPIRED_TOKEN', message: '다시 로그인해주세요.' });
  });

  function expectSessionKept() {
    expect(store.get(ACCESS)).toBe('old-a');
    expect(store.get(REFRESH)).toBe('old-r');
    expect(expired).not.toHaveBeenCalled();
  }

  function expectLoggedOut() {
    expect(store.size).toBe(0);
    expect(expired).toHaveBeenCalledTimes(1);
  }

  it('갱신에 성공하면 새 토큰으로 원래 요청을 다시 보낸다', async () => {
    const post = refreshSucceeds();
    await expect(apiClient.get('/me')).resolves.toMatchObject({ data: 'ok' });
    expect(post.mock.calls[0]?.[2]).toMatchObject({ timeout: 10000 });
    expect(store.get(REFRESH)).toBe('new-r');
  });

  it.each([400, 401, 403])('갱신이 %i이면 로그아웃한다', async (status) => {
    refreshFails(status);
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'AUTH_EXPIRED_TOKEN' });
    expectLoggedOut();
  });

  it('리프레시 토큰이 없으면 갱신 없이 로그아웃한다', async () => {
    store.delete(REFRESH);
    const post = refreshSucceeds();
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'AUTH_EXPIRED_TOKEN' });
    expect(post).not.toHaveBeenCalled();
    expectLoggedOut();
  });

  it.each([429, 500, 503])('갱신이 %i이면 세션을 두고 일시적 오류로 끝낸다', async (status) => {
    refreshFails(status);
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'TOKEN_REFRESH_FAILED' });
    expectSessionKept();
  });

  it.each(['ECONNABORTED', 'ERR_NETWORK'])('갱신이 %s이면 네트워크 오류로 끝낸다', async (code) => {
    vi.spyOn(axios, 'post').mockRejectedValue(new AxiosError('fail', code));
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expectSessionKept();
  });

  it.each(['<html></html>', null, { accessToken: 'new-a' }, { accessToken: '', refreshToken: '' }])(
    '갱신 응답 형식이 이상하면(%j) 저장하지 않는다',
    async (data) => {
      vi.spyOn(axios, 'post').mockResolvedValue({ data });
      await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'TOKEN_REFRESH_FAILED' });
      expectSessionKept();
    },
  );

  it('리프레시 토큰을 읽지 못하면 세션을 둔다', async () => {
    vi.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => {
      if (key === REFRESH) throw new Error('keychain');
      return store.get(key) ?? null;
    });
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'TOKEN_REFRESH_FAILED' });
    expectSessionKept();
  });

  it('동시에 실패한 요청은 갱신을 한 번만 하고, 다음 요청은 다시 시도한다', async () => {
    const post = refreshFails(503);
    const results = await Promise.allSettled([apiClient.get('/a'), apiClient.get('/b')]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(post).toHaveBeenCalledTimes(1);

    refreshSucceeds();
    await expect(apiClient.get('/me')).resolves.toMatchObject({ data: 'ok' });
  });

  it('새 토큰 저장이 한 번 실패하면 다시 저장한다', async () => {
    refreshSucceeds();
    vi.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('keychain'));
    await expect(apiClient.get('/me')).resolves.toMatchObject({ data: 'ok' });
    expect(store.get(REFRESH)).toBe('new-r');
  });

  it('새 토큰을 끝내 저장하지 못해도 로그아웃하지 않는다', async () => {
    refreshSucceeds();
    vi.mocked(SecureStore.setItemAsync).mockRejectedValue(new Error('keychain'));
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'TOKEN_REFRESH_FAILED' });
    expectSessionKept();
  });
});
