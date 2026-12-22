"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/hooks/useAuth";
import type { Content } from "@/types/content";

import { AskDock } from "./AskDock";
import { HomeLayout } from "./HomeLayout";
import { HOME_SHORTCUTS } from "./HomeShortcuts";
import { skeletonSlots } from "./HomeSkeleton";
import { RegionCard } from "./RegionCard";
import { WeekCarousel } from "./WeekCarousel";

interface HomeClientProps {
  picks: Content[];
}

// 로그인 후 홈. 비로그인으로 주소를 직접 열면 랜딩으로 되돌린다.
export function HomeClient({ picks }: HomeClientProps) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/");
  }, [status, router]);

  if (status === "unauthenticated") return null;
  const hasPicks = picks.length > 0;
  const slots =
    status === "loading"
      ? skeletonSlots(hasPicks)
      : {
          week: hasPicks && <WeekCarousel picks={picks} />,
          region: <RegionCard />,
          shortcuts: HOME_SHORTCUTS,
          dock: <AskDock />,
        };

  return <HomeLayout {...slots} />;
}
