"use client";

import {
  Album02Icon,
  ArrowRight01Icon,
  Clock01Icon,
  FavouriteIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { AiConsentSection } from "@/components/AiConsentSection";
import { ContentImage } from "@/components/ContentImage";
import { LoginPrompt } from "@/components/LoginPrompt";
import { PageHeading } from "@/components/PageHeading";
import {
  CARD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { useAuth } from "@/hooks/useAuth";
import { useFavorites } from "@/hooks/useFavorites";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useRecentViews } from "@/hooks/useRecentViews";
import { sortByRecentlyFavorited } from "@/lib/favorites";
import { CONTACT_EMAIL } from "@/lib/site";
import { cn } from "@/lib/utils";
import type { UserMeResponse } from "@/types/auth";

import { MyTrips } from "./MyTrips";
import { WithdrawSection } from "./WithdrawSection";

const WIDE_QUERY = "(min-width: 1024px)";

const PROVIDER_LABELS: Record<string, string> = {
  KAKAO: "카카오",
  GOOGLE: "구글",
};

const FAVORITES_PREVIEW_COUNT = 3;

const LIST_CLASS = cn(CARD_CLASS, "divide-y divide-border");
const ROW_CLASS = cn(
  FOCUS_CLASS,
  "flex min-h-14 w-full items-center gap-3 px-4 text-left text-[15px] leading-6 font-medium transition-colors hover:bg-accent focus-visible:-outline-offset-2 aria-disabled:opacity-50",
);
const QUIET_BUTTON_CLASS = cn(
  FOCUS_CLASS,
  "min-h-8 rounded-sm text-sm font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11",
);

// 휴대폰에는 푸터(MemberFooter)가 없어 같은 링크를 본문에 둔다.
const HELP_LINKS = [
  { href: "/faq", label: "자주 묻는 질문" },
  { href: `mailto:${CONTACT_EMAIL}`, label: "서비스 문의" },
  { href: "/terms", label: "이용약관" },
  { href: "/privacy", label: "개인정보처리방침" },
  { href: "/account-deletion", label: "계정 삭제 안내" },
];

function formatJoinedDate(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(iso));
}

export function MyPageClient() {
  const { status, user, logout } = useAuth();
  const router = useRouter();
  const isWide = useMediaQuery(WIDE_QUERY);
  const [isLeaving, setIsLeaving] = useState(false);

  if (status === "unauthenticated") {
    return (
      <>
        <PageHeading title="내 정보" />
        <div className="mt-8">
          <LoginPrompt text="로그인하면 내 정보가 보여요" next="/mypage" />
        </div>
      </>
    );
  }

  if (status === "loading" || !user) return null;

  async function handleLogout() {
    if (isLeaving) return;
    setIsLeaving(true);
    await logout();
    // 홈의 가드도 "/"로 옮기므로 방문 기록이 겹치지 않게 한다.
    router.replace("/");
  }

  const logoutProps = {
    type: "button" as const,
    // disabled로 끄면 누른 버튼에서 초점이 사라진다.
    "aria-disabled": isLeaving,
    onClick: () => void handleLogout(),
  };

  // 폭에 따라 묶음의 차례가 달라, 보이는 차례와 초점이 가는 차례를 맞추려고 따로 놓는다.
  if (isWide) {
    return (
      <>
        <PageHeading title="내 정보" />
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)_320px] items-start gap-9">
          <div className="flex min-w-0 flex-col gap-8">
            <MyTrips />
          </div>
          <div className="flex flex-col items-start gap-4">
            <div className={cn(CARD_CLASS, "w-full p-5")}>
              <Account user={user} />
              <button
                {...logoutProps}
                className={cn(
                  SMALL_BUTTON_CLASS,
                  "mt-[18px] h-9 w-full text-sm aria-disabled:opacity-50",
                )}
              >
                로그아웃
              </button>
            </div>
            <KeptLinks />
            <div className="flex flex-wrap gap-x-5">
              <AiConsentSection className={QUIET_BUTTON_CLASS} />
              <WithdrawSection className={QUIET_BUTTON_CLASS} />
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {/* 휴대폰에서는 하단 탭이 어느 화면인지 알려 준다. */}
      <div className="mb-6 max-md:sr-only">
        <PageHeading title="내 정보" />
      </div>
      <div className="flex flex-col gap-6">
        <Account user={user} />
        <MyTrips />
        <KeptLinks />
        <nav aria-label="도움말과 약관" className={cn(LIST_CLASS, "md:hidden")}>
          {HELP_LINKS.map(({ href, label }) => {
            const Anchor = href.startsWith("/") ? Link : "a";
            return (
              <Anchor key={href} href={href} className={ROW_CLASS}>
                <span className="mr-auto">{label}</span>
                <RowArrow />
              </Anchor>
            );
          })}
        </nav>
        <div className={LIST_CLASS}>
          <AiConsentSection className={ROW_CLASS} />
          <button {...logoutProps} className={ROW_CLASS}>
            로그아웃
          </button>
          <WithdrawSection className={ROW_CLASS} />
        </div>
      </div>
    </>
  );
}

function Account({ user }: { user: UserMeResponse }) {
  const provider = PROVIDER_LABELS[user.provider] ?? user.provider;

  return (
    <section aria-label="계정" className="flex items-center gap-3.5">
      <span
        aria-hidden="true"
        className="flex size-14 flex-none items-center justify-center rounded-full bg-primary/10 text-[22px] font-semibold text-primary"
      >
        {user.nickname[0]}
      </span>
      <div className="min-w-0">
        <p className="text-[17px] leading-6 font-semibold break-words">
          {user.nickname}
        </p>
        <p className="text-[13px] leading-5 text-muted-foreground">
          {`${provider} · ${formatJoinedDate(user.createdAt)} 가입`}
        </p>
        {user.email && (
          <p className="text-[13px] leading-5 break-all text-muted-foreground">
            <span className="sr-only">이메일</span> {user.email}
          </p>
        )}
      </div>
    </section>
  );
}

function RowArrow() {
  return (
    <HugeiconsIcon
      icon={ArrowRight01Icon}
      size={16}
      strokeWidth={2}
      className="flex-none text-muted-foreground"
    />
  );
}

function KeptLink({
  href,
  icon,
  label,
  children,
}: {
  href: string;
  icon: IconSvgElement;
  label: string;
  children?: ReactNode;
}) {
  return (
    <Link href={href} className={ROW_CLASS}>
      <HugeiconsIcon icon={icon} size={18} strokeWidth={2} />
      {/* 가운데 공백은 화면에 보이지 않고, 이름을 읽을 때 뒤의 말과 떼어 준다. */}
      <span className="mr-auto">{label}</span> {children}
      <RowArrow />
    </Link>
  );
}

function KeptLinks() {
  const favorites = useFavorites();
  const recent = useRecentViews();
  const latest = sortByRecentlyFavorited(favorites.items).slice(
    0,
    FAVORITES_PREVIEW_COUNT,
  );
  const countClass = "font-normal text-muted-foreground tabular-nums";

  return (
    <nav aria-label="모아 둔 것" className={cn(LIST_CLASS, "w-full")}>
      <KeptLink href="/favorites" icon={FavouriteIcon} label="찜한 곳">
        {favorites.isError ? (
          <span className="text-[13px] font-normal text-muted-foreground">
            불러오지 못했어요
          </span>
        ) : (
          !favorites.isLoading && (
            <>
              <div className="flex" aria-hidden="true">
                {latest.map((content) => (
                  <div
                    key={content.id}
                    className="relative -ml-2.5 size-8 first:ml-0 overflow-hidden rounded-lg bg-muted ring-2 ring-background"
                  >
                    <ContentImage
                      src={content.imageUrl}
                      alt=""
                      category={content.category}
                      size="sm"
                      sizes="32px"
                    />
                  </div>
                ))}
              </div>
              <span className={countClass}>{favorites.items.length}</span>
            </>
          )
        )}
      </KeptLink>
      <KeptLink href="/collection#recent" icon={Clock01Icon} label="최근 본 곳">
        {recent.hydrated && (
          <span className={countClass}>{recent.items.length}</span>
        )}
      </KeptLink>
      <KeptLink href="/collection" icon={Album02Icon} label="모아보기" />
    </nav>
  );
}
