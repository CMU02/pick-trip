"use client";

import Image from "next/image";
import { useState } from "react";

import {
  ContentImageFallback,
  type FallbackSize,
} from "@/components/ContentImageFallback";
import { LinkPendingOverlay } from "@/components/LinkPending";
import type { ContentCategory } from "@/types/content";

interface Props {
  src: string | null | undefined;
  alt: string;
  category?: ContentCategory | null;
  size: FallbackSize;
  // next/image sizes 힌트. 플레이스홀더에는 쓰이지 않는다.
  sizes?: string;
  // 화면에 들어서자마자 보이는 사진. 미루지 않고 먼저 받는다.
  isFirst?: boolean;
  // 자르지 않고 전체를 보인다.
  isWhole?: boolean;
}

// 콘텐츠 이미지 영역 공통 렌더러. src가 없거나 로드에 실패(404 등)하면
// 같은 카테고리 아이콘 플레이스홀더로 대체한다. 부모가 크기/overflow를
// 관리한다는 전제로 항상 fill로 채운다.
export function ContentImage({
  src,
  alt,
  category,
  size,
  sizes,
  isFirst = false,
  isWhole = false,
}: Props) {
  // 실패한 주소를 기억해, 다른 장소로 바뀌면 새 사진을 다시 시도한다.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return (
    <>
      {!src || failedSrc === src ? (
        <ContentImageFallback category={category} size={size} />
      ) : (
        <Image
          src={src}
          alt={alt}
          fill
          className={isWhole ? "object-contain" : "object-cover"}
          sizes={sizes}
          preload={isFirst}
          onError={() => setFailedSrc(src)}
        />
      )}
      <LinkPendingOverlay />
    </>
  );
}
