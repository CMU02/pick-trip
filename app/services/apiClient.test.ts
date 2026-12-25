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
const { clearTokens, saveTokens } = await import('./authStorage');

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

  beforeEach(async () => {
    store.clear();
    vi.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => store.get(key) ?? null);
    vi.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
      store.set(key, value);
    });
    vi.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => {
      store.delete(key);
    });
    await saveTokens('old-a', 'old-r');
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

  it('거절된 토큰을 지우지 못해도 만료를 알린다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    refreshFails(401);
    vi.mocked(SecureStore.deleteItemAsync).mockRejectedValue(new Error('keychain'));
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'AUTH_EXPIRED_TOKEN' });
    expect(expired).toHaveBeenCalledTimes(1);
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

  it('함께 기다리던 요청이 여럿이어도 만료 알림은 한 번만 띄운다', async () => {
    refreshFails(401);
    await Promise.allSettled([apiClient.get('/a'), apiClient.get('/b')]);
    expectLoggedOut();
  });

  it('다시 보낸 요청도 401이면 또 갱신하지 않고 세션을 둔다', async () => {
    const post = refreshSucceeds();
    apiClient.defaults.adapter = (config) => respond(config, 401, { code: 'AUTH_EXPIRED_TOKEN' });
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'AUTH_EXPIRED_TOKEN' });
    expect(post).toHaveBeenCalledTimes(1);
    expect(store.get(REFRESH)).toBe('new-r');
    expect(expired).not.toHaveBeenCalled();
  });

  it('게스트의 401은 갱신하지도 만료를 알리지도 않는다', async () => {
    store.clear();
    const post = refreshSucceeds();
    await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'AUTH_EXPIRED_TOKEN' });
    expect(post).not.toHaveBeenCalled();
    expect(expired).not.toHaveBeenCalled();
  });

  describe('도중에 세션이 바뀌면', () => {
    const sent: unknown[] = [];

    beforeEach(() => {
      sent.length = 0;
      const adapter = apiClient.defaults.adapter as (c: InternalAxiosRequestConfig) => unknown;
      apiClient.defaults.adapter = ((config: InternalAxiosRequestConfig) => {
        sent.push(config.headers.Authorization);
        return adapter(config);
      }) as typeof apiClient.defaults.adapter;
    });

    const changes = [
      { name: '로그아웃', change: () => clearTokens(), stored: {} },
      {
        name: '다른 계정 로그인',
        change: () => saveTokens('b-a', 'b-r'),
        stored: { [ACCESS]: 'b-a', [REFRESH]: 'b-r' },
      },
    ];

    function expectDiscarded(stored: Record<string, string | undefined>) {
      expect(Object.fromEntries(store)).toEqual(stored);
      expect(expired).not.toHaveBeenCalled();
      expect(sent).toEqual(['Bearer old-a']);
    }

    // 응답 시점을 테스트가 정하는 갱신 요청
    function holdRefresh() {
      const reply = Promise.withResolvers<unknown>();
      const post = vi.spyOn(axios, 'post').mockReturnValueOnce(reply.promise);
      return { post, reply };
    }

    const succeeded = { data: { accessToken: 'new-a', refreshToken: 'new-r' } };
    const rejected = () =>
      new AxiosError('fail', undefined, undefined, null, { status: 401 } as AxiosResponse);

    it.each(changes)('$name 뒤에 도착한 갱신 성공은 버린다', async ({ change, stored }) => {
      const { post, reply } = holdRefresh();
      const request = expect(apiClient.get('/me')).rejects.toMatchObject({
        code: 'AUTH_EXPIRED_TOKEN',
      });
      await vi.waitFor(() => expect(post).toHaveBeenCalled());
      await change();
      reply.resolve(succeeded);
      await request;
      expectDiscarded(stored);
    });

    it.each(changes)('$name 뒤에 도착한 갱신 거절은 버린다', async ({ change, stored }) => {
      const { post, reply } = holdRefresh();
      const request = expect(apiClient.get('/me')).rejects.toMatchObject({
        code: 'AUTH_EXPIRED_TOKEN',
      });
      await vi.waitFor(() => expect(post).toHaveBeenCalled());
      await change();
      reply.reject(rejected());
      await request;
      expectDiscarded(stored);
    });

    it.each(changes)('새 토큰을 저장하는 도중의 $name이 이긴다', async ({ change, stored }) => {
      refreshSucceeds();
      const gate = Promise.withResolvers<void>();
      const writing = Promise.withResolvers<void>();
      vi.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
        if (value === 'new-a') {
          writing.resolve();
          await gate.promise;
        }
        store.set(key, value);
      });
      const request = apiClient.get('/me');
      await writing.promise;
      const changed = change();
      // 직렬화하지 않으면 여기서 세션 변경이 먼저 끝나 버린다.
      await new Promise((resolve) => setTimeout(resolve));
      gate.resolve();
      await Promise.allSettled([request, changed]);
      expect(Object.fromEntries(store)).toEqual(stored);
      expect(expired).not.toHaveBeenCalled();
      expect(sent).not.toContain('Bearer b-a');
    });

    it.each(changes)('저장에 실패한 사이의 $name 뒤에는 다시 저장하지 않는다', async (c) => {
      refreshSucceeds();
      let changed: Promise<void> | undefined;
      vi.mocked(SecureStore.setItemAsync).mockImplementationOnce(async () => {
        changed = c.change();
        throw new Error('keychain');
      });
      await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'AUTH_EXPIRED_TOKEN' });
      await changed;
      expectDiscarded(c.stored);
    });

    it.each(changes)('$name 뒤에 도착한 옛 요청의 401은 갱신하지 않는다', async (c) => {
      const post = refreshSucceeds();
      const adapter = apiClient.defaults.adapter as (cfg: InternalAxiosRequestConfig) => unknown;
      apiClient.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
        if (config.headers.Authorization === 'Bearer old-a') await c.change();
        return adapter(config);
      }) as typeof apiClient.defaults.adapter;
      await expect(apiClient.get('/me')).rejects.toMatchObject({ code: 'AUTH_EXPIRED_TOKEN' });
      expect(post).not.toHaveBeenCalled();
      expectDiscarded(c.stored);
    });

    it('로그인 토큰을 저장하는 중에 보낸 요청은 새 계정의 토큰으로 나간다', async () => {
      const saved = saveTokens('b-a', 'b-r');
      const request = apiClient.get('/me');
      refreshSucceeds();
      await Promise.all([saved, request]);
      expect(sent).toEqual(['Bearer b-a', 'Bearer new-a']);
    });

    it('토큰을 읽는 도중에 로그인해도 토큰과 세션이 어긋나지 않는다', async () => {
      const gate = Promise.withResolvers<void>();
      const reading = Promise.withResolvers<void>();
      vi.mocked(SecureStore.getItemAsync).mockImplementationOnce(async (key) => {
        const before = store.get(key) ?? null;
        reading.resolve();
        await gate.promise;
        return before;
      });
      const post = refreshSucceeds();
      const request = apiClient.get('/me');
      await reading.promise;
      await saveTokens('b-a', 'b-r');
      gate.resolve();
      await expect(request).resolves.toMatchObject({ data: 'ok' });
      expect(sent).toEqual(['Bearer b-a', 'Bearer new-a']);
      expect(post.mock.calls[0]?.[1]).toEqual({ refreshToken: 'b-r' });
    });

    it('새 계정의 요청은 옛 계정의 갱신을 기다리지 않고 따로 갱신한다', async () => {
      const { post, reply } = holdRefresh();
      const oldRequest = expect(apiClient.get('/old')).rejects.toMatchObject({
        code: 'AUTH_EXPIRED_TOKEN',
      });
      await vi.waitFor(() => expect(post).toHaveBeenCalled());
      await saveTokens('b-a', 'b-r');

      post.mockResolvedValue(succeeded);
      const newRequest = apiClient.get('/new');
      await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(2));
      reply.reject(rejected());

      await oldRequest;
      await expect(newRequest).resolves.toMatchObject({ data: 'ok' });
      expect(post.mock.calls[1]?.[1]).toEqual({ refreshToken: 'b-r' });
      expect(store.get(REFRESH)).toBe('new-r');
      expect(expired).not.toHaveBeenCalled();
    });
  });
});
