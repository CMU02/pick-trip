// 탭 바 높이는 여러 화면의 아래 여백 계산에 쓰인다. 플랫폼별로 화면이 확보하는 값이 맞는지 본다.
async function loadLayout(os: 'ios' | 'android') {
  vi.resetModules();
  // biome-ignore lint/style/useNamingConvention: react-native의 실제 이름(Platform.OS)을 그대로 흉내 낸다
  vi.doMock('react-native', () => ({ Platform: { OS: os } }));
  return import('./layout');
}

afterEach(() => {
  vi.doUnmock('react-native');
});

describe('탭 바 여백 상수', () => {
  it('Android는 바닥에 붙은 높이 80 하단 바만큼 여백을 둔다', async () => {
    const layout = await loadLayout('android');
    expect(layout.TAB_BAR_HEIGHT).toBe(80);
    expect(layout.TAB_BAR_BOTTOM).toBe(0);
    expect(layout.TAB_BAR_TOTAL).toBe(80);
    expect(layout.TAB_BAR_CLEARANCE).toBe(92);
  });

  it('iOS는 높이 63 캡슐을 안전 영역 위에 바로 앉힌 만큼 여백을 둔다', async () => {
    const layout = await loadLayout('ios');
    expect(layout.TAB_BAR_TOTAL).toBe(63);
    expect(layout.TAB_BAR_CLEARANCE).toBe(75);
  });
});

describe('탭 바 없는 스택 화면 아래 여백', () => {
  it('플랫폼과 관계없이 탭 바 높이를 더하지 않은 고정값이다', async () => {
    for (const os of ['android', 'ios'] as const) {
      const layout = await loadLayout(os);
      expect(layout.STACK_SCROLL_END_PADDING).toBe(40);
    }
  });
});
