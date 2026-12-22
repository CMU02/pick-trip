"use client";

import { useEffect, useRef } from "react";

import { Icon } from "@/components/ui/icon";
import { useContentCoordinates } from "@/hooks/useContentCoordinates";
import { useKakaoMap } from "@/hooks/useKakaoMap";
import { numberedPlaces } from "@/lib/dami/chat";
import { cn } from "@/lib/utils";
import type { BasketItem } from "@/types/basket";
import type { DamiMessage } from "@/types/dami";
import { buildMapPins, type MapPin, ownCoord } from "../_lib/mapPins";
import styles from "./chat-map.module.css";

// 핀이 없을 때 보여 줄 구도: 하동·영주·예천.
const REGION_CENTERS = [
  { lat: 35.067, lng: 127.751 },
  { lat: 36.806, lng: 128.624 },
  { lat: 36.657, lng: 128.452 },
];

interface PinEntry {
  overlay: kakao.maps.CustomOverlay;
  root: HTMLDivElement;
  button: HTMLButtonElement;
  dot: HTMLSpanElement;
  name: HTMLSpanElement;
  pin: MapPin;
}

function createEntry(
  maps: typeof kakao.maps,
  map: kakao.maps.Map,
  pin: MapPin,
): PinEntry {
  const root = document.createElement("div");
  root.className = styles.anchor;
  const button = document.createElement("button");
  button.type = "button";
  button.className = styles.pin;
  const dot = document.createElement("span");
  dot.className = styles.dot;
  const name = document.createElement("span");
  name.className = styles.name;
  button.append(dot, name);
  root.append(button);
  const overlay = new maps.CustomOverlay({
    position: new maps.LatLng(pin.lat, pin.lng),
    content: root,
    xAnchor: 0,
    yAnchor: 0,
    zIndex: 3,
    clickable: true,
  });
  overlay.setMap(map);
  return { overlay, root, button, dot, name, pin };
}

// 이름표가 다른 핀의 원이나 앞 번호의 이름표를 덮으면 숨긴다.
function layoutLabels(
  maps: typeof kakao.maps,
  map: kakao.maps.Map,
  entries: PinEntry[],
  mapWidth: number,
): void {
  let points: kakao.maps.Point[];
  try {
    const projection = map.getProjection();
    points = entries.map(({ pin }) =>
      projection.containerPointFromCoords(new maps.LatLng(pin.lat, pin.lng)),
    );
  } catch {
    return;
  }
  const shown: { left: number; right: number; y: number }[] = [];
  entries.forEach((entry, i) => {
    const { x, y } = points[i];
    // 그리기 전이라 폭은 글자 수로 어림한다.
    const width = Math.min(entry.pin.name.length * 13 + 22, 180);
    const box = { left: x + 20, right: x + 20 + width, y };
    const hidden =
      box.right > mapWidth ||
      points.some(
        (other, j) =>
          j !== i &&
          other.x + 14 > box.left &&
          other.x - 14 < box.right &&
          Math.abs(other.y - y) < 28,
      ) ||
      shown.some(
        (other) =>
          other.right > box.left &&
          other.left < box.right &&
          Math.abs(other.y - y) < 28,
      );
    entry.name.hidden = hidden;
    if (!hidden) shown.push(box);
  });
}

function fitMap(
  maps: typeof kakao.maps,
  map: kakao.maps.Map,
  pins: MapPin[],
  width: number,
): void {
  if (pins.length === 1) {
    map.setLevel(5);
    map.setCenter(new maps.LatLng(pins[0].lat, pins[0].lng));
    return;
  }
  const bounds = new maps.LatLngBounds();
  for (const p of pins.length > 0 ? pins : REGION_CENTERS) {
    bounds.extend(new maps.LatLng(p.lat, p.lng));
  }
  // 넓은 화면은 오른쪽의 버튼·이름표와 아래쪽 범례 자리를 비워 둔다.
  const isWide = width > 500;
  map.setBounds(bounds, 64, isWide ? 180 : 72, isWide ? 96 : 48, 48);
}

const CONTROL_CLASS =
  "flex size-11 items-center justify-center text-foreground hover:bg-muted";
const BADGE_CLASS =
  "rounded-[10px] border border-border bg-background px-3 py-2 text-[13px] shadow-sm max-[760px]:hidden";

export function ChatMap({
  messages,
  basket,
  className,
  onSelect,
}: {
  messages: DamiMessage[];
  basket: BasketItem[];
  className?: string;
  onSelect(contentId: string): void;
}) {
  const { status } = useKakaoMap();
  const numbered = numberedPlaces(messages)?.places ?? [];
  const numberedIds = new Set(numbered.map((place) => place.content.id));
  const { coords } = useContentCoordinates(
    basket
      .map((item) => item.content)
      .filter((c) => !numberedIds.has(c.id) && !ownCoord(c))
      .map((c) => c.id),
  );
  const pins = buildMapPins({ numbered, basket, coords });

  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<kakao.maps.Map | null>(null);
  const entriesRef = useRef(new Map<string, PinEntry>());
  const orderRef = useRef<PinEntry[]>([]);
  const fittedRef = useRef<string | null>(null);

  // 핀은 다시 만들지 않고 고쳐 쓴다. 담기만 바뀌었을 때 포커스를 잃지 않게.
  useEffect(() => {
    const maps = window.kakao?.maps;
    if (status !== "ready" || !maps || !boxRef.current) return;
    mapRef.current ??= new maps.Map(boxRef.current, {
      center: new maps.LatLng(36.0, 128.2),
      level: 11,
    });
    const map = mapRef.current;
    const entries = entriesRef.current;

    const ids = new Set(pins.map((pin) => pin.contentId));
    for (const [id, entry] of entries) {
      const moved = pins.some(
        (p) =>
          p.contentId === id &&
          (p.lat !== entry.pin.lat || p.lng !== entry.pin.lng),
      );
      if (ids.has(id) && !moved) continue;
      entry.overlay.setMap(null);
      entries.delete(id);
    }

    orderRef.current = pins.map((pin) => {
      const entry = entries.get(pin.contentId) ?? createEntry(maps, map, pin);
      entries.set(pin.contentId, entry);
      entry.pin = pin;
      entry.dot.textContent = pin.label;
      entry.name.textContent = pin.name;
      entry.button.dataset.inBasket = String(pin.inBasket);
      entry.button.setAttribute(
        "aria-label",
        `${pin.label} ${pin.name}, ${pin.inBasket ? "바구니에 담음" : "담이 추천"}, 상세 보기`,
      );
      entry.button.onclick = () => onSelect(pin.contentId);
      return entry;
    });

    const signature = JSON.stringify(
      pins
        .map((p) => `${p.contentId}:${p.lat}:${p.lng}`)
        .sort((a, b) => a.localeCompare(b)),
    );
    if (fittedRef.current !== signature) {
      fittedRef.current = signature;
      fitMap(maps, map, pins, boxRef.current.clientWidth);
    }
    layoutLabels(
      maps,
      map,
      orderRef.current,
      boxRef.current?.clientWidth || Number.POSITIVE_INFINITY,
    );
  }, [status, pins, onSelect]);

  // 확대·축소하면 핀 사이 거리가 달라지므로 이름표를 다시 가린다.
  useEffect(() => {
    const maps = window.kakao?.maps;
    const map = mapRef.current;
    if (status !== "ready" || !maps?.event || !map) return;
    const relabel = () =>
      layoutLabels(
        maps,
        map,
        orderRef.current,
        boxRef.current?.clientWidth || Number.POSITIVE_INFINITY,
      );
    maps.event.addListener(map, "idle", relabel);
    return () => maps.event?.removeListener(map, "idle", relabel);
  }, [status]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const map = mapRef.current;
      const maps = window.kakao?.maps;
      if (!map || !maps) return;
      // 대화 창을 접고 펼 때 보던 곳이 그대로 가운데에 남게 한다.
      const center = map.getCenter();
      map.relayout();
      map.setCenter(center);
      layoutLabels(
        maps,
        map,
        orderRef.current,
        boxRef.current?.clientWidth || Number.POSITIVE_INFINITY,
      );
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const entries = entriesRef.current;
    return () => {
      for (const entry of entries.values()) entry.overlay.setMap(null);
      entries.clear();
      orderRef.current = [];
      mapRef.current = null;
      fittedRef.current = null;
    };
  }, []);

  function zoom(step: number) {
    const map = mapRef.current;
    if (map) map.setLevel(map.getLevel() + step);
  }

  function showAll() {
    const maps = window.kakao?.maps;
    const map = mapRef.current;
    if (!maps || !map || !boxRef.current) return;
    map.relayout();
    fitMap(maps, map, pins, boxRef.current.clientWidth);
  }

  const allInBasket = pins.every((pin) => pin.inBasket);

  return (
    <section
      aria-label="지도"
      className={cn(
        "relative isolate h-full w-full overflow-hidden bg-muted",
        className,
      )}
    >
      <div ref={boxRef} className="h-full w-full" />
      {status === "error" && (
        <p
          role="status"
          className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-muted-foreground"
        >
          지도를 불러오지 못했어요. 대화는 계속할 수 있어요.
        </p>
      )}
      {status === "ready" && (
        <>
          <div className="absolute top-4 right-4 z-10 flex flex-col items-end gap-3 max-[760px]:top-3 max-[760px]:right-3">
            {pins.length > 0 && (
              <p className={cn(BADGE_CLASS, "font-semibold")}>
                {allInBasket
                  ? `바구니 ${pins.length}곳`
                  : `담이가 고른 ${numbered.length}곳`}
              </p>
            )}
            <div className="flex flex-col overflow-hidden rounded-[10px] border border-border bg-background shadow-sm">
              <button
                type="button"
                aria-label="지도 확대"
                className={CONTROL_CLASS}
                onClick={() => zoom(-1)}
              >
                <Icon name="plus" />
              </button>
              <button
                type="button"
                aria-label="지도 축소"
                className={CONTROL_CLASS}
                onClick={() => zoom(1)}
              >
                <svg
                  width={20}
                  height={20}
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M19 13H5v-2h14v2z" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="표시한 곳 모두 보기"
                className={CONTROL_CLASS}
                onClick={showAll}
              >
                <Icon name="expand" />
              </button>
            </div>
          </div>
          {pins.length > 0 && (
            <ul
              className={cn(
                BADGE_CLASS,
                "absolute right-4 bottom-7 z-10 flex gap-4",
              )}
            >
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full bg-primary"
                />
                바구니에 담은 곳
              </li>
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-full border-2 border-primary"
                />
                담이 추천
              </li>
            </ul>
          )}
        </>
      )}
    </section>
  );
}
