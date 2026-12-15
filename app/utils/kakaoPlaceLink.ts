export interface KakaoPlace {
  name: string;
  latitude: number;
  longitude: number;
}

// 카카오맵 URL 바로가기(https://apis.map.kakao.com/web/guide/ "URL로 바로가기").
// 앱이 깔려 있으면 앱으로, 없으면 웹으로 열리는 범용 링크라 별도 딥링크 스킴 없이
// Linking.openURL 하나로 된다. 여러 곳을 잇는 길찾기는 kakaoDirectionsLink.ts를 쓴다.
function toSegment({ name, latitude, longitude }: KakaoPlace): string {
  return `${encodeURIComponent(name)},${latitude},${longitude}`;
}

// 지도에서 장소 위치 보기: /link/map/이름,위도,경도
export function buildKakaoMapLink(place: KakaoPlace): string {
  return `https://map.kakao.com/link/map/${toSegment(place)}`;
}

// 현재 위치에서 이 장소까지 길찾기: /link/to/이름,위도,경도
export function buildKakaoDirectionsToLink(place: KakaoPlace): string {
  return `https://map.kakao.com/link/to/${toSegment(place)}`;
}
