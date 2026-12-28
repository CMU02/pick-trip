"use client";

import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";

import { FavoriteIcon } from "@/components/FavoriteIcon";
import { Button } from "@/components/ui/button";
import { useFavoriteHeart } from "@/hooks/useFavoriteHeart";
import { usePlaceTrail } from "@/hooks/usePlaceTrail";
import { cn } from "@/lib/utils";
import type { Content } from "@/types/content";

import { ShareButton } from "./ShareButton";

// 휴대폰에서는 사진 위에 떠 있는 둥근 단추다.
const FLOATING_CLASS =
  "max-md:pointer-events-auto max-md:rounded-full max-md:bg-background/95 max-md:shadow-md";

/** 돌아가기, 찜, 공유. 스크롤해도 위에 붙어 있다. */
export function PlaceHeader({ content }: { content: Content }) {
  const { label, goBack } = usePlaceTrail();
  const { active, toggle, pending } = useFavoriteHeart(content);
  const [hasToggled, setHasToggled] = useState(false);

  function handleFavorite() {
    setHasToggled(true);
    toggle();
  }

  return (
    // 높이만큼 아래를 당겨 휴대폰에서는 사진 위에 겹친다. 낮은 화면에서 위에 지도까지
    // 붙으면 볼 자리가 모자라 함께 흘려보낸다.
    <header
      data-slot="place-header"
      className="sticky top-(--header-h) z-10 flex h-16 flex-none items-center gap-2 px-3 max-md:pointer-events-none max-md:-mb-16 md:top-[calc(var(--header-h)+var(--map-h))] md:h-15 md:border-b md:bg-background md:max-lg:[@media(max-height:700px)]:static"
    >
      <Button
        type="button"
        variant="ghost"
        onClick={goBack}
        className={cn(FLOATING_CLASS, "mr-auto max-md:w-11 max-md:px-0")}
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} size={18} strokeWidth={2} />
        <span className="max-md:sr-only">{label}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="찜하기"
        aria-pressed={active}
        // disabled로 끄면 누른 단추에서 초점이 사라진다.
        aria-disabled={pending}
        onClick={handleFavorite}
        className={cn(FLOATING_CLASS, "aria-disabled:opacity-50")}
      >
        <span
          key={String(active)}
          className={cn(
            hasToggled &&
              active &&
              "motion-safe:animate-in motion-safe:duration-300 motion-safe:zoom-in-50",
          )}
        >
          <FavoriteIcon active={active} />
        </span>
      </Button>
      <ShareButton title={content.name} className={FLOATING_CLASS} />
    </header>
  );
}
