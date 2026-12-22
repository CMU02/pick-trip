import { DamiFace } from "@/components/DamiFace";
import { cn } from "@/lib/utils";

import { LandingCtas } from "./LandingCtas";
import styles from "./landing.module.css";
import { Reveal } from "./Reveal";

// 웹 담이 채팅(#291)이 생기면 버튼 자리에 입력창이 들어온다.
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
        <LandingCtas className="mt-8 md:mt-11" />
      </div>
    </section>
  );
}
