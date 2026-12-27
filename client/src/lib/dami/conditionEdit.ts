import { parseDateKey } from "@/lib/dami/actions";
import {
  COMPANION_PHRASES,
  formatMonthDay,
  formatTripDays,
  sortStyles,
  styleNames,
  withRo,
} from "@/lib/dami/conditions";
import { formatDuration } from "@/lib/itinerary";
import type {
  DamiCompanion,
  DamiCondition,
  DamiStep,
  DamiStyle,
  DamiTrip,
  TripDate,
} from "@/types/dami";
import { TRAVEL_MODE_LABELS, type TravelMode } from "@/types/itinerary";
import { REGION_LABELS, REGIONS, type Region } from "@/types/region";
import { COMPANION_CONDITION_LABELS } from "@/types/travel-condition";

// 조건 칩을 눌러 고칠 때의 선택지와, 고른 뒤 담이에게 다시 골라 달라고 보낼 말을 정한다.

export interface ConditionChange {
  steps: DamiStep[];
  prompt: string;
  // 다시 물을 때 지금 지도 범위를 함께 보낼지. 지역을 고른 뒤의 지도 범위는 아직 앞 지역이다.
  withMapView: boolean;
}

export interface ConditionOption {
  key: string;
  label: string;
  isSelected: boolean;
  // 이미 고른 값은 null. 누르면 닫기만 한다.
  change: ConditionChange | null;
}

export interface ConditionEditState {
  trip: DamiTrip;
  region: Region | null;
  hasBasketItems: boolean;
  // 지도가 보이는 범위를 알려 주는지. 아니면 '지금 보는 곳 근처'를 고를 수 없다.
  isMapAvailable: boolean;
}

export const CONDITION_TITLES: Record<DamiCondition, string> = {
  MAP_AREA: "어디에서 찾을지 바꾸기",
  REGION: "어디에서 찾을지 바꾸기",
  TRIP_DATE: "언제로 바꿀까요?",
  COMPANION: "누구와 가는지 바꾸기",
  TRAVEL_MODES: "무엇을 타고 가는지 바꾸기",
  STYLES: "어떤 여행인지 바꾸기",
};

const COMPANIONS: DamiCompanion[] = [
  "WITH_KIDS",
  "WITH_PARENTS",
  "WHOLE_FAMILY",
];

const TRAVEL_CHOICES: {
  key: string;
  label: string;
  by: string;
  modes: TravelMode[];
}[] = [
  {
    key: "CAR",
    label: TRAVEL_MODE_LABELS.CAR,
    by: withRo(TRAVEL_MODE_LABELS.CAR),
    modes: ["CAR"],
  },
  {
    key: "TRANSIT",
    label: TRAVEL_MODE_LABELS.TRANSIT,
    by: withRo(TRAVEL_MODE_LABELS.TRANSIT),
    modes: ["TRANSIT"],
  },
  {
    key: "BOTH",
    label: "둘 다",
    by: "자동차나 대중교통으로",
    modes: ["CAR", "TRANSIT"],
  },
];

const REMOVE_STYLES: ConditionChange = {
  steps: [{ kind: "styles", styles: [] }],
  prompt: "여행 취향은 상관없이 다시 골라 줘",
  withMapView: true,
};

function sameValues<T>(a: T[], b: T[]): boolean {
  return a.length === b.length && a.every((value) => b.includes(value));
}

function companionOptions({ trip }: ConditionEditState): ConditionOption[] {
  const options = COMPANIONS.map((companion): ConditionOption => {
    const isSelected = trip.companion === companion;
    return {
      key: companion,
      label: COMPANION_CONDITION_LABELS[companion],
      isSelected,
      change: isSelected
        ? null
        : {
            steps: [{ kind: "companion", companion }],
            prompt: `${COMPANION_PHRASES[companion]} 갈 만한 곳으로 다시 골라 줘`,
            withMapView: true,
          },
    };
  });
  // 고를 말에 없는 동행도 지금 값으로 보여 준다.
  return !trip.companion && trip.companionNote
    ? [
        {
          key: "NOTE",
          label: trip.companionNote,
          isSelected: true,
          change: null,
        },
        ...options,
      ]
    : options;
}

function regionOptions(
  condition: "MAP_AREA" | "REGION",
  { region: current, isMapAvailable }: ConditionEditState,
): ConditionOption[] {
  const isNear = condition === "MAP_AREA";
  const options: ConditionOption[] = [];
  if (isMapAvailable || isNear) {
    options.push({
      key: "NEAR",
      label: "지금 보는 곳 근처",
      isSelected: isNear,
      change: isNear
        ? null
        : {
            steps: [],
            prompt: "지금 보는 곳 근처에서 다시 골라 줘",
            withMapView: true,
          },
    });
  }
  if (current) {
    const label = `${REGION_LABELS[current]} 전체`;
    options.push({
      key: current,
      label,
      isSelected: !isNear,
      change: isNear
        ? {
            steps: [],
            prompt: `${label}에서 다시 골라 줘`,
            withMapView: false,
          }
        : null,
    });
  }
  for (const region of REGIONS) {
    if (region === current) continue;
    options.push({
      key: region,
      label: REGION_LABELS[region],
      isSelected: false,
      change: {
        steps: [{ kind: "region", region }],
        prompt: `${REGION_LABELS[region]}에서 다시 골라 줘`,
        withMapView: false,
      },
    });
  }
  return options;
}

function travelModeOptions({ trip }: ConditionEditState): ConditionOption[] {
  return TRAVEL_CHOICES.map(({ key, label, by, modes }) => {
    const isSelected = sameValues(modes, trip.travelModes);
    return {
      key,
      label,
      isSelected,
      change: isSelected
        ? null
        : {
            steps: [{ kind: "travelModes", modes }],
            prompt: `${by} 가기 좋은 곳으로 다시 골라 줘`,
            withMapView: true,
          },
    };
  });
}

// 하나를 고르면 바로 바뀌는 조건의 선택지. 달력(날짜)과 여러 개를 고르는 취향은 따로 다룬다.
export function conditionOptions(
  c: "MAP_AREA" | "REGION" | "COMPANION" | "TRAVEL_MODES",
  s: ConditionEditState,
): ConditionOption[] {
  switch (c) {
    case "COMPANION":
      return companionOptions(s);
    case "MAP_AREA":
    case "REGION":
      return regionOptions(c, s);
    case "TRAVEL_MODES":
      return travelModeOptions(s);
  }
}

// "1월 9일부터 1박 2일", 당일치기는 "1월 9일 당일치기로".
export function pickedDateText({ startDate, nights }: TripDate): string {
  const start = parseDateKey(startDate);
  const day = start ? formatMonthDay(start) : startDate;
  return nights <= 0
    ? `${day} ${withRo(formatDuration(0))}`
    : `${day}부터 ${formatDuration(nights)}`;
}

// 고른 날짜가 지금과 같으면 null. 날짜를 처음 정하거나 다시 고를 추천이 없으면(hasPlaces)
// 골라 달라는 말 없이 날짜만 알린다.
export function dateChange(
  next: TripDate,
  current: TripDate | null,
  hasPlaces: boolean,
): ConditionChange | null {
  if (current?.startDate === next.startDate && current.nights === next.nights)
    return null;
  return {
    steps: [{ kind: "tripDate", tripDate: next }],
    prompt:
      current && hasPlaces
        ? `${formatTripDays(next)} ${withRo(formatDuration(next.nights))} 다시 골라 줘`
        : pickedDateText(next),
    withMapView: true,
  };
}

// 고른 취향이 지금과 같으면 null.
export function styleChange(
  picked: DamiStyle[],
  current: DamiStyle[],
): ConditionChange | null {
  if (sameValues(picked, current)) return null;
  if (!picked.length) return REMOVE_STYLES;
  return {
    steps: [{ kind: "styles", styles: sortStyles(picked) }],
    prompt: `${styleNames(picked)} 조건으로 다시 골라 줘`,
    withMapView: true,
  };
}

// '이 조건 빼기'. 뺄 수 없으면 null이고 버튼을 숨긴다.
export function conditionRemoval(
  c: DamiCondition,
  s: ConditionEditState,
): ConditionChange | null {
  switch (c) {
    case "MAP_AREA":
    case "REGION":
      // 바구니는 한 지역만 담는다. 담은 곳이 있는데 지역만 빼면 어느 지역 바구니인지 알 수 없다.
      if (s.hasBasketItems) return null;
      return {
        steps: s.region ? [{ kind: "clearRegion" }] : [],
        prompt: "지역은 상관없이 다시 골라 줘",
        withMapView: false,
      };
    case "TRIP_DATE":
      return {
        steps: [{ kind: "clearTripDate" }],
        prompt: "날짜는 나중에 정할게. 다시 골라 줘",
        withMapView: true,
      };
    case "COMPANION":
      return {
        steps: [{ kind: "companion", companion: null }],
        prompt: "누구와 가는지는 상관없이 다시 골라 줘",
        withMapView: true,
      };
    case "STYLES":
      return REMOVE_STYLES;
    // 이동수단은 바꾸기만 한다. 앱과 같다.
    case "TRAVEL_MODES":
      return null;
  }
}
