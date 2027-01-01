import { beforeEach, describe, expect, it, vi } from 'vitest';

// biome-ignore lint/style/useNamingConvention: react-native의 실제 이름을 그대로 흉내 낸다
const platform = { OS: 'ios' };
const requestCredential = vi.fn();
const post = vi.fn();
const fetchCurrentUser = vi.fn();
const confirm = vi.fn();

// biome-ignore lint/style/useNamingConvention: react-native의 실제 이름을 그대로 흉내 낸다
vi.mock('react-native', () => ({ Platform: platform }));
vi.mock('./apiClient', () => ({ apiClient: { post } }));
vi.mock('./userService', () => ({ fetchCurrentUser }));
vi.mock('./appleAuth', () => ({
  requestAppleCredential: (options: unknown) => requestCredential(options),
  isAppleCanceled: (error: { code?: string }) => error.code === 'ERR_REQUEST_CANCELED',
  isAppleUnknownError: (error: { code?: string }) => error.code === 'ERR_REQUEST_UNKNOWN',
}));

const { disconnectApple } = await import('./appleDisconnect');

describe('disconnectApple', () => {
  beforeEach(() => {
    platform.OS = 'ios';
    requestCredential.mockReset().mockResolvedValue({ authorizationCode: 'code' });
    post.mockReset().mockResolvedValue({});
    confirm.mockReset();
    fetchCurrentUser.mockReset().mockResolvedValue({ provider: 'APPLE' });
  });

  it.each(['APPLE', 'apple'])('%s 회원이면 새 코드를 받아 연결을 끊는다', async (provider) => {
    expect(await disconnectApple(provider, confirm)).toBe('disconnected');
    expect(requestCredential).toHaveBeenCalledWith(undefined);
    expect(post).toHaveBeenCalledWith('/users/me/apple/revoke', { authorizationCode: 'code' });
    expect(fetchCurrentUser).not.toHaveBeenCalled();
  });

  it.each(['KAKAO', 'GOOGLE'])('%s 회원은 아무것도 더 부르지 않는다', async (provider) => {
    expect(await disconnectApple(provider, confirm)).toBe('skipped');
    expect(requestCredential).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(fetchCurrentUser).not.toHaveBeenCalled();
  });

  it('안드로이드에서는 로그인 수단을 몰라도 조회하지 않고 넘어간다', async () => {
    platform.OS = 'android';
    expect(await disconnectApple(undefined, confirm)).toBe('skipped');
    expect(fetchCurrentUser).not.toHaveBeenCalled();
  });

  it('로그인 수단을 모르면 먼저 조회한다', async () => {
    expect(await disconnectApple(undefined, confirm)).toBe('disconnected');
    fetchCurrentUser.mockResolvedValue({ provider: 'KAKAO' });
    expect(await disconnectApple(undefined, confirm)).toBe('skipped');
  });

  it('조회에 실패하면 던져서 탈퇴를 막는다', async () => {
    fetchCurrentUser.mockRejectedValue(new Error('offline'));
    await expect(disconnectApple(undefined, confirm)).rejects.toThrow('offline');
  });

  // 이미 지워진 계정은 탈퇴 요청이 성공으로 처리한다(userService.withdrawAccount).
  it('이미 지워진 계정이면 탈퇴를 이어 간다', async () => {
    fetchCurrentUser.mockRejectedValue({ code: 'USER_NOT_FOUND' });
    expect(await disconnectApple(undefined, confirm)).toBe('skipped');
  });

  it('Apple 창을 닫으면 canceled를 돌려주고 서버를 부르지 않는다', async () => {
    requestCredential.mockRejectedValue({ code: 'ERR_REQUEST_CANCELED' });
    expect(await disconnectApple('APPLE', confirm)).toBe('canceled');
    expect(post).not.toHaveBeenCalled();
  });

  // 기기에 Apple 계정이 없을 때 뜨는 안내를 닫아도 이 코드로 온다. 묻지 않고 탈퇴하면 창을 닫은 사람이 탈퇴된다.
  it.each([
    [false, 'canceled'],
    [true, 'failed'],
  ])('사용자가 닫았는지 알 수 없는 오류면 물어보고, 답이 %s면 %s다', async (answer, result) => {
    requestCredential.mockRejectedValue({ code: 'ERR_REQUEST_UNKNOWN' });
    confirm.mockResolvedValue(answer);
    expect(await disconnectApple('APPLE', confirm)).toBe(result);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
  });

  it('Apple 오류나 서버 오류면 failed를 돌려줘 탈퇴를 이어 가게 한다', async () => {
    post.mockRejectedValueOnce({ code: 'AUTH_APPLE_REVOKE_FAILED' });
    expect(await disconnectApple('APPLE', confirm)).toBe('failed');
    requestCredential.mockRejectedValue({ code: 'ERR_REQUEST_FAILED' });
    expect(await disconnectApple('APPLE', confirm)).toBe('failed');
  });
});
