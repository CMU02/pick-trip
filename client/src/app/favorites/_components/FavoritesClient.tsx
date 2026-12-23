"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";

import { BasketLayout } from "@/components/BasketLayout";
import {
  BrowseSkeleton,
  PLACE_GRID_CLASS,
  PlaceSkeletons,
} from "@/components/BrowseSkeleton";
import { PageHeading } from "@/components/PageHeading";
import { RecommendedCard } from "@/components/RecommendedCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useFavorites } from "@/hooks/useFavorites";
import { sortByRecentlyFavorited } from "@/lib/favorites";
import { ALL_REGIONS_QUERY } from "@/types/region";

// 비로그인 직접 접근 가드. DashboardClient/ForYouClient와 동일한 리다이렉트 패턴이다.
export function FavoritesClient() {
  const { status } = useAuth();
  const router = useRouter();
  const { items, isLoading, isError, refetch } = useFavorites();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/");
    }
  }, [status, router]);

  if (status === "unauthenticated") return null;
  // 세션을 확인하는 동안의 자리표시. 비회원에게는 CSS(.member-only)가 감춘다.
  if (status === "loading") {
    return (
      <div className="member-only">
        <BrowseSkeleton hasFilter={false} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-7 md:gap-9">
      <PageHeading
        title="찜한 콘텐츠"
        description={
          isLoading || isError || items.length === 0
            ? "마음에 드는 곳을 찜하면 여기에 모여요."
            : `마음에 들어 찜해 둔 곳이 ${items.length}곳 있어요.`
        }
      />
      <BasketLayout
        generateHref={`/select/conditions?regions=${ALL_REGIONS_QUERY}`}
      >
        <h2 className="sr-only">장소 목록</h2>
        {isLoading ? (
          <div data-testid="favorites-loading" className={PLACE_GRID_CLASS}>
            <PlaceSkeletons count={6} />
          </div>
        ) : isError ? (
          <Note text="찜한 콘텐츠를 불러오지 못했어요" role="alert">
            <Button variant="outline" onClick={() => refetch()}>
              다시 시도
            </Button>
          </Note>
        ) : items.length === 0 ? (
          <Note text="아직 찜한 콘텐츠가 없어요">
            <Button asChild variant="outline">
              <Link href="/explore">둘러보러 가기</Link>
            </Button>
          </Note>
        ) : (
          <div className={PLACE_GRID_CLASS}>
            {sortByRecentlyFavorited(items).map((content) => (
              <RecommendedCard
                key={content.id}
                content={content}
                detailHref={`/contents/${content.id}?from=favorites`}
              />
            ))}
          </div>
        )}
      </BasketLayout>
    </div>
  );
}

function Note({
  text,
  role,
  children,
}: {
  text: string;
  role?: "alert";
  children: ReactNode;
}) {
  return (
    <div
      role={role}
      className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border px-6 py-12 text-center"
    >
      <p className="text-base leading-6 font-medium">{text}</p>
      {children}
    </div>
  );
}
