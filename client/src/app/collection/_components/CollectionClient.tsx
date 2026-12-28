"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { DamiFace } from "@/components/DamiFace";
import { LoginPrompt } from "@/components/LoginPrompt";
import { RetryNote } from "@/components/RetryNote";
import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { useFavorites } from "@/hooks/useFavorites";
import { useItineraries } from "@/hooks/useItineraries";
import { useRecentViews } from "@/hooks/useRecentViews";
import { sortByRecentlyFavorited } from "@/lib/favorites";
import { cn } from "@/lib/utils";

import { PlaceGrid, RecentList, SavedList } from "./CollectionLists";

const PREVIEW_COUNT = 6;
const RECENT_COUNT = 10;

const ACTION =
  "inline-flex min-h-11 items-center justify-center rounded-[10px] border border-border px-4 text-sm font-bold outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60";

const ENTER =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-[560ms] motion-safe:ease-[cubic-bezier(.22,1,.36,1)] motion-safe:fill-mode-both";

function Heading() {
  return (
    <header className={ENTER}>
      <h1
        tabIndex={-1}
        className="text-[28px] font-extrabold tracking-tight outline-none md:text-[32px]"
      >
        모아보기
      </h1>
      <p className="mt-2 text-[15px] text-muted-foreground">
        담은 곳과 찜한 곳, 최근 본 곳, 저장한 일정을 한곳에서 봐요.
      </p>
    </header>
  );
}

// 세션을 확인하는 동안의 자리표시. 비회원에게는 CSS(.member-only)가 감춘다.
function Placeholder() {
  return (
    <div className="member-only" aria-hidden="true">
      <div className="h-9 w-36 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
      <div className="mt-3 h-5 w-full max-w-sm animate-pulse rounded bg-muted motion-reduce:animate-none" />
      <div className="mt-10 h-48 animate-pulse rounded-[14px] bg-muted motion-reduce:animate-none" />
    </div>
  );
}

function LoadingBlock({ text }: { text: string }) {
  return (
    <div
      role="status"
      className="h-40 animate-pulse rounded-[14px] bg-muted motion-reduce:animate-none"
    >
      <span className="sr-only">{text}</span>
    </div>
  );
}

function EmptyNote({
  text,
  links,
}: {
  text: string;
  links: [string, string][];
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[14px] border border-border px-4 py-4">
      <p className="mr-auto text-[15px] text-muted-foreground">{text}</p>
      {links.map(([href, label]) => (
        <Link key={href} href={href} className={ACTION}>
          {label}
        </Link>
      ))}
    </div>
  );
}

function Section({
  id,
  title,
  count,
  moreHref,
  order,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  moreHref?: string;
  order: number;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn("scroll-mt-[calc(var(--header-h)+16px)]", ENTER)}
      style={{ animationDelay: `${order * 70}ms` }}
    >
      <div className="mb-3 flex min-h-11 items-center gap-2">
        <h2
          id={`${id}-title`}
          tabIndex={-1}
          className="rounded-sm text-xl font-extrabold tracking-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
        >
          {title}
        </h2>
        {count !== undefined && (
          <span className="text-[15px] text-muted-foreground">{count}</span>
        )}
        {moreHref && (
          <Link
            href={moreHref}
            aria-label={`${title} 모두 보기`}
            className="-mr-2 ml-auto inline-flex min-h-11 items-center rounded-[10px] px-2 text-sm font-bold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            모두 보기
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export function CollectionClient() {
  const { status } = useAuth();
  const basket = useBasket();
  const favorites = useFavorites();
  const recent = useRecentViews();
  const saved = useItineraries();

  if (status === "unauthenticated") {
    return (
      <>
        <Heading />
        <div className="mt-8">
          <LoginPrompt
            text="로그인하면 모아보기를 쓸 수 있어요"
            next="/collection"
          />
        </div>
      </>
    );
  }
  // 저장소를 읽기 전에 그리면 빈 안내가 잠깐 비친다.
  if (status === "loading" || !basket.hydrated || !recent.hydrated) {
    return <Placeholder />;
  }

  const basketContents = basket.items.map((item) => item.content);
  const favoriteContents = sortByRecentlyFavorited(favorites.items);
  const recentContents = recent.items
    .slice(0, RECENT_COUNT)
    .map((view) => view.content);
  const favoriteCount =
    favorites.isLoading || favorites.isError
      ? undefined
      : favoriteContents.length;
  const savedCount = saved.status === "ready" ? saved.items.length : undefined;

  const isAllEmpty =
    favoriteCount === 0 &&
    basketContents.length === 0 &&
    recentContents.length === 0 &&
    savedCount === 0;

  if (isAllEmpty) {
    return (
      <>
        <Heading />
        <div
          className={cn(
            "mt-8 flex flex-col items-center gap-4 rounded-[14px] border border-border px-4 py-12 text-center",
            ENTER,
          )}
        >
          <DamiFace className="size-20" />
          <p className="text-[15px] text-muted-foreground">
            아직 모은 곳이 없어요
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/chat" className={ACTION}>
              담이에게 추천받기
            </Link>
            <Link href="/explore" className={ACTION}>
              직접 둘러보기
            </Link>
          </div>
        </div>
      </>
    );
  }

  const anchors = [
    { id: "basket", label: "담은 곳", count: basketContents.length },
    { id: "favorites", label: "찜한 곳", count: favoriteCount },
    { id: "recent", label: "최근 본 곳", count: recentContents.length },
    { id: "itineraries", label: "저장한 일정", count: savedCount },
  ];

  return (
    <>
      <Heading />
      <nav
        aria-label="모아보기 묶음"
        className={cn(
          "-mx-1 mt-5 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          ENTER,
        )}
      >
        {anchors.map((anchor) => (
          <a
            key={anchor.id}
            href={`#${anchor.id}`}
            className={cn(ACTION, "shrink-0 gap-1.5 whitespace-nowrap")}
          >
            {/* 낭독할 때 이름과 개수가 붙지 않게 공백을 남긴다. */}
            {`${anchor.label} `}
            {anchor.count !== undefined && (
              <span className="font-normal text-muted-foreground">
                {anchor.count}
              </span>
            )}
          </a>
        ))}
      </nav>

      <div className="@container mt-8 flex flex-col gap-10">
        <Section
          id="basket"
          title="담은 곳"
          count={basketContents.length}
          moreHref="/basket"
          order={1}
        >
          {basketContents.length === 0 ? (
            <EmptyNote
              text="아직 담은 곳이 없어요"
              links={[
                ["/chat", "담이에게 추천받기"],
                ["/explore", "직접 둘러보기"],
              ]}
            />
          ) : (
            <PlaceGrid contents={basketContents.slice(0, PREVIEW_COUNT)} />
          )}
        </Section>

        <Section
          id="favorites"
          title="찜한 곳"
          count={favoriteCount}
          moreHref="/favorites"
          order={2}
        >
          {favorites.isLoading ? (
            <LoadingBlock text="찜한 곳을 불러오고 있어요" />
          ) : favorites.isError ? (
            <RetryNote
              text="찜한 곳을 불러오지 못했어요"
              onRetry={() => favorites.refetch()}
              headingId="favorites-title"
              buttonClassName={ACTION}
            />
          ) : favoriteContents.length === 0 ? (
            <EmptyNote
              text="아직 찜한 곳이 없어요"
              links={[["/explore", "마음에 드는 곳 찾기"]]}
            />
          ) : (
            <PlaceGrid contents={favoriteContents.slice(0, PREVIEW_COUNT)} />
          )}
        </Section>

        <Section
          id="recent"
          title="최근 본 곳"
          count={recentContents.length}
          order={3}
        >
          {recentContents.length === 0 ? (
            <EmptyNote
              text="아직 본 곳이 없어요"
              links={[["/explore", "둘러보러 가기"]]}
            />
          ) : (
            <RecentList contents={recentContents} />
          )}
        </Section>

        <Section
          id="itineraries"
          title="저장한 일정"
          count={savedCount}
          moreHref="/itineraries"
          order={4}
        >
          {saved.status === "error" ? (
            <RetryNote
              text="저장한 일정을 불러오지 못했어요"
              onRetry={saved.refetch}
              isBusy={saved.isFetching}
              headingId="itineraries-title"
              buttonClassName={ACTION}
            />
          ) : saved.status !== "ready" ? (
            <LoadingBlock text="저장한 일정을 불러오고 있어요" />
          ) : saved.items.length === 0 ? (
            <EmptyNote
              text="아직 저장한 일정이 없어요"
              links={[["/chat", "담이와 일정 만들기"]]}
            />
          ) : (
            <SavedList items={saved.items.slice(0, PREVIEW_COUNT)} />
          )}
        </Section>
      </div>
    </>
  );
}
