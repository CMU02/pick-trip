import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ACCESS = 'pick-trip.access-token';
const REFRESH = 'pick-trip.refresh-token';
const store = new Map<string, string>();
const deleteItem = vi.fn();

vi.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => store.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void store.set(key, value),
  deleteItemAsync: (key: string) => deleteItem(key),
}));
vi.mock('expo-crypto', () => ({}));
vi.mock('expo-linking', () => ({}));
vi.mock('expo-web-browser', () => ({}));

const { apiClient, setOnSessionExpired } = await import('./apiClient');
const { logout } = await import('./authService');
const { saveTokens } = await import('./authStorage');

type Handler = (config: InternalAxiosRequestConfig) => Promise<AxiosResponse>;

function respond(status: number, data: unknown = {}): Handler {
  return (config) => {
    const response = { config, status, data, headers: {}, statusText: '' } as AxiosResponse;
    if (status < 400) return Promise.resolve(response);
    return Promise.reject(new AxiosError('fail', undefined, config, null, response));
  };
}

const offline: Handler = (config) =>
  Promise.reject(new AxiosError('fail', 'ERR_NETWORK', config, null));

describe('logout', () => {
  const logoutApi = vi.fn<Handler>();
  const refreshApi = vi.fn<Handler>();
  const otherApi = vi.fn<Handler>();
  const expired = vi.fn();
  const refreshed = respond(200, { accessToken: 'new-a', refreshToken: 'new-r' });
  // 액세스 토큰이 만료돼 갱신한 토큰만 받는 서버
  const acceptsOnlyNew: Handler = (config) =>
    respond(config.headers.Authorization === 'Bearer new-a' ? 204 : 401)(config);

  // 응답 시점을 테스트가 정한다.
  function hold(api: typeof logoutApi, handler: Handler) {
    const gate = Promise.withResolvers<void>();
    api.mockImplementationOnce(async (config) => {
      await gate.promise;
      return handler(config);
    });
    return gate.resolve;
  }

  const loggedOutWith = () => logoutApi.mock.calls.map(([c]) => c.headers.Authorization);
  const refreshedWith = () => refreshApi.mock.calls.map(([c]) => JSON.parse(c.data).refreshToken);

  beforeEach(async () => {
    deleteItem.mockReset().mockImplementation(async (key: string) => void store.delete(key));
    logoutApi.mockReset().mockImplementation(respond(204));
    refreshApi.mockReset().mockImplementation(refreshed);
    otherApi.mockReset().mockImplementation(respond(401));
    setOnSessionExpired(expired);
    const adapter: Handler = (config) => {
      if (config.url?.endsWith('/auth/logout')) return logoutApi(config);
      if (config.url?.endsWith('/auth/token/refresh')) return refreshApi(config);
      return otherApi(config);
    };
    axios.defaults.adapter = adapter;
    apiClient.defaults.adapter = adapter;
    store.clear();
    await saveTokens('old-a', 'old-r');
  });

  it('서버 응답이 오지 않아도 저장소는 이미 비어 있다', async () => {
    const release = hold(logoutApi, respond(204));
    const done = logout();
    await vi.waitFor(() => expect(logoutApi).toHaveBeenCalled());
    expect(store.size).toBe(0);
    expect(loggedOutWith()).toEqual(['Bearer old-a']);
    release();
    await done;
  });

  it.each([
    ['5xx', respond(503)],
    ['연결 오류', offline],
  ])('서버 로그아웃이 %s로 실패해도 토큰을 지운다', async (_name, handler) => {
    logoutApi.mockImplementation(handler);
    await logout();
    expect(store.size).toBe(0);
    expect(refreshApi).not.toHaveBeenCalled();
  });

  it('로그아웃 중 401을 받으면 갱신한 토큰으로 서버 세션을 끝내고 저장하지는 않는다', async () => {
    logoutApi.mockImplementation(acceptsOnlyNew);
    const release = hold(refreshApi, refreshed);
    const done = logout();
    await vi.waitFor(() => expect(refreshApi).toHaveBeenCalled());
    expect(store.size).toBe(0);

    const releaseRetry = Promise.withResolvers<void>();
    logoutApi.mockImplementationOnce(async (config) => {
      await releaseRetry.promise;
      return respond(204)(config);
    });
    release();
    await vi.waitFor(() => expect(logoutApi).toHaveBeenCalledTimes(2));
    expect(store.size).toBe(0);
    releaseRetry.resolve();
    await done;

    expect(store.size).toBe(0);
    expect(refreshedWith()).toEqual(['old-r']);
    expect(loggedOutWith()).toEqual(['Bearer old-a', 'Bearer new-a']);
  });

  it('로그아웃 중 갱신이 거절돼도 만료를 알리지 않고 끝낸다', async () => {
    logoutApi.mockImplementation(respond(401));
    refreshApi.mockImplementation(respond(401));
    await logout();
    expect(store.size).toBe(0);
    expect(expired).not.toHaveBeenCalled();
  });

  it.each([
    ['성공해도 저장하지 않는다', refreshed],
    ['거절돼도 만료를 알리지 않는다', respond(401)],
  ])('진행 중이던 갱신이 늦게 %s', async (_name, handler) => {
    const releaseRefresh = hold(refreshApi, handler);
    const releaseLogout = hold(logoutApi, respond(204));
    const request = expect(apiClient.get('/me')).rejects.toBeDefined();
    await vi.waitFor(() => expect(refreshApi).toHaveBeenCalled());

    const done = logout();
    await vi.waitFor(() => expect(logoutApi).toHaveBeenCalled());
    releaseRefresh();
    await request;
    expect(store.size).toBe(0);

    releaseLogout();
    await done;
    expect(store.size).toBe(0);
    expect(expired).not.toHaveBeenCalled();
  });

  // 화면은 로그아웃 응답을 기다리지 않아, 그사이 다시 로그인할 수 있다.
  it('로그아웃 직후 다시 로그인한 토큰은 지우지도, 로그아웃에 쓰지도 않는다', async () => {
    logoutApi.mockImplementation(acceptsOnlyNew);
    const release = hold(logoutApi, respond(401));
    const done = logout();
    await vi.waitFor(() => expect(logoutApi).toHaveBeenCalled());
    await saveTokens('b-a', 'b-r');
    release();
    await done;

    expect(Object.fromEntries(store)).toEqual({ [ACCESS]: 'b-a', [REFRESH]: 'b-r' });
    expect(refreshedWith()).toEqual(['old-r']);
    expect(loggedOutWith()).toEqual(['Bearer old-a', 'Bearer new-a']);
  });

  it('두 번 눌러도 서버에는 한 번만 요청한다', async () => {
    await Promise.all([logout(), logout()]);
    expect(logoutApi).toHaveBeenCalledTimes(1);
  });

  describe('저장소를 비우지 못하면', () => {
    const failToDeleteAccess = async (key: string) => {
      if (key === ACCESS) throw new Error('keychain');
      store.delete(key);
    };

    it('서버 응답을 기다리기 전에 다시 지운다', async () => {
      deleteItem.mockRejectedValueOnce(new Error('keychain'));
      const release = hold(logoutApi, respond(204));
      const done = logout();
      await vi.waitFor(() => expect(logoutApi).toHaveBeenCalled());
      expect(store.size).toBe(0);
      release();
      await done;
    });

    it('남은 토큰을 다음 요청에 쓰지 않고 만료도 알리지 않는다', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      deleteItem.mockImplementation(failToDeleteAccess);
      const release = hold(logoutApi, respond(204));
      const done = logout();
      await vi.waitFor(() => expect(logoutApi).toHaveBeenCalled());

      // 삭제가 다시 되기 시작하면, 옛 토큰의 401이 세션을 만료시키고 알림까지 띄울 수 있다.
      deleteItem.mockImplementation(async (key: string) => void store.delete(key));
      await expect(apiClient.get('/home')).rejects.toBeDefined();
      expect(otherApi.mock.calls.map(([c]) => c.headers.Authorization)).toEqual([undefined]);
      expect(expired).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith('[auth] 토큰 삭제 실패', expect.any(Error));
      release();
      await done;
    });

    it('지우는 도중에 또 눌러도 서버에는 한 번만 요청한다', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      let second: Promise<void> | undefined;
      deleteItem.mockImplementation(async (key: string) => {
        second ??= logout();
        await failToDeleteAccess(key);
      });
      await logout();
      await second;
      expect(logoutApi).toHaveBeenCalledTimes(1);
    });
  });
});
