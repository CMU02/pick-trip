"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";

import { DAMI_MOODS, DamiFace, type DamiMood } from "@/components/DamiFace";

import styles from "./dami-talk.module.css";

interface Line {
  text: string;
  mood: DamiMood;
}

const GREETING: Line = {
  text: "어서 와요. AI 길잡이 담이예요.",
  mood: "happy",
};
const FOLLOW_UP: Line = {
  text: "일정을 만들거나 이어서 볼까요?",
  mood: "neutral",
};

const QUESTIONS: { question: string; answer: Line }[] = [
  {
    question: "하동엔 뭐가 있어?",
    answer: {
      text: "녹차밭이랑 섬진강이요. 십리벚꽃길도 있어요.",
      mood: "cheer",
    },
  },
  {
    question: "영주랑 예천은?",
    answer: { text: "영주엔 부석사, 예천엔 회룡포가 있어요.", mood: "happy" },
  },
  {
    question: "로그인하면 뭐가 좋아?",
    answer: {
      text: "AI 일정을 만들고 저장해서 링크로 보낼 수 있어요.",
      mood: "happy",
    },
  },
];

const TYPE_MS = 62;
const FOLLOW_UP_DELAY_MS = 3400;
const THINKING_MS = 550;

// 글자가 나오는 동안 두 표정을 오가며 입을 움직이는 것처럼 보이게 한다.
function talkingMood(typed: string): DamiMood {
  if (/[ ,.?]$/.test(typed)) return "neutral";
  return typed.length % 4 < 2 ? "surprised" : "neutral";
}

export function DamiTalk() {
  const [line, setLine] = useState<Line>(GREETING);
  // 서버 HTML에는 첫 인사가 다 나온 모습으로 담긴다.
  const [typedLength, setTypedLength] = useState(GREETING.text.length);
  const [isThinking, setIsThinking] = useState(false);
  const typingRef = useRef<ReturnType<typeof setInterval>>(undefined);
  const nextRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const faceRef = useRef<HTMLDivElement>(null);

  function stop() {
    clearInterval(typingRef.current);
    clearTimeout(nextRef.current);
  }

  function isMotionReduced() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function say(next: Line) {
    stop();
    setIsThinking(false);
    setLine(next);
    if (isMotionReduced()) {
      setTypedLength(next.text.length);
      return;
    }
    setTypedLength(0);
    let length = 0;
    typingRef.current = setInterval(() => {
      length += 1;
      setTypedLength(length);
      if (length >= next.text.length) clearInterval(typingRef.current);
    }, TYPE_MS);
  }

  function handleAsk(answer: Line) {
    stop();
    if (isMotionReduced()) {
      say(answer);
      return;
    }
    setIsThinking(true);
    nextRef.current = setTimeout(() => say(answer), THINKING_MS);
  }

  // 담이가 마우스 쪽으로 살짝 고개를 기울인다.
  function handlePointerMove(event: PointerEvent) {
    const face = faceRef.current;
    if (!face || event.pointerType !== "mouse" || isMotionReduced()) return;
    const rect = face.getBoundingClientRect();
    const tilt = (event.clientX - rect.left - rect.width / 2) / 500;
    face.style.setProperty(
      "--tilt",
      Math.max(-1, Math.min(1, tilt)).toFixed(3),
    );
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: 처음 한 번만 인사한다
  useEffect(() => {
    say(GREETING);
    // 동작 줄이기에서는 말풍선이 저절로 바뀌지 않게 한다.
    if (!isMotionReduced()) {
      nextRef.current = setTimeout(() => say(FOLLOW_UP), FOLLOW_UP_DELAY_MS);
    }
    return stop;
  }, []);

  const typed = line.text.slice(0, typedLength);
  let mood = line.mood;
  if (isThinking) mood = "thinking";
  else if (typedLength < line.text.length) mood = talkingMood(typed);

  return (
    <section
      aria-label="담이가 건네는 말"
      onPointerMove={handlePointerMove}
      className={styles.den}
    >
      <div className={styles.bubble}>
        <p aria-live="polite" className="sr-only">
          {line.text}
        </p>
        <p
          aria-hidden="true"
          className="relative text-2xl leading-[34px] font-extrabold tracking-[-0.025em] break-keep lg:text-[38px] lg:leading-[52px]"
        >
          {/* 다 쓴 문장이 자리를 잡아 두어 말풍선 크기가 흔들리지 않는다. */}
          <span className="invisible">{line.text}</span>
          <span className="absolute inset-0">{isThinking ? "음…" : typed}</span>
        </p>
      </div>
      <div className={styles.questions}>
        {QUESTIONS.map(({ question, answer }) => (
          <button
            key={question}
            type="button"
            onClick={() => handleAsk(answer)}
            className="h-11 rounded-full border border-foreground bg-background px-3.5 text-sm font-medium transition-colors hover:bg-foreground hover:text-background lg:px-4.5 lg:text-[15px]"
          >
            {question}
          </button>
        ))}
      </div>
      <div ref={faceRef} className={styles.face}>
        <DamiFace
          mood={mood}
          moods={DAMI_MOODS}
          alt="담이"
          className="overflow-visible"
        />
      </div>
    </section>
  );
}
