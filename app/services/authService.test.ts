import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();

vi.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => store.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void store.set(key, value),
  deleteItemAsync: async (key: string) => void store.delete(key),
}));
vi.mock('expo-crypto', () => ({}));
vi.mock('expo-linking', () => ({}));
vi.mock('expo-web-browser', () => ({}));

const { apiClient } = await import('./apiClient');
const { logout } = await import('./authService');
const { saveTokens } = await import('./authStorage');

describe('logout', () => {
  beforeEach(async () => {
    store.clear();
    await saveTokens('old-a', 'old-r');
  });

  it('서버 로그아웃이 실패해도 토큰을 지운다', async () => {
    vi.spyOn(apiClient, 'delete').mockRejectedValue(new Error('fail'));
    await logout();
    expect(store.size).toBe(0);
  });

  // 화면은 로그아웃 응답을 기다리지 않아, 그사이 다른 계정으로 로그인할 수 있다.
  it('응답을 기다리는 사이 로그인한 계정의 토큰은 지우지 않는다', async () => {
    vi.spyOn(apiClient, 'delete').mockImplementation(async () => {
      await saveTokens('b-a', 'b-r');
      throw new Error('fail');
    });
    await logout();
    expect([...store.values()].sort()).toEqual(['b-a', 'b-r']);
  });
});
