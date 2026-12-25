import { beforeEach, describe, expect, it, vi } from 'vitest';

const getItemAsync = vi.fn();
const setItemAsync = vi.fn();
const deleteItemAsync = vi.fn();

vi.mock('expo-secure-store', () => ({
  getItemAsync: (key: string) => getItemAsync(key),
  setItemAsync: (key: string, value: string) => setItemAsync(key, value),
  deleteItemAsync: (key: string) => deleteItemAsync(key),
}));

const {
  clearTokens,
  clearTokensOf,
  getSession,
  hasStoredSession,
  readAccessToken,
  saveTokens,
  takeTokens,
} = await import('./authStorage');

describe('hasStoredSession', () => {
  beforeEach(() => {
    getItemAsync.mockReset();
  });

  it('저장된 액세스 토큰이 있으면 true를 반환한다', async () => {
    getItemAsync.mockResolvedValue('stored-access-token');

    await expect(hasStoredSession()).resolves.toBe(true);
    expect(getItemAsync).toHaveBeenCalledWith('pick-trip.access-token');
  });

  it('토큰이 없으면 false를 반환한다', async () => {
    getItemAsync.mockResolvedValue(null);

    await expect(hasStoredSession()).resolves.toBe(false);
  });

  // 토큰 문자열을 그대로 흘리면 호출부에서 truthy 판정이 달라질 수 있으므로 boolean을 보장한다.
  it('토큰 문자열이 아니라 boolean을 반환한다', async () => {
    getItemAsync.mockResolvedValue('stored-access-token');

    expect(typeof (await hasStoredSession())).toBe('boolean');
  });

  it('SecureStore 읽기가 실패하면 false를 반환한다', async () => {
    getItemAsync.mockRejectedValue(new Error('keystore unavailable'));

    await expect(hasStoredSession()).resolves.toBe(false);
  });
});

describe('saveTokens', () => {
  it('리프레시 토큰을 저장하지 못하면 액세스 토큰도 바꾸지 않는다', async () => {
    setItemAsync.mockImplementation(async (key: string) => {
      if (key === 'pick-trip.refresh-token') throw new Error('keychain');
    });

    await expect(saveTokens('new-access', 'new-refresh')).rejects.toThrow();
    expect(setItemAsync).not.toHaveBeenCalledWith('pick-trip.access-token', expect.anything());
  });

  it('앞선 작업이 실패해도 다음 저장은 진행한다', async () => {
    setItemAsync.mockReset().mockRejectedValueOnce(new Error('keychain'));

    const failed = saveTokens('old-access', 'old-refresh');
    const saved = saveTokens('new-access', 'new-refresh');

    await expect(failed).rejects.toThrow('keychain');
    await expect(saved).resolves.toBeUndefined();
    expect(setItemAsync).toHaveBeenCalledWith('pick-trip.access-token', 'new-access');
  });
});

describe('takeTokens', () => {
  const store = new Map<string, string>();

  beforeEach(async () => {
    store.clear();
    getItemAsync.mockImplementation(async (key: string) => store.get(key) ?? null);
    setItemAsync.mockImplementation(async (key: string, value: string) => {
      store.set(key, value);
    });
    deleteItemAsync.mockReset().mockImplementation(async (key: string) => {
      store.delete(key);
    });
    await saveTokens('old-a', 'old-r');
  });

  it('토큰을 돌려주고 저장소를 비운다', async () => {
    await expect(takeTokens()).resolves.toEqual({
      accessToken: 'old-a',
      refreshToken: 'old-r',
    });
    expect(store.size).toBe(0);
  });

  it('토큰 하나만 지운 채 앱이 종료돼도 로그인으로 복원되지 않는다', async () => {
    const gate = Promise.withResolvers<void>();
    deleteItemAsync.mockImplementation(async (key: string) => {
      if (store.size === 1) await gate.promise;
      store.delete(key);
    });
    const taken = takeTokens();
    await vi.waitFor(() => expect(store.size).toBe(1));
    await expect(hasStoredSession()).resolves.toBe(false);
    gate.resolve();
    await taken;
  });

  it('토큰을 읽지 못해도 저장소를 비운다', async () => {
    getItemAsync.mockRejectedValue(new Error('keychain'));
    await expect(takeTokens()).resolves.toMatchObject({ accessToken: null, refreshToken: null });
    expect(store.size).toBe(0);
  });
});

describe('액세스 토큰을 지우지 못하면', () => {
  const store = new Map<string, string>();
  const write = async (key: string, value: string) => {
    store.set(key, value);
  };

  beforeEach(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.clear();
    getItemAsync.mockImplementation(async (key: string) => store.get(key) ?? null);
    setItemAsync.mockReset().mockImplementation(write);
    deleteItemAsync.mockReset().mockImplementation(async (key: string) => {
      if (key === 'pick-trip.access-token') throw new Error('keychain');
      store.delete(key);
    });
    await saveTokens('old-a', 'old-r');
  });

  // 삭제에 실패했다고 던지면 만료 알림과 탈퇴 완료 처리가 빠져, 화면만 로그인 상태로 남는다.
  it.each([
    ['로그아웃', () => takeTokens(), { accessToken: 'old-a', refreshToken: 'old-r' }],
    ['만료·탈퇴', () => clearTokensOf(getSession()), true],
  ])('%s 뒤에 남은 토큰을 쓰지 않는다', async (_name, end, result) => {
    await expect(end()).resolves.toEqual(result);
    expect([...store.values()]).toEqual(['old-a']);
    await expect(readAccessToken()).resolves.toMatchObject({ accessToken: null });
  });

  it('다시 로그인하면 새 토큰을 쓴다', async () => {
    await clearTokens();
    await saveTokens('b-a', 'b-r');
    await expect(readAccessToken()).resolves.toMatchObject({ accessToken: 'b-a' });
  });

  it.each(['pick-trip.refresh-token', 'pick-trip.access-token'])(
    '다시 로그인하다 %s 저장에 실패하면 남은 토큰을 계속 쓰지 않는다',
    async (failing) => {
      await clearTokens();
      setItemAsync.mockImplementation(async (key: string, value: string) => {
        if (key === failing) throw new Error('keychain');
        await write(key, value);
      });
      await expect(saveTokens('b-a', 'b-r')).rejects.toThrow('keychain');
      await expect(readAccessToken()).resolves.toMatchObject({ accessToken: null });
    },
  );
});
