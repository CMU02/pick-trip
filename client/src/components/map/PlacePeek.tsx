"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ContentImage } from "@/components/ContentImage";
import { LinkPendingSpinner } from "@/components/LinkPending";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useDamiStore } from "@/stores/damiStore";
import { showNotice } from "@/stores/noticeStore";
import { CATEGORY_LABELS } from "@/types/content";
import type { ScenePin } from "@/types/mapScene";
import { REGION_LABELS, REGIONS } from "@/types/region";

const WAITING = "답을 기다리는 중이에요. 답이 오면 바구니를 바꿀 수 있어요.";
const BUSY = "다른 변경을 적용하는 중이에요. 잠시 뒤에 다시 눌러 주세요.";

interface PlacePeekProps {
  pin: ScenePin;
  onClose(): void;
}

/** 지도에서 고른 핀의 간단 정보. */
export function PlacePeek({ pin, onClose }: PlacePeekProps) {
  const { content, reason, isInBasket } = pin;
  const toggleBasket = useDamiStore((s) => s.toggleBasket);
  const isPending = useDamiStore((s) => s.pending);
  const isAwaitingReply = useDamiStore((s) => s.awaitingReply);
  const [isToggling, setIsToggling] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // 핀과 이 카드는 문서에서 떨어져 있다. 키보드로 고르면 바로 이어서 쓸 수 있게 옮긴다.
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, []);

  // 여기서 담는 동안에도 pending이다. 그때까지 막으면 누를 때마다 버튼이 깜빡인다.
  const isBlocked = isPending && !isToggling;

  async function handleToggle() {
    if (isToggling) return;
    if (isBlocked) {
      showNotice(isAwaitingReply ? WAITING : BUSY);
      return;
    }
    setIsToggling(true);
    const message = await toggleBasket(content);
    setIsToggling(false);
    if (message) showNotice(message);
  }

  // 서버가 지원 지역 밖의 장소를 줄 수도 있다. 그런 곳은 담지 못한다.
  const canAdd = REGIONS.some((region) => region === content.region);
  const category = content.category && CATEGORY_LABELS[content.category];
  const action = isInBasket ? "빼기" : "담기";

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
      <div className="mt-3 flex gap-2">
        {canAdd && (
          <Button
            type="button"
            variant={isInBasket ? "secondary" : "outline"}
            aria-label={`${content.name} ${action}`}
            // 흐리게만 한다. 정말 끄면 포커스를 잃고 까닭도 알릴 수 없다.
            aria-disabled={isBlocked}
            className="flex-1 rounded-lg aria-disabled:opacity-50"
            onClick={handleToggle}
          >
            <Icon name={isInBasket ? "check" : "plus"} size={16} />
            {action}
          </Button>
        )}
        <Button asChild variant="outline" className="flex-1 rounded-lg">
          <Link href={`/contents/${encodeURIComponent(content.id)}`}>
            자세히 보기
            <LinkPendingSpinner />
          </Link>
        </Button>
      </div>
    </div>
  );
}
