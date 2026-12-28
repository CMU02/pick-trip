"use client";

import { MapsIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { LinkPendingOverlay } from "@/components/LinkPending";
import { useItineraryDetail } from "@/hooks/useItineraries";
import { useTripPhoto } from "@/hooks/useTripPhoto";
import { tripBadge } from "@/lib/savedTrips";
import { cn } from "@/lib/utils";
import type { ItinerarySummary } from "@/types/itinerary";

interface TripPhotoProps {
  summary: ItinerarySummary;
  // "YYYY-MM-DD"
  today: string;
  // next/image sizes 힌트.
  sizes: string;
  hasBadge?: boolean;
  // 크기와 둥글기는 부모가 정한다.
  className?: string;
}

/** 저장한 일정의 사진과 배지. 화면에 가까워지면 일정의 상세를 받아 사진을 찾는다. */
export function TripPhoto({
  summary,
  today,
  sizes,
  hasBadge = true,
  className,
}: TripPhotoProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);
  // 실패한 주소를 기억해, 사진이 바뀌면 다시 시도한다.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const photo = useTripPhoto(useItineraryDetail(summary, isNear));
  const badge = hasBadge ? tripBadge(summary, today) : null;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === "undefined") {
      setIsNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setIsNear(true);
        observer.disconnect();
      },
      { rootMargin: "300px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={cn("relative overflow-hidden bg-muted", className)}
    >
      {photo && photo !== failedSrc && (
        <div className="absolute inset-0 transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.04]">
          <Image
            src={photo}
            alt=""
            fill
            sizes={sizes}
            className="object-cover"
            onError={() => setFailedSrc(photo)}
          />
        </div>
      )}
      {(photo === null || (photo && photo === failedSrc)) && (
        <HugeiconsIcon
          icon={MapsIcon}
          size={22}
          aria-hidden="true"
          className="absolute inset-0 m-auto text-muted-foreground"
        />
      )}
      <LinkPendingOverlay />
      {badge && (
        <span
          className={cn(
            "absolute top-2.5 left-2.5 inline-flex h-[22px] items-center rounded-full border px-2 text-xs font-medium whitespace-nowrap",
            badge.isPast
              ? "border-border bg-background text-muted-foreground"
              : "border-transparent bg-primary text-primary-foreground",
          )}
        >
          {badge.label}
        </span>
      )}
    </div>
  );
}
