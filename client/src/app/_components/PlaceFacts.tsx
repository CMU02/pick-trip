"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

import { STORY_STOPS } from "../_lib/dayStory";
import styles from "./landing.module.css";
import { Reveal } from "./Reveal";

type Piece = { text: string; isMarked?: boolean } | { photoUrl: string };

// 가탄마을(콘텐츠 2785941) 상세의 실제 값이다. 운영 "상시 개방", 휴무 "연중무휴",
// 주차 "불가능", 체류 "약 2시간", 예약 여부는 값이 없다.
const PIECES: Piece[] = [
  { text: "하동" },
  { text: "가탄마을은" },
  { photoUrl: STORY_STOPS[0].imageUrl },
  { text: "언제든 열려 있고", isMarked: true },
  { text: "쉬는" },
  { text: "날이" },
  { text: "없어요." },
  { text: "대신" },
  { text: "주차는 안 돼요.", isMarked: true },
  { text: "두 시간쯤", isMarked: true },
  { text: "머물면" },
  { text: "알맞고," },
  { text: "예약이" },
  { text: "필요한지는" },
  { text: "아직 몰라요.", isMarked: true },
];

// 문장이 스크롤에 맞춰 한 단어씩 진해진다.
export function PlaceFacts() {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const paragraph = ref.current;
    if (!paragraph) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const words = Array.from(paragraph.querySelectorAll("[data-word]"));
    let frameId = 0;

    const update = () => {
      frameId = 0;
      const rect = paragraph.getBoundingClientRect();
      const viewport = window.innerHeight;
      const progress =
        (viewport * 0.82 - rect.top) / (rect.height + viewport * 0.25);
      words.forEach((word, i) => {
        word.toggleAttribute(
          "data-off",
          !motion.matches && progress <= i / words.length,
        );
      });
    };
    const requestUpdate = () => {
      if (!frameId) frameId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    return () => {
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);
      cancelAnimationFrame(frameId);
    };
  }, []);

  return (
    <section
      aria-labelledby="facts-title"
      className={cn(styles.bleed, "py-20 md:pt-36 md:pb-34")}
    >
      <h2 id="facts-title" className="sr-only">
        장소 정보 미리 보기
      </h2>
      <p ref={ref} className={cn(styles.facts, "max-w-[1100px]")}>
        {PIECES.map((piece) =>
          "photoUrl" in piece ? (
            <span
              key={piece.photoUrl}
              aria-hidden="true"
              className={styles.inlinePhoto}
            >
              <Image
                src={piece.photoUrl}
                alt=""
                fill
                sizes="150px"
                className="object-cover object-[50%_70%]"
              />
            </span>
          ) : (
            <span key={piece.text}>
              <span
                data-word=""
                className={cn(styles.word, piece.isMarked && styles.mark)}
              >
                {piece.text}
              </span>{" "}
            </span>
          ),
        )}
      </p>
      <Reveal>
        <p className="mt-8 text-base leading-[26px] text-muted-foreground md:text-[17px] md:leading-7">
          장소마다 운영 시간, 휴무일, 주차, 머무는 시간을 알려 드려요. 모르는 건
          모른다고 적어요.
        </p>
      </Reveal>
    </section>
  );
}
