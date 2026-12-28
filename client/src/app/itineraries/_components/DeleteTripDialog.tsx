"use client";

import { type MouseEvent, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useDeleteItinerary } from "@/hooks/useItineraries";
import type { ItinerarySummary } from "@/types/itinerary";

interface DeleteTripDialogProps {
  // 닫히는 동안에도 문구가 남도록 닫은 뒤에도 그대로 준다.
  trip: ItinerarySummary | null;
  isOpen: boolean;
  onClose: () => void;
  onDeleted: () => void;
  // 창이 사라져 초점을 옮길 때.
  onClosed: () => void;
}

/** 저장한 일정을 지울지 묻고 지운다. 실패하면 연 채 알린다. */
export function DeleteTripDialog({
  trip,
  isOpen,
  onClose,
  onDeleted,
  onClosed,
}: DeleteTripDialogProps) {
  const deleteItinerary = useDeleteItinerary();
  const [isDeleting, setIsDeleting] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  async function handleDelete(event: MouseEvent) {
    // 누르면 바로 닫히는 버튼이라, 지운 뒤에 직접 닫는다.
    event.preventDefault();
    if (!trip || isDeleting) return;
    setIsDeleting(true);
    setHasFailed(false);
    try {
      await deleteItinerary(trip.itineraryId);
      onDeleted();
    } catch {
      setHasFailed(true);
    }
    setIsDeleting(false);
  }

  // 지우는 동안에는 `취소`와 Esc로도 닫지 않는다.
  function handleOpenChange(isOpening: boolean) {
    if (isOpening || isDeleting) return;
    setHasFailed(false);
    onClose();
  }

  return (
    <AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClosed();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>일정을 지울까요?</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            {`‘${trip?.title ?? ""}’ 일정을 지우면 되돌릴 수 없어요. 이 일정을 공유한 링크도 더는 열리지 않아요.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {hasFailed && (
          <p role="alert" className="text-sm text-destructive">
            지우지 못했어요. 잠시 후 다시 시도해 주세요.
          </p>
        )}
        <AlertDialogFooter>
          {/* disabled로 끄면 누른 버튼에서 초점이 사라진다. */}
          <AlertDialogCancel
            aria-disabled={isDeleting}
            className="aria-disabled:opacity-50"
          >
            취소
          </AlertDialogCancel>
          <AlertDialogAction
            aria-disabled={isDeleting}
            className="aria-disabled:opacity-50"
            onClick={handleDelete}
          >
            {isDeleting ? "지우는 중" : "지우기"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
