import { CATEGORIES } from '../constants/categories';
import type { ContentCategory } from '../types/content';
import type { IoniconName } from '../types/icon';

// 포트가 붙은 주소는 스킴만 바꾸면 열리지 않으므로 호스트 바로 뒤가 경로일 때만 바꾼다.
const INSECURE_VISITKOREA = /^http:\/\/(?=(?:[a-z0-9-]+\.)*visitkorea\.or\.kr(?:[/?#]|$))/i;

// iOS·Android 앱은 http 사진을 막는다. 관광공사는 같은 사진을 https로도 주므로 바꿔 쓴다.
export function toPhotoUrl(raw: string | null | undefined): string | null {
  return raw?.trim().replace(INSECURE_VISITKOREA, 'https://') || null;
}

export type PlacePhotoView =
  | { kind: 'pending' }
  | { kind: 'photo'; uri: string }
  | { kind: 'placeholder' };

// uri가 undefined면 사진이 있는지 아직 모르는 것이고, null이나 빈 문자열이면 없는 것이다.
// 실패는 주소로 기억해, 주소가 바뀌면 앞 사진의 실패가 따라오지 않는다.
export function placePhotoView(
  uri: string | null | undefined,
  failedUri: string | null,
): PlacePhotoView {
  if (uri === undefined) return { kind: 'pending' };
  const src = uri?.trim();
  return src && src !== failedUri ? { kind: 'photo', uri: src } : { kind: 'placeholder' };
}

export function placePhotoIcon(category: ContentCategory | undefined): IoniconName {
  return CATEGORIES.find(({ id }) => id === category)?.icon ?? 'location-outline';
}

const ICON_RATIO = 0.4;
// 상세 대표 사진처럼 큰 칸에서 아이콘이 화면을 채우지 않게 한다.
const MAX_ICON_SIZE = 64;

export function placePhotoIconSize(width: number | `${number}%`, height: number): number {
  const side = typeof width === 'number' ? Math.min(width, height) : height;
  return Math.min(Math.round(side * ICON_RATIO), MAX_ICON_SIZE);
}
