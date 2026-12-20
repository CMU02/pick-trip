import { beforeEach, describe, expect, it, vi } from 'vitest';

async function load() {
  vi.resetModules();
  return import('./launchState');
}

describe('launchState', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('처음에는 앱 준비를 기다린다', async () => {
    const s = await load();
    expect(s.getLaunchPhase()).toBe('waiting');
  });

  it('앱 안 스플래시(Auth)로 시작하면 계속 기다리고, Auth를 벗어나면 ready가 된다', async () => {
    const s = await load();
    s.noteLaunchRoute('Auth', true);
    expect(s.getLaunchPhase()).toBe('waiting');
    s.noteLaunchRoute('Main', false);
    expect(s.getLaunchPhase()).toBe('ready');
  });

  it('딥 링크처럼 Auth가 아닌 화면으로 시작하면 애니메이션을 건너뛴다', async () => {
    const s = await load();
    s.noteLaunchRoute('Shared', true);
    expect(s.getLaunchPhase()).toBe('skip');
  });

  it('한 번 정해진 뒤에는 세션 만료로 Auth에 다시 가도 바뀌지 않는다', async () => {
    const s = await load();
    s.noteLaunchRoute('Auth', true);
    s.noteLaunchRoute('Main', false);
    s.noteLaunchRoute('Auth', false);
    expect(s.getLaunchPhase()).toBe('ready');
  });

  it('바뀔 때만 구독자에게 알린다', async () => {
    const s = await load();
    const fn = vi.fn();
    const off = s.subscribeLaunchPhase(fn);
    s.noteLaunchRoute('Auth', true);
    expect(fn).not.toHaveBeenCalled();
    s.noteLaunchRoute('Main', false);
    s.noteLaunchRoute('Main', false);
    expect(fn).toHaveBeenCalledTimes(1);
    off();
  });
});
