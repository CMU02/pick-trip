import { DamiFace } from "@/components/DamiFace";

// "AI가 일정을 이렇게 조정했어요" 안내. 스케줄러가 AI 안을 바꾼 경우에만
// generate 응답에 담겨 온다(빈 배열이면 렌더하지 않는다).
export function AdjustmentsNotice({ adjustments }: { adjustments: string[] }) {
  if (adjustments.length === 0) return null;

  return (
    <div className="flex gap-3 rounded-lg border border-border px-4 py-4">
      <DamiFace mood="happy" className="size-8 flex-none rounded-full" />
      <div className="min-w-0">
        <p className="text-sm leading-5 font-medium">
          AI가 일정을 이렇게 조정했어요
        </p>
        <ul className="mt-1 flex flex-col gap-1 text-sm leading-5 text-muted-foreground">
          {adjustments.map((adjustment) => (
            <li key={adjustment}>{adjustment}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
