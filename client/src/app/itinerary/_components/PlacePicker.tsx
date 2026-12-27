"use client";

import { useQuery } from "@tanstack/react-query";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useId, useState } from "react";

import { ContentImage } from "@/components/ContentImage";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { CONTENT_LIST_STALE_TIME } from "@/hooks/useLoadMoreContents";
import { useRegionPlaces } from "@/hooks/useRegionPlaces";
import { formatDistanceKm } from "@/lib/itinerary";
import { cn } from "@/lib/utils";
import { getNearbyContents } from "@/services/contentService";
import {
  CATEGORY_LABELS,
  CONTENT_CATEGORIES,
  type Content,
  type ContentCategory,
} from "@/types/content";
import type { Region } from "@/types/region";

const NEARBY = { radiusKm: 20, size: 30 };

interface PlacePickerProps {
  title: string;
  actionLabel: string;
  region: Region;
  // 주변을 찾을 기준 장소. 없으면 그 지역의 목록을 보인다.
  near: string | null;
  // 먼저 놓을 분류.
  category?: ContentCategory;
  excludeIds: string[];
  onSelect: (content: Content) => void;
  onClose: () => void;
}

const squash = (text: string) => text.replaceAll(/\s/g, "").toLowerCase();

const matches = ({ name, address }: Content, keyword: string) =>
  [name, address].some((text) => squash(text).includes(keyword));

function sameCategoryFirst<T extends Content>(
  places: T[],
  category: ContentCategory | undefined,
): T[] {
  if (!category) return places;
  const isSame = (place: T) => place.category === category;
  return [
    ...places.filter(isSame),
    ...places.filter((place) => !isSame(place)),
  ];
}

/** 일정에 넣을 한 곳을 고르는 창. 처음에는 주변을, 검색하거나 종류를 고르면 지역 전체를 보인다. */
export function PlacePicker({
  title,
  actionLabel,
  region,
  near,
  category,
  excludeIds,
  onSelect,
  onClose,
}: PlacePickerProps) {
  // 초점이 창 안으로 옮겨 가기 전, 이 창을 연 버튼.
  const [opener] = useState(() => document.activeElement);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ContentCategory | null>(null);

  const regionPlaces = useRegionPlaces(region);
  const nearby = useQuery({
    queryKey: ["contents", "nearby-picker", near],
    queryFn: () => getNearbyContents(near ?? "", NEARBY),
    enabled: near !== null,
    staleTime: CONTENT_LIST_STALE_TIME,
    // 위치를 모르는 곳이면 몇 번을 물어도 같다. 지역 목록이 대신한다.
    retry: false,
  });

  const canPick = (place: Content) =>
    !excludeIds.includes(place.id) &&
    (picked === null || place.category === picked);
  const inRegion = regionPlaces.places.filter(canPick);
  const around = (nearby.data?.contents ?? []).filter(
    (place) => place.region === region && canPick(place),
  );

  const keyword = squash(query);
  const isSearching = keyword !== "";
  const isNearbyLoading = !isSearching && picked === null && nearby.isLoading;
  const isNearbyOnly = !isSearching && picked === null && around.length > 0;

  function placesToShow(): (Content & { distanceKm?: number })[] {
    if (isSearching) return inRegion.filter((place) => matches(place, keyword));
    if (isNearbyLoading) return [];
    if (isNearbyOnly) return sameCategoryFirst(around, category);
    const aroundIds = new Set(around.map((place) => place.id));
    const rest = inRegion.filter((place) => !aroundIds.has(place.id));
    return [...around, ...sameCategoryFirst(rest, category)];
  }
  const shown = placesToShow();
  // 주변만 보일 때는 지역 목록이 어떻든 알릴 것이 없다.
  const isError = !isNearbyOnly && !isNearbyLoading && regionPlaces.isError;
  const isLoading =
    isNearbyLoading || (!isNearbyOnly && !isError && !regionPlaces.isComplete);

  function statusText(): string {
    if (isLoading) {
      return isSearching || shown.length > 0
        ? "더 찾는 중이에요"
        : "불러오는 중이에요";
    }
    if (isError) return "";
    if (shown.length > 0) {
      return isNearbyOnly ? "" : `${shown.length}곳을 찾았어요`;
    }
    return isSearching
      ? `‘${query.trim()}’에 맞는 장소가 없어요`
      : "더할 수 있는 장소가 없어요";
  }
  // 찾은 수는 목록으로 보이므로 읽어 주기만 한다.
  const isStatusShown = isLoading || shown.length === 0;

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            // 여는 버튼이 이 창 밖(시간표)에 있어 radix가 돌아갈 곳을 모른다.
            event.preventDefault();
            if (opener instanceof HTMLElement) opener.focus();
          }}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[70dvh] w-full max-w-xl flex-col rounded-t-xl bg-background outline-none motion-safe:animate-in motion-safe:duration-200 motion-safe:slide-in-from-bottom-4 md:inset-y-0 md:my-auto md:rounded-xl"
        >
          <div className="flex-none border-b border-border pb-3">
            <div className="flex items-center justify-between py-2 pr-2 pl-5">
              <DialogPrimitive.Title className="text-base leading-6 font-semibold">
                {title}
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="닫기"
                className={cn(
                  "flex size-11 items-center justify-center rounded-md transition-colors hover:bg-accent",
                  FOCUS_CLASS,
                )}
              >
                <Icon name="close" size={18} />
              </DialogPrimitive.Close>
            </div>
            <div className="mx-5 flex h-11 items-center gap-2 rounded-lg border border-input bg-background px-3 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30">
              <Icon
                name="search"
                size={16}
                className="flex-none text-muted-foreground"
              />
              <input
                type="search"
                aria-label="장소 찾기"
                placeholder="장소 이름이나 주소로 검색"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                // 16px보다 작으면 iOS가 화면을 확대한다.
                className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
              />
            </div>
            {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
            <div
              role="group"
              aria-label="종류"
              className="mt-2 flex gap-1 overflow-x-auto px-5 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {[null, ...CONTENT_CATEGORIES].map((value) => (
                <button
                  key={value ?? "ALL"}
                  type="button"
                  aria-pressed={picked === value}
                  onClick={() => setPicked(value)}
                  className={cn(
                    "h-9 flex-none rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-colors hover:bg-muted max-md:h-11 max-md:min-w-11 pointer-coarse:h-11 pointer-coarse:min-w-11 aria-pressed:bg-muted aria-pressed:font-semibold",
                    FOCUS_CLASS,
                  )}
                >
                  {value ? CATEGORY_LABELS[value] : "전체"}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))]">
            {shown.length > 0 && (
              <ul className="divide-y divide-border">
                {shown.map((place) => (
                  <PlaceRow
                    key={place.id}
                    place={place}
                    actionLabel={actionLabel}
                    onSelect={onSelect}
                  />
                ))}
              </ul>
            )}
            {isError && (
              <div className="flex flex-col items-center gap-3 py-8">
                <p role="alert" className="text-sm">
                  {shown.length > 0
                    ? "나머지 장소를 불러오지 못했어요"
                    : "장소를 불러오지 못했어요"}
                </p>
                <button
                  type="button"
                  onClick={regionPlaces.retry}
                  className={SMALL_BUTTON_CLASS}
                >
                  다시 시도
                </button>
              </div>
            )}
            {isNearbyOnly && (
              <p className="border-t border-border py-4 text-[13px] leading-5 text-muted-foreground">
                가까운 곳만 보여 드려요. 검색하거나 종류를 고르면 더 먼 곳도
                나와요.
              </p>
            )}
            {/* 낭독기가 바뀐 내용을 읽으려면 늘 같은 자리에 있어야 한다. */}
            <p
              role="status"
              className={
                isStatusShown
                  ? "py-8 text-center text-sm text-muted-foreground empty:hidden"
                  : "sr-only"
              }
            >
              {statusText()}
            </p>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

interface PlaceRowProps {
  place: Content & { distanceKm?: number };
  actionLabel: string;
  onSelect: (content: Content) => void;
}

function PlaceRow({ place, actionLabel, onSelect }: PlaceRowProps) {
  const metaId = useId();
  const distance = formatDistanceKm(place.distanceKm);
  const meta = [
    place.category && CATEGORY_LABELS[place.category],
    distance && `${distance} 거리`,
    place.address,
  ].filter(Boolean);

  return (
    <li>
      <button
        type="button"
        aria-label={`${place.name} ${actionLabel}`}
        aria-describedby={metaId}
        onClick={() => onSelect(place)}
        className={cn(
          "flex w-full items-center gap-3 rounded-md py-3 text-left transition-colors hover:bg-accent focus-visible:-outline-offset-2",
          FOCUS_CLASS,
        )}
      >
        <span className="relative h-11 w-14 flex-none overflow-hidden rounded-md bg-muted">
          <ContentImage
            src={place.imageUrl}
            alt=""
            category={place.category}
            size="sm"
            sizes="56px"
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-5 font-medium">
            {place.name}
          </span>
          <span
            id={metaId}
            className="line-clamp-1 text-[13px] leading-[18px] text-muted-foreground empty:hidden"
          >
            {meta.join(" · ")}
          </span>
        </span>
        <span className="flex-none px-2 text-[13px] leading-5 font-medium">
          {actionLabel}
        </span>
      </button>
    </li>
  );
}
