"use client";

import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useState } from "react";

import { ContentImage } from "@/components/ContentImage";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { CONTENT_LIST_STALE_TIME } from "@/hooks/useLoadMoreContents";
import { parseApiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { getContents } from "@/services/contentService";
import { CATEGORY_LABELS, type Content } from "@/types/content";
import type { Region } from "@/types/region";

interface AlternativePlacePickerProps {
  region: Region;
  travelDate: string;
  duration: number;
  onSelect: (content: Content) => void;
  onClose: () => void;
}

export function AlternativePlacePicker({
  region,
  travelDate,
  duration,
  onSelect,
  onClose,
}: AlternativePlacePickerProps) {
  // 초점이 창 안으로 옮겨 가기 전, 이 창을 연 버튼.
  const [opener] = useState(() => document.activeElement);
  // "대체" 버튼을 같은 지역·기간으로 여러 항목에서 연달아 누르면 캐시를
  // 재사용한다 — 예전엔 열 때마다 매번 새로 조회했다. 캐시 키는
  // ContentBrowser(useLoadMoreContents)의 ["contents", 조건, 페이지크기] 키와
  // 절대 겹치지 않도록 "alternative" 태그를 넣어 구분한다.
  const query = useQuery({
    queryKey: ["contents", "alternative", region, travelDate, duration],
    queryFn: () =>
      getContents({
        regions: [region],
        startDate: travelDate,
        nights: duration,
      }),
    staleTime: CONTENT_LIST_STALE_TIME,
  });

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-testid="alternative-place-picker-overlay"
          className="fixed inset-0 z-50 bg-black/50"
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            // 여는 버튼이 이 창 밖(시간표)에 있어 radix가 돌아갈 곳을 모른다.
            event.preventDefault();
            if (opener instanceof HTMLElement) opener.focus();
          }}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[70vh] w-full max-w-xl flex-col rounded-t-xl bg-background outline-none motion-safe:animate-in motion-safe:duration-200 motion-safe:slide-in-from-bottom-4"
        >
          <div className="flex flex-none items-center justify-between border-b border-border py-2 pr-2 pl-5">
            <DialogPrimitive.Title className="text-base leading-6 font-semibold">
              대체 장소 선택
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="닫기"
              className={cn(
                "flex size-11 items-center justify-center rounded-md transition-colors hover:bg-accent",
                FOCUS_CLASS,
              )}
            >
              <HugeiconsIcon icon={Cancel01Icon} size={18} strokeWidth={2} />
            </DialogPrimitive.Close>
          </div>

          <div className="overflow-y-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))]">
            {query.isLoading && (
              <p
                role="status"
                className="py-8 text-center text-sm text-muted-foreground"
              >
                불러오는 중이에요
              </p>
            )}
            {query.isError && (
              <p
                role="alert"
                className="py-8 text-center text-sm text-destructive"
              >
                {parseApiError(query.error).message}
              </p>
            )}
            {query.isSuccess && query.data.contents.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                추천할 대체 장소가 없어요
              </p>
            )}
            {query.isSuccess && query.data.contents.length > 0 && (
              <ul className="divide-y divide-border">
                {query.data.contents.map((content) => (
                  <li key={content.id} className="flex items-center gap-3 py-3">
                    <span className="relative h-11 w-14 flex-none overflow-hidden rounded-md bg-muted">
                      <ContentImage
                        src={content.imageUrl}
                        alt=""
                        category={content.category}
                        size="sm"
                        sizes="56px"
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm leading-5 font-medium">
                        {content.name}
                      </p>
                      {content.category && (
                        <p className="text-[13px] leading-[18px] text-muted-foreground">
                          {CATEGORY_LABELS[content.category]}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelect(content)}
                      className={SMALL_BUTTON_CLASS}
                    >
                      이 장소로 교체
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
