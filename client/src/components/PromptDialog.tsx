"use client";

import {
  type ComponentProps,
  type MouseEvent,
  useEffect,
  useEffectEvent,
  useRef,
} from "react";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// 창을 연 버튼을 두 번 누른 손가락이 막 올라온 창의 버튼이나 바깥을 누르지 않게 한다.
const DOUBLE_TAP_MS = 350;

interface CloseWatcherLike {
  onclose: (() => void) | null;
  destroy: () => void;
}

// 안드로이드 Chrome에서 뒤로 가면 앞 화면으로 옮기지 않고 창만 닫는다. 이 기능이 없는
// 브라우저에서는 화면을 옮기며 닫힌다.
function useCloseOnBack(onBack: () => void) {
  const handleBack = useEffectEvent(onBack);
  useEffect(() => {
    const { CloseWatcher } = window as {
      CloseWatcher?: new () => CloseWatcherLike;
    };
    if (!CloseWatcher) return;
    let watcher: CloseWatcherLike;
    // 한 번 닫으면 끝나므로, 닫히지 않고 남은 창을 위해 다시 만든다.
    const watch = () => {
      watcher = new CloseWatcher();
      watcher.onclose = () => {
        watch();
        handleBack();
      };
    };
    watch();
    return () => watcher.destroy();
  }, []);
}

interface PromptDialogProps {
  isOpen: boolean;
  // Esc, 바깥 누르기, 뒤로 가기.
  onClose: () => void;
  onCloseAutoFocus: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
  children: React.ReactNode;
}

/** 넓은 화면에서는 가운데에, 좁은 화면에서는 아래에서 올라오는 묻는 창. */
export function PromptDialog({
  isOpen,
  onClose,
  onCloseAutoFocus,
  children,
}: PromptDialogProps) {
  const openedAtRef = useRef(0);
  const isJustOpened = () =>
    performance.now() - openedAtRef.current < DOUBLE_TAP_MS;

  function handleClickCapture(event: MouseEvent) {
    if (!isJustOpened()) return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          openedAtRef.current = performance.now();
          // 버튼에 초점을 두면 이어 누른 Enter가 답이 된다. 창이 받고 내용을 읽어 준다.
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus();
          }
        }}
        onCloseAutoFocus={onCloseAutoFocus}
        onClickCapture={handleClickCapture}
        onPointerDownOutside={(event) => {
          if (isJustOpened()) event.preventDefault();
        }}
        className={cn(
          "max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto overscroll-contain",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[92dvh] max-md:w-full max-md:max-w-none max-md:translate-none max-md:rounded-b-none max-md:px-5 max-md:pb-[max(20px,env(safe-area-inset-bottom))] max-md:duration-200",
          "motion-safe:max-md:data-open:zoom-in-100 motion-safe:max-md:data-open:slide-in-from-bottom motion-safe:max-md:data-closed:zoom-out-100 motion-safe:max-md:data-closed:slide-out-to-bottom",
        )}
      >
        <CloseOnBack onBack={onClose} />
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** 뒤로 가면 창만 닫는다. 창 안에 두어 창이 떠 있는 동안에만 살게 한다. */
export function CloseOnBack({ onBack }: { onBack: () => void }) {
  useCloseOnBack(onBack);
  return null;
}
