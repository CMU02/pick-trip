import Image from "next/image";

import { cn } from "@/lib/utils";

export const DAMI_MOODS = [
  "neutral",
  "happy",
  "thinking",
  "surprised",
  "cheer",
] as const;

export type DamiMood = (typeof DAMI_MOODS)[number];

interface DamiFaceProps {
  mood?: DamiMood;
  // 미리 겹쳐 둘 표정. CSS(hover)나 스크롤로 바꿀 때 깜빡이지 않게 한다.
  moods?: readonly DamiMood[];
  alt?: string;
  className?: string;
}

// 담이 얼굴. 표정 이미지를 겹쳐 두고 data-mood와 같은 것만 보여 준다.
// 표정을 바꾸는 쪽은 mood prop을 바꾸거나 data-mood 속성을 직접 바꾼다.
export function DamiFace({
  mood = "neutral",
  moods = [mood],
  alt = "",
  className,
}: DamiFaceProps) {
  return (
    <span
      data-dami=""
      data-mood={mood}
      className={cn("relative block aspect-square overflow-hidden", className)}
    >
      {moods.map((name, i) => (
        <Image
          key={name}
          src={`/dami/${name}.webp`}
          alt={i === 0 ? alt : ""}
          width={768}
          height={768}
          data-face={name}
          className="absolute inset-0 size-full"
        />
      ))}
    </span>
  );
}
