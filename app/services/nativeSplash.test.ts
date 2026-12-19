const preventAutoHideAsync = vi.fn();
const hideAsync = vi.fn();

vi.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: () => preventAutoHideAsync(),
  hideAsync: () => hideAsync(),
}));

async function load() {
  vi.resetModules();
  return import('./nativeSplash');
}

describe('nativeSplash', () => {
  beforeEach(() => {
    preventAutoHideAsync.mockResolvedValue(true);
    hideAsync.mockResolvedValue(undefined);
  });

  it('holdNativeSplash는 네이티브 스플래시가 자동으로 내려가지 않게 붙잡는다', async () => {
    const { holdNativeSplash } = await load();
    holdNativeSplash();
    expect(preventAutoHideAsync).toHaveBeenCalledTimes(1);
  });

  it('앱 안 스플래시가 그려지지 않아도 정해진 시간이 지나면 내린다', async () => {
    vi.useFakeTimers();
    try {
      const { holdNativeSplash, NATIVE_SPLASH_FALLBACK_MS } = await load();
      holdNativeSplash();
      vi.advanceTimersByTime(NATIVE_SPLASH_FALLBACK_MS - 1);
      expect(hideAsync).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(hideAsync).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hideNativeSplash는 여러 번 불려도 한 번만 내린다', async () => {
    const { hideNativeSplash } = await load();
    hideNativeSplash();
    hideNativeSplash();
    expect(hideAsync).toHaveBeenCalledTimes(1);
  });

  it('네이티브 호출이 실패해도 예외를 밖으로 던지지 않는다', async () => {
    preventAutoHideAsync.mockRejectedValue(new Error('already hidden'));
    hideAsync.mockRejectedValue(new Error('no splash'));
    const { holdNativeSplash, hideNativeSplash } = await load();
    expect(() => holdNativeSplash()).not.toThrow();
    expect(() => hideNativeSplash()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
