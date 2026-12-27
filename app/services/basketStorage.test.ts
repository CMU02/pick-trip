import { describe, expect, it, vi } from 'vitest';
import { loadBasket } from './basketStorage';

const { getItem } = vi.hoisted(() => ({ getItem: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem } }));

describe('loadBasket', () => {
  it('예전에 http로 저장한 사진 주소를 https로 바꿔 불러온다', async () => {
    const item = { itemId: 'a', contentId: 'a', title: '동정호', priority: 'good' };
    getItem.mockResolvedValue(
      JSON.stringify({
        items: [
          { ...item, thumbnailUrl: 'http://tong.visitkorea.or.kr/a.jpg' },
          { ...item, thumbnailUrl: null },
        ],
      }),
    );
    const { items } = await loadBasket();
    expect(items.map(({ thumbnailUrl }) => thumbnailUrl)).toEqual([
      'https://tong.visitkorea.or.kr/a.jpg',
      null,
    ]);
    expect(items[0]).toMatchObject(item);
  });
});
