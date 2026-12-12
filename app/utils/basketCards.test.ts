import { describe, expect, it } from 'vitest';
import type { Content } from '../types/content';
import { mergeBasketCards } from './basketCards';

const content = (id: string, name = id) => ({ id, name }) as Content;

describe('mergeBasketCards', () => {
  it('mergeBasketCards_summaryThenDetailThenPlaceholder_inBasketOrder', () => {
    const cards = mergeBasketCards(
      ['a', 'b', 'c', 'd'],
      [content('c'), content('a')],
      [content('b', '상세 b')],
      { d: '하동 녹차밭' },
    );

    expect(cards.map((c) => [c.content.id, c.content.name, c.missing])).toEqual([
      ['a', 'a', false],
      ['b', '상세 b', false],
      ['c', 'c', false],
      ['d', '하동 녹차밭', true],
    ]);
  });

  it('mergeBasketCards_noTitle_usesFallbackName', () => {
    const [card] = mergeBasketCards(['x'], [], [], { x: null });

    expect(card.missing).toBe(true);
    expect(card.content.id).toBe('x');
    expect(card.content.name).toBe('불러오지 못한 장소');
  });

  it('mergeBasketCards_summaryWinsOverDetail', () => {
    const [card] = mergeBasketCards(['a'], [content('a', '요약')], [content('a', '상세')], {});

    expect(card.content.name).toBe('요약');
  });
});
