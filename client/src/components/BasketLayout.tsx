"use client";

import { type ReactNode, useState } from "react";

import { useBasket } from "@/hooks/useBasket";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import type { Content } from "@/types/content";

import { BasketDrawer } from "./BasketDrawer";
import { BasketFab } from "./BasketFab";
import { BasketPanel } from "./BasketPanel";
import { BrowseMap } from "./BrowseMap";
import { BASKET_LAYOUT_CLASS, WIDE_QUERY } from "./BrowseSkeleton";

interface BasketLayoutProps {
  children: ReactNode;
  /** 목록에 보이는 장소. 주면 바구니 위에 지도를 붙인다. */
  places?: Content[];
}

// 콘텐츠 그리드/카드 화면에 공통으로 붙는 바구니 UI(데스크톱 우측 패널 +
// 모바일 하단 FAB/드로어) 레이아웃. /explore, /contents, /dashboard/for-you,
// /favorites가 공유한다.
export function BasketLayout({ children, places }: BasketLayoutProps) {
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
          <BasketPanel
            {...basketProps}
            map={places && <BrowseMap places={places} basket={items} />}
          />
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
