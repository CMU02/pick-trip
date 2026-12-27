import { parseDateKey } from "@/lib/dami/actions";
import { jongseongOf } from "@/lib/dami/surfaceRules";
import { formatDuration } from "@/lib/itinerary";
import type {
  DamiActionType,
  DamiCompanion,
  DamiCondition,
  DamiReply,
  DamiStyle,
  DamiTrip,
  TripDate,
} from "@/types/dami";
import { TRAVEL_MODE_LABELS } from "@/types/itinerary";
import { REGION_LABELS, type Region } from "@/types/region";
import {
  COMPANION_CONDITION_LABELS,
  COMPANION_CONDITIONS,
} from "@/types/travel-condition";

export interface ConditionChip {
  key: DamiCondition;
  label: string;
}

const CONDITION_ORDER: DamiCondition[] = [
  "MAP_AREA",
  "REGION",
  "TRIP_DATE",
  "COMPANION",
  "TRAVEL_MODES",
  "STYLES",
];

const CONDITION_OF_ACTION: Partial<Record<DamiActionType, DamiCondition>> = {
  SET_REGION: "REGION",
  SET_TRIP_DATE: "TRIP_DATE",
  SET_COMPANION: "COMPANION",
  SET_TRAVEL_MODES: "TRAVEL_MODES",
  SET_STYLES: "STYLES",
};

// 문장에 넣을 말. 고르는 버튼의 "가족 전체"는 "가족 전체 갈 만한 곳"처럼 이어지지 않는다.
export const COMPANION_PHRASES: Record<DamiCompanion, string> = {
  WITH_KIDS: "아이와 함께",
  WITH_PARENTS: "부모님과 함께",
  WHOLE_FAMILY: "가족과 함께",
};

const JONGSEONG_RIEUL = 8;

// 받침이 없거나 ㄹ이면 '로', 그 밖의 받침이면 '으로'.
export function withRo(word: string): string {
  const jongseong = jongseongOf(word);
  return jongseong === 0 || jongseong === JONGSEONG_RIEUL
    ? `${word}로`
    : `${word}으로`;
}

export const formatMonthDay = (date: Date) =>
  `${date.getMonth() + 1}월 ${date.getDate()}일`;

/** "1월 9–10일", 달을 넘기면 "1월 30일–2월 1일", 당일치기는 "1월 9일". */
export function formatTripDays({ startDate, nights }: TripDate): string {
  const start = parseDateKey(startDate);
  if (!start) return startDate;
  if (nights <= 0) return formatMonthDay(start);
  const end = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + nights,
  );
  // 30박까지라 달이 같으면 해도 같다.
  return start.getMonth() === end.getMonth()
    ? `${start.getMonth() + 1}월 ${start.getDate()}–${end.getDate()}일`
    : `${formatMonthDay(start)}–${formatMonthDay(end)}`;
}

/** 고른 순서와 상관없이 늘 같은 순서로 늘어놓는다. */
export function sortStyles(styles: DamiStyle[]): DamiStyle[] {
  return COMPANION_CONDITIONS.flatMap(
    ({ value }) => styles.find((style) => style === value) ?? [],
  );
}

export const styleNames = (styles: DamiStyle[]) =>
  sortStyles(styles)
    .map((style) => COMPANION_CONDITION_LABELS[style])
    .join("·");

function conditionLabel(
  key: DamiCondition,
  trip: DamiTrip,
  region: Region | null,
): string | null {
  switch (key) {
    case "MAP_AREA":
      return "지도에 보이는 곳";
    case "REGION":
      return region && `${REGION_LABELS[region]} 전체`;
    case "TRIP_DATE":
      return (
        trip.tripDate &&
        `${formatTripDays(trip.tripDate)} · ${formatDuration(trip.tripDate.nights)}`
      );
    case "COMPANION":
      return trip.companion
        ? COMPANION_PHRASES[trip.companion]
        : trip.companionNote;
    case "TRAVEL_MODES":
      return trip.travelModes.length
        ? withRo(
            trip.travelModes.map((mode) => TRAVEL_MODE_LABELS[mode]).join("·"),
          )
        : null;
    case "STYLES":
      return styleNames(trip.styles);
  }
}

// 서버가 조건을 보내지 않으면(예전 서버) 이번 답이 정한 것만 칩으로 만든다.
export function conditionChips(
  reply: Pick<DamiReply, "conditions" | "actions" | "companionNote">,
  trip: DamiTrip,
  region: Region | null,
): ConditionChip[] {
  const used = new Set<DamiCondition | undefined>(
    reply.conditions ?? [
      ...reply.actions.map((action) => CONDITION_OF_ACTION[action.type]),
      reply.companionNote ? "COMPANION" : undefined,
    ],
  );
  return CONDITION_ORDER.flatMap((key) => {
    const label = used.has(key) ? conditionLabel(key, trip, region) : null;
    return label ? [{ key, label }] : [];
  });
}
