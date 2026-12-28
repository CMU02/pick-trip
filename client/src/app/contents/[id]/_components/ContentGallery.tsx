"use client";

import { useState } from "react";

import { ContentImage } from "@/components/ContentImage";
import { ContentImageFallback } from "@/components/ContentImageFallback";
import type { ContentCategory } from "@/types/content";

import { useSlides } from "../_lib/useSlides";
import { PhotoArrows } from "./PhotoArrows";
import { PhotoViewer } from "./PhotoViewer";

interface ContentGalleryProps {
  // 같은 사진을 뺀 목록(placePhotos).
  photos: string[];
  name: string;
  category?: ContentCategory;
}

// 사진이 단추를 덮어 바깥 테두리가 보이지 않으므로 사진 위에 그린다.
const PHOTO_FOCUS_CLASS =
  "outline-none after:pointer-events-none after:absolute after:inset-1 after:rounded-md focus-visible:after:border-2 focus-visible:after:border-foreground focus-visible:after:ring-2 focus-visible:after:ring-background focus-visible:after:ring-inset";

/** 맨 위의 사진. 옆으로 넘기고, 누르면 화면 가득 본다. */
export function ContentGallery({
  photos,
  name,
  category,
}: ContentGalleryProps) {
  const { index, trackRef, jump, move, handleKeyDown, trackHandlers } =
    useSlides(photos.length);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const hasMany = photos.length > 1;

  if (photos.length === 0) {
    return (
      <div className="h-75 flex-none bg-muted md:max-lg:h-65">
        <ContentImageFallback category={category} size="xl" />
      </div>
    );
  }

  function focusPhoto() {
    const slide = trackRef.current?.children[index];
    if (slide instanceof HTMLElement) slide.focus({ preventScroll: true });
  }

  return (
    <>
      <section
        aria-label="사진"
        onKeyDown={handleKeyDown}
        className="group relative h-75 flex-none overflow-hidden bg-muted md:max-lg:h-65"
      >
        <div
          ref={trackRef}
          {...trackHandlers}
          className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((src, i) => (
            <button
              key={src}
              type="button"
              // 여러 장이어도 Tab으로는 한 번만 멈추고 좌우 키로 넘긴다.
              tabIndex={i === index ? 0 : -1}
              aria-label={
                hasMany
                  ? `${name} 사진 ${i + 1} 크게 보기`
                  : `${name} 사진 크게 보기`
              }
              onClick={() => setOpenIndex(i)}
              className={`relative h-full w-full flex-none cursor-zoom-in snap-start snap-always ${PHOTO_FOCUS_CLASS}`}
            >
              <ContentImage
                src={src}
                alt={hasMany ? `${name} 사진 ${i + 1}` : name}
                category={category}
                size="xl"
                sizes="(min-width: 1024px) 520px, 100vw"
                isFirst={i === 0}
              />
            </button>
          ))}
        </div>
        {hasMany && (
          <>
            <PhotoArrows
              onMove={move}
              className="opacity-0 group-hover:opacity-100"
            />
            {/* 오른쪽 아래에는 사진의 출처 표시가 있다. 휴대폰에서는 본문이 아래를 덮는다. */}
            <p
              aria-live="polite"
              className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[13px] text-white tabular-nums max-md:bottom-8 max-md:left-4"
            >
              {index + 1} / {photos.length}
            </p>
          </>
        )}
      </section>
      {/* 안에 두면 크게 볼 때 누른 좌우 키가 바깥의 사진까지 넘긴다. */}
      <PhotoViewer
        photos={photos}
        name={name}
        category={category}
        openIndex={openIndex}
        onChange={jump}
        onClose={() => setOpenIndex(null)}
        onReturnFocus={focusPhoto}
      />
    </>
  );
}
