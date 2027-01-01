import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Content } from '../types/content';
import { confirmRegionChange, type useDamiChat } from './useDamiChat';
import { useDamiPlaceActions } from './useDamiPlaceActions';

const { app } = vi.hoisted(() => ({
  app: {
    selectedIds: ['a', 'b'],
    selectedRegions: ['hadong'],
    hasBasketItems: true,
    tripDate: {} as object | null,
    companion: null,
    dayStartTimesByDay: {},
    basketItems: [{}, {}] as object[],
    decided: { region: true, tripDate: true, companion: true, departTime: true },
    handleToggleContent: vi.fn(),
    setTripRegion: vi.fn(),
    addPlaces: vi.fn(),
  },
}));
// 렌더 없이 훅을 부른다. 훅이 쓰는 것은 useRef와 useEffect뿐이다.
// 다시 부르면(rerender) 같은 ref를 돌려주어 다음 렌더를 흉내 낸다.
const { refs } = vi.hoisted(() => ({
  refs: { slots: [] as { current: unknown }[], next: 0 },
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useRef: (value: unknown) => {
    const index = refs.next++;
    refs.slots[index] ??= { current: value };
    return refs.slots[index];
  },
  useEffect: (effect: () => void) => effect(),
}));
vi.mock('../contexts/AppStateContext', () => ({ useAppState: () => app }));
vi.mock('./useDamiChat', () => ({ confirmRegionChange: vi.fn() }));
vi.mock('../services/apiClient', () => ({ apiClient: {} }));

const place = (id: string, regionId: string) => ({ id, regionId, name: `장소${id}` }) as Content;
const setup = (over: { pending?: boolean; awaitingReply?: boolean } = {}) => {
  const notify = vi.fn();
  const showMissing = vi.fn();
  const chat = { pending: false, awaitingReply: false, showMissing, ...over };
  const render = () => {
    refs.next = 0;
    return useDamiPlaceActions(chat as unknown as ReturnType<typeof useDamiChat>, notify);
  };
  refs.slots = [];
  return { actions: render(), notify, showMissing };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('다른 지역 담기', () => {
  beforeEach(() => {
    vi.mocked(confirmRegionChange).mockResolvedValue(true);
  });

  it('답을 기다리는 동안에는 확인 창을 띄우지 않고 까닭을 알린다', async () => {
    const { actions, notify } = setup({ pending: true, awaitingReply: true });
    actions.toggleCard(place('c', 'yeongju'));
    await settle();
    expect(confirmRegionChange).not.toHaveBeenCalled();
    expect(app.setTripRegion).not.toHaveBeenCalled();
    expect(app.addPlaces).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('기다리는 동안에도 같은 지역은 담는다', async () => {
    const { actions } = setup({ pending: true, awaitingReply: true });
    actions.toggleCard(place('c', 'hadong'));
    await settle();
    expect(app.addPlaces).toHaveBeenCalledWith([place('c', 'hadong')]);
  });

  it('기다리는 답이 없으면 묻고 담는다', async () => {
    const { actions } = setup();
    actions.toggleCard(place('c', 'yeongju'));
    await settle();
    expect(confirmRegionChange).toHaveBeenCalledTimes(1);
    expect(app.setTripRegion).toHaveBeenCalledWith('yeongju');
    expect(app.addPlaces).toHaveBeenCalledWith([place('c', 'yeongju')]);
  });
});

describe('makePlan', () => {
  it('다 있으면 다음으로 넘기고, 모자라면 그것을 묻는다', () => {
    const next = vi.fn();
    setup().actions.makePlan(next);
    expect(next).toHaveBeenCalledTimes(1);

    app.tripDate = null;
    const { actions, showMissing } = setup();
    actions.makePlan(next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(showMissing).toHaveBeenCalledWith(['TRIP_DATE']);
  });

  it('이 대화에서 정하지 않은 지난 여행의 값은 모자란 것으로 본다', () => {
    Object.assign(app, { tripDate: {}, decided: { ...app.decided, tripDate: false } });
    const next = vi.fn();
    const { actions, showMissing } = setup();
    actions.makePlan(next);
    expect(next).not.toHaveBeenCalled();
    expect(showMissing).toHaveBeenCalledWith(['TRIP_DATE']);
    // 담은 곳이 있으면 지역은 지금 여행의 것이다.
    app.decided.region = false;
    expect(setup().actions.ctx.regionId).toBe('hadong');
    app.basketItems = [];
    expect(setup().actions.ctx.regionId).toBeNull();
  });
});

describe('decide', () => {
  const recommended = ['c', 'd'].map((id) => place(id, 'hadong'));

  // 담은 곳은 저장이 끝난 뒤의 렌더에서야 앱 상태에 보인다.
  const setupDecide = (basket: string[], over: { pending?: boolean; regionId?: string } = {}) => {
    let selected = [...basket];
    let epoch = 0;
    let pending = over.pending ?? false;
    const show = () => {
      app.selectedIds = [...selected];
      app.basketItems = selected.map(() => ({}));
      app.hasBasketItems = selected.length > 0;
    };
    show();
    app.selectedRegions = [over.regionId ?? 'hadong'];
    Object.assign(app, { getDamiEpoch: () => epoch });
    app.setTripRegion.mockReset().mockImplementation(async (regionId: string) => {
      app.selectedRegions = [regionId];
      selected = [];
    });
    app.addPlaces.mockReset().mockImplementation(async (contents: Content[]) => {
      selected = [...selected, ...contents.map(({ id }) => id)];
    });
    const log: string[] = [];
    const say = vi.fn((text: string) => {
      log.push(`${text}:${app.selectedIds.join()}`);
      pending = true;
      return Promise.resolve();
    });
    const chat = {
      pending,
      awaitingReply: pending,
      isPending: () => pending,
      allowed: async () => !pending,
      send: say,
      waitForCommit: async () => {
        await settle();
        show();
        rerender();
      },
    };
    const notify = vi.fn();
    const render = () => {
      refs.next = 0;
      return useDamiPlaceActions(chat as unknown as ReturnType<typeof useDamiChat>, notify);
    };
    const rerender = () => {
      render();
    };
    refs.slots = [];
    const actions = render();
    const finish = () => new Promise((resolve) => setTimeout(resolve, 20));
    return { actions, notify, log, say, finish, startOver: () => epoch++ };
  };

  beforeEach(() => {
    vi.mocked(confirmRegionChange).mockReset().mockResolvedValue(true);
  });

  it('담은 곳이 없으면 모두 담고, 앱 상태에 보인 뒤에 말을 보낸다', async () => {
    const { actions, log, finish } = setupDecide([]);
    actions.decide(recommended);
    await finish();
    expect(app.addPlaces).toHaveBeenCalledWith(recommended);
    expect(log).toEqual(['담은 곳으로 정할게:c,d']);
  });

  it('두 곳 이상 담았으면 더 담지 않고 바로 보낸다', () => {
    const { actions, log } = setupDecide(['a', 'b']);
    actions.decide(recommended);
    expect(app.addPlaces).not.toHaveBeenCalled();
    expect(log).toEqual(['담은 곳으로 정할게:a,b']);
  });

  it('장소를 빼는 중이면 보내지 않는다', async () => {
    const { actions, say, finish } = setupDecide(['a', 'b']);
    let removed = (_done: boolean) => {};
    app.handleToggleContent.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        removed = resolve;
      }),
    );
    actions.toggleCard(place('a', 'hadong'));
    actions.decide(recommended);
    expect(say).not.toHaveBeenCalled();
    removed(true);
    await finish();
    actions.decide(recommended);
    expect(say).toHaveBeenCalledTimes(1);
  });

  it('한 곳만 담았으면 아무것도 하지 않는다', async () => {
    const { actions, say, finish } = setupDecide(['a']);
    actions.decide(recommended);
    await finish();
    expect(app.addPlaces).not.toHaveBeenCalled();
    expect(say).not.toHaveBeenCalled();
  });

  it.each([[[]], [['a', 'b']]])('연달아 눌러도 한 번만 보낸다(바구니 %j)', async (basket) => {
    const { actions, say, finish } = setupDecide(basket);
    actions.decide(recommended);
    actions.decide(recommended);
    await settle();
    actions.decide(recommended);
    await finish();
    expect(say).toHaveBeenCalledTimes(1);
  });

  it('다른 지역 바구니가 있으면 비워도 되는지 묻고 담는다', async () => {
    const { actions, log, finish } = setupDecide(['a', 'b'], { regionId: 'yeongju' });
    actions.decide(recommended);
    await finish();
    expect(confirmRegionChange).toHaveBeenCalledTimes(1);
    expect(log).toEqual(['담은 곳으로 정할게:c,d']);
  });

  it('decide_whenAddFails_doesNotSend', async () => {
    const failed = setupDecide([]);
    app.addPlaces.mockRejectedValue(new Error('disk'));
    failed.actions.decide(recommended);
    await failed.finish();
    expect(failed.say).not.toHaveBeenCalled();
    expect(failed.notify).toHaveBeenCalledWith('바구니에 담지 못했어요. 다시 시도해 주세요');

    vi.mocked(confirmRegionChange).mockResolvedValue(false);
    const cancelled = setupDecide(['a', 'b'], { regionId: 'yeongju' });
    cancelled.actions.decide(recommended);
    await cancelled.finish();
    expect(app.addPlaces).not.toHaveBeenCalled();
    expect(cancelled.say).not.toHaveBeenCalled();

    // 담았지만 두 곳이 되지 않았다.
    const short = setupDecide([]);
    short.actions.decide([recommended[0]]);
    await short.finish();
    expect(app.addPlaces).toHaveBeenCalledTimes(1);
    expect(short.say).not.toHaveBeenCalled();
  });

  it.each([[[]], [['a', 'b']]])(
    '답을 기다리는 동안에는 아무것도 하지 않는다(바구니 %j)',
    async (basket) => {
      const { actions, say, finish } = setupDecide(basket, { pending: true });
      actions.decide(recommended);
      await finish();
      expect(app.addPlaces).not.toHaveBeenCalled();
      expect(say).not.toHaveBeenCalled();
    },
  );

  it('담는 사이에 대화를 새로 시작했으면 새 대화에 보내지 않는다', async () => {
    const { actions, say, finish, startOver } = setupDecide([]);
    actions.decide(recommended);
    startOver();
    await finish();
    expect(say).not.toHaveBeenCalled();
  });

  it('swap은 바꿔 달라고 한 번만 말하고 바구니는 건드리지 않는다', async () => {
    const { actions, log, finish } = setupDecide(['a', 'b']);
    actions.swap(recommended[0]);
    actions.swap(recommended[0]);
    actions.swap(recommended[1]);
    await finish();
    expect(log).toEqual(['장소c로 바꿔 줘:a,b']);
    expect(app.addPlaces).not.toHaveBeenCalled();

    const waiting = setupDecide(['a', 'b'], { pending: true });
    waiting.actions.swap(recommended[0]);
    expect(waiting.say).not.toHaveBeenCalled();
  });

  it('addAll은 결과를 알려 준다', async () => {
    expect(await setupDecide([]).actions.addAll(recommended)).toBe('added');
    expect(await setupDecide(['c', 'd']).actions.addAll(recommended)).toBe('already');
    const full = Array.from({ length: 30 }, (_, i) => `x${i}`);
    expect(await setupDecide(full).actions.addAll(recommended)).toBe('full');
    const { actions } = setupDecide([]);
    const first = actions.addAll(recommended);
    expect(await actions.addAll(recommended)).toBe('busy');
    expect(await first).toBe('added');
  });
});
