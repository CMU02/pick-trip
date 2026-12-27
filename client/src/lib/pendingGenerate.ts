import { isRecord } from "@/lib/dami/guards";
import type { ItineraryGenerateRequest } from "@/types/itinerary";

// 로그인 왕복은 전체 페이지 이동이라 메모리에 둘 수 없어 sessionStorage에 남긴다.
export const PENDING_GENERATE_OPTIONS_KEY =
  "pick-trip:pending-generate-options";

const FALLBACK: ItineraryGenerateRequest = { travelModes: ["CAR"] };

// 저장하지 못했을 때만 쓴다. 늘 함께 두면, 로그인하고 돌아와 이미 만든 뒤에 뒤로 가기로
// 되살아난 화면이 옛 옵션으로 또 만든다.
let unsaved: ItineraryGenerateRequest | null = null;

export function savePendingGenerateOptions(
  options: ItineraryGenerateRequest,
): void {
  try {
    sessionStorage.setItem(
      PENDING_GENERATE_OPTIONS_KEY,
      JSON.stringify(options),
    );
    unsaved = null;
  } catch {
    unsaved = options;
  }
}

function readStored(): string | null {
  try {
    return sessionStorage.getItem(PENDING_GENERATE_OPTIONS_KEY);
  } catch {
    return null;
  }
}

function parseOptions(stored: string): ItineraryGenerateRequest {
  const isList = (value: unknown) =>
    value === undefined || Array.isArray(value);
  try {
    const value: unknown = JSON.parse(stored);
    return isRecord(value) &&
      isList(value.travelModes) &&
      isList(value.dayStartTimes)
      ? value
      : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

export function hasPendingGenerate(): boolean {
  return unsaved !== null || readStored() !== null;
}

/** 만들어 달라고 남긴 옵션을 꺼내고 지운다. 없으면 null이다. */
export function takePendingGenerate(): ItineraryGenerateRequest | null {
  const stored = readStored();
  const options = unsaved ?? (stored === null ? null : parseOptions(stored));
  unsaved = null;
  try {
    sessionStorage.removeItem(PENDING_GENERATE_OPTIONS_KEY);
  } catch {
    // 읽지도 못하는 저장소라 남은 것이 없다.
  }
  return options;
}
