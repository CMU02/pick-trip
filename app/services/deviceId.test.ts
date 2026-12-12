import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
const randomUUID = vi.fn();
let failSet = false;
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      if (failSet) {
        throw new Error('disk full');
      }
      store.set(k, v);
    },
  },
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => randomUUID() }));

describe('getDeviceId', () => {
  beforeEach(() => {
    store.clear();
    failSet = false;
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

  it('concurrentFirstCalls_createOnce', async () => {
    randomUUID.mockReturnValue('uuid-2');
    const { getDeviceId } = await import('./deviceId');
    const ids = await Promise.all([getDeviceId(), getDeviceId(), getDeviceId()]);
    expect(ids).toEqual(['uuid-2', 'uuid-2', 'uuid-2']);
    expect(randomUUID).toHaveBeenCalledTimes(1);
  });

  it('setItemFailure_stillReturnsMemoizedId', async () => {
    failSet = true;
    randomUUID.mockReturnValue('uuid-3');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getDeviceId } = await import('./deviceId');
    expect(await getDeviceId()).toBe('uuid-3');
    expect(await getDeviceId()).toBe('uuid-3');
    expect(randomUUID).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
