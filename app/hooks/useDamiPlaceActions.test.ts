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
    handleToggleContent: vi.fn(),
    setTripRegion: vi.fn(),
    addPlaces: vi.fn(),
  },
}));
// 렌더 없이 훅을 한 번 부른다. 훅이 쓰는 것은 useRef뿐이다.
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useRef: (value: unknown) => ({ current: value }),
}));
vi.mock('../contexts/AppStateContext', () => ({ useAppState: () => app }));
vi.mock('./useDamiChat', () => ({ confirmRegionChange: vi.fn() }));

const place = (id: string, regionId: string) => ({ id, regionId, name: `장소${id}` }) as Content;
const setup = (over: { pending?: boolean; awaitingReply?: boolean } = {}) => {
  const notify = vi.fn();
  const showMissing = vi.fn();
  const chat = { pending: false, awaitingReply: false, showMissing, ...over };
  const actions = useDamiPlaceActions(chat as unknown as ReturnType<typeof useDamiChat>, notify);
  return { actions, notify, showMissing };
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
});
