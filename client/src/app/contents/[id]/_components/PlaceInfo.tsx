import { splitBrLines } from "@/lib/content";
import type { ContentDetail } from "@/types/content";

import { formatEventPeriod } from "../_lib/eventPeriod";
import { SECTION_CLASS, SECTION_TITLE_CLASS } from "./sectionStyles";

interface PlaceInfoProps {
  content: ContentDetail;
  // 한국 날짜("YYYY-MM-DD"). 서버와 브라우저가 다른 날로 그리지 않게 받아 쓴다.
  today: string;
}

interface InfoRow {
  label: string;
  lines: string[];
}

const yesOrNo = (value: boolean | null, yes: string, no: string) =>
  value === null ? null : value ? yes : no;

function toRows(content: ContentDetail, today: string): InfoRow[] {
  const { eventPeriod } = content;
  const period = eventPeriod && formatEventPeriod(eventPeriod);
  const isOver = eventPeriod !== null && eventPeriod.end < today;
  const values: [string, string | null][] = [
    ["운영시간", content.operatingHours],
    ["휴무일", content.closedDay],
    ["주차", yesOrNo(content.parking, "가능", "불가능")],
    ["머무는 시간", content.stayDuration],
    ["예약", yesOrNo(content.reservationRequired, "필요", "불필요")],
  ];
  return [
    {
      label: "축제 기간",
      lines: period ? [period, ...(isOver ? ["지난 축제예요"] : [])] : [],
    },
    // 원문에 섞여 오는 <br>은 줄로 나눈다.
    ...values.map(([label, value]) => ({
      label,
      lines: value ? splitBrLines(value) : [],
    })),
  ].filter(({ lines }) => lines.length > 0);
}

/** 이용 정보. 서버가 준 값만 보인다. */
export function PlaceInfo({ content, today }: PlaceInfoProps) {
  const rows = toRows(content, today);

  return (
    <section className={SECTION_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>이용 정보</h2>
      {rows.length === 0 && (
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          이용 정보가 아직 없어요. 가기 전에 확인해 주세요.
        </p>
      )}
      <dl className="mt-1 divide-y divide-border text-sm leading-6">
        {rows.map(({ label, lines }) => (
          <div
            key={label}
            className="flex items-start justify-between gap-4 py-3"
          >
            <dt className="flex-none text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
              {lines.map((line, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 순서가 바뀌지 않고 같은 줄이 두 번 올 수 있다
                <span key={i} className="block">
                  {line}
                </span>
              ))}
            </dd>
          </div>
        ))}
        {content.dataSource && (
          <div className="flex items-start justify-between gap-4 py-3 text-[13px] text-muted-foreground">
            <dt className="flex-none">데이터 출처</dt>
            {/* 서버의 원본 값(TourAPI 등)과 무관하게 실제 제공처로 적는다. */}
            <dd>한국관광공사</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
