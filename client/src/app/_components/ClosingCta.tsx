import Link from "next/link";

import { DamiFace } from "@/components/DamiFace";
import { cn } from "@/lib/utils";

import { AskForm } from "./AskForm";
import styles from "./landing.module.css";
import { Reveal } from "./Reveal";

export function ClosingCta() {
  return (
    <section
      aria-labelledby="closing-title"
      className={cn(
        styles.bleed,
        "relative overflow-hidden bg-[var(--cream)] pt-15 pb-58 md:pt-24 md:pb-26",
      )}
    >
      <Reveal
        effect="rise"
        // 그림 모서리가 둥글어 화면 밖으로 조금 밀어 둔다.
        className="absolute -right-3 -bottom-3 w-58 md:w-78 lg:w-103"
      >
        <DamiFace mood="happy" />
      </Reveal>
      <div className="relative">
        <h2
          id="closing-title"
          className="text-[38px] leading-[48px] font-extrabold tracking-[-0.025em] md:text-[60px] md:leading-[74px]"
        >
          어디로, 며칠,
          <br />
          누구와 가세요?
        </h2>
        <div className="mt-8 flex flex-col items-start gap-3 md:mt-11">
          <AskForm />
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
      </div>
    </section>
  );
}
