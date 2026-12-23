"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { ContentImage } from "@/components/ContentImage";
import { PageHeading } from "@/components/PageHeading";
import {
  CARD_CLASS,
  CARD_HEAD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { useFavorites } from "@/hooks/useFavorites";
import { useSavedItineraries } from "@/hooks/useSavedItineraries";
import { sortByRecentlyFavorited } from "@/lib/favorites";
import { cn } from "@/lib/utils";
import { WithdrawSection } from "./WithdrawSection";

const PROVIDER_LABELS: Record<string, string> = {
  KAKAO: "카카오",
  GOOGLE: "구글",
};

const FAVORITES_PREVIEW_COUNT = 4;

function formatJoinedDate(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(iso));
}

// 비로그인 직접 접근 가드. DashboardClient 등 다른 보호 라우트와 동일한 패턴이다.
export function MyPageClient() {
  const { status, user } = useAuth();
  const router = useRouter();
  const { items: savedItems } = useSavedItineraries();
  const { items: favoriteItems } = useFavorites();
  const { items: basketItems } = useBasket();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/");
    }
  }, [status, router]);

  if (status === "unauthenticated" || status === "loading" || !user) {
    return null;
  }

  const links = [
    {
      label: "내 여행",
      value: `${savedItems.length}개`,
      hint: "저장한 일정 보기",
      href: "/itineraries",
    },
    {
      label: "찜한 콘텐츠",
      value: `${favoriteItems.length}개`,
      hint: "찜한 장소 모아보기",
      href: "/favorites",
    },
    {
      label: "여행 바구니",
      value: `${basketItems.length}개`,
      hint: "담은 콘텐츠 확인",
      href: "/basket",
    },
  ];

  // /favorites 페이지와 동일하게 최근 찜한 순으로 보여준다.
  const favoritesPreview = sortByRecentlyFavorited(favoriteItems).slice(
    0,
    FAVORITES_PREVIEW_COUNT,
  );
  const provider = PROVIDER_LABELS[user.provider] ?? user.provider;
  const profile = [
    ...(user.email ? [{ term: "이메일", value: user.email }] : []),
    { term: "연동 계정", value: provider },
    { term: "가입일", value: formatJoinedDate(user.createdAt) },
  ];

  return (
    <>
      <PageHeading title="마이페이지" />

      {/* 좁은 화면은 계정, 바로가기, 찜, 탈퇴 순서로 쌓고, 넓으면 바로가기를 오른쪽에 둔다. */}
      <div className="mt-8 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_348px] lg:gap-x-8">
        <section className={cn(CARD_CLASS, "lg:col-start-1")}>
          <div className="flex items-center gap-4 p-5">
            <span
              aria-hidden="true"
              className="flex size-12 flex-none items-center justify-center rounded-full bg-muted text-lg font-semibold"
            >
              {user.nickname[0]}
            </span>
            <p className="min-w-0 text-xl leading-7 font-semibold break-words">
              {user.nickname}
            </p>
          </div>
          <dl className="divide-y divide-border border-t border-border px-5 text-sm leading-5">
            {profile.map(({ term, value }) => (
              <div key={term} className="flex justify-between gap-4 py-3">
                <dt className="flex-none text-muted-foreground">{term}</dt>
                <dd className="min-w-0 text-right font-medium break-all">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <ul
          className={cn(
            CARD_CLASS,
            "divide-y divide-border lg:col-start-2 lg:row-span-3 lg:row-start-1",
          )}
        >
          {links.map((link) => (
            <li key={link.label}>
              <Link
                href={link.href}
                className={cn(
                  FOCUS_CLASS,
                  "flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-accent focus-visible:-outline-offset-2",
                )}
              >
                <span className="min-w-0">
                  <span className="block text-[15px] leading-6 font-medium">
                    {link.label}
                  </span>
                  <span className="block text-[13px] leading-5 text-muted-foreground">
                    {link.hint}
                  </span>
                </span>
                <span className="flex-none text-xl leading-7 font-semibold tabular-nums">
                  {link.value}
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <section className={cn(CARD_CLASS, "@container lg:col-start-1")}>
          <div
            className={cn(
              CARD_HEAD_CLASS,
              "justify-between border-b border-border",
            )}
          >
            <h2 className="text-base leading-6 font-semibold">찜한 콘텐츠</h2>
            {favoriteItems.length > FAVORITES_PREVIEW_COUNT && (
              <Link href="/favorites" className={SMALL_BUTTON_CLASS}>
                더보기 →
              </Link>
            )}
          </div>

          {favoriteItems.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
              <Icon name="heart" size={24} className="text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                아직 찜한 콘텐츠가 없습니다
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-4 p-5 @sm:p-6 @xl:grid-cols-4">
              {favoritesPreview.map((content) => (
                <li key={content.id} className="min-w-0">
                  <Link
                    href={`/contents/${content.id}?from=favorites`}
                    className={cn(FOCUS_CLASS, "group block rounded-lg")}
                  >
                    <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-muted">
                      <ContentImage
                        src={content.imageUrl}
                        alt={content.name}
                        category={content.category}
                        size="md"
                        sizes="(max-width: 640px) 50vw, 25vw"
                      />
                    </div>
                    <p className="mt-2 truncate text-sm leading-5 font-medium group-hover:underline">
                      {content.name}
                    </p>
                    <p className="truncate text-[13px] leading-5 text-muted-foreground">
                      {content.address}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="lg:col-start-1">
          <WithdrawSection />
        </div>
      </div>
    </>
  );
}
