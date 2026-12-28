import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type BasketSyncItem, syncBasketToServer } from './basketService';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('./apiClient', () => ({ apiClient: api }));

const local = (extra: Partial<BasketSyncItem> = {}): BasketSyncItem => ({
  contentId: 'a',
  priority: 'good',
  title: '부석사',
  thumbnailUrl: null,
  desiredStayMinutes: null,
  ...extra,
});
const onServer = (extra: object = {}) => ({
  itemId: 'item-a',
  contentId: 'a',
  title: '부석사',
  priority: 'PREFERRED',
  desiredStayMinutes: null,
  ...extra,
});
const sync = (items: BasketSyncItem[], serverItems: object[]) => {
  api.get.mockResolvedValue({ data: { basketId: 'b', items: serverItems } });
  return syncBasketToServer({
    region: 'YEONGJU',
    travelDate: null,
    duration: 0,
    companion: null,
    stylePrefs: [],
    items,
  });
};
const apiError = (code: string) => Object.assign(new Error(code), { code });
const withName = expect.objectContaining({ contentId: 'a', title: '부석사' });

beforeEach(() => {
  for (const mock of Object.values(api)) mock.mockReset().mockResolvedValue({ data: {} });
});

describe('syncBasketToServer', () => {
  it('서버에 없는 장소는 이름과 함께 담는다', async () => {
    await sync([local()], []);

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/baskets/items', withName);
  });

  it('담는 사이 이미 담긴 장소면 그대로 넘어간다', async () => {
    api.post.mockRejectedValue(apiError('BASKET_ITEM_DUPLICATE'));

    await expect(sync([local()], [])).resolves.toBeUndefined();
  });

  it('이름이 있는 항목은 다시 담지 않고 바뀐 값만 고친다', async () => {
    await sync([local({ priority: 'must' })], [onServer()]);

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/baskets/items/item-a', {
      priority: 'MUST_VISIT',
    });
    expect(api.delete).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it.each([null, '', undefined])(
    '서버에 이름이 %j로 남은 항목은 지우고 이름을 넣어 다시 담는다',
    async (title) => {
      const item = local({ priority: 'must', desiredStayMinutes: 90 });
      await sync([item], [onServer({ title })]);

      expect(api.delete).toHaveBeenCalledExactlyOnceWith('/baskets/items/item-a');
      expect(api.post).toHaveBeenCalledExactlyOnceWith(
        '/baskets/items',
        expect.objectContaining({
          title: '부석사',
          priority: 'MUST_VISIT',
          desiredStayMinutes: 90,
        }),
      );
      expect(api.delete.mock.invocationCallOrder[0]).toBeLessThan(
        api.post.mock.invocationCallOrder[0],
      );
      expect(api.patch).not.toHaveBeenCalled();
    },
  );

  it('앱도 이름을 모르면 지우지 않는다', async () => {
    await sync([local({ title: null })], [onServer({ title: null })]);

    expect(api.delete).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('지우지 못해 그대로 있으면 바뀐 값만 고치고 넘어간다', async () => {
    api.delete.mockRejectedValue(apiError('NETWORK_ERROR'));
    api.post.mockRejectedValue(apiError('BASKET_ITEM_DUPLICATE'));
    await sync([local({ priority: 'must' })], [onServer({ title: null })]);

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/baskets/items/item-a', {
      priority: 'MUST_VISIT',
    });
  });

  it('지운 뒤 담기가 실패하면 장소가 빠지지 않게 한 번 더 담는다', async () => {
    api.post.mockRejectedValueOnce(apiError('NETWORK_ERROR'));
    await sync([local()], [onServer({ title: null })]);

    expect(api.post).toHaveBeenCalledTimes(2);
    expect(api.post).toHaveBeenLastCalledWith('/baskets/items', withName);
  });

  it('첫 담기가 응답만 잃고 성공했으면 다시 담을 때의 중복은 성공으로 본다', async () => {
    api.post
      .mockRejectedValueOnce(apiError('NETWORK_ERROR'))
      .mockRejectedValueOnce(apiError('BASKET_ITEM_DUPLICATE'));

    await expect(
      sync([local({ priority: 'must' })], [onServer({ title: null })]),
    ).resolves.toBeUndefined();
    // 지운 항목의 옛 itemId로 고치면 404가 난다.
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('다시 담기도 실패하면 장소가 빠진 채 일정을 만들지 않도록 던진다', async () => {
    api.post.mockRejectedValue(apiError('NETWORK_ERROR'));

    await expect(sync([local()], [onServer({ title: null })])).rejects.toThrow('NETWORK_ERROR');
  });

  it('머무는 시간이 기기에만 없으면 우선순위가 바뀌었어도 지우고 다시 담는다', async () => {
    await sync([local({ priority: 'must' })], [onServer({ desiredStayMinutes: 130 })]);

    expect(api.delete).toHaveBeenCalledExactlyOnceWith('/baskets/items/item-a');
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      '/baskets/items',
      expect.objectContaining({
        title: '부석사',
        priority: 'MUST_VISIT',
        desiredStayMinutes: null,
      }),
    );
    expect(api.patch).not.toHaveBeenCalled();
  });

  // 서버가 머무는 시간을 null로 주든 아예 빼든 같은 뜻이다.
  it.each([null, undefined])(
    '둘 다 정한 시간이 없으면(서버 %j) 아무것도 고치지 않는다',
    async (desiredStayMinutes) => {
      await sync([local()], [onServer({ desiredStayMinutes })]);

      expect(api.delete).not.toHaveBeenCalled();
      expect(api.post).not.toHaveBeenCalled();
      expect(api.patch).not.toHaveBeenCalled();
    },
  );

  it('기기에 정한 시간이 있으면 다시 담지 않고 그 값으로 고친다', async () => {
    await sync([local({ desiredStayMinutes: 90 })], [onServer({ desiredStayMinutes: 130 })]);

    expect(api.patch).toHaveBeenCalledExactlyOnceWith('/baskets/items/item-a', {
      desiredStayMinutes: 90,
    });
    expect(api.delete).not.toHaveBeenCalled();
  });

  it('시간 때문에 다시 담을 때 앱이 이름을 모르면 서버에 있던 이름을 쓴다', async () => {
    await sync([local({ title: null })], [onServer({ desiredStayMinutes: 130 })]);

    expect(api.post).toHaveBeenCalledExactlyOnceWith('/baskets/items', withName);
  });
});
