import { DamiFace } from "@/components/DamiFace";

interface AdjustmentsNoticeProps {
  // 스케줄러가 AI 안을 바꾼 내용. generate 응답에만 있다.
  adjustments: string[];
  // 자정에 잘려 정한 시간보다 짧아진 곳.
  clipped?: { title: string; lostMinutes: number }[];
}

export function AdjustmentsNotice({
  adjustments,
  clipped = [],
}: AdjustmentsNoticeProps) {
  const lines = [
    ...adjustments,
    ...clipped.map(
      ({ title, lostMinutes }) =>
        `밤 12시를 넘겨서 ${title}에 머무는 시간이 ${lostMinutes}분 줄었어요`,
    ),
  ];
  if (lines.length === 0) return null;

  return (
    <div className="flex gap-3 rounded-lg border border-border px-4 py-4">
      <DamiFace mood="happy" className="size-8 flex-none rounded-full" />
      <div className="min-w-0">
        <p className="text-sm leading-5 font-medium">
          AI가 일정을 이렇게 조정했어요
        </p>
        <ul className="mt-1 flex flex-col gap-1 text-sm leading-5 text-muted-foreground">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
