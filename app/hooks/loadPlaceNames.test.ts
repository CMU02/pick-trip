import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPlaceNames, NAME_WAIT_MS } from './useContentsByIds';

const { fetchContentDetail } = vi.hoisted(() => ({ fetchContentDetail: vi.fn() }));
vi.mock('../services/contentService', () => ({ fetchContentDetail }));

let client: QueryClient;
beforeEach(() => {
  vi.useFakeTimers();
  client = new QueryClient();
  fetchContentDetail.mockReset();
});
afterEach(() => {
  client.clear();
  vi.useRealTimers();
});

describe('loadPlaceNames', () => {
  it('바구니에 이름이 있으면 조회하지 않는다', async () => {
    expect(await loadPlaceNames(client, ['a'], { a: '부석사' })).toEqual({ a: '부석사' });
    expect(fetchContentDetail).not.toHaveBeenCalled();
  });

  it('이름이 없는 곳만 받아 둔 상세나 상세 조회로 채운다', async () => {
    client.setQueryData(['content-detail', 'b'], { id: 'b', name: '소수서원' });
    fetchContentDetail.mockResolvedValue({ id: 'c', name: '무섬마을' });

    expect(await loadPlaceNames(client, ['a', 'b', 'c'], { a: '부석사', b: null, c: '' })).toEqual({
      a: '부석사',
      b: '소수서원',
      c: '무섬마을',
    });
    expect(fetchContentDetail).toHaveBeenCalledExactlyOnceWith('c');
  });

  it('조회가 실패하거나 늦으면 그곳만 null로 두고 넘어간다', async () => {
    fetchContentDetail.mockImplementation((id: string) =>
      id === 'late' ? new Promise(() => {}) : Promise.reject(new Error('404')),
    );
    const loading = loadPlaceNames(client, ['a', 'gone', 'late'], { a: '부석사' });
    await vi.advanceTimersByTimeAsync(NAME_WAIT_MS);

    expect(await loading).toEqual({ a: '부석사', gone: null, late: null });
  });
});
