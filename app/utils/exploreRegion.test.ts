import { planExploreRegionChange, shouldRecordRegionOnAdd } from './exploreRegion';

describe('planExploreRegionChange', () => {
  it('전역이 이미 그 한 지역이면 전역을 건드리지 않는다', () => {
    expect(
      planExploreRegionChange({
        selectedRegions: ['hadong'],
        activeRegion: 'hadong',
        regionId: 'hadong',
        hasBasketItems: true,
      }),
    ).toEqual({ kind: 'none' });
  });

  it('여러 지역을 고른 상태에서 그중 다른 지역을 고르면 그 지역으로 좁히고 바구니를 비운다', () => {
    expect(
      planExploreRegionChange({
        selectedRegions: ['hadong', 'yeongju'],
        activeRegion: 'hadong',
        regionId: 'yeongju',
        hasBasketItems: true,
      }),
    ).toEqual({ kind: 'narrow', clearsBasket: true });
    expect(
      planExploreRegionChange({
        selectedRegions: ['hadong', 'yeongju'],
        activeRegion: 'hadong',
        regionId: 'yeongju',
        hasBasketItems: false,
      }),
    ).toEqual({ kind: 'narrow', clearsBasket: false });
  });

  it('여러 지역을 고른 상태에서 지금 보이는 지역을 다시 누르면 바구니를 지키려고 그대로 둔다', () => {
    expect(
      planExploreRegionChange({
        selectedRegions: ['hadong', 'yeongju'],
        activeRegion: 'hadong',
        regionId: 'hadong',
        hasBasketItems: true,
      }),
    ).toEqual({ kind: 'none' });
  });

  it('전역에 없던 지역을 고르면 그 지역을 고르고, 바구니가 있으면 비운다', () => {
    expect(
      planExploreRegionChange({
        selectedRegions: ['hadong'],
        activeRegion: 'hadong',
        regionId: 'yecheon',
        hasBasketItems: true,
      }),
    ).toEqual({ kind: 'select', clearsBasket: true });
    expect(
      planExploreRegionChange({
        selectedRegions: [],
        activeRegion: 'hadong',
        regionId: 'yeongju',
        hasBasketItems: false,
      }),
    ).toEqual({ kind: 'select', clearsBasket: false });
  });

  it('첫 진입(전역 비어 있음)에서 기본으로 보이는 지역을 누르면 바구니가 비어 있을 때만 기록한다', () => {
    expect(
      planExploreRegionChange({
        selectedRegions: [],
        activeRegion: 'hadong',
        regionId: 'hadong',
        hasBasketItems: false,
      }),
    ).toEqual({ kind: 'select', clearsBasket: false });
    expect(
      planExploreRegionChange({
        selectedRegions: [],
        activeRegion: 'hadong',
        regionId: 'hadong',
        hasBasketItems: true,
      }),
    ).toEqual({ kind: 'none' });
  });
});

describe('shouldRecordRegionOnAdd', () => {
  it('전역 지역이 비어 있고 바구니도 비어 있을 때만 기록한다', () => {
    expect(shouldRecordRegionOnAdd({ selectedRegions: [], hasBasketItems: false })).toBe(true);
    expect(shouldRecordRegionOnAdd({ selectedRegions: [], hasBasketItems: true })).toBe(false);
    expect(shouldRecordRegionOnAdd({ selectedRegions: ['hadong'], hasBasketItems: false })).toBe(
      false,
    );
  });
});
