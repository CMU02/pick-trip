import Link from "next/link";
import type { CSSProperties } from "react";

import { DamiFace } from "@/components/DamiFace";
import { cn } from "@/lib/utils";
import { ALL_REGIONS_QUERY } from "@/types/region";

import styles from "./landing.module.css";

const TALK_LABEL = "AI와 일정 짜기";
// 웹 담이 채팅(#291)이 생기면 그 화면으로 바꾼다.
const TALK_HREF = `/select/conditions?regions=${ALL_REGIONS_QUERY}`;

interface LandingCtasProps {
  className?: string;
}

export function LandingCtas({ className }: LandingCtasProps) {
  return (
    <div
      className={cn("flex flex-none items-center gap-5 md:gap-7", className)}
    >
      <Link
        href={TALK_HREF}
        aria-label={TALK_LABEL}
        className={cn(
          styles.talkButton,
          "flex h-13 items-center gap-3 rounded-full bg-primary pr-6 pl-2 font-semibold whitespace-nowrap text-white md:text-[17px]",
        )}
      >
        <DamiFace
          moods={["neutral", "cheer"]}
          className="w-9 flex-none rounded-full bg-[var(--cream)]"
        />
        <span aria-hidden="true" className={styles.roll}>
          {Array.from(TALK_LABEL).map((letter, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: 고정된 문구의 글자 순서
              key={i}
              data-letter={letter}
              className={styles.letter}
              style={{ "--i": i } as CSSProperties}
            >
              {letter}
            </span>
          ))}
        </span>
      </Link>
      <Link
        href="/explore"
        className={cn(
          styles.lineLink,
          "flex min-h-11 items-center font-semibold whitespace-nowrap md:text-[17px]",
        )}
      >
        직접 둘러보기
      </Link>
    </div>
  );
}
