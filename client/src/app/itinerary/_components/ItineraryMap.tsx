"use client";

import { useEffect, useRef } from "react";

import { useKakaoMap } from "@/hooks/useKakaoMap";
import { haversineKm } from "@/lib/geo";
import {
  formatDistanceKm,
  formatTravelMinutes,
  sumRouteTravel,
} from "@/lib/itinerary";
import {
  isMovedByUser,
  isPathInside,
  isSamePath,
  isSameSize,
  type MapSize,
  type MapView,
  roadPath,
  sizeOf,
  viewOf,
} from "@/lib/mapFit";
import { lineColor } from "@/lib/mapLine";
import type { ItineraryMapDay, LatLng } from "@/types/map";

// 라벨을 앞 마커와 겹치지 않게 숨길 화면 거리(px). 시안과 동일.
const LABEL_COLLIDE_PX = 96;

interface ItineraryMapProps {
  // overview: 여행 전체("일차-순서" 번호) · day: 한 날만
  variant: "overview" | "day";
  days: ItineraryMapDay[];
  className?: string;
  // 지도 박스 높이를 호출부에서 지정한다(예: 사이드바 고정 지도 h-[300px]).
  // 없으면 variant 기본값.
  heightClassName?: string;
  // 다른 틀 안에 꽉 채워 넣을 때(DayMapPanel): 박스 자체의 테두리·라운드를 뺀다.
  bare?: boolean;
  // 장소의 좌표를 아직 푸는 중인지. 그동안 위치가 없다고 말하지 않는다.
  isResolving?: boolean;
  // 값이 바뀔 때마다(예: 확대/축소 토글의 boolean) 지도를 그 시점의 박스
  // 크기·현재 days에 맞춰 다시 자동 맞춤한다. 사용자가 드래그·휠로 지도를
  // 움직여놨어도, 이 값이 바뀌면 항상 "지금 보여줄 내용에 맞는" 화면으로
  // 복귀한다. 지정하지 않으면(대부분의 호출부) 아무 효과 없다.
  resetViewKey?: boolean;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// 번호 원 + (day 뷰) 장소명 라벨. 원은 오버레이 원점(= 지점 좌표)에 정확히
// 중심을 맞추고, 라벨은 원 오른쪽(flip이면 왼쪽)에 절대배치한다.
function markerHtml(
  n: string,
  title: string,
  opts: { size: number; label: boolean; flip: boolean },
): string {
  const half = opts.size / 2;
  const dot = `<div style="position:absolute;left:${-half}px;top:${-half}px;width:${opts.size}px;height:${opts.size}px;border-radius:9999px;background:var(--primary);color:var(--primary-foreground);font-size:13px;font-weight:600;border:2px solid var(--background);box-shadow:0 2px 6px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center">${escapeHtml(n)}</div>`;
  const side = opts.flip ? `right:${half + 6}px` : `left:${half + 6}px`;
  const labelHtml = opts.label
    ? `<div style="position:absolute;top:-13px;${side};max-width:148px;line-height:18px;padding:3px 8px;border-radius:7px;background:var(--background);border:1px solid var(--border);box-shadow:0 1px 3px rgba(0,0,0,.1);font-size:12px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(title)}</div>`
    : "";
  return `<div title="${escapeHtml(title)}" style="position:relative;width:0;height:0">${dot}${labelHtml}</div>`;
}

// 위쪽은 왼쪽 위에 얹는 요약(DayMapPanel)이 핀을 가리지 않게 더 비운다.
const FIT_INSETS = { top: 64, right: 40, bottom: 40, left: 40 };

// 우리가 맞춘 구도와, 그 뒤에 사용자가 옮겼는지.
interface Frame {
  view: MapView;
  size: MapSize;
  // 마지막으로 살핀 길. 같은 길로는 다시 맞추지 않는다.
  path: LatLng[];
  isMoved: boolean;
}

const pathOf = (days: ItineraryMapDay[]): LatLng[] =>
  days.flatMap(({ route }) => roadPath(route));

// 우리가 옮길 때 오는 idle에도 불리지만, 맞춘 뒤에 Frame을 새로 두므로 남지 않는다.
function noteView(
  frame: Frame | null,
  map: kakao.maps.Map | null,
  box: HTMLElement | null,
): void {
  if (!frame || !map || !box) return;
  const now = viewOf(map);
  const isResized = !isSameSize(frame.size, sizeOf(box));
  if (isMovedByUser(frame.view, now, isResized)) frame.isMoved = true;
  frame.view = now;
}

// days의 모든 지점과 길이 들어오도록 지도를 맞춘다. 점이 하나뿐이면 bounds 대신
// 고정 레벨로 그 지점을 중심에 둔다. 호출 시점의 map 컨테이너 크기를
// 기준으로 매번 새로 계산하므로, 컨테이너 크기가 바뀐 뒤(예: 확대/축소
// 토글) 호출하면 그 크기에 맞는 구도가 나온다 — 이전에 다른 크기에서
// 계산해둔 값을 재사용하지 않는다.
function fitMapToDays(
  kakaoNs: typeof kakao.maps,
  map: kakao.maps.Map,
  box: HTMLElement,
  days: ItineraryMapDay[],
): Frame {
  const path = pathOf(days);
  const bounds = new kakaoNs.LatLngBounds();
  let pointCount = 0;
  for (const day of days) {
    for (const p of day.points) bounds.extend(new kakaoNs.LatLng(p.lat, p.lng));
    pointCount += day.points.length;
  }
  if (pointCount === 1) {
    map.setLevel(5);
    map.setCenter(
      new kakaoNs.LatLng(days[0].points[0].lat, days[0].points[0].lng),
    );
  } else if (!bounds.isEmpty()) {
    for (const { lat, lng } of path)
      bounds.extend(new kakaoNs.LatLng(lat, lng));
    const { top, right, bottom, left } = FIT_INSETS;
    map.setBounds(bounds, top, right, bottom, left);
  }
  return { view: viewOf(map), size: sizeOf(box), path, isMoved: false };
}

// 길찾기 결과가 없을 때 마커 사이 직선거리 합.
function straightLineKm(day: ItineraryMapDay): number {
  let sum = 0;
  for (let i = 0; i + 1 < day.points.length; i++) {
    sum += haversineKm(day.points[i], day.points[i + 1]);
  }
  return sum;
}

function caption(days: ItineraryMapDay[]): string | null {
  const routeTravel = sumRouteTravel(days);
  if (routeTravel) {
    const parts = [
      formatDistanceKm(routeTravel.km),
      formatTravelMinutes(routeTravel.minutes),
    ].filter(Boolean);
    return parts.length > 0 ? `이동 ${parts.join(" · ")}` : null;
  }
  const km = days.reduce((s, d) => s + straightLineKm(d), 0);
  const label = formatDistanceKm(km);
  return label ? `직선거리 약 ${label}` : null;
}

// day.points 각각의 컨테이너 픽셀 좌표를 구해, 라벨을 (1) 지도 우측이면 왼쪽으로
// 뒤집고 (2) 앞 마커와 LABEL_COLLIDE_PX 이내면 숨긴다. 지도 투영을 못 얻으면
// 라벨은 전부 표시하고 뒤집지 않는다(안전한 기본값).
function labelLayout(
  kakaoNs: typeof kakao.maps,
  map: kakao.maps.Map,
  box: HTMLElement,
  day: ItineraryMapDay,
): { flip: boolean; label: boolean }[] {
  const fallback = day.points.map(() => ({ flip: false, label: true }));
  const width = box.clientWidth || 0;
  const pts: { x: number; y: number }[] = [];
  try {
    const projection = map.getProjection();
    if (!projection) return fallback;
    for (const p of day.points) {
      const pt = projection.containerPointFromCoords(
        new kakaoNs.LatLng(p.lat, p.lng),
      );
      pts.push({ x: pt.x, y: pt.y });
    }
  } catch {
    return fallback;
  }
  return pts.map((pt, i) => {
    const flip = width > 0 && pt.x > width * 0.55;
    let label = true;
    for (let j = 0; j < i; j++) {
      const dx = pt.x - pts[j].x;
      const dy = pt.y - pts[j].y;
      if (Math.sqrt(dx * dx + dy * dy) < LABEL_COLLIDE_PX) label = false;
    }
    return { flip, label };
  });
}

// 지도 대신 띄울 안내. 지도를 보여 줄 수 있으면 null.
function mapNotice(
  status: ReturnType<typeof useKakaoMap>["status"],
  hasAnyPoint: boolean,
  isResolving: boolean,
): string | null {
  if (status === "error") return "지도를 불러오지 못했어요";
  if (status === "loading") return "지도를 불러오는 중…";
  if (hasAnyPoint) return null;
  return isResolving ? "지도를 불러오는 중…" : "위치 정보가 있는 장소가 없어요";
}

export function ItineraryMap({
  variant,
  days,
  className,
  heightClassName,
  bare = false,
  isResolving = false,
  resetViewKey,
}: ItineraryMapProps) {
  const { status } = useKakaoMap();
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<kakao.maps.Map | null>(null);
  const overlaysRef = useRef<{ setMap: (m: kakao.maps.Map | null) => void }[]>(
    [],
  );
  // days가 실제로 같은 장소들이어도(호출부가 매번 새 배열/객체를 넘기는
  // 경우가 있다 — 예: 스냅샷 없이 라이브로 좌표를 해석하는 useItineraryMapData)
  // 참조만 바뀐 리렌더로 메인 이펙트가 다시 돌 때마다 "고정 구도"가 그
  // 순간의 박스 크기 기준으로 덮어써지는 걸 막는다. 좌표 내용을 직렬화해
  // 실제로 달라졌을 때만(예: 다른 일차 선택) 새로 캡처한다.
  const fixedViewContentRef = useRef<string | null>(null);
  const frameRef = useRef<Frame | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (status !== "ready" || !box) return;
    const kakaoNs = window.kakao?.maps;
    if (!kakaoNs) return;

    if (!mapRef.current) {
      mapRef.current = new kakaoNs.Map(box, {
        center: new kakaoNs.LatLng(36.5, 127.9),
        level: variant === "overview" ? 9 : 6,
      });
    }
    const map = mapRef.current;

    for (const o of overlaysRef.current) o.setMap(null);
    overlaysRef.current = [];

    // 폴리라인 먼저 그린다(마커가 위로 오도록).
    for (const day of days) {
      const linePath = day.route
        ? roadPath(day.route).map((p) => new kakaoNs.LatLng(p.lat, p.lng))
        : day.points.map((p) => new kakaoNs.LatLng(p.lat, p.lng));

      if (linePath.length >= 2) {
        const line = new kakaoNs.Polyline({
          path: linePath,
          strokeWeight: variant === "day" ? 5 : 4,
          strokeColor: lineColor(),
          strokeOpacity: 0.9,
          strokeStyle: day.route ? "solid" : "shortdash",
        });
        line.setMap(map);
        overlaysRef.current.push(line);
      }
    }

    // 지도 프레이밍(bounds)에 실제로 영향을 주는 내용만 시그니처로 삼는다
    // (points의 dayIndex·좌표 — 늦게 오는 route는 아래에서 따로 본다).
    // 호출부가 매번 새 배열/객체를 넘겨도(스냅샷 없이 라이브로 좌표를
    // 해석하는 useItineraryMapData처럼) 내용이 같으면 지도 자동 fit을
    // 건너뛴다 — 안 그러면 사용자가 지도를 보고 있는 동안에도 매
    // 리렌더마다 뷰가 다시 스냅돼 버린다.
    const contentSignature = JSON.stringify(
      days.map((d) => [d.dayIndex, d.points.map((p) => [p.lat, p.lng])]),
    );
    if (fixedViewContentRef.current !== contentSignature) {
      fixedViewContentRef.current = contentSignature;
      frameRef.current = fitMapToDays(kakaoNs, map, box, days);
    }

    // 핀보다 늦게 온 길이 잘리면, 사용자가 옮기지 않았을 때만 길까지 다시 맞춘다.
    // 지도 레벨은 정수라 맞춘 뒤에도 여백에 걸릴 수 있어, 같은 길은 한 번만 살핀다.
    const frame = frameRef.current;
    const path = pathOf(days);
    if (frame && path.length > 0 && !isSamePath(path, frame.path)) {
      noteView(frame, map, box);
      frame.path = path;
      const isInside = isPathInside(
        { maps: kakaoNs, map },
        path,
        sizeOf(box),
        FIT_INSETS,
      );
      if (!frame.isMoved && !isInside) {
        frameRef.current = fitMapToDays(kakaoNs, map, box, days);
      }
    }

    // 마커: bounds 반영 후 투영으로 라벨 레이아웃을 계산한다.
    for (const day of days) {
      const layout =
        variant === "day"
          ? labelLayout(kakaoNs, map, box, day)
          : day.points.map(() => ({ flip: false, label: false }));

      day.points.forEach((p, i) => {
        const pos = new kakaoNs.LatLng(p.lat, p.lng);
        const number = p.number ?? i + 1;
        const n =
          variant === "overview" ? `${day.dayIndex}-${number}` : `${number}`;
        const overlay = new kakaoNs.CustomOverlay({
          position: pos,
          xAnchor: 0,
          yAnchor: 0,
          zIndex: 3,
          content: markerHtml(n, p.title, {
            size: variant === "day" ? 28 : 24,
            label: layout[i]?.label ?? false,
            flip: layout[i]?.flip ?? false,
          }),
        });
        overlay.setMap(map);
        overlaysRef.current.push(overlay);
      });
    }
  }, [days, variant, status]);

  // 위에서 지도를 만든 뒤에 듣는다.
  useEffect(() => {
    const map = mapRef.current;
    const event = window.kakao?.maps?.event;
    if (status !== "ready" || !map || !event) return;
    const onIdle = () => noteView(frameRef.current, map, boxRef.current);
    event.addListener(map, "idle", onIdle);
    return () => event.removeListener(map, "idle", onIdle);
  }, [status]);

  // 컨테이너가 뒤늦게 보이거나 크기가 바뀌면 재배치한다(회색 타일 방지).
  // 중심·레벨은 여기서 다시 맞추지 않는다 — 리사이즈 중(예: 확대/축소 CSS
  // 전환) 매 틱마다 bounds를 다시 맞추면, 박스 모양이 바뀔 때마다 카카오가
  // 고르는 줌 레벨도 같이 바뀌어 접힌 상태와 확대 상태의 배율이 서로 달라
  // 보이는 문제가 있었다. 대신 아래 resetViewKey 이펙트가 토글 시점에 한
  // 번, 고정된 값으로 되돌린다.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => {
      const map = mapRef.current;
      if (!map) return;
      const frame = frameRef.current;
      noteView(frame, map, box);
      map.relayout();
      // 다시 재며 밀린 중심을 사용자가 옮긴 것으로 보지 않게 한다.
      if (!frame) return;
      frame.view = viewOf(map);
      frame.size = sizeOf(box);
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, []);

  // 확대/축소 토글마다(resetViewKey가 바뀔 때) 지도를 그 순간의 박스
  // 크기·현재 선택된 days 기준으로 다시 자동 맞춤한다. 사용자가 그 사이
  // 드래그·휠로 지도를 움직여놨어도, 또는 확대 상태에서 다른 일차로
  // 바꾼 뒤 축소했어도 항상 "지금 보여줄 내용에 맞는" 화면으로 복귀한다.
  // 예전에는 최초 자동 맞춤 당시의 중심·레벨을 스냅샷으로 저장해뒀다가
  // 그대로 재생했는데, 확대 상태에서 day를 바꾸면 그 스냅샷이 넓은 박스
  // 기준으로 덮어써져 축소 시 좁은 박스에 잘못 적용되는 문제가 있었다.
  // days는 의존성에 넣지 않는다 — day 전환만으로는 재실행하지 않고
  // resetViewKey 값 자체가 바뀔 때만(토글 시점) 동작해야 한다. 실행될
  // 때는 그 렌더의 클로저가 잡고 있는 최신 days를 그대로 쓰므로, 그
  // 사이 day가 바뀌었어도 항상 지금 선택된 day 기준으로 다시 맞춘다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: days는 의도적으로 제외 — 위 주석 참고
  useEffect(() => {
    if (resetViewKey === undefined) return;
    const map = mapRef.current;
    const box = boxRef.current;
    const kakaoNs = window.kakao?.maps;
    if (!map || !box || !kakaoNs) return;
    // relayout()을 먼저 불러 컨테이너의 "지금" 크기를 반영시킨 다음
    // fit해야 한다 — 순서를 반대로 하면 relayout이 그 직후 옛 컨테이너
    // 크기 기준으로 다시 계산해버린다.
    map.relayout();
    frameRef.current = fitMapToDays(kakaoNs, map, box, days);
  }, [resetViewKey]);

  useEffect(() => {
    return () => {
      for (const o of overlaysRef.current) o.setMap(null);
      overlaysRef.current = [];
      mapRef.current = null;
    };
  }, []);

  const hasAnyPoint = days.some((d) => d.points.length > 0);
  const notice = mapNotice(status, hasAnyPoint, isResolving);
  const boxHeight =
    heightClassName ?? (variant === "overview" ? "h-[360px]" : "h-[220px]");
  const chrome = bare ? "" : "rounded-xl border border-border";
  const captionText =
    variant === "overview" && hasAnyPoint ? caption(days) : null;

  return (
    <div className={className}>
      <div
        className={`relative w-full overflow-hidden bg-muted ${boxHeight} ${chrome}`}
      >
        {/* SDK가 타일에 z-index를 주므로 따로 가둔다. */}
        <div ref={boxRef} className="isolate h-full w-full" />
        {notice && (
          // 보여 줄 장소가 없을 때 SDK는 기본 좌표의 타일을 그린다. 비쳐 보이면
          // 그곳이 일정 위치로 읽히므로 덮는다.
          <div className="absolute inset-0 z-[1] flex items-center justify-center bg-muted px-4 text-center text-[13px] text-muted-foreground">
            {notice}
          </div>
        )}
      </div>
      {captionText && (
        <p className="mt-1.5 text-[13px] text-muted-foreground">
          {captionText}
        </p>
      )}
    </div>
  );
}
