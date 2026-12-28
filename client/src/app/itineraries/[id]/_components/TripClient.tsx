"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef } from "react";

import { ItinerarySkeleton } from "@/app/itinerary/_components/ItinerarySkeleton";
import { DamiFace } from "@/components/DamiFace";
import { LoginPrompt } from "@/components/LoginPrompt";
import { PageHeading } from "@/components/PageHeading";
import { Button } from "@/components/ui/button";
import { useBlankMap } from "@/hooks/useBlankMap";
import { useItinerary } from "@/hooks/useItineraries";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";

import { TripView } from "./TripView";

/** 저장한 일정 하나. 받는 중, 비회원, 없음, 실패를 나누고, 받았으면 보거나 고친다. */
export function TripClient({ id }: { id: string }) {
  const { data, status, isFetching, refetch } = useItinerary(id);
  const viewRef = useRef<HTMLDivElement>(null);
  const hasFocusRef = useRef(false);

  useBlankMap("trip", status === "notFound" || status === "error");
  useEffect(() => () => useMapStageStore.getState().clearScene("trip"), []);

  // 처음 저장하고 옮겨 왔으면 만들던 것을 여기서 비운다. 누른 저장 버튼은 앞 화면과 함께
  // 사라졌으므로 초점도 받는다.
  useEffect(() => {
    const { phase, reset } = useItineraryDraftStore.getState();
    if (phase.status !== "saved" || phase.data.itineraryId !== id) return;
    reset();
    hasFocusRef.current = true;
  }, [id]);

  // 누른 버튼이 화면과 함께 사라졌을 때만 초점을 받는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 화면이 바뀔 때마다 본다
  useEffect(() => {
    if (hasFocusRef.current && document.activeElement === document.body) {
      viewRef.current?.focus({ preventScroll: true });
    }
  }, [status]);

  function renderView(): ReactNode {
    if (data && status === "ready") {
      return <TripView key={data.itineraryId} data={data} />;
    }
    switch (status) {
      case "guest":
        return (
          <div className="flex flex-col gap-7 px-4 pt-7 pb-16 md:px-8">
            <PageHeading title="저장한 일정" />
            <LoginPrompt
              text="로그인하면 저장한 일정이 보여요"
              next={`/itineraries/${id}`}
            />
          </div>
        );
      case "notFound":
        return (
          <Blocked title="지웠거나 없는 일정이에요">
            <Button asChild variant="outline">
              <Link href="/itineraries">저장한 일정 보기</Link>
            </Button>
          </Blocked>
        );
      case "error":
        return (
          <Blocked title="일정을 불러오지 못했어요" isError>
            {/* disabled로 끄면 누른 버튼에서 초점이 사라진다. */}
            <Button
              type="button"
              variant="outline"
              aria-disabled={isFetching}
              className="aria-disabled:opacity-50"
              onClick={() => {
                if (!isFetching) refetch();
              }}
            >
              {isFetching ? "불러오는 중" : "다시 시도"}
            </Button>
          </Blocked>
        );
      default:
        // 세션을 확인하는 동안 비회원에게는 CSS가 감춘다.
        return (
          <div className="member-only">
            <ItinerarySkeleton />
          </div>
        );
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 누르는 곳이 아니라 초점이 안에 있는지만 본다
    <div
      ref={viewRef}
      tabIndex={-1}
      onFocus={() => {
        hasFocusRef.current = true;
      }}
      onBlur={({ relatedTarget }) => {
        // 누른 버튼이 사라져 초점이 풀렸으면 옮겨 간 곳이 없다.
        if (relatedTarget) hasFocusRef.current = false;
      }}
      className="flex flex-1 flex-col outline-none"
    >
      {renderView()}
    </div>
  );
}

function Blocked({
  title,
  isError = false,
  children,
}: {
  title: string;
  isError?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-6 px-4 py-16 text-center md:py-24">
      <DamiFace mood="surprised" className="size-20 rounded-full" />
      <h1
        role={isError ? "alert" : undefined}
        className="text-[26px] leading-8 font-semibold tracking-[-0.025em]"
      >
        {title}
      </h1>
      {children}
    </div>
  );
}
