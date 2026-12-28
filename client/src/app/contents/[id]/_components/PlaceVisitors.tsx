import type { VisitorStats } from "@/types/content";

import { SECTION_CLASS, SECTION_TITLE_CLASS } from "./sectionStyles";

interface PlaceVisitorsProps {
  stats: VisitorStats;
  // 다루지 않는 지역이면 없다.
  regionLabel?: string;
}

// 방문자수는 지역(시군구) 단위 근삿값이라 값 옆에 늘 그 사실과 출처를 적는다.
// 자체 지표는 방문자수가 아니라 바구니에 담긴 횟수다(lib/content 참고).
export function PlaceVisitors({
  stats,
  regionLabel = "지역",
}: PlaceVisitorsProps) {
  const isSelfProxy = stats.source === "PickTrip 내부 지표";
  const total = stats.totalVisitors.toLocaleString("ko-KR");
  const figures = isSelfProxy
    ? [{ label: "관심도", value: `여행 일정에 ${total}번 담김` }]
    : [
        { label: `${regionLabel} 방문자`, value: `${total}명` },
        ...(stats.dailyAverageVisitors === null
          ? []
          : [
              {
                label: "하루 평균",
                value: `${stats.dailyAverageVisitors.toLocaleString("ko-KR")}명`,
              },
            ]),
      ];

  return (
    <section className={SECTION_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>
        {isSelfProxy ? "PickTrip에서 담은 횟수" : "방문자 통계"}
      </h2>
      <dl className="mt-3 flex flex-wrap gap-x-9 gap-y-3">
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt className="text-[13px] leading-5 text-muted-foreground">
              {figure.label}
            </dt>
            <dd className="text-xl leading-7 font-semibold tracking-[-0.02em] tabular-nums">
              {figure.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs leading-[18px] text-muted-foreground">
        {isSelfProxy
          ? `${stats.source}, ${stats.baseDate} 기준`
          : `${stats.period ? `${stats.period} 누적, ` : ""}${regionLabel} 기준 근삿값. ${stats.source}`}
      </p>
    </section>
  );
}
