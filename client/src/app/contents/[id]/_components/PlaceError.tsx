"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

import { DamiFace } from "@/components/DamiFace";
import { NoMap } from "@/components/map/NoMap";
import { Button } from "@/components/ui/button";
import { usePlaceTrail } from "@/hooks/usePlaceTrail";

/** 장소를 받지 못했을 때. 다시 받으면 서버가 그린 상세로 바뀐다. */
export function PlaceError() {
  const router = useRouter();
  const { label, goBack } = usePlaceTrail();
  const [isRetrying, startRetry] = useTransition();
  const hasRetriedRef = useRef(false);

  useEffect(
    () => () => {
      // 받아서 누른 버튼이 사라졌으면 새 화면의 제목으로 초점을 옮긴다. 그사이 다른
      // 곳으로 옮긴 초점은 빼앗지 않는다.
      if (!hasRetriedRef.current || document.activeElement !== document.body) {
        return;
      }
      document.querySelector("h1")?.focus({ preventScroll: true });
    },
    [],
  );

  function handleRetry() {
    if (isRetrying) return;
    hasRetriedRef.current = true;
    startRetry(() => router.refresh());
  }

  return (
    <main className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center md:py-24">
      <NoMap />
      <DamiFace mood="surprised" className="size-20 rounded-full" />
      <div role="alert" className="mt-6">
        <h1 className="text-[26px] leading-8 font-semibold tracking-[-0.025em]">
          장소 정보를 불러오지 못했어요
        </h1>
      </div>
      <p className="mt-1.5 text-[15px] leading-6 text-muted-foreground">
        잠시 후 다시 시도해 주세요.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        <Button
          type="button"
          size="lg"
          // disabled로 끄면 누른 버튼에서 초점이 사라진다.
          aria-disabled={isRetrying}
          className="aria-disabled:opacity-50"
          onClick={handleRetry}
        >
          {isRetrying ? "불러오는 중" : "다시 시도"}
        </Button>
        <Button type="button" size="lg" variant="outline" onClick={goBack}>
          {label}
        </Button>
      </div>
    </main>
  );
}
