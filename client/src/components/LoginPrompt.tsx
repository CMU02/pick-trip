import Link from "next/link";

import { DamiFace } from "@/components/DamiFace";
import { CARD_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

interface LoginPromptProps {
  /** 로그인하면 무엇이 되는지. */
  text: string;
  /** 로그인하고 돌아올 화면. */
  next: string;
}

/** 로그인이 필요한 화면을 비회원이 열었을 때의 안내. */
export function LoginPrompt({ text, next }: LoginPromptProps) {
  return (
    <div
      className={cn(
        CARD_CLASS,
        "flex flex-col items-center gap-4 px-5 py-16 text-center",
      )}
    >
      <DamiFace className="size-20 rounded-full" />
      <p className="text-[15px] text-muted-foreground">{text}</p>
      <Link href={`/login?next=${next}`} className={SMALL_BUTTON_CLASS}>
        로그인하기
      </Link>
    </div>
  );
}
