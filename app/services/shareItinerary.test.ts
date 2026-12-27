import { describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  // biome-ignore lint/style/useNamingConvention: react-native의 실제 이름(Platform.OS)을 그대로 흉내 낸다
  platform: { OS: 'ios' },
  share: vi.fn(),
}));

vi.mock('react-native', () => ({
  // biome-ignore lint/style/useNamingConvention: react-native의 실제 이름을 그대로 흉내 낸다
  Platform: native.platform,
  // biome-ignore lint/style/useNamingConvention: react-native의 실제 이름을 그대로 흉내 낸다
  Share: { share: native.share },
}));

import { shareItinerary, toShareRequest } from './shareItinerary';

const TITLE = '하동 1박 2일';
const URL = 'https://www.pick-trip.app/share/token-1';

describe('toShareRequest', () => {
  it('iOS는 글 없이 url로 링크만 넘기고 제목은 메일 제목으로만 쓴다', () => {
    expect(toShareRequest('ios', TITLE, URL)).toEqual({
      content: { url: URL },
      options: { subject: TITLE },
    });
  });

  it('Android는 message에 링크만 넣고 제목은 title과 dialogTitle로 넘긴다', () => {
    expect(toShareRequest('android', TITLE, URL)).toEqual({
      content: { title: TITLE, message: URL },
      options: { dialogTitle: TITLE },
    });
  });
});

describe('shareItinerary', () => {
  it.each(['ios', 'android'])('%s의 공유 창에 그 플랫폼의 내용을 넘긴다', async (os) => {
    native.platform.OS = os;
    native.share.mockResolvedValue({ action: 'sharedAction' });

    await shareItinerary(TITLE, URL);

    const { content, options } = toShareRequest(os, TITLE, URL);
    expect(native.share).toHaveBeenCalledWith(content, options);
  });

  it('공유 창이 실패해도 오류를 던지지 않는다', async () => {
    native.share.mockRejectedValue(new Error('failed'));

    await expect(shareItinerary(TITLE, URL)).resolves.toBeUndefined();
  });
});
