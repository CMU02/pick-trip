"use client";

import { type ReactNode, useState } from "react";

import { useBasket } from "@/hooks/useBasket";
import { useMediaQuery } from "@/hooks/useMediaQuery";

import { BasketDrawer } from "./BasketDrawer";
import { BasketFab } from "./BasketFab";
import { BasketPanel } from "./BasketPanel";
import { BASKET_LAYOUT_CLASS, WIDE_QUERY } from "./BrowseSkeleton";

interface BasketLayoutProps {
  children: ReactNode;
}

// 목록 옆에 붙는 바구니(넓은 화면의 오른쪽 패널, 좁은 화면의 버튼과 서랍). 찜한 콘텐츠
// 화면이 쓴다.
export function BasketLayout({ children }: BasketLayoutProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const { items, remove, setPriority, clear } = useBasket();
  const isWide = useMediaQuery(WIDE_QUERY);
  // 넓어지면 오른쪽 카드가 대신한다. 닫아 두지 않으면 다시 좁힐 때 저절로 열린다.
  if (isWide && isDrawerOpen) setIsDrawerOpen(false);

  const basketProps = {
    items,
    onRemove: remove,
    onSetPriority: setPriority,
    onClear: clear,
  };

  return (
    <>
      <div className={BASKET_LAYOUT_CLASS}>
        <div className="@container min-w-0">{children}</div>

        <aside aria-label="바구니 미리보기" className="hidden lg:block">
          <BasketPanel {...basketProps} />
        </aside>
      </div>

      <BasketFab count={items.length} onOpen={() => setIsDrawerOpen(true)} />
      <BasketDrawer
        {...basketProps}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
      />
    </>
  );
}
