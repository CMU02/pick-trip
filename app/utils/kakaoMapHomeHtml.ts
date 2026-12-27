import { COLORS } from '../constants/colors';
import type { ContentCategory } from '../types/content';

// 지도 홈 전체 화면 지도. buildKakaoMapHtml(상세 화면 마커 하나)과 같은 방식으로 카카오맵 JS SDK를
// 인라인 HTML로 WebView에 띄운다(baseUrl을 주지 않는 이유·Referer 동작은 kakaoMapHtml.ts 상단 주석 참고).
//
// 지도 → 앱: window.ReactNativeWebView.postMessage로 JSON 문자열을 보낸다.
//   { type: 'bounds', south, west, north, east } — 지도를 움직이고 멈출 때마다(idle)
//   { type: 'select', id }                        — 장소 핀(작은 점·고른 핀 포함)을 눌렀을 때
//   { type: 'answer', id }                        — 담이 답의 번호 핀을 눌렀을 때
//   { type: 'tap' }                               — 핀이 없는 곳을 눌렀을 때(끌기·확대는 아님)
//   { type: 'ready' }                             — window.mapHome을 부를 수 있게 됐을 때
//   { type: 'error' }                             — 카카오 스크립트를 못 받았을 때. 뒤늦게 ready가 올 수 있다
// 앱 → 지도: injectJavaScript로 window.mapHome.zoomIn() / zoomOut() / fitAll()을 부른다.
// 핀과 여백은 아래 …Script 함수들로 다룬다.

export interface MapHomePlace {
  id: string;
  name: string;
  category: ContentCategory;
  latitude: number;
  longitude: number;
  // 여행지로 보기 어려운 매장. 언제나 작고 흐린 점으로 그린다.
  everydayStore?: boolean;
}

export type MapHomeMessage =
  | { type: 'bounds'; south: number; west: number; north: number; east: number }
  | { type: 'select'; id: string }
  | { type: 'answer'; id: string }
  | { type: 'tap' }
  | { type: 'ready' }
  | { type: 'error' };

// 담이 답에 나온 장소의 번호 핀.
export interface AnswerPin {
  id: string;
  name: string;
  number: number;
  latitude: number;
  longitude: number;
}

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
  // 자리가 모자랄 때 위 여백을 줄일 수 있는 데까지
  minTop: number;
  bottom: number;
}

const FIT_SIDE_PADDING = 48;
// 위·아래 여백을 뺀 높이가 이보다 작으면 위 여백부터 줄인다. 아래를 줄이면 핀이 대화 뒤로 들어간다.
const ROOMY_FIT_HEIGHT = 160;
// 위 여백을 다 줄여도 이보다 작을 때만 아래 여백을 줄인다.
const MIN_FIT_HEIGHT = 80;
// 한 곳이거나 가까운 곳들뿐이면 주변을 알 수 없게 확대된다. 카카오맵은 레벨이 작을수록 가깝다.
const MIN_ANSWER_LEVEL = 5;
// 번호 핀이 이보다 많으면 이름표가 서로 덮으므로 번호만 보여 준다.
const MAX_NAMED_PINS = 7;
// 이 안에 지도가 준비되지 않으면 못 불러온 것으로 알린다.
const LOAD_TIMEOUT_MS = 10000;
// 두 번 눌러 확대하는 것이나 늦게 오는 핀 클릭과 가려내려고, 빈 곳을 누른 것은 이만큼 기다렸다 알린다.
const TAP_DELAY_MS = 300;
// 핀을 누르거나 지도를 끌고 확대한 직후에 따라오는 지도 클릭은 무시한다.
const TAP_QUIET_MS = 400;

export function buildKakaoMapHomeHtml(params: {
  appKey: string;
  // 처음부터 올릴 장소. 나중에 받거나 지역이 바뀌면 HTML을 다시 만들지 말고 setPlacesScript로 보낸다.
  places: MapHomePlace[];
  // 처음 맞출 때의 여백. 그 뒤로 바뀌면 HTML을 다시 만들지 말고 setPaddingScript로 보낸다.
  fitPadding?: MapFitPadding;
}): string {
  const {
    appKey,
    places,
    fitPadding = { top: FIT_SIDE_PADDING, minTop: FIT_SIDE_PADDING, bottom: FIT_SIDE_PADDING },
  } = params;
  // 숫자만 꽂는다. 이상한 값이면 기본 여백으로 둔다.
  const padOf = (value: number) => (Number.isFinite(value) ? Math.round(value) : FIT_SIDE_PADDING);
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    html, body, #map { width: 100%; height: 100%; margin: 0; padding: 0; background: #f2f2f2; }
    button {
      margin: 0; padding: 0; border: 0; background: transparent; cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    /* 보이는 원의 크기가 바뀌어도 가운데가 좌표에서 밀리지 않게, 버튼(누르는 영역)은 고정하고 안의 원만 --r로 키운다. */
    .pin, .num, .focus { position: relative; display: block; width: 44px; height: 44px; }
    .circle {
      position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
      width: calc(var(--r) * 2); height: calc(var(--r) * 2); box-sizing: border-box; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
    }
    .circle svg { display: block; }
    .pin:active .circle { transform: translate(-50%, -50%) scale(1.1); }
    .pin { --r: 15px; }
    .pin .circle { background: #fff; color: #111; border: 1.33px solid #111; box-shadow: 0 3px 8px rgba(0, 0, 0, 0.2); }
    .pin svg { width: 14px; height: 14px; }
    /* 답이 떠 있는 동안의 다른 장소: 작은 점으로 물리되 누르는 영역은 남긴다. */
    .pin.dot, .pin.store { --r: 5px; width: 32px; height: 32px; }
    .pin.dot .circle, .pin.store .circle { border: 2px solid #8b8b8b; box-shadow: none; }
    .pin.dot svg, .pin.store svg { display: none; }
    .pin.store .circle { opacity: 0.75; }
    .num { --r: 16px; }
    .num .circle {
      background: #da4339; color: #fff; border: 2px solid #fff; font-size: 14px; font-weight: 700;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
    }
    .num.many { --r: 14px; }
    .num.many .circle { font-size: 13px; }
    .num.selected { --r: 22px; }
    .num.selected .circle { font-size: 17px; }
    .num.other .circle { background: #fff; color: #da4339; border-color: #da4339; }
    .focus { --r: 23px; width: 46px; height: 46px; }
    .focus .circle { background: ${COLORS.coral600}; color: #fff; border: 3px solid #fff; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3); }
    .focus svg { width: 20px; height: 20px; }
    .focus.small { --r: 20px; }
    .focus.small svg { width: 18px; height: 18px; }
    .name {
      position: absolute; top: calc(50% + var(--r) + 2px); left: 50%; transform: translateX(-50%);
      width: max-content; max-width: 110px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
      color: #111; font-size: 12px; line-height: 16px; font-weight: 700;
      text-shadow: 0 0 3px #fff, 0 0 3px #fff, 0 0 5px #fff;
    }
    .focus .name { font-size: 13px; }
    .name.above { top: auto; bottom: calc(50% + var(--r) + 2px); }
    .name.right { top: 50%; left: calc(50% + var(--r) + 4px); transform: translateY(-50%); }
    .name.left { top: 50%; left: auto; right: calc(50% + var(--r) + 4px); transform: translateY(-50%); }
    .name.hidden { visibility: hidden; }
    .num.other .name { display: none; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    // 카카오 스크립트를 못 받아도 앱에 알릴 수 있게 그보다 먼저, 따로 정의한다.
    var mapState = 'loading';

    function post(message) {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
    }

    function failMap() {
      if (mapState !== 'loading') return;
      mapState = 'failed';
      clearTimeout(loadTimer);
      post({ type: 'error' });
    }

    // 실패로 알린 뒤라도 준비되면 ready를 보낸다.
    function mapReady() {
      mapState = 'ready';
      clearTimeout(loadTimer);
      post({ type: 'ready' });
    }

    var loadTimer = setTimeout(failMap, ${LOAD_TIMEOUT_MS});
  </script>
  <script src="https://dapi.kakao.com/v2/maps/sdk.js?appkey=${appKey}&autoload=false" onerror="failMap()"></script>
  <script>
    var places = ${scriptValue(places)};
    var icons = ${scriptValue(CATEGORY_ICON_PATHS)};

    if (typeof kakao === 'undefined' || !kakao.maps) failMap();
    else kakao.maps.load(function () {
      var map = new kakao.maps.Map(document.getElementById('map'), {
        center: new kakao.maps.LatLng(${FALLBACK_CENTER.latitude}, ${FALLBACK_CENTER.longitude}),
        level: 9,
      });
      var pad = {
        top: ${padOf(fitPadding.top)}, minTop: ${padOf(fitPadding.minTop)}, bottom: ${padOf(fitPadding.bottom)},
      };
      var placePins = [];
      // 떠 있는 답. 비어 있으면 답이 없는 것이다.
      var answerPins = [];
      var selectedId = null;
      // 추천이 아닌 곳 가운데 고른 핀. 추천 핀과 함께 떠 있을 수 있다.
      var focusPin = null;
      // 답이 없어도 장소를 점으로 물린다(답을 기다리는 동안).
      var dimmed = false;
      // 뒤늦은 크기 보정에서 지도를 다시 맞추지 않는다(앱이 그대로 두라고 했거나 사용자가 옮겼다).
      var viewHeld = false;
      // 답이나 고른 곳을 보는 중이라 미룬 새 장소 맞춤. 볼 것이 없어지면 그때 맞춘다.
      var fitWaits = false;
      // 대화가 지도를 덮었거나 질문을 쓰는 동안. 맞출 일이 생겨도 풀릴 때까지 미룬다.
      var held = false;
      var revealsSelected = false;
      var revealsFocus = false;

      var quietUntil = 0;
      var tapTimer = null;
      function cancelTap() {
        clearTimeout(tapTimer);
        quietUntil = Date.now() + ${TAP_QUIET_MS};
      }

      function pointOf(position) {
        return map.getProjection().containerPointFromCoords(position);
      }

      function shownPins() {
        return placePins.concat(answerPins, focusPin ? [focusPin] : []).filter(function (pin) { return pin.visible; });
      }

      // 보이는 원의 반지름. 위 스타일의 --r과 같아야 한다.
      function radiusOf(pin) {
        if (pin === focusPin) return dotted() ? 20 : 23;
        if (pin.type === 'select') return dotted() || pin.store ? 5 : 15;
        if (pin.id === selectedId) return 22;
        return answerPins.length > ${MAX_NAMED_PINS} ? 14 : 16;
      }

      // 누르는 영역이 겹치면 누른 자리에 보이는 핀 가운데 큰 것을, 보이는 핀이 없으면 가장 가까운 핀을 고른다.
      function nearestPin(event, pressed) {
        // 스크린리더로 누르면 좌표가 없을 수 있고, 이름표는 그 핀의 것이다.
        if (event.target === pressed.name || (!event.clientX && !event.clientY)) return pressed;
        function measure(pin) {
          var point = pointOf(pin.position);
          var distance = Math.hypot(point.x - event.clientX, point.y - event.clientY);
          var r = radiusOf(pin);
          return { pin: pin, distance: distance, r: distance <= r ? r : 0 };
        }
        return shownPins().map(measure).reduce(function (best, next) {
          var wins = next.r === best.r ? next.distance < best.distance : next.r > best.r;
          return wins ? next : best;
        }, measure(pressed)).pin;
      }

      function listenPin(pin) {
        // 핀의 click은 지도의 click보다 늦게 올 수 있어, 누르기 시작할 때부터 빈 곳 누르기를 막는다.
        pin.el.addEventListener('pointerdown', cancelTap);
        pin.el.addEventListener('click', function (event) {
          event.stopPropagation();
          cancelTap();
          var target = nearestPin(event, pin);
          post({ type: target.type, id: target.id });
        });
      }

      function span(className, text) {
        var el = document.createElement('span');
        el.className = className;
        // 장소 이름이 마크업으로 해석되지 않게 textContent로만 넣는다.
        el.textContent = text;
        return el;
      }

      function iconCircle(category) {
        var el = document.createElement('span');
        el.className = 'circle';
        el.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          (icons[category] || '') + '</svg>';
        return el;
      }

      function drawPlaces(next) {
        placePins.forEach(function (pin) { pin.overlay.setMap(null); });
        placePins = next.map(function (place) {
          var position = new kakao.maps.LatLng(place.latitude, place.longitude);
          var el = document.createElement('button');
          el.className = place.everydayStore ? 'pin store' : 'pin';
          el.setAttribute('aria-label', place.name);
          el.appendChild(iconCircle(place.category));
          // 매장 점이 다른 장소를 덮지 않게 아래에 둔다.
          var overlay = new kakao.maps.CustomOverlay({
            position: position, content: el, clickable: true, zIndex: place.everydayStore ? 0 : 1,
          });
          overlay.setMap(map);
          var pin = {
            type: 'select', id: place.id, el: el, position: position, overlay: overlay, visible: true,
            store: Boolean(place.everydayStore),
          };
          listenPin(pin);
          return pin;
        });
      }

      drawPlaces(places);

      function setBounds(positions) {
        var bounds = new kakao.maps.LatLngBounds();
        positions.forEach(function (position) { bounds.extend(position); });
        if (bounds.isEmpty()) return null;
        var fitted = fittedPad();
        // setBounds(범위, 위, 오른쪽, 아래, 왼쪽 여백)
        map.setBounds(bounds, fitted.top, ${FIT_SIDE_PADDING}, fitted.bottom, ${FIT_SIDE_PADDING});
        return bounds;
      }

      function fitAll() {
        setBounds(placePins.concat(answerPins, focusPin ? [focusPin] : []).map(function (pin) { return pin.position; }));
      }

      function setPadding(next) {
        ['top', 'minTop', 'bottom'].forEach(function (side) {
          if (next && Number.isFinite(next[side])) pad[side] = Math.max(0, Math.round(next[side]));
        });
      }

      function fittedPad() {
        var height = document.getElementById('map').clientHeight;
        var most = Math.max(0, height - ${MIN_FIT_HEIGHT});
        var top = Math.min(pad.top, most, Math.max(pad.minTop, height - pad.bottom - ${ROOMY_FIT_HEIGHT}));
        return { top: top, bottom: Math.min(pad.bottom, most - top) };
      }

      // 앱 바·패널에 가리지 않는 영역. getBounds는 가린 곳도 화면 안으로 보므로 화면 좌표로 따진다.
      function openArea() {
        var el = document.getElementById('map');
        var fitted = fittedPad();
        return {
          left: ${FIT_SIDE_PADDING},
          right: el.clientWidth - ${FIT_SIDE_PADDING},
          top: fitted.top,
          bottom: el.clientHeight - fitted.bottom,
          width: el.clientWidth,
          height: el.clientHeight,
        };
      }

      // 화면 좌표 point가 가려지지 않는 영역 가운데에 오게 하는 지도 중심.
      function centerFor(point, area) {
        return map.getProjection().coordsFromContainerPoint(new kakao.maps.Point(
          area.width / 2 + point.x - (area.left + area.right) / 2,
          area.height / 2 + point.y - (area.top + area.bottom) / 2
        ));
      }

      function fitAnswer() {
        var target = setBounds(answerPins.map(function (pin) { return pin.position; }));
        if (!target || map.getLevel() >= ${MIN_ANSWER_LEVEL}) return;
        map.setLevel(${MIN_ANSWER_LEVEL});
        // setLevel은 화면 가운데를 기준으로 축소하므로 핀 묶음을 다시 빈 영역 가운데로 옮긴다.
        var sw = pointOf(target.getSouthWest());
        var ne = pointOf(target.getNorthEast());
        map.setCenter(centerFor({ x: (sw.x + ne.x) / 2, y: (sw.y + ne.y) / 2 }, openArea()));
      }

      function selectedPin() {
        return answerPins.filter(function (pin) { return pin.id === selectedId; })[0] || null;
      }

      // 화면 밖이거나 패널에 가린 핀만 빈 영역 가운데로 옮긴다.
      function reveal(pin) {
        if (!pin) return;
        var area = openArea();
        var point = pointOf(pin.position);
        if (point.x < area.left || point.x > area.right || point.y < area.top || point.y > area.bottom) {
          map.panTo(centerFor(point, area));
        }
      }

      function hits(a, b) {
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      }

      // 가까운 핀끼리 이름이 겹치면 오른쪽, 왼쪽 순으로 옮기고 자리가 없으면 숨긴다. 이름은 번호 카드에도 있다.
      // 고른 핀의 이름은 자리를 먼저 잡고 숨기지 않는다.
      function placeNames() {
        var many = answerPins.length > ${MAX_NAMED_PINS};
        var chosen = focusPin || selectedPin();
        var pins = answerPins.filter(function (pin) { return pin.visible && pin !== chosen; });
        if (chosen) pins.unshift(chosen);
        var spots = pins.map(function (pin) {
          var point = pointOf(pin.position);
          return { pin: pin, x: point.x, y: point.y, r: radiusOf(pin) };
        });
        var taken = [];
        spots.forEach(function (spot) {
          var isChosen = spot.pin === chosen;
          if (!isChosen && (many || selectedId !== null)) {
            spot.pin.name.className = 'name hidden';
            return;
          }
          var width = spot.pin.name.offsetWidth;
          var half = 8;
          var gap = spot.r + 2;
          var boxes = {
            '': { left: spot.x - width / 2, right: spot.x + width / 2, top: spot.y + gap, bottom: spot.y + gap + half * 2 },
            above: { left: spot.x - width / 2, right: spot.x + width / 2, top: spot.y - gap - half * 2, bottom: spot.y - gap },
            right: { left: spot.x + spot.r + 4, right: spot.x + spot.r + 4 + width, top: spot.y - half, bottom: spot.y + half },
            left: { left: spot.x - spot.r - 4 - width, right: spot.x - spot.r - 4, top: spot.y - half, bottom: spot.y + half },
          };
          var sides = isChosen ? ['', 'above', 'right', 'left'] : ['', 'right', 'left'];
          var side = sides.filter(function (key) {
            var box = boxes[key];
            var hitsPin = spots.some(function (other) {
              return other !== spot && hits(box, {
                left: other.x - other.r, right: other.x + other.r, top: other.y - other.r, bottom: other.y + other.r,
              });
            });
            return !hitsPin && !taken.some(function (other) { return hits(box, other); });
          })[0];
          if (side === undefined && isChosen) side = '';
          if (side !== undefined) taken.push(boxes[side]);
          spot.pin.name.className = 'name' + (side === undefined ? ' hidden' : side ? ' ' + side : '');
        });
      }

      function dotted() {
        return dimmed || answerPins.length > 0;
      }

      function setVisible(pin, visible) {
        if (pin.visible === visible) return;
        pin.visible = visible;
        pin.overlay.setMap(visible ? map : null);
      }

      // 답·고른 곳·기다림이 바뀔 때마다 모든 핀의 모양을 지금 상태에 맞춘다.
      function refreshPins() {
        var focusId = focusPin ? focusPin.id : null;
        var many = answerPins.length > ${MAX_NAMED_PINS};
        answerPins.forEach(function (pin) {
          var selected = pin.id === selectedId;
          pin.el.className =
            'num' + (many ? ' many' : '') + (selected ? ' selected' : selectedId !== null ? ' other' : '');
          pin.el.setAttribute('aria-pressed', String(selected));
          pin.overlay.setZIndex(selected ? 1000 : pin.zIndex);
          setVisible(pin, pin.id !== focusId);
        });
        placePins.forEach(function (pin) {
          var className = 'pin' + (dotted() ? ' dot' : '') + (pin.store ? ' store' : '');
          var visible = pin.id !== focusId && !answerPins.some(function (item) { return item.id === pin.id; });
          // 크기가 바뀐 핀이 제자리에 놓이도록 오버레이를 다시 올린다.
          if (pin.el.className !== className) setVisible(pin, false);
          pin.el.className = className;
          setVisible(pin, visible);
        });
        if (focusPin) focusPin.el.className = 'focus' + (dotted() ? ' small' : '');
        placeNames();
      }

      function selectAnswer(id, options) {
        var found = answerPins.some(function (pin) { return pin.id === id; });
        selectedId = found ? id : null;
        revealsSelected = found && !(options && options.pan === false);
        if (found && !revealsSelected) viewHeld = true;
        refreshPins();
        if (revealsSelected) reveal(selectedPin());
      }

      function removeAnswerPins() {
        answerPins.forEach(function (pin) { pin.overlay.setMap(null); });
        answerPins = [];
        selectedId = null;
        revealsSelected = false;
      }

      function clearAnswer(options) {
        if (!answerPins.length) return;
        removeAnswerPins();
        refreshPins();
        if (options && options.keepView) return;
        fitWaits = true;
        fitWaiting();
      }

      function fitWaiting() {
        if (held || !fitWaits || answerPins.length || focusPin) return;
        fitWaits = false;
        viewHeld = false;
        fitAll();
      }

      // 고른 곳(focusPin)은 답이 와도 그대로 둔다. 해제는 앱이 focusPlace(null)로 한다.
      function showAnswer(pins, nextPad, options) {
        setPadding(nextPad);
        if (!pins.length) return clearAnswer(options);
        removeAnswerPins();
        answerPins = pins.map(function (data, index) {
          var el = document.createElement('button');
          el.className = 'num';
          el.setAttribute('aria-label', data.number + '번 ' + data.name);
          el.appendChild(span('circle', String(data.number)));
          var name = span('name', data.name);
          el.appendChild(name);
          var position = new kakao.maps.LatLng(data.latitude, data.longitude);
          // 겹치면 앞 번호가 위에 오게 한다. 점 핀보다는 항상 위다.
          var zIndex = 10 + pins.length - index;
          var overlay = new kakao.maps.CustomOverlay({
            position: position, content: el, clickable: true, zIndex: zIndex,
          });
          var pin = {
            type: 'answer', id: data.id, el: el, name: name, position: position, overlay: overlay,
            zIndex: zIndex, visible: false,
          };
          listenPin(pin);
          return pin;
        });
        refreshPins();
        viewHeld = Boolean(options && options.keepView);
        if (viewHeld) return;
        fitWaits = false;
        fitAnswer();
        placeNames();
      }

      function focusPlace(place, options) {
        if (focusPin) focusPin.overlay.setMap(null);
        focusPin = null;
        revealsFocus = false;
        if (place) {
          var el = document.createElement('button');
          // 카카오맵은 지도에 올릴 때만 크기를 재서 가운데를 맞춘다. setMap 전에 클래스를 붙여야 좌표에서 밀리지 않는다.
          el.className = 'focus';
          el.setAttribute('aria-label', place.name);
          el.setAttribute('aria-pressed', 'true');
          el.appendChild(iconCircle(place.category));
          var name = span('name', place.name);
          el.appendChild(name);
          var position = new kakao.maps.LatLng(place.latitude, place.longitude);
          var overlay = new kakao.maps.CustomOverlay({
            position: position, content: el, clickable: true, zIndex: 2000,
          });
          overlay.setMap(map);
          focusPin = {
            type: 'select', id: place.id, el: el, name: name, position: position, overlay: overlay, visible: true,
          };
          listenPin(focusPin);
          revealsFocus = !(options && options.pan === false);
          if (!revealsFocus) viewHeld = true;
        }
        refreshPins();
        if (revealsFocus) reveal(focusPin);
        if (!focusPin) fitWaiting();
      }

      // 장소를 통째로 바꾼다. fit이면 새 장소에 맞추되, 답이나 고른 곳을 보는 중이면 그것이 없어진 뒤에 맞춘다.
      function setPlaces(next, options) {
        drawPlaces(next);
        refreshPins();
        if (options && options.fit) {
          fitWaits = true;
          fitWaiting();
        }
        // 지도가 움직이지 않으면 idle이 오지 않는다. 앱이 새 장소를 지금 범위로 셀 수 있게 알려 준다.
        postBounds();
      }

      function holdView(next) {
        held = Boolean(next);
        fitWaiting();
      }

      function dimPlaces(next) {
        dimmed = Boolean(next);
        refreshPins();
      }

      kakao.maps.event.addListener(map, 'click', function () {
        if (Date.now() < quietUntil) return;
        clearTimeout(tapTimer);
        tapTimer = setTimeout(function () { post({ type: 'tap' }); }, ${TAP_DELAY_MS});
      });
      ['dblclick', 'dragstart', 'dragend', 'zoom_start', 'zoom_changed'].forEach(function (type) {
        kakao.maps.event.addListener(map, type, cancelTap);
      });
      kakao.maps.event.addListener(map, 'dragstart', function () { viewHeld = true; });

      function postBounds() {
        var b = map.getBounds();
        var sw = b.getSouthWest();
        var ne = b.getNorthEast();
        post({ type: 'bounds', south: sw.getLat(), west: sw.getLng(), north: ne.getLat(), east: ne.getLng() });
      }

      kakao.maps.event.addListener(map, 'idle', function () {
        // 확대·축소하면 핀 사이 거리가 달라진다.
        placeNames();
        postBounds();
      });

      window.mapHome = {
        zoomIn: function () { map.setLevel(map.getLevel() - 1, { animate: true }); },
        zoomOut: function () { map.setLevel(map.getLevel() + 1, { animate: true }); },
        fitAll: fitAll,
        setPlaces: setPlaces,
        showAnswer: showAnswer,
        selectAnswer: selectAnswer,
        clearAnswer: clearAnswer,
        focusPlace: focusPlace,
        dimPlaces: dimPlaces,
        holdView: holdView,
        setPadding: setPadding,
      };

      fitAll();
      mapReady();
      // 컨테이너 크기가 뒤늦게 자리 잡는 문제 보정 — kakaoMapHtml.ts의 relayout 주석과 같은 이유.
      setTimeout(function () {
        // 보던 곳을 지켜야 하면 크기만 다시 재고 가운데를 되돌린다.
        var center = map.getCenter();
        map.relayout();
        if (viewHeld) map.setCenter(center);
        else if (held) fitWaits = true;
        else if (answerPins.length) fitAnswer();
        // 그 사이 답이 떴으면 전체 맞춤이 답 맞춤을 덮지 않게 한다.
        else fitAll();
        placeNames();
        if (revealsSelected) reveal(selectedPin());
        if (revealsFocus) reveal(focusPin);
      }, 200);
    });
  </script>
</body>
</html>`;
}

// JSON은 JS 값으로 읽히지만 <, U+2028, U+2029는 스크립트를 끊거나 깨뜨릴 수 있어 이스케이프한다.
function scriptValue(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// 지도가 아직 준비 전이면 아무것도 하지 않는다(준비되면 ready를 받고 다시 보낸다).
const mapHomeScript = (call: string) => `window.mapHome && window.mapHome.${call};true;`;

// 지도에 올린 장소를 바꾼다. fit이면 새 장소가 모두 보이게 맞춘다(답이나 고른 곳을 보는 중이면 그것이 없어진 뒤에).
export function setPlacesScript(places: MapHomePlace[], { fit }: { fit: boolean }): string {
  return mapHomeScript(`setPlaces(${scriptValue(places)}, ${scriptValue({ fit })})`);
}

// keepView면 핀만 바꾸고 지도는 옮기지 않는다(장소 정보를 보는 중에 답이 왔을 때). 나중에 답을 펼칠 때 빼고 다시 부르면 맞춘다.
export function showAnswerScript(
  pins: AnswerPin[],
  pad: MapFitPadding,
  { keepView = false }: { keepView?: boolean } = {},
): string {
  return mapHomeScript(
    `showAnswer(${scriptValue(pins)}, ${scriptValue(pad)}, ${scriptValue({ keepView })})`,
  );
}

// pan이면 고른 핀이 화면 밖이거나 패널에 가렸을 때만 지도를 옮긴다. 아니면 절대 옮기지 않는다.
export function selectAnswerScript(
  id: string | null,
  { pan = true }: { pan?: boolean } = {},
): string {
  return mapHomeScript(`selectAnswer(${scriptValue(id)}, ${scriptValue({ pan })})`);
}

export const CLEAR_ANSWER_SCRIPT = mapHomeScript('clearAnswer()');

// 추천이 아닌 고른 곳을 코랄 아이콘 핀으로 키운다. 목록에 없는 장소여도 되고, null이면 해제한다. pan은 selectAnswerScript와 같다.
export function focusPlaceScript(
  place: MapHomePlace | null,
  { pan = true }: { pan?: boolean } = {},
): string {
  return mapHomeScript(`focusPlace(${scriptValue(place)}, ${scriptValue({ pan })})`);
}

// 답을 기다리는 동안 장소를 작은 점으로 물린다. 번호 핀이 있으면 이 값과 상관없이 점이다.
export function dimPlacesScript(dimmed: boolean): string {
  return mapHomeScript(`dimPlaces(${scriptValue(dimmed)})`);
}

// 지도가 덮였거나 질문을 쓰는 동안 새 장소에 맞추는 일을 미룬다. false로 풀면 미뤄 둔 것을 맞춘다.
export function holdViewScript(held: boolean): string {
  return mapHomeScript(`holdView(${scriptValue(held)})`);
}

// 다음에 맞출 때 쓸 여백만 바꾼다. 지금 보는 지도는 옮기지 않는다.
export function setPaddingScript(pad: MapFitPadding): string {
  return mapHomeScript(`setPadding(${scriptValue(pad)})`);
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
  if (message.type === 'ready' || message.type === 'tap' || message.type === 'error') {
    return { type: message.type };
  }
  if ((message.type === 'select' || message.type === 'answer') && typeof message.id === 'string') {
    return { type: message.type, id: message.id };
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
