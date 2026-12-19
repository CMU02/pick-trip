const preventAutoHideAsync = vi.fn();
const hideAsync = vi.fn();

vi.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: () => preventAutoHideAsync(),
  hideAsync: () => hideAsync(),
}));

// hidden·fallbackTimer 같은 모듈 상태가 테스트끼리 섞이지 않도록 매번 새로 불러온다.
async function load() {
  vi.resetModules();
  return import('./nativeSplash');
}

describe('nativeSplash', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    preventAutoHideAsync.mockResolvedValue(true);
    hideAsync.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('holdNativeSplash는 네이티브 스플래시가 자동으로 내려가지 않게 붙잡는다', async () => {
    const { holdNativeSplash } = await load();
    holdNativeSplash();
    expect(preventAutoHideAsync).toHaveBeenCalledTimes(1);
  });

  it('앱 안 스플래시가 그려지지 않아도 정해진 시간이 지나면 내린다', async () => {
    const { holdNativeSplash, NATIVE_SPLASH_FALLBACK_MS } = await load();
    holdNativeSplash();
    vi.advanceTimersByTime(NATIVE_SPLASH_FALLBACK_MS - 1);
    expect(hideAsync).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(hideAsync).toHaveBeenCalledTimes(1);
  });

  it('먼저 내린 뒤에는 대비책 시간이 지나도 다시 내리지 않고 타이머도 남기지 않는다', async () => {
    const { holdNativeSplash, hideNativeSplash, NATIVE_SPLASH_FALLBACK_MS } = await load();
    holdNativeSplash();
    hideNativeSplash();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(NATIVE_SPLASH_FALLBACK_MS);
    expect(hideAsync).toHaveBeenCalledTimes(1);
  });

  it('holdNativeSplash가 다시 불려도 대비책 타이머는 하나만 둔다', async () => {
    const { holdNativeSplash } = await load();
    holdNativeSplash();
    holdNativeSplash();
    expect(vi.getTimerCount()).toBe(1);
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
    // 거부된 프로미스의 catch가 처리되도록 마이크로태스크를 비운다.
    await Promise.resolve();
  });
});
