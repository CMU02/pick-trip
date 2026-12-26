import { parseTrip } from "@/lib/dami/guards";
import { EMPTY_TRIP, sameSnapshot } from "@/lib/dami/snapshot";
import type { DamiTrip } from "@/types/dami";
import type { TalkOwner } from "@/types/talk";

const STORAGE_KEY = "pick-trip-trip";
// 지금 여행을 정한 회원 uid. 비회원이 정했거나 여행이 비어 있으면 없다.
const OWNER_STORAGE_KEY = "pick-trip-trip-owner";

interface OwnedTrip {
  trip: DamiTrip;
  owner: TalkOwner;
}

// 저장하지 못한 여행. 저장소만 읽으면 방금 정한 조건이 다음에 읽을 때 사라진다.
let unsaved: OwnedTrip | null = null;

const isEmptyTrip = (trip: DamiTrip) =>
  sameSnapshot({ trip, basket: [] }, { trip: EMPTY_TRIP, basket: [] });

function read(): OwnedTrip {
  if (unsaved) return unsaved;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const trip = stored ? parseTrip(JSON.parse(stored)) : null;
    if (trip) return { trip, owner: localStorage.getItem(OWNER_STORAGE_KEY) };
  } catch {
    // 손상됐거나 읽을 수 없으면 빈 여행으로 본다.
  }
  return { trip: EMPTY_TRIP, owner: null };
}

function erase() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(OWNER_STORAGE_KEY);
  } catch {
    // 저장소를 쓸 수 없으면 지울 것도 없다.
  }
}

// 빈 여행에는 주인이 없다. 남겨 두면 다음 비회원이 정한 여행을 앞사람 것으로 잘못 안다.
function write({ trip, owner }: OwnedTrip) {
  unsaved = null;
  if (isEmptyTrip(trip)) {
    erase();
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trip));
    if (owner) localStorage.setItem(OWNER_STORAGE_KEY, owner);
    else localStorage.removeItem(OWNER_STORAGE_KEY);
  } catch {
    // 옛 여행을 남겨 두면 새로고침했을 때 지난 조건으로 돌아간다.
    erase();
    unsaved = { trip, owner };
  }
}

export function loadTrip(today: string): DamiTrip {
  const { trip } = read();
  return trip.tripDate && trip.tripDate.startDate < today
    ? { ...trip, tripDate: null, departTime: null }
    : trip;
}

export function saveTrip(trip: DamiTrip, owner: TalkOwner): void {
  write({ trip, owner: owner ?? read().owner });
}

export function claimTrip(uid: string): void {
  const { trip, owner } = read();
  write({ trip: owner && owner !== uid ? EMPTY_TRIP : trip, owner: uid });
}

export function clearTrip(): void {
  write({ trip: EMPTY_TRIP, owner: null });
}
