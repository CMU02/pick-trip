import { describe, expect, it, vi } from 'vitest';
import { completeLogin, completeLogout, completeWithdraw } from './loginTransition';

describe('completeLogin', () => {
  it('바구니를 건드리지 않고 로그인 상태로만 바꾼다', () => {
    const setIsGuest = vi.fn();

    completeLogin({ setIsGuest });

    expect(setIsGuest).toHaveBeenCalledTimes(1);
    expect(setIsGuest).toHaveBeenCalledWith(false);
  });
});

describe('completeLogout', () => {
  it('로그아웃·세션 초기화·바구니 비우기를 모두 부른다', () => {
    const logout = vi.fn();
    const resetSessionState = vi.fn();
    const clearItems = vi.fn().mockResolvedValue(undefined);

    completeLogout({ logout, resetSessionState, clearItems });

    expect(logout).toHaveBeenCalledTimes(1);
    expect(resetSessionState).toHaveBeenCalledTimes(1);
    expect(clearItems).toHaveBeenCalledTimes(1);
  });

  // 바구니 저장소 오류 때문에 로그아웃이 막히면 안 된다.
  it('바구니 비우기가 실패해도 throw하지 않는다', async () => {
    const clearItems = vi.fn().mockRejectedValue(new Error('storage failure'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(() =>
      completeLogout({ logout: vi.fn(), resetSessionState: vi.fn(), clearItems }),
    ).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();

    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('completeWithdraw', () => {
  it('대화·바구니와 함께 AI 이용 동의도 지우고, 지우기가 실패해도 탈퇴를 막지 않는다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const resetSessionState = vi.fn();
    const deleteTalks = vi.fn().mockRejectedValue(new Error('disk'));
    const clearItems = vi.fn().mockRejectedValue(new Error('disk'));
    const clearAiConsent = vi.fn().mockRejectedValue(new Error('disk'));

    expect(() =>
      completeWithdraw({ resetSessionState, deleteTalks, clearItems, clearAiConsent }),
    ).not.toThrow();
    await Promise.resolve();

    expect(resetSessionState).toHaveBeenCalledTimes(1);
    expect(deleteTalks).toHaveBeenCalledTimes(1);
    expect(clearItems).toHaveBeenCalledTimes(1);
    expect(clearAiConsent).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
