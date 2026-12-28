"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { ContentImage } from "@/components/ContentImage";
import { LinkPendingSpinner } from "@/components/LinkPending";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useBasketToggle } from "@/hooks/useBasketToggle";
import { CATEGORY_LABELS } from "@/types/content";
import type { ScenePin } from "@/types/mapScene";
import { REGION_LABELS } from "@/types/region";

interface PlacePeekProps {
  pin: ScenePin;
  onClose(): void;
}

/** 지도에서 고른 핀의 간단 정보. */
export function PlacePeek({ pin, onClose }: PlacePeekProps) {
  const { content, reason, isViewOnly, isCurrent } = pin;
  const { inBasket, canAdd, isBlocked, toggle } = useBasketToggle(content);
  const cardRef = useRef<HTMLDivElement>(null);

  // 핀과 이 카드는 문서에서 떨어져 있다. 키보드로 고르면 바로 이어서 쓸 수 있게 옮긴다.
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, []);

  const category = content.category && CATEGORY_LABELS[content.category];
  const action = inBasket ? "빼기" : "담기";
  const hasToggle = !isViewOnly && (canAdd || inBasket);

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={content.name}
      tabIndex={-1}
      className="cursor-default rounded-[10px] border border-border bg-background p-3 text-left text-foreground text-sm shadow-md outline-none"
    >
      <div className="flex gap-3">
        <div className="relative size-[72px] shrink-0 overflow-hidden rounded-lg bg-muted">
          <ContentImage
            src={content.imageUrl}
            alt=""
            category={content.category}
            size="md"
            sizes="72px"
          />
        </div>
        <div className="min-w-0 flex-1 pt-1">
          <p className="line-clamp-2 font-semibold text-[15px] leading-5">
            {content.name}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {[category, REGION_LABELS[content.region]]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="닫기"
          className="-mt-2 -mr-2 text-muted-foreground"
          onClick={onClose}
        >
          <Icon name="close" size={18} />
        </Button>
      </div>
      {reason && (
        <p className="mt-2 line-clamp-3 text-[13px] leading-[18px]">{reason}</p>
      )}
      {(hasToggle || !isCurrent) && (
        <div className="mt-3 flex gap-2">
          {hasToggle && (
            <Button
              type="button"
              variant={inBasket ? "secondary" : "outline"}
              aria-label={`${content.name} ${action}`}
              // 흐리게만 한다. 정말 끄면 포커스를 잃고 까닭도 알릴 수 없다.
              aria-disabled={isBlocked}
              className="flex-1 rounded-lg aria-disabled:opacity-50"
              onClick={toggle}
            >
              <Icon name={inBasket ? "check" : "plus"} size={16} />
              {action}
            </Button>
          )}
          {!isCurrent && (
            <Button asChild variant="outline" className="flex-1 rounded-lg">
              <Link href={`/contents/${encodeURIComponent(content.id)}`}>
                자세히 보기
                <LinkPendingSpinner />
              </Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
