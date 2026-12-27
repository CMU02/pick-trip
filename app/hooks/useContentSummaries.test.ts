import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Content } from '../types/content';
import { loadStayDurations } from './useContentSummaries';

const { fetchContentSummaries } = vi.hoisted(() => ({ fetchContentSummaries: vi.fn() }));
vi.mock('../services/contentService', () => ({ fetchContentSummaries }));

const place = (id: string, stayDuration: string | null) => ({ id, stayDuration }) as Content;

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient();
  fetchContentSummaries.mockReset();
});
afterEach(() => {
  client.clear();
  vi.useRealTimers();
});

describe('loadStayDurations', () => {
  it('바구니가 받아 둔 값이 있으면 다시 묻지 않는다', async () => {
    client.setQueryData(['content-summaries', 'a,b'], [place('a', '30분'), place('b', null)]);

    expect(await loadStayDurations(client, ['b', 'a'])).toEqual({ a: '30분', b: null });
    expect(fetchContentSummaries).not.toHaveBeenCalled();
  });

  it('없으면 묻고, 요약에 없는 곳은 바구니처럼 상세에서 받아 둔 값을 쓴다', async () => {
    fetchContentSummaries.mockResolvedValue([place('a', '90분')]);
    client.setQueryData(['content-detail', 'a'], place('a', '약 3시간'));
    client.setQueryData(['content-detail', 'b'], place('b', '약 2시간'));

    expect(await loadStayDurations(client, ['a', 'b', 'c'])).toEqual({ a: '90분', b: '약 2시간' });
  });

  it('받지 못하거나 늦으면 기다리지 않고 빈 값으로 끝낸다', async () => {
    fetchContentSummaries.mockRejectedValueOnce(new Error('offline'));
    expect(await loadStayDurations(client, ['a'])).toEqual({});

    vi.useFakeTimers();
    fetchContentSummaries.mockReturnValue(new Promise(() => {}));
    const slow = loadStayDurations(client, ['b']);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await slow).toEqual({});
  });
});
