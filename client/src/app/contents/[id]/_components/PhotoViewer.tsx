"use client";

import { useLayoutEffect } from "react";

import { ContentImage } from "@/components/ContentImage";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import type { ContentCategory } from "@/types/content";

import { useSlides } from "../_lib/useSlides";
import { PhotoArrows } from "./PhotoArrows";

interface PhotosProps {
  photos: string[];
  name: string;
  category?: ContentCategory;
  // 안에서 넘긴 사진. 닫았을 때 바깥도 같은 사진을 보인다.
  onChange: (index: number) => void;
}

interface PhotoViewerProps extends PhotosProps {
  // 처음 보일 사진. null이면 닫혀 있다.
  openIndex: number | null;
  onClose: () => void;
  // 초점을 돌려줄 때 부른다.
  onReturnFocus: () => void;
}

/** 사진을 화면 가득 크게 본다. */
export function PhotoViewer({
  openIndex,
  onClose,
  onReturnFocus,
  ...photos
}: PhotoViewerProps) {
  return (
    <Dialog
      open={openIndex !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus();
        }}
        className="inset-0 block h-dvh w-full max-w-none translate-x-0 translate-y-0 rounded-none bg-black p-0 ring-0"
      >
        <DialogTitle className="sr-only">{photos.name} 사진</DialogTitle>
        <Photos {...photos} initialIndex={openIndex ?? 0} />
      </DialogContent>
    </Dialog>
  );
}

function Photos({
  photos,
  name,
  category,
  onChange,
  initialIndex,
}: PhotosProps & { initialIndex: number }) {
  const { index, trackRef, move, handleKeyDown, trackHandlers } = useSlides(
    photos.length,
    { initialIndex, onChange },
  );

  // 누른 사진이 처음부터 보이게 그리기 전에 맞춘다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 열 때 한 번만 맞춘다
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = initialIndex * track.clientWidth;
  }, []);

  const hasMany = photos.length > 1;

  return (
    <section
      aria-label="크게 본 사진"
      onKeyDown={handleKeyDown}
      className="h-full"
    >
      <DialogClose
        aria-label="닫기"
        className="absolute z-10 top-[max(12px,env(safe-area-inset-top))] right-3 grid size-11 place-items-center rounded-full bg-background/95 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
      >
        <Icon name="close" size={20} />
      </DialogClose>
      <div
        ref={trackRef}
        {...trackHandlers}
        className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {photos.map((src, i) => (
          <div
            key={src}
            className="relative h-full w-full flex-none snap-start snap-always"
          >
            <ContentImage
              src={src}
              alt={hasMany ? `${name} 사진 ${i + 1}` : name}
              category={category}
              size="xl"
              sizes="100vw"
              isWhole
            />
          </div>
        ))}
      </div>
      {hasMany && (
        <>
          <PhotoArrows
            onMove={move}
            // 사진 밖은 검은 바탕이라 검은 테두리가 묻힌다.
            className="focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
          />
          <p
            aria-live="polite"
            className="absolute bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-sm text-white tabular-nums"
          >
            {index + 1} / {photos.length}
          </p>
        </>
      )}
    </section>
  );
}
