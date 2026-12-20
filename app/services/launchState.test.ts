import { describe, expect, it, vi } from 'vitest';

async function load() {
  vi.resetModules();
  return import('./launchState');
}

describe('launchState', () => {
  it('내비게이션이 준비되기 전에는 pending이다(네이티브 스플래시를 붙잡아 둔다)', async () => {
    const s = await load();
    expect(s.getLaunchPhase()).toBe('pending');
  });

  it('준비 전 화면 변경은 무시한다', async () => {
    const s = await load();
    s.noteLaunchRoute('Main', false);
    expect(s.getLaunchPhase()).toBe('pending');
  });

  it('앱 안 스플래시(Auth)로 시작하면 waiting, Auth를 벗어나면 ready가 된다', async () => {
    const s = await load();
    s.noteLaunchRoute('Auth', true);
    expect(s.getLaunchPhase()).toBe('waiting');
    s.noteLaunchRoute('Main', false);
    expect(s.getLaunchPhase()).toBe('ready');
  });

  it('애니메이션이 덮고 있는 동안 세션 만료로 Auth에 돌아가면 다시 waiting이 된다', async () => {
    const s = await load();
    s.noteLaunchRoute('Auth', true);
    s.noteLaunchRoute('Main', false);
    s.noteLaunchRoute('Auth', false);
    expect(s.getLaunchPhase()).toBe('waiting');
  });

  it('딥 링크처럼 Auth가 아닌 화면으로 시작하면 애니메이션을 건너뛴다', async () => {
    const s = await load();
    s.noteLaunchRoute('Shared', true);
    expect(s.getLaunchPhase()).toBe('skip');
    s.noteLaunchRoute('Auth', false);
    expect(s.getLaunchPhase()).toBe('skip');
  });

  it('애니메이션이 끝난 뒤에는 Auth로 돌아가도 done이다', async () => {
    const s = await load();
    s.noteLaunchRoute('Auth', true);
    s.noteLaunchRoute('Main', false);
    s.finishLaunch();
    s.noteLaunchRoute('Auth', false);
    expect(s.getLaunchPhase()).toBe('done');
  });

  it('첫 화면 이름을 모르면(undefined) Auth가 아니니 건너뛴다(아래 화면을 계속 숨기지 않게)', async () => {
    const s = await load();
    s.noteLaunchRoute(undefined, true);
    expect(s.getLaunchPhase()).toBe('skip');
  });

  it('준비 뒤 화면 이름을 모르면(undefined) 바꾸지 않는다', async () => {
    const s = await load();
    s.noteLaunchRoute('Auth', true);
    s.noteLaunchRoute(undefined, false);
    expect(s.getLaunchPhase()).toBe('waiting');
  });

  it('걷히기 시작한 뒤(exiting)에는 Auth로 돌아가도 되돌리지 않는다', async () => {
    const s = await load();
    s.noteLaunchRoute('Auth', true);
    s.noteLaunchRoute('Main', false);
    s.startLaunchExit();
    s.noteLaunchRoute('Auth', false);
    expect(s.getLaunchPhase()).toBe('exiting');
    s.finishLaunch();
    expect(s.getLaunchPhase()).toBe('done');
  });

  it('startLaunchExit은 ready에서만, finishLaunch는 덮는 단계에서만 바꾼다', async () => {
    const s = await load();
    s.startLaunchExit();
    s.finishLaunch();
    expect(s.getLaunchPhase()).toBe('pending');
    s.noteLaunchRoute('Shared', true);
    s.finishLaunch();
    expect(s.getLaunchPhase()).toBe('skip');
  });

  it('바뀔 때만 구독자에게 알린다', async () => {
    const s = await load();
    const fn = vi.fn();
    const off = s.subscribeLaunchPhase(fn);
    s.noteLaunchRoute('Auth', true);
    s.noteLaunchRoute('Main', false);
    s.noteLaunchRoute('Main', false);
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    s.finishLaunch();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('isLaunchCovering은 오버레이가 화면을 덮을 수 있는 단계에서만 참이다', async () => {
    const { isLaunchCovering } = await load();
    expect(isLaunchCovering('pending')).toBe(true);
    expect(isLaunchCovering('waiting')).toBe(true);
    expect(isLaunchCovering('ready')).toBe(true);
    expect(isLaunchCovering('exiting')).toBe(false);
    expect(isLaunchCovering('skip')).toBe(false);
    expect(isLaunchCovering('done')).toBe(false);
  });
});
