import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
const randomUUID = vi.fn();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
  },
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => randomUUID() }));

describe('getDeviceId', () => {
  beforeEach(() => {
    store.clear();
    randomUUID.mockReset();
    vi.resetModules();
  });

  it('createsOnce_andReusesStoredId', async () => {
    randomUUID.mockReturnValue('uuid-1');
    const { getDeviceId } = await import('./deviceId');
    expect(await getDeviceId()).toBe('uuid-1');
    expect(store.get('dami.deviceId')).toBe('uuid-1');
    expect(await getDeviceId()).toBe('uuid-1');
    expect(randomUUID).toHaveBeenCalledTimes(1);

    // 프로세스가 새로 떠도 저장된 값을 쓴다.
    vi.resetModules();
    const again = await import('./deviceId');
    expect(await again.getDeviceId()).toBe('uuid-1');
    expect(randomUUID).toHaveBeenCalledTimes(1);
  });
});
