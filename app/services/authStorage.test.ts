import { beforeEach, describe, expect, it, vi } from 'vitest';

const getItemAsync = vi.fn();
const setItemAsync = vi.fn();
const deleteItemAsync = vi.fn();

vi.mock('expo-secure-store', () => ({
  getItemAsync: (key: string) => getItemAsync(key),
  setItemAsync: (key: string, value: string) => setItemAsync(key, value),
  deleteItemAsync: (key: string) => deleteItemAsync(key),
}));

const { clearTokens, hasStoredSession, saveTokens } = await import('./authStorage');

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
    deleteItemAsync.mockRejectedValueOnce(new Error('keychain'));
    setItemAsync.mockResolvedValue(undefined);

    const cleared = clearTokens();
    const saved = saveTokens('new-access', 'new-refresh');

    await expect(cleared).rejects.toThrow('keychain');
    await expect(saved).resolves.toBeUndefined();
    expect(setItemAsync).toHaveBeenCalledWith('pick-trip.access-token', 'new-access');
  });
});
