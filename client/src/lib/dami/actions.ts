import { dateToKey } from "@/lib/date";
import {
  BASKET_PRIORITY_TO_SERVER,
  type BasketItem,
  type BasketPriority,
} from "@/types/basket";
import type {
  DamiAction,
  DamiChangeRow,
  DamiCompanion,
  DamiStep,
  DamiStyle,
  TripDate,
} from "@/types/dami";
import {
  DAY_START_TIME_MAX,
  DAY_START_TIME_MIN,
  type TravelMode,
} from "@/types/itinerary";
import { REGIONS, type Region } from "@/types/region";

export const COMPANION_FROM_SERVER: Partial<Record<string, DamiCompanion>> = {
  WITH_CHILD: "WITH_KIDS",
  WITH_PARENTS: "WITH_PARENTS",
  WHOLE_FAMILY: "WHOLE_FAMILY",
};

export const STYLE_FROM_SERVER: Partial<Record<string, DamiStyle>> = {
  LESS_WALKING: "LESS_WALKING",
  NATURE_FOCUSED: "NATURE_FOCUSED",
  EXPERIENCE_FOCUSED: "EXPERIENCE_FOCUSED",
  FOOD_FOCUSED: "FOOD_FOCUSED",
  INDOOR_ALTERNATIVE: "INDOOR_NEEDED",
};

const PRIORITIES: BasketPriority[] = ["MUST", "SHOULD", "OPTIONAL"];
const MAX_NIGHTS = 30;
// 서버가 받는 희망 체류시간 범위(분)
const STAY_MIN_MINUTES = 10;
const STAY_MAX_MINUTES = 480;

// JSON에서 온 문자열이 "constructor" 같은 프로토타입 키를 읽지 않게 자기 속성만 본다.
function lookup<T>(
  map: Partial<Record<string, T>>,
  key: string,
): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

/** "YYYY-MM-DD" → 로컬 Date. 2027-02-31처럼 달력에 없는 날은 null. */
export function parseDateKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return dateToKey(date) === key ? date : null;
}

function toDepartTime(value: string | null): string | null {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value))
    return null;
  // 초는 버린다.
  const time = value.slice(0, 5);
  return time >= DAY_START_TIME_MIN && time <= DAY_START_TIME_MAX ? time : null;
}

const isRegion = (value: string | null): value is Region =>
  REGIONS.some((region) => region === value);

function toStep(
  action: DamiAction,
  current: { region: Region | null; tripDate: TripDate | null },
): DamiStep | null {
  const { contentIds } = action;
  switch (action.type) {
    case "SET_REGION":
      return isRegion(action.region) && action.region !== current.region
        ? { kind: "region", region: action.region }
        : null;
    case "SET_TRIP_DATE": {
      const { startDate, nights } = action;
      if (
        !startDate ||
        !parseDateKey(startDate) ||
        nights === null ||
        !Number.isInteger(nights) ||
        nights < 0 ||
        nights > MAX_NIGHTS
      )
        return null;
      // 날짜를 다시 적용하면 출발 시각이 비워지므로 같은 값이면 건너뛴다.
      return current.tripDate?.startDate === startDate &&
        current.tripDate.nights === nights
        ? null
        : { kind: "tripDate", tripDate: { startDate, nights } };
    }
    case "SET_COMPANION": {
      // 서버의 명시적 null은 해제, 모르는 값은 건너뛴다.
      if (action.companion === null)
        return { kind: "companion", companion: null };
      const companion = lookup(COMPANION_FROM_SERVER, action.companion);
      return companion ? { kind: "companion", companion } : null;
    }
    case "SET_STYLES":
      return {
        kind: "styles",
        styles: (action.styles ?? []).flatMap(
          (style) => lookup(STYLE_FROM_SERVER, style) ?? [],
        ),
      };
    case "SET_TRAVEL_MODES": {
      const modes = (action.travelModes ?? []).filter(
        (mode): mode is TravelMode => mode === "CAR" || mode === "TRANSIT",
      );
      return modes.length ? { kind: "travelModes", modes } : null;
    }
    case "SET_DEPART_TIME": {
      const time = toDepartTime(action.departTime);
      return time ? { kind: "departTime", time } : null;
    }
    case "ADD_PLACES":
      return contentIds?.length ? { kind: "addPlaces", contentIds } : null;
    case "REMOVE_PLACE":
      return contentIds?.length ? { kind: "removePlaces", contentIds } : null;
    case "SET_PRIORITY": {
      const priority = PRIORITIES.find(
        (value) => BASKET_PRIORITY_TO_SERVER[value] === action.priority,
      );
      return priority && contentIds?.length
        ? { kind: "priority", contentIds, priority }
        : null;
    }
    case "SET_STAY_MINUTES": {
      const minutes = action.stayMinutes;
      return contentIds?.length &&
        minutes !== null &&
        Number.isInteger(minutes) &&
        minutes >= STAY_MIN_MINUTES &&
        minutes <= STAY_MAX_MINUTES
        ? { kind: "stayMinutes", contentIds, minutes }
        : null;
    }
    default:
      return null;
  }
}

// 서버가 정렬한 순서를 유지한다. 서버가 거른 값도 한 번 더 거른다.
export function planDamiActions(
  actions: DamiAction[],
  current: { region: Region | null; tripDate: TripDate | null },
): DamiStep[] {
  return actions.flatMap((action) => toStep(action, current) ?? []);
}

// 이 action이 만드는 변경 줄의 이름. diffSnapshots이 붙이는 이름과 같아야 한다.
function rowLabels(action: DamiAction, basket: BasketItem[]): string[] {
  const perPlace = (suffix: string) =>
    basket
      .filter((item) => action.contentIds?.includes(item.content.id))
      .map(({ content }) => `${content.name.trim() || content.id} ${suffix}`);
  switch (action.type) {
    case "SET_REGION":
      return ["지역"];
    case "SET_TRIP_DATE":
      return ["여행 날짜"];
    case "SET_COMPANION":
      return ["동행"];
    case "SET_STYLES":
      return ["스타일"];
    case "SET_TRAVEL_MODES":
      return ["이동수단"];
    case "SET_DEPART_TIME":
      return ["첫째 날 출발"];
    case "ADD_PLACES":
    case "REMOVE_PLACE":
      return ["바구니"];
    case "SET_PRIORITY":
      return perPlace("우선순위");
    case "SET_STAY_MINUTES":
      return perPlace("머무는 시간");
  }
}

/** 서버가 적어 준 이유를 그 action이 만든 줄에 붙인다. actions에는 적용한 것만 넘긴다. */
export function addReasons(
  rows: DamiChangeRow[],
  actions: DamiAction[],
  basket: BasketItem[],
): DamiChangeRow[] {
  const reasons = new Map<string, Set<string>>();
  for (const action of actions) {
    const reason = action.reason?.trim();
    if (!reason) continue;
    for (const label of rowLabels(action, basket)) {
      reasons.set(label, (reasons.get(label) ?? new Set()).add(reason));
    }
  }
  // 담기와 빼기는 한 줄이라 두 이유를 잇는다.
  return rows.map((row) => {
    const found = reasons.get(row.label);
    return found ? { ...row, reason: [...found].join(" ") } : row;
  });
}
