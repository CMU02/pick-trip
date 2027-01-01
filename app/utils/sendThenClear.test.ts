import { describe, expect, it, vi } from 'vitest';
import { clearIfSame, sendThenClear } from './sendThenClear';

describe('입력창 보내기', () => {
  it('보낸 뒤에만 비우고, 앞뒤 빈칸은 빼고 보낸다', async () => {
    let finish = (_sent: boolean) => {};
    const onSend = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );
    const clear = vi.fn();
    const sending = sendThenClear(' 하동 가요 ', onSend, clear);
    expect(onSend).toHaveBeenCalledWith('하동 가요');
    expect(clear).not.toHaveBeenCalled();
    finish(true);
    await sending;
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('동의를 거절하거나 보내지 못하면 적던 글을 남긴다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const clear = vi.fn();
    await sendThenClear('하동', async () => false, clear);
    await sendThenClear('하동', () => Promise.reject(new Error('x')), clear);
    expect(clear).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('그사이 고쳐 쓴 글은 지우지 않는다', () => {
    expect(clearIfSame('하동')('하동')).toBe('');
    expect(clearIfSame('하동')('하동 말고 영주')).toBe('하동 말고 영주');
  });
});
