"use client";

import Link from "next/link";

import { LinkPendingSpinner } from "@/components/LinkPending";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Content } from "@/types/content";
import type { DamiPartOf, DamiSurface } from "@/types/dami";

import {
  AddButton,
  canAddToBasket,
  contentHref,
  NumberBadge,
  usePinLink,
} from "./shared";

interface ComparePartProps {
  surface: DamiSurface;
  part: DamiPartOf<"PlaceCompare">;
  numbers: Map<string, number>;
  basketIds: Set<string>;
  disabled: boolean;
  onToggle(c: Content): void;
}

export function ComparePart({
  surface,
  part,
  numbers,
  basketIds,
  disabled,
  onToggle,
}: ComparePartProps) {
  const linkPin = usePinLink(numbers);
  const places = part.placeIds.flatMap((id) => surface.places[id] ?? []);
  if (places.length !== part.placeIds.length) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        {places.map(({ content }) => {
          const recommended = part.recommendId === content.id;
          const number = numbers.get(content.id);
          const { className, ...pinLink } = linkPin(content.id);
          const facts = surface.compareFacts[content.id] ?? [];
          return (
            <Card
              key={content.id}
              {...pinLink}
              className={cn(
                "min-w-0 gap-2 rounded-[10px] bg-background p-3 shadow-none",
                className,
                recommended && "border-foreground/50",
              )}
            >
              {/* 추천이 아닌 쪽도 같은 높이를 비워 두 열의 이름 줄을 맞춘다 */}
              <div className="h-5">
                {recommended && <Badge variant="secondary">담이 추천</Badge>}
              </div>
              <Link
                href={contentHref(content.id)}
                className="flex min-h-11 items-center gap-1.5 font-semibold text-sm md:min-h-6"
              >
                {number !== undefined && <NumberBadge value={number} />}
                <span className="min-w-0 break-keep">{content.name}</span>
                <LinkPendingSpinner />
              </Link>
              <ul className="flex flex-1 flex-col gap-1 text-[13px] text-muted-foreground">
                {facts.map((fact, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 같은 사실 문장이 두 번 올 수 있고, 한 답의 목록은 바뀌지 않는다
                  <li key={index}>{fact}</li>
                ))}
              </ul>
              {canAddToBasket(content) && (
                <AddButton
                  content={content}
                  added={basketIds.has(content.id)}
                  disabled={disabled}
                  className="w-full"
                  onToggle={onToggle}
                />
              )}
            </Card>
          );
        })}
      </div>
      {part.reason && (
        <p className="text-[13px] text-muted-foreground">이유: {part.reason}</p>
      )}
    </div>
  );
}
