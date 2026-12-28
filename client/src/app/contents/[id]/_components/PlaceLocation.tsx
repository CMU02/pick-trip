"use client";

import { Copy01Icon, MapsIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { useMapFold } from "@/hooks/useMapFold";
import { cn } from "@/lib/utils";
import { showNotice } from "@/stores/noticeStore";

import { SECTION_CLASS, SECTION_TITLE_CLASS } from "./sectionStyles";

interface PlaceLocationProps {
  address: string;
  hasCoord: boolean;
}

async function copyAddress(address: string) {
  try {
    await navigator.clipboard.writeText(address);
    showNotice("주소를 복사했어요");
  } catch {
    showNotice("주소를 복사하지 못했어요");
  }
}

export function PlaceLocation({ address, hasCoord }: PlaceLocationProps) {
  const { toggle } = useMapFold("place");

  return (
    // 주소를 모르면 지도가 있는 폭에서는 적을 것이 없다.
    <section className={cn(SECTION_CLASS, !address && hasCoord && "md:hidden")}>
      <h2 className={SECTION_TITLE_CLASS}>위치</h2>
      {address && <p className="mt-2 text-sm leading-6">{address}</p>}
      {!hasCoord && (
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          정확한 위치 정보가 아직 없어요
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {address && (
          <button
            type="button"
            onClick={() => void copyAddress(address)}
            className={cn(SMALL_BUTTON_CLASS, "shadow-none")}
          >
            <HugeiconsIcon icon={Copy01Icon} size={14} strokeWidth={2} />
            주소 복사
          </button>
        )}
        {/* 768px부터는 지도가 늘 옆이나 위에 있다. */}
        {hasCoord && (
          <button
            type="button"
            onClick={toggle}
            className={cn(SMALL_BUTTON_CLASS, "shadow-none md:hidden")}
          >
            <HugeiconsIcon icon={MapsIcon} size={14} strokeWidth={2} />
            지도에서 보기
          </button>
        )}
      </div>
    </section>
  );
}
