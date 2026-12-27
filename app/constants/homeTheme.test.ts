import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('react-native');
});

describe('지도 홈 전체 대화의 흰 바탕', () => {
  it('Android에서 위에 놓인 대화보다 터치를 먼저 받지 않도록 elevation을 주지 않는다', async () => {
    // biome-ignore lint/style/useNamingConvention: react-native의 실제 이름(Platform.OS)을 그대로 흉내 낸다
    vi.doMock('react-native', () => ({ Platform: { OS: 'android' } }));
    const { MAP_SHEET_SHADOW } = await import('./homeTheme');
    expect(MAP_SHEET_SHADOW).not.toHaveProperty('elevation');
  });
});
