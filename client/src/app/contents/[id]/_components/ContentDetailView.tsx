"use client";

import Link from "next/link";
import { type ReactNode, useEffect } from "react";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { useRecentViews } from "@/hooks/useRecentViews";
import { isServiceRegion, regionPath } from "@/lib/regionPages";
import { cn } from "@/lib/utils";
import { townOf } from "@/lib/weekPicks";
import { CATEGORY_LABELS, type ContentDetail } from "@/types/content";
import { REGION_LABELS } from "@/types/region";

import { hasContentCoord } from "../_lib/contentCoord";
import { placePhotos } from "../_lib/placePhotos";
import { usePlaceScene } from "../_lib/usePlaceScene";
import { ContentGallery } from "./ContentGallery";
import { ContentSummary } from "./ContentSummary";
import { NearbyContents } from "./NearbyContents";
import { PlaceActionBar } from "./PlaceActionBar";
import { PlaceHeader } from "./PlaceHeader";
import { PlaceInfo } from "./PlaceInfo";
import { PlaceLocation } from "./PlaceLocation";
import { PlaceVisitors } from "./PlaceVisitors";

interface ContentDetailViewProps {
  content: ContentDetail;
  // 한국 날짜("YYYY-MM-DD").
  today: string;
  // 같은 지역의 다른 콘텐츠. 링크가 서버 HTML에 들어가도록 page.tsx가 만들어 넘긴다.
  moreContents?: ReactNode;
}

export function ContentDetailView({
  content,
  today,
  moreContents,
}: ContentDetailViewProps) {
  const { name, category, address, region, summary, visitorStats } = content;
  const { addView } = useRecentViews();
  usePlaceScene(content);

  // 콘텐츠 상세 진입 시(어느 경로로 들어왔든) 최근 본 콘텐츠로 기록한다.
  useEffect(() => {
    addView(content);
  }, [content, addView]);

  const hasCoord = hasContentCoord(content);
  const town = townOf(address);
  const tags = [
    ...(category ? [CATEGORY_LABELS[category]] : []),
    ...(content.indoor ? ["실내"] : []),
  ];

  return (
    // 내용이 짧아도 아래 버튼 줄이 화면 아래에 붙게 보이는 높이를 채운다. 위에 붙은 머리가
    // 초점을 가리지 않게 그만큼 띄운다.
    <main className="flex min-h-[calc(100dvh-var(--header-h)-var(--map-h)-var(--tabbar-h))] flex-col [&_:is(a,button)]:scroll-mt-20">
      <PlaceHeader content={content} />
      <ContentGallery
        photos={placePhotos(content)}
        name={name}
        category={category}
      />

      <div className="relative flex flex-col gap-7 bg-background px-4 pt-5 pb-8 max-md:-mt-5 max-md:rounded-t-[20px] md:px-5">
        <div>
          {tags.length > 0 && (
            <ul aria-label="분류" className="mb-2 flex gap-1.5">
              {tags.map((tag) => (
                <li
                  key={tag}
                  className="rounded-full bg-muted px-2.5 text-[13px] leading-6 font-medium"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}
          <h1
            tabIndex={-1}
            className="text-[26px] leading-[34px] font-semibold tracking-[-0.025em] outline-none [overflow-wrap:anywhere]"
          >
            {name}
          </h1>
          <p className="mt-0.5 text-[15px] leading-6 text-muted-foreground empty:hidden">
            {isServiceRegion(region) && (
              <Link
                href={regionPath(region)}
                // 글자 줄의 높이는 그대로 두고 누르는 자리만 넓힌다. 둘레에 누를 것이 없다.
                className={cn(
                  FOCUS_CLASS,
                  "relative rounded-sm underline-offset-3 after:absolute after:-inset-x-2 after:-inset-y-2.5 hover:text-foreground hover:underline",
                )}
              >
                {REGION_LABELS[region]}
              </Link>
            )}
            {town && ` ${town}`}
          </p>
          {summary?.trim() && (
            <div className="mt-5">
              <ContentSummary text={summary} />
            </div>
          )}
        </div>

        <PlaceInfo content={content} today={today} />
        <PlaceLocation address={address} hasCoord={hasCoord} />
        <NearbyContents content={content} />
        {moreContents}
        {visitorStats && (
          <PlaceVisitors
            stats={visitorStats}
            regionLabel={REGION_LABELS[region]}
          />
        )}
      </div>

      <PlaceActionBar content={content} hasCoord={hasCoord} />
    </main>
  );
}
