import { createHash } from 'node:crypto';
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ACCESS = 'pick-trip.access-token';
const REFRESH = 'pick-trip.refresh-token';
const NAME = 'pick-trip.apple-name.001234.abc';
const FAILED = '로그인에 실패했습니다. 잠시 후 다시 시도해주세요.';
const store = new Map<string, string>();
const setItem = vi.fn();
const requestCredential = vi.fn();

vi.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => store.get(key) ?? null,
  setItemAsync: (key: string, value: string) => setItem(key, value),
  deleteItemAsync: async (key: string) => void store.delete(key),
}));
vi.mock('expo-crypto', () => ({
  // biome-ignore lint/style/useNamingConvention: expo-crypto의 실제 이름을 그대로 흉내 낸다
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  randomUUID: () => crypto.randomUUID(),
  digestStringAsync: async (_algorithm: string, value: string) =>
    createHash('sha256').update(value).digest('hex'),
}));
vi.mock('expo-linking', () => ({}));
vi.mock('expo-web-browser', () => ({}));
vi.mock('./appleAuth', () => ({
  requestAppleCredential: (options: unknown) => requestCredential(options),
  isAppleCanceled: (error: { code?: string }) => error.code === 'ERR_REQUEST_CANCELED',
}));

const { apiClient, setOnSessionExpired } = await import('./apiClient');
const { saveTokens } = await import('./authStorage');
const { formatAppleName, loginWithApple } = await import('./appleLogin');

type Handler = (config: InternalAxiosRequestConfig) => Promise<AxiosResponse>;

function respond(status: number, data: unknown = {}): Handler {
  return (config) => {
    const response = { config, status, data, headers: {}, statusText: '' } as AxiosResponse;
    if (status < 400) return Promise.resolve(response);
    return Promise.reject(new AxiosError('fail', undefined, config, null, response));
  };
}

const tokens = respond(200, { accessToken: 'a', refreshToken: 'r' });
const notFound = respond(404, { code: 'AUTH_APPLE_ACCOUNT_NOT_FOUND', message: '회원 없음' });
const offline: Handler = (config) =>
  Promise.reject(new AxiosError('fail', 'ERR_NETWORK', config, null));

const fullName = (familyName: string | null, givenName: string | null) => ({
  familyName,
  givenName,
  middleName: null,
  namePrefix: null,
  nameSuffix: null,
  nickname: null,
});

describe('formatAppleName', () => {
  it.each([
    ['김', '민수', '김민수'],
    ['Kim', 'Minsu', 'Minsu Kim'],
    ['Kim', '민수', '민수 Kim'],
    [' 김 ', ' 민수 ', '김민수'],
    ['김', null, '김'],
    [null, 'Minsu', 'Minsu'],
    ['', '  ', null],
    [null, null, null],
  ])('성 %j, 이름 %j → %j', (family, given, expected) => {
    expect(formatAppleName(fullName(family, given))).toBe(expected);
  });

  it('이름을 아예 받지 못하면 null', () => {
    expect(formatAppleName(null)).toBeNull();
  });
});

describe('loginWithApple', () => {
  const api = vi.fn<Handler>();
  const confirm = vi.fn<() => Promise<boolean>>();
  const bodies = () => api.mock.calls.map(([c]) => JSON.parse(c.data));

  beforeEach(() => {
    store.clear();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    setItem
      .mockReset()
      .mockImplementation(async (key: string, value: string) => void store.set(key, value));
    requestCredential.mockReset().mockResolvedValue({
      user: '001234.abc',
      identityToken: 'id',
      fullName: fullName(null, null),
    });
    api.mockReset().mockImplementation(tokens);
    confirm.mockReset().mockResolvedValue(true);
    axios.defaults.adapter = api;
    apiClient.defaults.adapter = api;
  });

  it('Apple에는 해시를, 서버에는 원문 nonce를 보내고 토큰을 저장한다', async () => {
    expect(await loginWithApple(confirm)).toEqual({ success: true });

    const [body] = bodies();
    expect(api.mock.calls[0][0].url).toBe('/auth/apple');
    expect(body).toEqual({
      identityToken: 'id',
      nonce: expect.any(String),
      fullName: null,
      createAccount: false,
    });
    const [{ nonce }] = requestCredential.mock.calls[0];
    expect(nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(nonce).toBe(createHash('sha256').update(body.nonce).digest('hex'));
    expect(Object.fromEntries(store)).toEqual({ [ACCESS]: 'a', [REFRESH]: 'r' });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('처음 쓰는 계정이면 물어본 뒤 같은 토큰으로 가입한다', async () => {
    api.mockImplementationOnce(notFound);
    expect(await loginWithApple(confirm)).toEqual({ success: true });
    const [first, second] = bodies();
    expect(second).toEqual({ ...first, createAccount: true });
    expect(requestCredential).toHaveBeenCalledTimes(1);
  });

  it('새로 시작하지 않으면 오류 문구 없이 끝내고 서버에 더 보내지 않는다', async () => {
    api.mockImplementation(notFound);
    confirm.mockResolvedValue(false);
    expect(await loginWithApple(confirm)).toEqual({ success: false, message: '' });
    expect(api).toHaveBeenCalledTimes(1);
    expect(store.has(ACCESS)).toBe(false);
  });

  it('Apple 창을 닫으면 취소 문구를 보이고 서버를 부르지 않는다', async () => {
    requestCredential.mockRejectedValue({ code: 'ERR_REQUEST_CANCELED', message: 'canceled' });
    expect(await loginWithApple(confirm)).toEqual({
      success: false,
      message: '로그인이 취소되었습니다.',
    });
    expect(api).not.toHaveBeenCalled();
  });

  it('Apple 창의 다른 오류는 영어 문구를 보이지 않고 기본 실패 문구로 바꾼다', async () => {
    requestCredential.mockRejectedValue({ code: 'ERR_REQUEST_UNKNOWN', message: 'The attempt…' });
    expect(await loginWithApple(confirm)).toEqual({ success: false, message: FAILED });
  });

  it('가입 요청이 실패하면 서버 문구를, 문구가 없으면 기본 문구를 보인다', async () => {
    api.mockImplementationOnce(notFound).mockImplementationOnce(respond(500, {}));
    expect(await loginWithApple(confirm)).toEqual({ success: false, message: FAILED });
    api.mockImplementationOnce(respond(401, { code: 'AUTH_PROVIDER_ERROR', message: '인증 실패' }));
    expect(await loginWithApple(confirm)).toEqual({ success: false, message: '인증 실패' });
  });

  it('남아 있던 토큰을 로그인 요청에 붙이지 않고, 401을 받아도 갱신하거나 로그아웃시키지 않는다', async () => {
    const expired = vi.fn();
    setOnSessionExpired(expired);
    await saveTokens('old-a', 'old-r');
    api.mockImplementation(respond(401, { code: 'AUTH_PROVIDER_ERROR', message: '인증 실패' }));
    await loginWithApple(confirm);
    expect(api.mock.calls.map(([c]) => [c.url, c.headers.Authorization])).toEqual([
      ['/auth/apple', undefined],
    ]);
    expect(expired).not.toHaveBeenCalled();
    expect(store.get(ACCESS)).toBe('old-a');
  });

  describe('첫 동의 때만 오는 이름', () => {
    const withName = { user: '001234.abc', identityToken: 'id', fullName: fullName('김', '민수') };

    it('요청이 실패하면 남겨 두었다가 다음 로그인에 보내고, 가입하면 지운다', async () => {
      requestCredential.mockResolvedValueOnce(withName);
      api.mockImplementationOnce(offline);
      await loginWithApple(confirm);
      expect(store.get(NAME)).toBe('김민수');

      expect(await loginWithApple(confirm)).toEqual({ success: true });
      expect(bodies().map((body) => body.fullName)).toEqual(['김민수', '김민수']);
      expect(store.has(NAME)).toBe(false);
    });

    it('새로 시작하기를 미루면 남겨 둔다', async () => {
      requestCredential.mockResolvedValueOnce(withName);
      api.mockImplementationOnce(notFound);
      confirm.mockResolvedValueOnce(false);
      await loginWithApple(confirm);
      expect(store.get(NAME)).toBe('김민수');
    });

    it('다른 Apple 계정의 이름은 쓰지 않는다', async () => {
      store.set('pick-trip.apple-name.009999.zzz', '이영희');
      await loginWithApple(confirm);
      expect(bodies()[0].fullName).toBeNull();
    });

    it('보관에 실패해도 받은 이름으로 로그인한다', async () => {
      requestCredential.mockResolvedValueOnce(withName);
      setItem.mockRejectedValueOnce(new Error('keychain'));
      expect(await loginWithApple(confirm)).toEqual({ success: true });
      expect(bodies()[0].fullName).toBe('김민수');
    });
  });
});
