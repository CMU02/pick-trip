"use client";

import { Dialog } from "radix-ui";

import {
  BasketAction,
  BasketCount,
  BasketList,
  basketNote,
  ClearButton,
} from "@/components/BasketItems";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { BasketItem, BasketPriority } from "@/types/basket";

interface BasketDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: BasketItem[];
  onRemove: (contentId: string) => void;
  onSetPriority: (contentId: string, priority: BasketPriority | null) => void;
  onClear: () => void;
  canGenerate: boolean;
  /** 없으면 주된 버튼이 "바구니 보기"가 된다. */
  onGenerate?: () => void;
}

// 좁은 화면에서 아래에서 올라오는 바구니.
export function BasketDrawer({
  isOpen,
  onClose,
  items,
  onRemove,
  onSetPriority,
  onClear,
  canGenerate,
  onGenerate,
}: BasketDrawerProps) {
  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay
          data-testid="basket-drawer-backdrop"
          className="fixed inset-0 z-50 bg-black/40 duration-200 motion-reduce:animate-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[80dvh] w-full max-w-[640px] flex-col rounded-t-xl bg-background shadow-lg outline-none duration-200 motion-reduce:animate-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom">
          <div className="flex-none px-4 pt-3 pb-2">
            <div className="flex min-h-11 items-center gap-2">
              <Dialog.Title className="text-base leading-6 font-semibold">
                바구니
              </Dialog.Title>
              <BasketCount count={items.length} />
              {items.length > 0 && <ClearButton onClear={onClear} />}
              <Dialog.Close
                aria-label="바구니 닫기"
                className={cn(
                  FOCUS_CLASS,
                  "-mr-2 flex size-11 flex-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted",
                  items.length === 0 && "ml-auto",
                )}
              >
                <Icon name="close" size={18} />
              </Dialog.Close>
            </div>
            <Dialog.Description className="text-sm leading-5 text-muted-foreground">
              {basketNote(items.length)}
            </Dialog.Description>
          </div>

          {items.length > 0 && (
            <BasketList
              items={items}
              onRemove={onRemove}
              onSetPriority={onSetPriority}
              className="px-4 pb-2"
            />
          )}

          <div className="mt-2 flex-none border-t border-border bg-sidebar px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <BasketAction canGenerate={canGenerate} onGenerate={onGenerate} />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
