// Kakao Maps JS SDK 중 우리가 실제로 쓰는 표면만 선언한다. 전체 타입 패키지
// (kakao.maps.d.ts)를 의존성으로 추가하지 않고 최소한만 손으로 유지한다.
// SDK 는 런타임에 CDN(dapi.kakao.com)에서 로드되며 window.kakao 에 붙는다.

declare namespace kakao.maps {
  function load(callback: () => void): void;

  // idle은 지도 이동·확대가 끝났을 때, click은 핀이 아닌 빈 지도를 눌렀을 때 온다.
  const event:
    | {
        addListener(
          target: Map,
          type: "idle" | "click",
          handler: () => void,
        ): void;
        removeListener(
          target: Map,
          type: "idle" | "click",
          handler: () => void,
        ): void;
      }
    | undefined;

  class LatLng {
    constructor(lat: number, lng: number);
    getLat(): number;
    getLng(): number;
  }

  class LatLngBounds {
    constructor();
    extend(latlng: LatLng): void;
    isEmpty(): boolean;
    getSouthWest(): LatLng;
    getNorthEast(): LatLng;
  }

  class Size {
    constructor(width: number, height: number);
  }

  class Point {
    constructor(x: number, y: number);
    x: number;
    y: number;
  }

  // 지도 좌표 ↔ 컨테이너 픽셀 변환. 마커 라벨 겹침 계산에 쓴다.
  class MapProjection {
    containerPointFromCoords(latlng: LatLng): Point;
    coordsFromContainerPoint(point: Point): LatLng;
  }

  interface MapOptions {
    center: LatLng;
    level?: number;
  }

  // biome-ignore lint/suspicious/noShadowRestrictedNames: Kakao SDK 의 실제 클래스 이름
  class Map {
    constructor(container: HTMLElement, options: MapOptions);
    setCenter(latlng: LatLng): void;
    getCenter(): LatLng;
    panTo(latlng: LatLng): void;
    setLevel(level: number): void;
    getLevel(): number;
    setBounds(
      bounds: LatLngBounds,
      paddingTop?: number,
      paddingRight?: number,
      paddingBottom?: number,
      paddingLeft?: number,
    ): void;
    getBounds(): LatLngBounds;
    relayout(): void;
    getProjection(): MapProjection;
  }

  interface CustomOverlayOptions {
    position: LatLng;
    content: string | HTMLElement;
    xAnchor?: number;
    yAnchor?: number;
    zIndex?: number;
    clickable?: boolean;
  }

  class CustomOverlay {
    constructor(options: CustomOverlayOptions);
    setMap(map: Map | null): void;
    setPosition(position: LatLng): void;
    setZIndex(zIndex: number): void;
  }

  interface MarkerOptions {
    position: LatLng;
    map?: Map;
    title?: string;
  }

  class Marker {
    constructor(options: MarkerOptions);
    setMap(map: Map | null): void;
  }

  interface PolylineOptions {
    path: LatLng[];
    strokeWeight?: number;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeStyle?: "solid" | "shortdash" | "dash" | "dot" | "dashdot";
  }

  class Polyline {
    constructor(options: PolylineOptions);
    setMap(map: Map | null): void;
  }
}

interface Window {
  kakao?: {
    maps?: typeof kakao.maps;
  };
}
