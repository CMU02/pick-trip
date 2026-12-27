"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { WIDE_QUERY } from "@/components/BrowseSkeleton";
import { Icon } from "@/components/ui/icon";
import { useContentCoordinates } from "@/hooks/useContentCoordinates";
import { useKakaoMap } from "@/hooks/useKakaoMap";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { contentCoord } from "@/lib/geo";
import { KAKAO_JS_KEY } from "@/lib/kakaoMap";
import { cn } from "@/lib/utils";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { LatLng } from "@/types/map";

import styles from "./browse-map.module.css";

// 바구니와 함께 화면 높이에 들어가도록, 자리가 모자라면 지도가 먼저 줄어든다.
const FRAME_CLASS =
  "relative isolate h-[424px] min-h-[180px] shrink-[99] overflow-hidden border-b border-border bg-muted";

interface BrowsePin extends LatLng {
  contentId: string;
  name: string;
  /** 바구니 번호. 담지 않은 곳은 null이고 빈 원으로 그린다. */
  number: number | null;
  isStore: boolean;
}

interface PinEntry {
  overlay: kakao.maps.CustomOverlay;
  link: HTMLAnchorElement;
  dot: HTMLSpanElement;
  pin: BrowsePin;
}

function buildPins(
  places: Content[],
  basket: BasketItem[],
  coords: Map<string, LatLng | null>,
): BrowsePin[] {
  const basketIds = new Set(basket.map((item) => item.content.id));
  const placePins = places.flatMap((content) => {
    const coord = contentCoord(content);
    if (!coord || basketIds.has(content.id)) return [];
    return [
      {
        contentId: content.id,
        name: content.name,
        number: null,
        isStore: content.everydayStore === true,
        ...coord,
      },
    ];
  });
  // 좌표가 없어 빠지는 곳도 번호는 차지해, 아래 목록의 번호와 어긋나지 않는다.
  const basketPins = basket.flatMap(({ content }, index) => {
    const coord = contentCoord(content) ?? coords.get(content.id);
    if (!coord) return [];
    return [
      {
        contentId: content.id,
        name: content.name,
        number: index + 1,
        // 직접 담은 곳은 매장이어도 다른 곳과 똑같이 보인다.
        isStore: false,
        ...coord,
      },
    ];
  });
  return [...placePins, ...basketPins];
}

function createEntry(
  maps: typeof kakao.maps,
  map: kakao.maps.Map,
  pin: BrowsePin,
): PinEntry {
  const root = document.createElement("div");
  root.className = styles.anchor;
  const link = document.createElement("a");
  link.className = styles.pin;
  const dot = document.createElement("span");
  dot.className = styles.dot;
  link.append(dot);
  root.append(link);
  if (pin.number === null) {
    // 옆 목록의 카드와 같은 링크다. 수백 개를 키보드와 낭독기로 지나지 않게 뺀다.
    link.tabIndex = -1;
    link.setAttribute("aria-hidden", "true");
    if (pin.isStore) link.dataset.store = "";
  } else {
    link.dataset.inBasket = "";
  }
  const overlay = new maps.CustomOverlay({
    position: new maps.LatLng(pin.lat, pin.lng),
    content: root,
    xAnchor: 0,
    yAnchor: 0,
    zIndex: pin.number !== null ? 2 : pin.isStore ? 0 : 1,
    clickable: true,
  });
  overlay.setMap(map);
  return { overlay, link, dot, pin };
}

const isSamePlace = (a: BrowsePin, b: BrowsePin) =>
  a.lat === b.lat &&
  a.lng === b.lng &&
  (a.number === null) === (b.number === null);

// 한두 곳만 있을 때 골목까지 당겨지지 않게 하는 확대 한계.
const CLOSEST_FIT_LEVEL = 6;

function fitMap(
  maps: typeof kakao.maps,
  map: kakao.maps.Map,
  points: LatLng[],
): void {
  const bounds = new maps.LatLngBounds();
  for (const point of points) {
    bounds.extend(new maps.LatLng(point.lat, point.lng));
  }
  map.setBounds(bounds, 36, 36, 36, 36);
  if (map.getLevel() < CLOSEST_FIT_LEVEL) map.setLevel(CLOSEST_FIT_LEVEL);
}

interface BrowseMapProps {
  places: Content[];
  basket: BasketItem[];
}

/**
 * 목록 옆 지도. 보이는 장소는 빈 원, 담은 곳은 번호 핀이다. 옆에 나란히 놓이는 lg부터
 * SDK를 받고, 그전에는 자리만 잡아 둔다. 키가 없으면 자리도 두지 않는다.
 */
export function BrowseMap(props: BrowseMapProps) {
  const isWide = useMediaQuery(WIDE_QUERY);
  if (!KAKAO_JS_KEY) return null;
  return isWide ? <MapCanvas {...props} /> : <div className={FRAME_CLASS} />;
}

function MapCanvas({ places, basket }: BrowseMapProps) {
  const { status } = useKakaoMap();
  const router = useRouter();
  const [isLeaving, startTransition] = useTransition();
  const [activePin, setActivePin] = useState<BrowsePin | null>(null);
  const { coords } = useContentCoordinates(
    basket.flatMap(({ content }) =>
      contentCoord(content) ? [] : [content.id],
    ),
  );
  const pins = buildPins(places, basket, coords);

  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<kakao.maps.Map | null>(null);
  const entriesRef = useRef(new Map<string, PinEntry>());
  const fittedRef = useRef("");

  // 수백 개를 매번 다시 만들지 않도록, 늘거나 줄거나 바뀐 핀만 손댄다.
  useEffect(() => {
    const maps = window.kakao?.maps;
    if (status !== "ready" || !maps || !boxRef.current) return;
    if (!mapRef.current) {
      const options = {
        center: new maps.LatLng(36.0, 128.2),
        level: 11,
        // 목록을 내리다 지도 위를 지날 때 확대되지 않게 한다. 확대는 버튼으로 한다.
        scrollwheel: false,
      };
      mapRef.current = new maps.Map(boxRef.current, options);
    }
    const map = mapRef.current;
    const entries = entriesRef.current;

    const nextPins = new Map(pins.map((pin) => [pin.contentId, pin]));
    for (const [id, entry] of entries) {
      const next = nextPins.get(id);
      if (next && isSamePlace(next, entry.pin)) continue;
      entry.overlay.setMap(null);
      entries.delete(id);
      // 사라진 핀에서는 pointerleave가 오지 않아 이름이 남는다.
      setActivePin((active) => (active?.contentId === id ? null : active));
    }

    for (const pin of nextPins.values()) {
      const entry = entries.get(pin.contentId) ?? createEntry(maps, map, pin);
      entries.set(pin.contentId, entry);
      const { link, dot } = entry;
      entry.pin = pin;
      if (pin.number !== null) {
        dot.textContent = String(pin.number);
        link.setAttribute(
          "aria-label",
          `${pin.number} ${pin.name}, 바구니에 담음, 상세 보기`,
        );
      }
      const href = `/contents/${pin.contentId}`;
      link.href = href;
      link.onclick = (event) => {
        // 새 탭으로 여는 동작은 브라우저에 맡긴다.
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        startTransition(() => router.push(href));
      };
      const showName = () => setActivePin(pin);
      const hideName = () => setActivePin(null);
      link.onpointerenter = showName;
      link.onpointerleave = hideName;
      link.onfocus = showName;
      link.onblur = hideName;
    }

    // 목록이 바뀌면 목록에 맞춘다. 다른 지역에서 담은 곳은 보고 있는 지역을 가리지
    // 않도록 구도에 넣지 않고, 담거나 뺄 때는 보던 곳을 그대로 둔다.
    const ownPoints = places.flatMap((place) => contentCoord(place) ?? []);
    const points = ownPoints.length > 0 ? ownPoints : pins;
    const signature = points.map(({ lat, lng }) => `${lat},${lng}`).join("|");
    if (points.length > 0 && fittedRef.current !== signature) {
      fittedRef.current = signature;
      fitMap(maps, map, points);
    }
  }, [status, pins, places, router]);

  // 바구니가 늘어 지도가 줄어도 보던 곳이 가운데에 남게 한다.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(() => {
      const map = mapRef.current;
      if (!map) return;
      const center = map.getCenter();
      map.relayout();
      map.setCenter(center);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const entries = entriesRef.current;
    const box = boxRef.current;
    return () => {
      for (const entry of entries.values()) entry.overlay.setMap(null);
      entries.clear();
      // SDK에는 지도를 없애는 함수가 없다. 같은 상자에 다시 만들 때 겹치지 않게 비운다.
      box?.replaceChildren();
      mapRef.current = null;
      fittedRef.current = "";
    };
  }, []);

  function zoom(step: number) {
    const map = mapRef.current;
    if (map) map.setLevel(map.getLevel() + step);
  }

  const caption = isLeaving ? "상세로 가는 중이에요" : activePin?.name;

  return (
    // 늦게라도 SDK가 준비되면 되살아나도록 없애지 않고 감춘다.
    <section
      aria-label="장소 지도"
      hidden={status === "error"}
      className={cn(FRAME_CLASS, status === "error" && "hidden")}
    >
      <div ref={boxRef} className="h-full w-full" />
      {caption && (
        <p
          aria-hidden="true"
          className="pointer-events-none absolute top-3 left-3 z-10 max-w-[calc(100%-72px)] truncate rounded-md border border-border bg-background px-2.5 py-1 text-[13px] leading-[18px] font-medium shadow-xs"
        >
          {caption}
        </p>
      )}
      {status === "ready" && (
        <div className="absolute top-3 right-3 z-10 flex flex-col divide-y divide-border overflow-hidden rounded-md border border-border bg-background shadow-xs">
          <ZoomButton label="지도 확대" onClick={() => zoom(-1)}>
            <Icon name="plus" size={16} />
          </ZoomButton>
          <ZoomButton label="지도 축소" onClick={() => zoom(1)}>
            <span aria-hidden="true" className="h-0.5 w-2.5 bg-current" />
          </ZoomButton>
        </div>
      )}
    </section>
  );
}

function ZoomButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-8 items-center justify-center outline-none hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground pointer-coarse:size-11"
    >
      {children}
    </button>
  );
}
