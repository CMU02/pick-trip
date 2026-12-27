"use client";

import Link from "next/link";

import { ContentImage } from "@/components/ContentImage";
import { LinkPendingSpinner } from "@/components/LinkPending";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import type { DamiPlace } from "@/types/dami";

import {
  AddButton,
  canAddToBasket,
  contentHref,
  NumberBadge,
  usePinLink,
} from "./shared";

interface PlaceListProps {
  places: DamiPlace[];
  numbers: Map<string, number>;
  basketIds: Set<string>;
  disabled: boolean;
  showPlanButton: boolean;
  onToggle(c: Content): void;
  onAddAll(c: Content[]): void;
  onPlan(): void;
}

function describe({ content, reason }: DamiPlace): string {
  if (reason) return reason;
  const category = content.category && CATEGORY_LABELS[content.category];
  return [category, content.address].filter(Boolean).join(" · ");
}

export function PlaceList({
  places,
  numbers,
  basketIds,
  disabled,
  showPlanButton,
  onToggle,
  onAddAll,
  onPlan,
}: PlaceListProps) {
  const linkPin = usePinLink(numbers);
  if (places.length === 0) return null;

  const addable = places.map((p) => p.content).filter(canAddToBasket);
  // 바구니 일정은 한 지역만 만들 수 있어, 지역이 섞인 목록은 한 번에 담지 않는다.
  const isMixedRegion = new Set(places.map((p) => p.content.region)).size > 1;
  const showAddAll = addable.length > 0 && !isMixedRegion;
  const isAllAdded = addable.every((content) => basketIds.has(content.id));

  return (
    <div className="flex flex-col gap-2">
      <ItemGroup className="gap-0 overflow-hidden rounded-[10px] border has-data-[size=sm]:gap-0">
        {places.map((place) => {
          const { content } = place;
          const number = numbers.get(content.id);
          const href = contentHref(content.id);
          const { className, ...pinLink } = linkPin(content.id);
          return (
            <Item
              key={content.id}
              role="listitem"
              size="sm"
              {...pinLink}
              className={cn(
                className,
                "flex-nowrap gap-3 rounded-none border-0 border-b border-b-border px-3 py-2.5 last:border-b-0",
              )}
            >
              {/* 이름 링크와 같은 곳이라 키보드·낭독기에서는 건너뛴다 */}
              <Link href={href} tabIndex={-1} aria-hidden="true">
                <ItemMedia
                  variant="image"
                  className="relative size-12 group-data-[size=sm]/item:size-12 group-has-data-[slot=item-description]/item:translate-y-0 group-has-data-[slot=item-description]/item:self-center"
                >
                  <ContentImage
                    src={content.imageUrl}
                    alt=""
                    category={content.category}
                    size="sm"
                    sizes="48px"
                  />
                </ItemMedia>
              </Link>
              <ItemContent className="relative min-h-11 min-w-0 justify-center">
                <ItemTitle className="line-clamp-none w-full font-semibold">
                  <span className="flex items-center gap-2">
                    {number !== undefined && <NumberBadge value={number} />}
                    <Link
                      href={href}
                      className="min-w-0 after:absolute after:inset-0"
                    >
                      {content.name}
                      <LinkPendingSpinner />
                    </Link>
                  </span>
                </ItemTitle>
                <ItemDescription className="text-[13px] leading-snug">
                  {describe(place)}
                </ItemDescription>
              </ItemContent>
              {canAddToBasket(content) && (
                <ItemActions>
                  <AddButton
                    content={content}
                    added={basketIds.has(content.id)}
                    disabled={disabled}
                    className="w-[76px]"
                    onToggle={onToggle}
                  />
                </ItemActions>
              )}
            </Item>
          );
        })}
      </ItemGroup>
      {(showAddAll || showPlanButton) && (
        <div className="flex gap-2">
          {showAddAll && (
            <Button
              type="button"
              variant={isAllAdded ? "secondary" : "default"}
              disabled={disabled || isAllAdded}
              className="flex-1 rounded-lg disabled:opacity-100"
              onClick={() => onAddAll(addable)}
            >
              {isAllAdded ? "모두 담았어요" : "모두 바구니에 담기"}
            </Button>
          )}
          {showPlanButton && (
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              className="flex-1 rounded-lg bg-background disabled:opacity-100"
              onClick={onPlan}
            >
              이대로 일정 만들기
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
