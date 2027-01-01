import Module from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PACKAGE = 'expo-apple-authentication';
// biome-ignore lint/style/useNamingConvention: react-native의 실제 이름을 그대로 흉내 낸다
const platform = { OS: 'ios' };
const findNativeModule = vi.fn();

// biome-ignore lint/style/useNamingConvention: react-native의 실제 이름을 그대로 흉내 낸다
vi.mock('react-native', () => ({ Platform: platform }));
vi.mock('expo', () => ({ requireOptionalNativeModule: (name: string) => findNativeModule(name) }));

type Load = (request: string, ...rest: unknown[]) => unknown;
const loader = Module as unknown as { _load: Load };
const originalLoad = loader._load;
const loaded: string[] = [];
const fakePackage = { isAvailableAsync: vi.fn() };

describe('appleAuth', () => {
  beforeEach(() => {
    vi.resetModules();
    loaded.length = 0;
    platform.OS = 'ios';
    findNativeModule.mockReset().mockReturnValue({});
    fakePackage.isAvailableAsync.mockReset().mockResolvedValue(true);
    loader._load = (request, ...rest) => {
      if (request !== PACKAGE) return originalLoad(request, ...rest);
      loaded.push(request);
      return fakePackage;
    };
  });
  afterEach(() => {
    loader._load = originalLoad;
  });

  it('iOS이고 네이티브 모듈이 있으면 패키지를 불러온다', async () => {
    const { appleAuth, isAppleLoginAvailable } = await import('./appleAuth');
    expect(appleAuth).toBe(fakePackage);
    expect(loaded).toEqual([PACKAGE]);
    expect(await isAppleLoginAvailable()).toBe(true);
  });

  it('안드로이드에서는 네이티브 모듈을 찾지도, 패키지를 불러오지도 않는다', async () => {
    platform.OS = 'android';
    const { appleAuth, isAppleLoginAvailable } = await import('./appleAuth');
    expect(appleAuth).toBeNull();
    expect(findNativeModule).not.toHaveBeenCalled();
    expect(loaded).toEqual([]);
    expect(await isAppleLoginAvailable()).toBe(false);
  });

  it('네이티브 모듈이 없는 iOS 앱에서는 패키지를 불러오지 않는다', async () => {
    findNativeModule.mockReturnValue(null);
    const { appleAuth, isAppleLoginAvailable, requestAppleCredential } = await import(
      './appleAuth'
    );
    expect(appleAuth).toBeNull();
    expect(loaded).toEqual([]);
    expect(await isAppleLoginAvailable()).toBe(false);
    await expect(requestAppleCredential()).rejects.toBeInstanceOf(Error);
  });

  it.each([
    ['쓸 수 없다고 하면', () => Promise.resolve(false)],
    ['확인에 실패하면', () => Promise.reject(new Error('native'))],
  ])('기기가 %s 로그인 버튼을 쓰지 않는다', async (_name, answer) => {
    fakePackage.isAvailableAsync.mockImplementation(answer);
    const { isAppleLoginAvailable } = await import('./appleAuth');
    expect(await isAppleLoginAvailable()).toBe(false);
  });
});
