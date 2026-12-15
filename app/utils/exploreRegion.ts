// 탐색 지역 세그먼트(한 지역만 보여 줌)와 전역 selectedRegions(비어 있거나 여러 개일 수 있음)를
// 맞추는 규칙. 세그먼트를 눌렀을 때 전역 지역을 어떻게 바꿀지 정한다.
//  - none: 전역은 그대로 두고 화면 지역만 바꾼다.
//  - select: handleSelectRegion — 전역에 없던 지역으로 바꾸고, 바구니가 있으면 비운다.
//  - narrow: setTripRegion — 이미 고른 여러 지역 중 하나로 좁히고, 바구니가 있으면 비운다.
//    handleSelectRegion은 이미 고른 지역이면 아무것도 안 해서, 여러 지역이 고른 채로 남아
//    다른 지역 장소가 한 바구니에 섞인다.
export type ExploreRegionChange =
  | { kind: 'none' }
  | { kind: 'select' | 'narrow'; clearsBasket: boolean };

export function planExploreRegionChange({
  selectedRegions,
  activeRegion,
  regionId,
  hasBasketItems,
}: {
  selectedRegions: string[];
  activeRegion: string;
  regionId: string;
  hasBasketItems: boolean;
}): ExploreRegionChange {
  if (selectedRegions.length === 1 && selectedRegions[0] === regionId) return { kind: 'none' };
  if (regionId === activeRegion) {
    // 지금 보이는 지역을 다시 누른 경우. 전역이 비어 있으면(첫 진입) 세그먼트가 기본으로 보여 주는
    // 지역을 기록한다 — 다만 바구니가 있으면 비워지므로, 보이는 지역을 눌렀을 뿐인데 바구니가
    // 사라지지 않게 그대로 둔다.
    return selectedRegions.length === 0 && !hasBasketItems
      ? { kind: 'select', clearsBasket: false }
      : { kind: 'none' };
  }
  if (selectedRegions.includes(regionId)) return { kind: 'narrow', clearsBasket: hasBasketItems };
  return { kind: 'select', clearsBasket: hasBasketItems };
}

// 전역 지역을 아직 안 골랐는데(첫 진입) 탐색에서 첫 장소를 담으면, 세그먼트가 보여 주는 지역을
// 여행 지역으로 기록한다. 그래야 바구니 조건·일정 생성에 지역이 빈 값으로 가지 않는다.
// 바구니가 이미 있으면 지역을 고르는 순간 바구니가 비워지므로 기록하지 않는다.
export function shouldRecordRegionOnAdd({
  selectedRegions,
  hasBasketItems,
}: {
  selectedRegions: string[];
  hasBasketItems: boolean;
}): boolean {
  return selectedRegions.length === 0 && !hasBasketItems;
}
