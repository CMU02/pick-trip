import Link from "next/link";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { Reveal } from "./Reveal";

// 자세한 답은 /faq가 원본이다. FAQPage JSON-LD도 /faq에만 둔다.
const QUESTIONS = [
  {
    question: "로그인 없이 어디까지 되나요?",
    answer:
      "둘러보고 담는 것까지 돼요. 담은 곳으로 AI 일정을 만들 때는 로그인이 필요해요.",
  },
  {
    question: "몇 곳을 담아야 하나요?",
    answer:
      "두 곳부터 일정을 만들 수 있어요. 여행이 길면 넉넉히 담는 게 좋아요.",
  },
  {
    question: "일정은 얼마나 걸려 나오나요?",
    answer: "보통 30초 안팎이에요. 담은 곳이 많으면 조금 더 걸려요.",
  },
  {
    question: "나온 일정을 고칠 수 있나요?",
    answer: "순서를 바꾸거나, 고정하거나, 빼거나, 다른 곳으로 바꿀 수 있어요.",
  },
] as const;

export function LoginGuide() {
  return (
    <section
      aria-labelledby="guide-title"
      className={cn(
        styles.bleed,
        "grid gap-8 pt-16 pb-18 md:pt-28 md:pb-30 lg:grid-cols-[392px_minmax(0,1fr)] lg:gap-14",
      )}
    >
      <Reveal>
        <h2
          id="guide-title"
          className="text-[30px] leading-10 font-extrabold tracking-[-0.025em] md:text-[40px] md:leading-[52px]"
        >
          일정을 만들 땐
          <br />
          로그인하세요
        </h2>
        <p className="mt-3.5 text-base leading-[26px] text-muted-foreground md:text-[17px] md:leading-7">
          먼저 로그인하고 담으면 만들고, 저장하고, 보내는 데까지 그대로
          이어져요.
        </p>
        <div className="mt-6 flex items-center gap-6">
          <Link
            href="/login"
            className="flex h-12 items-center rounded-lg border border-foreground px-5 text-[15px] font-semibold transition-colors hover:bg-foreground hover:text-white"
          >
            로그인
          </Link>
          <Link
            href="/faq"
            className="flex min-h-11 items-center text-[15px] font-medium underline underline-offset-4 hover:text-primary"
          >
            자주 묻는 질문 더 보기
          </Link>
        </div>
      </Reveal>
      <dl className="grid gap-x-12 gap-y-7 md:grid-cols-2 md:gap-y-10">
        {QUESTIONS.map((item, i) => (
          <Reveal key={item.question} delayMs={i * 80}>
            <dt className="text-[17px] leading-[26px] font-semibold">
              {item.question}
            </dt>
            <dd className="mt-2 text-[15px] leading-[25px] text-muted-foreground">
              {item.answer}
            </dd>
          </Reveal>
        ))}
      </dl>
    </section>
  );
}
