import type { DamiPartKind } from '../types/damiSurface';

// 서버 카탈로그(server/src/main/resources/a2ui/dami-travel-catalog.json)와 같은 이름이어야 한다.
// 바뀌면 서버 DamiUiAssembler.CATALOG_ID와 함께 고친다.
export const DAMI_CATALOG_ID = 'pick-trip:dami-travel/1';

// 레이아웃 부품 Stack은 서버가 root로만 넣으므로 여기 없다.
export const DAMI_PART_KINDS: readonly DamiPartKind[] = [
  'PlaceCard',
  'DatePicker',
  'CompanionPicker',
  'PlaceCompare',
  'PlanPreview',
  'AskDami',
  'PrimaryButton',
];
