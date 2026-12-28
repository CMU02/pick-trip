"use client";

import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { DamiFace } from "@/components/DamiFace";
import { LinkPendingSpinner } from "@/components/LinkPending";
import { LoginPrompt } from "@/components/LoginPrompt";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useBlankMap } from "@/hooks/useBlankMap";
import { useItineraries } from "@/hooks/useItineraries";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { useToday } from "@/hooks/useToday";
import { splitTrips } from "@/lib/savedTrips";
import { cn } from "@/lib/utils";
import { showNotice } from "@/stores/noticeStore";
import type { ItinerarySummary } from "@/types/itinerary";

import { useTripPreview } from "../_lib/useTripPreview";
import { DeleteTripDialog } from "./DeleteTripDialog";
import { SavedTripCard, tripLinkId } from "./SavedTripCard";

// 훑고 지나가는 카드마다 상세와 길찾기를 부르지 않게 기다리는 시간.
const PREVIEW_DELAY_MS = 250;

const TABS = [
  {
    key: "upcoming",
    label: "다가오는 여행",
    emptyText: "다가오는 여행이 없어요",
  },
  { key: "past", label: "지난 여행", emptyText: "지난 여행이 없어요" },
] as const;

interface DeleteRequest {
  // 물은 회원.
  uid: string | undefined;
  trip: ItinerarySummary;
  // 지우고 나서 초점을 받을 카드.
  nextId: string | null;
  button: HTMLElement;
}

export function SavedTripsClient() {
  const uid = useAuth().user?.uid;
  const { items, status, isFetching, refetch } = useItineraries();
  const [request, setRequest] = useState<DeleteRequest | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  // 다른 탭에서 회원이 바뀌면 닫는다. 그 회원으로 돌아와도 다시 열지 않는다.
  if (isAsking && request?.uid !== uid) setIsAsking(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isDeleted = useRef(false);
  const isRetrying = useRef(false);

  const isEmpty = status === "ready" && items.length === 0;
  useBlankMap("saved", isEmpty || status === "error");

  // 다시 받으면 누른 `다시 시도`가 사라진다. 그새 다른 곳으로 간 초점은 끌어오지 않는다.
  useEffect(() => {
    if (status === "error" || !isRetrying.current) return;
    isRetrying.current = false;
    if (document.activeElement === document.body) headingRef.current?.focus();
  }, [status]);

  function handleRetry() {
    if (isFetching) return;
    isRetrying.current = true;
    refetch();
  }

  function handleAskDelete(next: Omit<DeleteRequest, "uid">) {
    isDeleted.current = false;
    setRequest({ ...next, uid });
    setIsAsking(true);
  }

  function handleDeleted() {
    isDeleted.current = true;
    setIsAsking(false);
    showNotice("일정을 지웠어요");
  }

  function handleClosed() {
    const target = isDeleted.current
      ? document.getElementById(tripLinkId(request?.nextId ?? ""))
      : request?.button;
    // 묻는 동안 목록이 바뀌어 돌아갈 곳이 사라졌을 수도 있다.
    (target?.isConnected ? target : headingRef.current)?.focus();
  }

  return (
    <>
      <header className="flex min-h-[60px] flex-none items-center gap-1 border-b border-border px-4 py-2 md:px-5">
        <Link
          href="/mypage"
          aria-label="내 정보로 돌아가기"
          className={cn(
            FOCUS_CLASS,
            "-ml-3 inline-flex size-11 flex-none items-center justify-center rounded-md transition-colors hover:bg-accent md:hidden",
          )}
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} strokeWidth={2} />
        </Link>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 flex-1 text-lg font-semibold outline-none"
        >
          저장한 일정
        </h1>
      </header>
      <div className="px-4 pt-[18px] pb-7 md:px-5">
        {status === "loading" && <ListSkeleton />}
        {status === "guest" && (
          <LoginPrompt
            text="로그인하면 저장한 일정이 보여요"
            next="/itineraries"
          />
        )}
        {status === "error" && (
          <StateNote
            role="alert"
            title="저장한 일정을 불러오지 못했어요"
            text="일정은 그대로 남아 있어요. 잠시 뒤 다시 시도해 주세요."
          >
            <Button
              type="button"
              variant="outline"
              aria-disabled={isFetching}
              className="aria-disabled:opacity-50"
              onClick={handleRetry}
            >
              다시 시도
            </Button>
          </StateNote>
        )}
        {isEmpty && (
          <StateNote
            title="아직 저장한 일정이 없어요"
            text="가고 싶은 곳을 바구니에 담으면 일정으로 만들어 드려요."
          >
            <Button asChild>
              <Link href="/explore">
                장소 둘러보기
                <LinkPendingSpinner />
              </Link>
            </Button>
          </StateNote>
        )}
        {status === "ready" && !isEmpty && (
          <TripList trips={items} onAskDelete={handleAskDelete} />
        )}
      </div>

      <DeleteTripDialog
        // 앞 회원이 지우던 것과 그 실패가 다음 회원의 창에 남지 않게 한다.
        key={uid}
        trip={request?.trip ?? null}
        isOpen={isAsking}
        onClose={() => setIsAsking(false)}
        onDeleted={handleDeleted}
        onClosed={handleClosed}
      />
    </>
  );
}

interface TripListProps {
  // 하나 이상이다.
  trips: ItinerarySummary[];
  onAskDelete: (request: Omit<DeleteRequest, "uid">) => void;
}

function TripList({ trips, onAskDelete }: TripListProps) {
  const today = useToday();
  const groups = splitTrips(trips, today);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>(() =>
    groups.upcoming.length > 0 ? "upcoming" : "past",
  );
  const [previewId, setPreviewId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isMobile = useIsMobile();

  const shown = groups[tab];
  // 고른 카드가 없거나 지워졌으면 첫 카드다.
  const previewed =
    shown.find((trip) => trip.itineraryId === previewId) ?? shown[0] ?? null;
  const shownId = useTripPreview(isMobile ? null : previewed);

  useEffect(() => () => clearTimeout(timer.current), []);

  function handlePreview(id: string) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPreviewId(id), PREVIEW_DELAY_MS);
  }

  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: 폼의 입력 묶음이 아니라 보기를 고르는 버튼 묶음이다 */}
      <div
        role="group"
        aria-label="여행 시기"
        className="mb-3.5 flex flex-wrap gap-2"
      >
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => {
              clearTimeout(timer.current);
              setPreviewId(null);
              setTab(key);
            }}
            className={cn(
              FOCUS_CLASS,
              "inline-flex h-9 items-center gap-1.5 rounded-full border border-input bg-background px-3.5 text-[13px] leading-5 font-medium whitespace-nowrap tabular-nums transition-colors hover:bg-accent max-md:h-11 pointer-coarse:h-11 aria-pressed:border-primary aria-pressed:bg-primary/8 aria-pressed:text-primary",
            )}
          >
            {label} <span>{groups[key].length}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="py-14 text-center text-sm text-muted-foreground">
          {TABS.find(({ key }) => key === tab)?.emptyText}
        </p>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {shown.map((trip, index) => (
            <SavedTripCard
              key={trip.itineraryId}
              trip={trip}
              today={today}
              index={index}
              isShown={trip.itineraryId === shownId}
              onPreview={() => handlePreview(trip.itineraryId)}
              onAskDelete={(button) =>
                onAskDelete({
                  trip,
                  nextId: shown[index + 1]?.itineraryId ?? null,
                  button,
                })
              }
            />
          ))}
        </ul>
      )}
    </>
  );
}

function ListSkeleton() {
  return (
    <div role="status" className="member-only">
      <span className="sr-only">저장한 일정을 불러오고 있어요</span>
      <div className="flex flex-col gap-3.5">
        {["first", "second", "third"].map((key) => (
          <div
            key={key}
            className="h-[262px] animate-pulse rounded-xl bg-muted motion-reduce:animate-none md:h-[140px]"
          />
        ))}
      </div>
    </div>
  );
}

function StateNote({
  role,
  title,
  text,
  children,
}: {
  role?: "alert";
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div
      role={role}
      className="mx-auto flex max-w-[360px] flex-col items-center px-4 py-14 text-center"
    >
      <DamiFace className="w-[72px] rounded-full" />
      <h2 className="mt-4 text-base leading-6 font-semibold">{title}</h2>
      <p className="mt-1.5 mb-5 text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
