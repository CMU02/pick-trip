import type { ReactNode } from "react";

interface PageHeadingProps {
  title: string;
  description?: ReactNode;
  /** 제목 오른쪽(좁은 화면에서는 아래)에 두는 버튼이나 지역 선택. */
  children?: ReactNode;
}

/** 화면 맨 위 제목. 화면마다 h1은 이것 하나만 둔다. */
export function PageHeading({
  title,
  description,
  children,
}: PageHeadingProps) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8">
      <div className="min-w-0">
        {/* 누른 버튼이 사라지면 초점을 이 제목으로 옮긴다. */}
        <h1
          tabIndex={-1}
          className="text-[26px] leading-8 font-semibold tracking-[-0.025em] outline-none md:text-[30px] md:leading-9"
        >
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 text-[15px] leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {children && (
        <div className="flex flex-none flex-wrap items-center gap-2">
          {children}
        </div>
      )}
    </div>
  );
}

/** 사이드바·헤더 아래 본문의 너비와 여백. 화면마다 같은 선에서 시작하게 한다. */
export const PAGE_CLASS =
  "mx-auto w-full max-w-[1104px] px-4 pt-7 pb-16 md:px-8 md:pt-12";
