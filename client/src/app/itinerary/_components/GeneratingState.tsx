import { DamiFace } from "@/components/DamiFace";

export function GeneratingState() {
  return (
    <div
      role="status"
      className="mx-auto flex max-w-md flex-col items-center px-4 py-24 text-center md:py-32"
    >
      <DamiFace
        mood="thinking"
        className="size-24 rounded-full motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in"
      />
      <h1 className="mt-6 text-[26px] leading-8 font-semibold tracking-[-0.025em]">
        일정을 만들고 있어요
      </h1>
      <p className="mt-2 text-[15px] leading-6 text-muted-foreground">
        이동 거리와 운영 시간을 맞춰 보는 중이에요. 30초쯤 걸려요.
      </p>
      <span
        aria-hidden="true"
        className="mt-6 size-6 rounded-full border-[3px] border-border border-t-foreground motion-safe:animate-spin"
      />
    </div>
  );
}
