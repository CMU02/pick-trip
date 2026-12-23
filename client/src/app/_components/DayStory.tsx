"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { DamiFace } from "@/components/DamiFace";
import { regionPath } from "@/lib/regionPages";
import { cn } from "@/lib/utils";

import {
  cameraAt,
  STORY_STOPS,
  type StageBox,
  storyFrame,
} from "../_lib/dayStory";
import {
  FIRST_LEG_PATH,
  MAP_HEIGHT,
  MAP_LABELS,
  MAP_WIDTH,
  RIVER_LABEL,
  ROUTE_PATH,
} from "../_lib/hadongMap";
import styles from "./landing.module.css";

function toggleData(element: Element, name: string, isOn: boolean) {
  element.toggleAttribute(`data-${name}`, isOn);
}

function measure(stage: HTMLElement, panel: HTMLElement): StageBox {
  const area = stage.getBoundingClientRect();
  const card = panel.getBoundingClientRect();
  if (window.innerWidth < 768) {
    const mapHeight = area.height - card.height;
    return {
      width: area.width,
      mapHeight,
      focus: { x: area.width / 2, y: mapHeight / 2 + 8 },
      fitWidth: area.width - 70,
      fitHeight: mapHeight - 120,
      isNarrow: true,
    };
  }
  const left = card.right - area.left;
  return {
    width: area.width,
    mapHeight: area.height,
    focus: { x: (left + area.width) / 2, y: area.height / 2 },
    fitWidth: area.width - left - 260,
    fitHeight: area.height - 190,
    isNarrow: false,
  };
}

// 하동 당일치기 예시. 스크롤한 만큼 담이가 길을 따라가고 시계와 사진이 바뀐다.
// 매 프레임 리렌더하지 않도록 ref로 DOM에 직접 쓴다. 서버가 그린 HTML은 하루가
// 끝난 모습이라, 동작 줄이기에서는 그 모습 그대로 둔다.
export function DayStory() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const find = <T extends Element>(part: string) =>
      section.querySelector(`[data-part="${part}"]`) as T | null;
    const findAll = (part: string) =>
      Array.from(section.querySelectorAll(`[data-part="${part}"]`));

    const stage = find<HTMLElement>("stage");
    const panel = find<HTMLElement>("panel");
    const camera = find<HTMLElement>("camera");
    const route = find<SVGPathElement>("route");
    const firstLeg = find<SVGPathElement>("first-leg");
    const rider = find<HTMLElement>("rider");
    const clock = find<HTMLElement>("clock");
    const now = find<HTMLElement>("now");
    const talk = find<HTMLElement>("talk");
    const question = find<HTMLElement>("question");
    const answer = find<HTMLElement>("answer");
    // jsdom처럼 SVG 길이를 잴 수 없는 환경에서는 완성된 모습으로 둔다.
    if (
      !stage ||
      !panel ||
      !camera ||
      !route?.getTotalLength ||
      !firstLeg ||
      !rider ||
      !clock ||
      !now ||
      !talk ||
      !question ||
      !answer
    )
      return;

    const pins = findAll("pin");
    const shots = findAll("shot");
    const stops = findAll("stop");
    const lines = findAll("line") as SVGPathElement[];
    const riderFace = rider.querySelector("[data-dami]");
    const total = route.getTotalLength();
    const firstLegRatio = firstLeg.getTotalLength() / total;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let box = measure(stage, panel);
    let frameId = 0;
    let drawn = -1;

    const draw = (p: number) => {
      drawn = p;
      const frame = storyFrame(p, firstLegRatio);
      const point = route.getPointAtLength(total * frame.routeRatio);
      const view = cameraAt(box, point, frame.zoom);

      camera.style.transform = `translate(${view.x.toFixed(1)}px, ${view.y.toFixed(1)}px) scale(${view.scale.toFixed(4)})`;
      camera.style.setProperty("--inv", (1 / view.scale).toFixed(4));
      for (const line of lines) {
        line.style.strokeDashoffset = String(1 - frame.routeRatio);
        line.style.visibility = frame.routeRatio > 0.002 ? "visible" : "hidden";
      }
      const hop = frame.isDriving ? Math.abs(Math.sin(p * 260)) * 7 : 0;
      rider.style.transform = `translate(${point.x.toFixed(1)}px, ${(point.y - hop / view.scale).toFixed(1)}px) scale(${(frame.riderScale / view.scale).toFixed(4)})`;
      riderFace?.setAttribute("data-mood", frame.mood);

      if (clock.textContent !== frame.clock) clock.textContent = frame.clock;
      if (now.textContent !== frame.caption) now.textContent = frame.caption;
      pins.forEach((pin, i) => {
        toggleData(pin, "hidden", !frame.pins[i]);
      });
      shots.forEach((shot, i) => {
        toggleData(shot, "on", i <= frame.stopIndex);
      });
      stops.forEach((stop, i) => {
        toggleData(stop, "on", frame.isDone || i === frame.stopIndex);
      });

      // 패널을 뺀 지도 영역의 폭. focus.x가 그 가운데다.
      const mapWidth = (box.width - box.focus.x) * 2;
      const talkWidth = Math.min(420, mapWidth - 32);
      talk.style.width = `${talkWidth}px`;
      talk.style.left = `${box.focus.x - talkWidth / 2}px`;
      talk.style.top = `${box.isNarrow ? 40 : box.mapHeight * 0.36}px`;
      toggleData(talk, "on", frame.isTalking);
      question.textContent = frame.typedQuestion;
      toggleData(answer, "on", frame.hasAnswer);
    };

    const update = () => {
      frameId = 0;
      if (motion.matches) {
        draw(1);
        return;
      }
      // 빠르게 지나쳐도 0이나 1에서 끝나므로 중간 장면에 멈춰 있지 않는다.
      const rect = section.getBoundingClientRect();
      const distance = Math.max(1, rect.height - window.innerHeight);
      const progress = Math.max(0, Math.min(1, -rect.top / distance));
      if (progress !== drawn) draw(progress);
    };
    const requestUpdate = () => {
      if (!frameId) frameId = requestAnimationFrame(update);
    };
    const handleResize = () => {
      box = measure(stage, panel);
      drawn = -1;
      requestUpdate();
    };

    // 화면 밖에 있는 동안 첫 장면으로 돌려 둬야 스크롤해 들어올 때 튀지 않는다.
    draw(motion.matches ? 1 : 0);
    update();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", handleResize);
    motion.addEventListener("change", handleResize);
    return () => {
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", handleResize);
      motion.removeEventListener("change", handleResize);
      cancelAnimationFrame(frameId);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="story-title"
      className={cn(styles.story, "mt-14 md:mt-28")}
    >
      <div data-part="stage" className={styles.stage}>
        <div data-part="camera" aria-hidden="true" className={styles.camera}>
          <Image
            src="/landing/hadong-map.webp"
            alt=""
            width={MAP_WIDTH}
            height={MAP_HEIGHT}
            className="absolute inset-0 max-w-none"
          />
          {MAP_LABELS.map((label) => (
            <span
              key={label.name}
              className={styles.mapLabel}
              style={{ left: label.x, top: label.y }}
            >
              {label.name}
            </span>
          ))}
          <span
            className={cn(styles.mapLabel, styles.river)}
            style={{ left: RIVER_LABEL.x, top: RIVER_LABEL.y }}
          >
            섬진강
          </span>
          <svg
            width={MAP_WIDTH}
            height={MAP_HEIGHT}
            viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="absolute inset-0"
            aria-hidden="true"
          >
            <path
              data-part="line"
              d={ROUTE_PATH}
              pathLength={1}
              strokeDasharray="1 1"
              className="stroke-background"
              style={{ strokeWidth: "calc(11px * var(--inv))" }}
            />
            <path
              data-part="line"
              d={ROUTE_PATH}
              pathLength={1}
              strokeDasharray="1 1"
              className="stroke-foreground"
              style={{ strokeWidth: "calc(6px * var(--inv))" }}
            />
            <path data-part="route" d={ROUTE_PATH} />
            <path data-part="first-leg" d={FIRST_LEG_PATH} />
          </svg>
          {STORY_STOPS.map((stop, i) => (
            <span
              key={stop.name}
              data-part="pin"
              className={styles.pin}
              style={{ left: stop.x, top: stop.y }}
            >
              <span className={styles.dot}>{i + 1}</span>
              <span className={cn(styles.pinName, "max-md:hidden")}>
                {stop.name}
              </span>
            </span>
          ))}
          <span data-part="rider" className={styles.rider}>
            <DamiFace
              moods={["neutral", "happy", "cheer"]}
              className={styles.riderFace}
            />
          </span>
        </div>

        <div data-part="talk" aria-hidden="true" className={styles.talk}>
          <p data-part="question" className={styles.question} />
          <p data-part="answer" className={styles.answer}>
            세 곳을 골랐어요. 강을 따라 내려가요
          </p>
        </div>

        <div data-part="panel" className={styles.panel}>
          <h2
            id="story-title"
            className="text-xl leading-7 font-extrabold tracking-[-0.025em] md:text-[30px] md:leading-[38px]"
          >
            세 곳을 담으면 <br className="max-md:hidden" />
            이런 하루가 돼요
          </h2>
          <p className="mt-1.5 text-[15px] leading-6 text-muted-foreground max-md:hidden">
            하동 당일치기 예시예요. 두 곳부터 만들 수 있어요.
          </p>
          <p
            data-part="clock"
            aria-hidden="true"
            className={cn(styles.clock, "font-extrabold tabular-nums")}
          >
            14:00
          </p>
          <p data-part="now" aria-hidden="true" className={styles.now}>
            세 곳을 모두 돌았어요
          </p>
          <div aria-hidden="true" className={styles.shots}>
            {STORY_STOPS.map((stop) => (
              <span
                key={stop.name}
                data-part="shot"
                data-on=""
                className={styles.shot}
              >
                <Image
                  src={stop.imageUrl}
                  alt=""
                  fill
                  sizes="330px"
                  className="object-cover"
                />
              </span>
            ))}
          </div>
          <ol className="mt-2.5 md:mt-4.5">
            {STORY_STOPS.map((stop) => (
              <li
                key={stop.name}
                data-part="stop"
                data-on=""
                className={styles.stop}
              >
                <span className="w-11 tabular-nums">{stop.time}</span>
                <span>
                  {stop.name}
                  {stop.note && `, ${stop.note}`}
                </span>
              </li>
            ))}
          </ol>
          <Link
            href={regionPath("HADONG")}
            className="mt-3 flex h-12 items-center justify-center rounded-lg border border-foreground text-[15px] font-semibold transition-colors hover:bg-foreground hover:text-white md:mt-4.5"
          >
            하동에서 골라 보기
          </Link>
        </div>

        <p className="absolute right-3 bottom-1.5 text-[11px] leading-[14px] text-muted-foreground max-md:top-0 max-md:rounded-br-md max-md:bg-white/85 max-md:px-3 max-md:py-1.5 max-md:right-auto max-md:bottom-auto max-md:left-0">
          지도 데이터{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            © OpenStreetMap contributors
          </a>
        </p>
      </div>
    </section>
  );
}
