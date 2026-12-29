"use client";

import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useKakaoMap } from "@/hooks/useKakaoMap";
import { useIsMobile } from "@/hooks/useMediaQuery";
import {
  isMovedByUser,
  isPathInside,
  isSamePath,
  isSameSize,
  isSameView,
  type MapInsets,
  type MapSize,
  type MapView,
  sizeOf,
  viewOf,
} from "@/lib/mapFit";
import { lineColor } from "@/lib/mapLine";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { DamiMapView } from "@/types/dami";
import type { LatLng } from "@/types/map";
import {
  type MapScene,
  pinKey,
  type SceneLine,
  type ScenePin,
} from "@/types/mapScene";

import styles from "./map-stage.module.css";
import { PlacePeek } from "./PlacePeek";
import { createPinLayer, type PinLayer } from "./pinLayer";

interface Stage {
  maps: typeof kakao.maps;
  map: kakao.maps.Map;
  pins: PinLayer;
}

// 지금 구도를 정한 장면.
interface Applied {
  key: string | null;
  // 마지막으로 살핀 길. 같은 길로는 다시 맞추지 않는다.
  path: LatLng[];
  // 우리가 맞춘 뒤 사용자가 끌거나 확대했다.
  isMoved: boolean;
}

interface Memory {
  // 마지막으로 그린 크기. 감췄거나 자리가 없으면 null이다.
  size: MapSize | null;
  view: MapView | null;
  applied: (Applied & { owner: MapScene["owner"] }) | null;
  byOwner: Partial<Record<MapScene["owner"], Applied & MapView>>;
  // 지금 그려 둔 길.
  lines: (SceneLine & { polyline: kakao.maps.Polyline })[];
  // 장면에 맞췄거나 사용자가 옮겼다. 그 전의 처음 구도는 누가 고른 곳이 아니다.
  isAimed: boolean;
  isSyncing: boolean;
}

const SINGLE_LEVEL = 5;
// 같은 자리에 모인 곳만 있을 때 건물까지 당겨지지 않게 하는 한계.
const CLOSEST_LEVEL = 3;

function remember({ map }: Stage, memory: Memory): void {
  memory.view = viewOf(map);
  if (memory.applied) {
    const { owner, ...applied } = memory.applied;
    memory.byOwner[owner] = { ...applied, ...memory.view };
  }
}

// 사용자가 끌거나 확대한 것을 기억한다. idle은 우리가 옮긴 뒤에 늦게 올 수도 있어,
// 마지막으로 기억한 구도와 달라졌을 때만 사용자가 옮긴 것으로 친다.
function rememberUserView(stage: Stage, memory: Memory, size: MapSize): void {
  const before = memory.view;
  const now = viewOf(stage.map);
  if (before && !isSameView(before, now)) {
    memory.isAimed = true;
    const isResized = !isSameSize(memory.size, size);
    if (memory.applied && isMovedByUser(before, now, isResized)) {
      memory.applied.isMoved = true;
    }
  }
  remember(stage, memory);
}

// SDK는 지도를 옮기는 호출 안에서 idle을 바로 알린다. 다 옮기기 전의 구도를 기억하면
// 앞 장면의 자리와 지키려던 중심을 덮으므로, 옮기는 동안 온 것은 듣지 않는다.
function withoutIdle(memory: Memory, move: () => void): void {
  memory.isSyncing = true;
  try {
    move();
  } finally {
    memory.isSyncing = false;
  }
}

function showView({ map }: Stage, { center, level }: MapView): void {
  if (map.getLevel() !== level) map.setLevel(level);
  map.setCenter(center);
}

// 넓으면 오른쪽의 버튼과 이름표 자리를, 지도 위에 입력창이 떠 있으면 그 자리를
// 비운다. 작은 지도에서 여백이 핀을 밀어내지 않게 한다.
function insetsOf({ width, height }: MapSize, isFloating: boolean): MapInsets {
  const isWide = width > 500;
  const across = (px: number) => Math.min(px, width * 0.3);
  const down = (px: number) => Math.min(px, height * 0.3);
  return {
    top: down(64),
    right: across(isWide ? 180 : 72),
    bottom: down(isFloating ? 212 : 48),
    left: across(48),
  };
}

function fitPoints(
  { maps, map }: Stage,
  points: LatLng[],
  size: MapSize,
  isFloating: boolean,
): void {
  if (points.length === 0) return;
  if (points.length === 1) {
    map.setLevel(SINGLE_LEVEL);
    map.setCenter(new maps.LatLng(points[0].lat, points[0].lng));
    return;
  }
  const bounds = new maps.LatLngBounds();
  for (const { lat, lng } of points) bounds.extend(new maps.LatLng(lat, lng));
  const { top, right, bottom, left } = insetsOf(size, isFloating);
  map.setBounds(bounds, top, right, bottom, left);
  if (map.getLevel() < CLOSEST_LEVEL) map.setLevel(CLOSEST_LEVEL);
}

// 핀보다 늦게 온 길이 잘리면 길까지 다시 맞춘다. 사용자가 옮긴 지도는 건드리지 않고,
// 다 보이는 길에는 움직이지 않아 순서만 바꿀 때 지도가 들썩이지 않는다.
function fitNewPath(
  stage: Stage,
  applied: Applied,
  { points, path = [] }: NonNullable<MapScene["fit"]>,
  size: MapSize,
  isFloating: boolean,
): void {
  // 순서를 바꾸면 새 길이 올 때까지 비어 있다. 그동안에도 앞서 살핀 길을 기억한다.
  if (path.length === 0 || isSamePath(path, applied.path)) return;
  // 지도 레벨은 정수라 맞춘 뒤에도 여백에 걸릴 수 있다. 같은 길은 한 번만 살핀다.
  applied.path = path;
  if (applied.isMoved) return;
  if (isPathInside(stage, path, size, insetsOf(size, isFloating))) return;
  fitPoints(stage, [...points, ...path], size, isFloating);
}

// 맞출 곳이 달라졌을 때만 움직인다. 앞서 보던 장면이면 그때 보던 곳으로 돌아간다.
function applyFit(
  stage: Stage,
  memory: Memory,
  { owner, fit }: MapScene,
  size: MapSize,
  isFloating: boolean,
): void {
  const { applied } = memory;
  const key = fit?.key ?? null;
  if (applied?.owner === owner && (key === null || applied.key === key)) {
    if (fit) fitNewPath(stage, applied, fit, size, isFloating);
    return;
  }

  const saved = memory.byOwner[owner];
  const isKnown = key !== null && saved?.key === key;
  // 맞출 곳을 아직 받는 중이면 다 맞춘 것으로 치지 않는다.
  if (fit && !isKnown && fit.points.length === 0) return;

  if (fit) memory.isAimed = true;
  if (fit && isKnown) {
    showView(stage, saved);
    const { path, isMoved } = saved;
    memory.applied = { owner, key, path, isMoved };
    fitNewPath(stage, memory.applied, fit, size, isFloating);
    return;
  }
  const path = fit?.path ?? [];
  if (fit) fitPoints(stage, [...fit.points, ...path], size, isFloating);
  memory.applied = { owner, key, path, isMoved: false };
}

function isSameLine(a: SceneLine, b: SceneLine): boolean {
  return a.isRoad === b.isRoad && isSamePath(a.path, b.path);
}

// 화면은 장면을 놓을 때마다 새 배열을 준다. 내용이 같은 길을 다시 그리면 깜박인다.
function drawLines(
  { maps, map }: Stage,
  memory: Memory,
  next: SceneLine[],
): void {
  const unused = [...memory.lines];
  memory.lines = next.flatMap((line) => {
    const { path, isRoad } = line;
    if (path.length < 2) return [];
    const same = unused.findIndex((drawn) => isSameLine(line, drawn));
    if (same >= 0) return unused.splice(same, 1);

    const polyline = new maps.Polyline({
      path: path.map(({ lat, lng }) => new maps.LatLng(lat, lng)),
      strokeWeight: 5,
      strokeColor: lineColor(),
      strokeOpacity: 0.9,
      strokeStyle: isRoad ? "solid" : "shortdash",
    });
    polyline.setMap(map);
    return [{ path, isRoad, polyline }];
  });
  for (const { polyline } of unused) polyline.setMap(null);
}

function readBounds({ map }: Stage): DamiMapView | null {
  try {
    const bounds = map.getBounds();
    const southWest = bounds.getSouthWest();
    const northEast = bounds.getNorthEast();
    return {
      south: southWest.getLat(),
      west: southWest.getLng(),
      north: northEast.getLat(),
      east: northEast.getLng(),
    };
  } catch {
    return null;
  }
}

// 처음 구도를 알리면 "이 근처"가 경상도 전체를 뜻하게 되므로 볼 곳이 정해진 뒤에만 알린다.
// 같은 범위를 새 값으로 알리면, 범위를 보는 화면이 장면을 다시 놓고 지도가 또 알리며 돈다.
function reportBounds(stage: Stage, { isAimed }: Memory): void {
  const { bounds, setBounds } = useMapStageStore.getState();
  const next = isAimed ? readBounds(stage) : null;
  const isSame =
    bounds !== null &&
    next !== null &&
    bounds.south === next.south &&
    bounds.west === next.west &&
    bounds.north === next.north &&
    bounds.east === next.east;
  if (!isSame) setBounds(next);
}

// 이보다 낮은 지도에서는 아래에 붙은 간단 정보가 오른쪽 위의 확대 버튼까지 올라온다.
const CONTROLS_MIN_HEIGHT = 320;

const CONTROL_CLASS =
  "flex size-11 items-center justify-center text-foreground outline-none hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground disabled:opacity-40";

interface MapStageProps {
  isVisible: boolean;
}

/**
 * 화면을 옮겨도 이어지는 지도. 화면은 mapStageStore에 장면을 놓고, 지도는 보이는
 * 범위와 누른 핀을 알려 준다. 쓰지 않는 화면에서는 지우지 않고 감춘다.
 */
export function MapStage({ isVisible }: MapStageProps): ReactElement {
  const { status, retry } = useKakaoMap();
  const scene = useMapStageStore((s) => s.scene);
  const hotId = useMapStageStore((s) => s.hotId);
  const selectedId = useMapStageStore((s) => s.selectedId);
  const panel = useMapStageStore((s) => s.panel);
  const isMobile = useIsMobile();

  const [stage, setStage] = useState<Stage | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isLow, setIsLow] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const memoryRef = useRef<Memory>({
    size: null,
    view: null,
    applied: null,
    byOwner: {},
    lines: [],
    isAimed: false,
    isSyncing: false,
  });

  const isFloating = scene?.owner === "chat" && panel === "floating";
  const selectedPin = scene?.pins.find((pin) => pinKey(pin) === selectedId);
  const isSelectionGone =
    scene !== null && selectedId !== null && selectedPin === undefined;

  useEffect(() => {
    const maps = window.kakao?.maps;
    const box = boxRef.current;
    if (stage || !isVisible || status !== "ready" || !maps || !box) return;
    const map = new maps.Map(box, {
      center: new maps.LatLng(36.0, 128.2),
      level: 11,
    });
    const { select, hover } = useMapStageStore.getState();
    const pins = createPinLayer(maps, map, {
      onSelect: select,
      onHover: hover,
    });
    setStage({ maps, map, pins });
  }, [stage, isVisible, status]);

  // 지도를 지금 장면과 크기에 맞춘다. 감춘 동안에는 크기가 0이라 중심을 고치면 틀어지므로
  // 아무것도 하지 않고, 다시 보일 때 감추기 전으로 돌린다.
  function sync() {
    const box = boxRef.current;
    if (!stage || !box) return;
    const memory = memoryRef.current;
    const size = sizeOf(box);
    if (memory.size) rememberUserView(stage, memory, size);
    if (!isVisible || size.width === 0 || size.height === 0) {
      memory.size = null;
      return;
    }

    const { map, pins } = stage;
    withoutIdle(memory, () => {
      if (!isSameSize(memory.size, size)) {
        map.relayout();
        if (memory.view) showView(stage, memory.view);
        memory.size = size;
      }
      if (scene) applyFit(stage, memory, scene, size, isFloating);
    });
    remember(stage, memory);
    setIsLow(size.height < CONTROLS_MIN_HEIGHT);
    // 하단 탭이 있으면 닿지 않는다. 그때는 탭이 안전 영역을 맡는다.
    setIsAtBottom(box.getBoundingClientRect().bottom >= window.innerHeight - 1);
    drawLines(stage, memory, scene?.lines ?? []);
    pins.update(scene?.pins ?? []);
    pins.layoutNames(size.width);
    reportBounds(stage, memory);
  }

  useLayoutEffect(sync, [stage, isVisible, scene, isFloating]);

  const handleResize = useEffectEvent(sync);
  // 관찰자는 만든 순서대로 불린다. 간단 정보가 새 크기에 맞춘 지도에서 자리를 재도록
  // 그쪽보다 먼저 만든다.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!stage || !box) return;
    const observer = new ResizeObserver(() => handleResize());
    observer.observe(box);
    return () => observer.disconnect();
  }, [stage]);

  useEffect(() => {
    stage?.pins.highlight(hotId, selectedId);
  }, [stage, hotId, selectedId]);

  useEffect(() => {
    if (isSelectionGone) useMapStageStore.getState().select(null);
  }, [isSelectionGone]);

  function closePeek() {
    if (!stage || selectedId === null) return;
    stage.pins.focus(selectedId);
    useMapStageStore.getState().select(null);
  }

  const handleIdle = useEffectEvent(() => {
    const memory = memoryRef.current;
    const box = boxRef.current;
    if (!stage || !box || !memory.size || memory.isSyncing) return;
    rememberUserView(stage, memory, sizeOf(box));
    stage.pins.layoutNames(memory.size.width);
    reportBounds(stage, memory);
  });
  const handleMapClick = useEffectEvent(closePeek);
  useEffect(() => {
    const event = stage?.maps.event;
    if (!stage || !event) return;
    const { map } = stage;
    const onIdle = () => handleIdle();
    const onClick = () => handleMapClick();
    event.addListener(map, "idle", onIdle);
    event.addListener(map, "click", onClick);
    return () => {
      event.removeListener(map, "idle", onIdle);
      event.removeListener(map, "click", onClick);
    };
  }, [stage]);

  function zoom(step: number) {
    stage?.map.setLevel(stage.map.getLevel() + step);
  }

  const shownPoints = scene?.fit?.points.length
    ? [...scene.fit.points, ...(scene.fit.path ?? [])]
    : (scene?.pins ?? []);
  function showAll() {
    const memory = memoryRef.current;
    if (!stage || !memory.size) return;
    fitPoints(stage, shownPoints, memory.size, isFloating);
    // 사용자가 눌렀어도 우리가 맞춘 구도다. 뒤에 온 길이 잘리면 다시 맞춘다.
    memory.isAimed = true;
    if (memory.applied) {
      memory.applied.isMoved = false;
      // 길을 받는 중이면 핀만 맞췄다. 앞서 살핀 길이 다시 와도 새로 살핀다.
      memory.applied.path = scene?.fit?.path ?? [];
    }
    remember(stage, memory);
  }

  // 다시 시도하는 동안에도 버튼을 남겨 포커스를 잃지 않게 한다.
  const isReloading = isRetrying && status === "loading";
  function handleRetry() {
    if (isReloading) return;
    setIsRetrying(true);
    retry();
  }

  const peek = selectedPin && (
    <PlacePeek
      key={pinKey(selectedPin)}
      pin={selectedPin}
      onClose={closePeek}
    />
  );
  const isDocked = peek !== undefined && isMobile;

  // 핀과 간단 정보 어디에 포커스가 있어도 Esc로 닫는다.
  return (
    <section
      aria-label="지도"
      data-slot="map-stage"
      data-floating={isFloating || undefined}
      data-at-bottom={isFloating || isAtBottom || undefined}
      hidden={!isVisible}
      className={`${styles.stage} relative isolate h-full w-full overflow-hidden bg-muted`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) closePeek();
      }}
    >
      <div ref={boxRef} className={`${styles.canvas} h-full w-full`} />
      {(status === "error" || isReloading) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-sm">
          <p role="status" className="text-muted-foreground">
            {isReloading
              ? "지도를 다시 불러오고 있어요"
              : "지도를 불러오지 못했어요"}
          </p>
          <Button
            type="button"
            variant="outline"
            aria-disabled={isReloading}
            className="rounded-lg aria-disabled:opacity-50"
            onClick={handleRetry}
          >
            다시 시도
          </Button>
        </div>
      )}
      {stage && !(isDocked && isLow) && (
        <div className="absolute top-4 right-4 z-10 flex flex-col overflow-hidden rounded-[10px] border border-border bg-background shadow-sm max-md:top-3 max-md:right-3">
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
            <span aria-hidden="true" className="h-0.5 w-3 bg-current" />
          </button>
          <button
            type="button"
            aria-label="표시한 곳 모두 보기"
            className={CONTROL_CLASS}
            disabled={shownPoints.length === 0}
            onClick={showAll}
          >
            <Icon name="expand" />
          </button>
        </div>
      )}
      {isDocked && (
        <div data-slot="docked-peek" className={styles.dockedPeek}>
          {peek}
        </div>
      )}
      {peek && !isMobile && stage && (
        <FloatingPeek
          // 크기가 같은 카드로 바뀌면 관찰자가 알리지 않으므로 핀마다 새로 띄운다.
          key={pinKey(selectedPin)}
          stage={stage}
          boxRef={boxRef}
          pin={selectedPin}
          // 대화 화면에는 지도 왼쪽 위에 보기 전환이 떠 있다.
          topInset={scene?.owner === "chat" ? 88 : EDGE}
          isFloating={isFloating}
        >
          {peek}
        </FloatingPeek>
      )}
    </section>
  );
}

// 지도 안쪽으로 이만큼은 띄운다. 오른쪽에는 확대 버튼이 있다.
const EDGE = 12;
const CONTROLS_EDGE = 72;
// 지도 위에 떠 있는 요약과 입력창의 자리. 낮은 화면에서는 핀을 고르면 입력창만 남는다.
// 손으로 누르는 화면의 큰 단추와 아래쪽 안전 영역까지 셈한 값이다.
const DOCK_EDGE = 232;
const LOW_DOCK_EDGE = 104;
const LOW_HEIGHT = 560;

// [start, end]를 [min, max] 안으로 들이려면 지도를 옮겨야 하는 거리.
function overflow(start: number, end: number, min: number, max: number) {
  if (start < min) return start - min;
  return Math.max(0, Math.min(end - max, start - min));
}

function keepInView(
  { maps, map }: Stage,
  box: HTMLElement,
  card: HTMLElement,
  topInset: number,
  isFloating: boolean,
): void {
  const frame = box.getBoundingClientRect();
  const rect = card.getBoundingClientRect();
  if (frame.width === 0 || rect.width === 0) return;
  const dx = overflow(
    rect.left,
    rect.right,
    frame.left + EDGE,
    frame.right - CONTROLS_EDGE,
  );
  const isLow = window.innerHeight <= LOW_HEIGHT;
  const dockEdge = isLow ? LOW_DOCK_EDGE : DOCK_EDGE;
  const bottomInset = isFloating ? dockEdge : EDGE;
  // 지도가 낮으면 위를 덜 비워서라도 카드 아래쪽의 버튼을 보인다.
  const top = Math.max(
    EDGE,
    Math.min(topInset, frame.height - bottomInset - rect.height),
  );
  const dy = overflow(
    rect.top,
    rect.bottom,
    frame.top + top,
    frame.bottom - bottomInset,
  );
  if (dx === 0 && dy === 0) return;

  const projection = map.getProjection();
  const center = projection.containerPointFromCoords(map.getCenter());
  const next = projection.coordsFromContainerPoint(
    new maps.Point(center.x + dx, center.y + dy),
  );
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    map.setCenter(next);
  } else {
    map.panTo(next);
  }
}

interface FloatingPeekProps {
  stage: Stage;
  boxRef: RefObject<HTMLDivElement | null>;
  pin: ScenePin;
  topInset: number;
  isFloating: boolean;
  children: ReactNode;
}

// 핀 위에 붙는 카드. 자리는 SDK가 잡고 내용은 React가 그린다.
function FloatingPeek({
  stage,
  boxRef,
  pin: { lat, lng },
  topInset,
  isFloating,
  children,
}: FloatingPeekProps) {
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = styles.anchor;
    return element;
  });
  const cardRef = useRef<HTMLDivElement>(null);

  // 카드가 뜨자마자 포커스를 받으므로 그 전에 문서에 붙인다.
  useLayoutEffect(() => {
    const { maps, map } = stage;
    const overlay = new maps.CustomOverlay({
      position: new maps.LatLng(lat, lng),
      content: host,
      xAnchor: 0,
      yAnchor: 0,
      // 고른 핀(pinLayer)보다 위에 둔다.
      zIndex: 200,
      clickable: true,
    });
    overlay.setMap(map);
    return () => overlay.setMap(null);
  }, [stage, host, lat, lng]);

  const handleSize = useEffectEvent(() => {
    const box = boxRef.current;
    const card = cardRef.current;
    if (box && card) keepInView(stage, box, card, topInset, isFloating);
  });
  // 핀은 그대로인데 장소만 바뀌면 자리가 옮겨진다. 카드의 크기가 같으면 관찰자가 알리지
  // 않으므로 다시 만들어 자리를 재게 한다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 좌표는 값을 읽지 않고 다시 재는 계기로만 쓴다
  useEffect(() => {
    const box = boxRef.current;
    const card = cardRef.current;
    if (!box || !card) return;
    const observer = new ResizeObserver(() => handleSize());
    observer.observe(card);
    observer.observe(box);
    return () => observer.disconnect();
  }, [boxRef, lat, lng]);

  return createPortal(
    <div
      ref={cardRef}
      data-slot="floating-peek"
      className={styles.floatingPeek}
    >
      {children}
    </div>,
    host,
  );
}
