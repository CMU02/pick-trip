import { describe, expect, it, vi } from 'vitest';

const readAccessToken = vi.fn();
vi.mock('./authStorage', () => ({ readAccessToken: () => readAccessToken() }));

const { readTalkOwner } = await import('./talkOwner');

const tokenOf = (payload: unknown) =>
  `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;

describe('readTalkOwner', () => {
  it('토큰의 sub를 읽는다. 한글이 섞여도 읽는다', async () => {
    readAccessToken.mockResolvedValue({ accessToken: tokenOf({ sub: 'u-1', name: '담이?>' }) });
    await expect(readTalkOwner()).resolves.toBe('u-1');
  });

  it('토큰이 없거나 읽을 수 없으면 던진다', async () => {
    for (const accessToken of [null, 'abc', tokenOf({}), 'a.@@.c']) {
      readAccessToken.mockResolvedValue({ accessToken });
      await expect(readTalkOwner()).rejects.toThrow();
    }
  });
});
