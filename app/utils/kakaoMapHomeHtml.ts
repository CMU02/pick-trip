import type { ContentCategory } from '../types/content';

// 지도 홈 전체 화면 지도. buildKakaoMapHtml(상세 화면 마커 하나)과 같은 방식으로 카카오맵 JS SDK를
// 인라인 HTML로 WebView에 띄운다(baseUrl을 주지 않는 이유·Referer 동작은 kakaoMapHtml.ts 상단 주석 참고).
//
// 지도 → 앱: window.ReactNativeWebView.postMessage로 JSON 문자열을 보낸다.
//   { type: 'bounds', south, west, north, east } — 지도를 움직이고 멈출 때마다(idle)
//   { type: 'select', id }                        — 장소 핀을 눌렀을 때
// 앱 → 지도: injectJavaScript로 window.mapHome.zoomIn() / zoomOut() / fitAll()을 부른다.

export interface MapHomePlace {
  id: string;
  name: string;
  category: ContentCategory;
  latitude: number;
  longitude: number;
}

export type MapHomeMessage =
  | { type: 'bounds'; south: number; west: number; north: number; east: number }
  | { type: 'select'; id: string };

// 핀 안에 그리는 분류 아이콘(24×24 stroke). 앱의 Ionicons는 WebView 안에서 못 쓰므로 SVG 경로로 둔다.
const CATEGORY_ICON_PATHS: Record<ContentCategory, string> = {
  food: '<path d="M7 3v7a3 3 0 0 0 6 0V3"/><path d="M10 3v18"/><path d="M17 3v18"/><path d="M17 3a3 3 0 0 1 3 3v4a2 2 0 0 1-3 1.7"/>',
  festival: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/>',
  attraction: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  culture:
    '<path d="M3 21h18"/><path d="M5 21V10M19 21V10M9.7 21V10M14.3 21V10"/><path d="M2 10l10-6 10 6z"/>',
  nature: '<path d="M5 19C5 10 11 5 20 5c0 9-5 14-14 14z"/><path d="M5 19l7-7"/>',
  experience:
    '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.5 0-1-.8-1.4-.8-2.2 0-.9.7-1.3 1.6-1.3H17a4 4 0 0 0 4-4C21 6.7 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
};

// 장소가 없을 때 처음 보여 줄 위치(경상도 가운데쯤). 장소가 있으면 모두 담기게 맞춘다.
const FALLBACK_CENTER = { latitude: 35.9, longitude: 128.3 };

// 장소를 모두 담게 맞출 때 위·아래 여백(px). 지도 위에 떠 있는 앱 바·카드·입력창에 핀이 가리지 않게 한다.
export interface MapFitPadding {
  top: number;
  bottom: number;
}

const FIT_SIDE_PADDING = 48;

export function buildKakaoMapHomeHtml(params: {
  appKey: string;
  places: MapHomePlace[];
  fitPadding?: MapFitPadding;
}): string {
  const {
    appKey,
    places,
    fitPadding = { top: FIT_SIDE_PADDING, bottom: FIT_SIDE_PADDING },
  } = params;
  // 숫자만 꽂는다. 이상한 값이면 기본 여백으로 둔다.
  const padTop = Number.isFinite(fitPadding.top) ? Math.round(fitPadding.top) : FIT_SIDE_PADDING;
  const padBottom = Number.isFinite(fitPadding.bottom)
    ? Math.round(fitPadding.bottom)
    : FIT_SIDE_PADDING;
  // 장소 이름(사용자 데이터)을 <script> 안에 꽂으므로 JSON.stringify로 이스케이프하고,
  // "</script>"로 스크립트가 끊기지 않게 꺾쇠를 유니코드 이스케이프로 한 번 더 바꾼다(kakaoMapHtml.ts와 같다).
  const safePlaces = JSON.stringify(places).replace(/</g, '\\u003c');
  const safeIcons = JSON.stringify(CATEGORY_ICON_PATHS).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    html, body, #map { width: 100%; height: 100%; margin: 0; padding: 0; background: #f2f2f2; }
    /* 시안의 흑백 지도: 바탕 타일만 무채색으로 바꾸고 핀은 그대로 둔다. */
    #map img { filter: grayscale(1) contrast(1.05) brightness(1.04); }
    .pin {
      width: 40px; height: 40px; box-sizing: border-box; border-radius: 50%; padding: 0; cursor: pointer;
      background: #fff; color: #000; border: 1.5px solid #000;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
      display: flex; align-items: center; justify-content: center;
      -webkit-tap-highlight-color: transparent;
    }
    .pin:active { transform: scale(1.1); }
    .pin svg { width: 18px; height: 18px; display: block; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://dapi.kakao.com/v2/maps/sdk.js?appkey=${appKey}&autoload=false"></script>
  <script>
    var places = ${safePlaces};
    var icons = ${safeIcons};

    function post(message) {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
    }

    kakao.maps.load(function () {
      var map = new kakao.maps.Map(document.getElementById('map'), {
        center: new kakao.maps.LatLng(${FALLBACK_CENTER.latitude}, ${FALLBACK_CENTER.longitude}),
        level: 9,
      });
      var bounds = new kakao.maps.LatLngBounds();

      places.forEach(function (place) {
        var position = new kakao.maps.LatLng(place.latitude, place.longitude);
        bounds.extend(position);
        var pin = document.createElement('button');
        pin.className = 'pin';
        pin.setAttribute('aria-label', place.name);
        pin.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          (icons[place.category] || '') + '</svg>';
        pin.addEventListener('click', function () { post({ type: 'select', id: place.id }); });
        new kakao.maps.CustomOverlay({ position: position, content: pin, clickable: true }).setMap(map);
      });

      function fitAll() {
        // setBounds(범위, 위, 오른쪽, 아래, 왼쪽 여백)
        if (!bounds.isEmpty()) map.setBounds(bounds, ${padTop}, ${FIT_SIDE_PADDING}, ${padBottom}, ${FIT_SIDE_PADDING});
      }

      kakao.maps.event.addListener(map, 'idle', function () {
        var b = map.getBounds();
        var sw = b.getSouthWest();
        var ne = b.getNorthEast();
        post({ type: 'bounds', south: sw.getLat(), west: sw.getLng(), north: ne.getLat(), east: ne.getLng() });
      });

      window.mapHome = {
        zoomIn: function () { map.setLevel(map.getLevel() - 1, { animate: true }); },
        zoomOut: function () { map.setLevel(map.getLevel() + 1, { animate: true }); },
        fitAll: fitAll,
      };

      fitAll();
      // 컨테이너 크기가 뒤늦게 자리 잡는 문제 보정 — kakaoMapHtml.ts의 relayout 주석과 같은 이유.
      setTimeout(function () {
        map.relayout();
        fitAll();
      }, 200);
    });
  </script>
</body>
</html>`;
}

// WebView에서 받은 문자열을 알려진 메시지로만 받아들인다. 모르는 모양이면 null.
export function parseMapHomeMessage(data: string): MapHomeMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const message = value as Record<string, unknown>;
  if (message.type === 'select' && typeof message.id === 'string') {
    return { type: 'select', id: message.id };
  }
  if (message.type === 'bounds') {
    const { south, west, north, east } = message;
    if ([south, west, north, east].every((n) => typeof n === 'number' && Number.isFinite(n))) {
      return {
        type: 'bounds',
        south: south as number,
        west: west as number,
        north: north as number,
        east: east as number,
      };
    }
  }
  return null;
}
