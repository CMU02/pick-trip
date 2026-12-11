import type { InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

const { toApiError, wasAuthenticatedRequest } = await import('./apiClient');

function config(headers: Record<string, string>): InternalAxiosRequestConfig {
  return { headers } as unknown as InternalAxiosRequestConfig;
}

describe('wasAuthenticatedRequest', () => {
  it('Authorization 헤더를 달고 나간 요청이면 true를 반환한다', () => {
    // biome-ignore lint/style/useNamingConvention: HTTP 헤더 이름은 표준 표기를 따른다
    expect(wasAuthenticatedRequest(config({ Authorization: 'Bearer token' }))).toBe(true);
  });

  // 게스트는 토큰이 없어 헤더 없이 요청한다. 이 401은 만료가 아니므로
  // 토큰 정리·세션 만료 알림으로 이어지면 안 된다.
  it('Authorization 헤더가 없으면 false를 반환한다', () => {
    expect(wasAuthenticatedRequest(config({ 'Content-Type': 'application/json' }))).toBe(false);
  });

  it('config가 없으면 false를 반환한다', () => {
    expect(wasAuthenticatedRequest(undefined)).toBe(false);
  });
});

describe('toApiError', () => {
  it('서버 오류 본문의 필드를 그대로 얹은 Error를 만든다', () => {
    const error = toApiError({
      code: 'FAVORITE_DUPLICATE',
      message: '이미 찜했어요',
      traceId: 't',
    });
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      code: 'FAVORITE_DUPLICATE',
      message: '이미 찜했어요',
      traceId: 't',
    });
  });

  it('본문이 객체가 아니면 필드 없이 빈 message로 둔다', () => {
    const error = toApiError('<html>502</html>');
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('');
    expect(error.code).toBeUndefined();
  });

  it('message가 문자열이 아니면 빈 message로 두고 name은 덮지 않는다', () => {
    const error = toApiError({ code: 'ERR', message: null, name: 'Hacked' });
    expect(error.message).toBe('');
    expect(error.name).toBe('Error');
    expect(error.code).toBe('ERR');
  });
});
