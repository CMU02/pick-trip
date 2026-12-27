import { isRecord, parseTrip } from "@/lib/dami/guards";
import { EMPTY_TRIP, sameSnapshot } from "@/lib/dami/snapshot";
import type { DamiTrip } from "@/types/dami";
import type { TalkOwner } from "@/types/talk";

const STORAGE_KEY = "pick-trip-trip";
// 지금 여행을 정한 회원 uid. 비회원이 정했거나 여행이 비어 있으면 없다.
const OWNER_STORAGE_KEY = "pick-trip-trip-owner";

// 지금 여행의 두 값. 늘 한 묶음으로 읽고 쓴다.
export interface Trips {
  // 담이가 보는 값. 이 대화에서 정한 것이다.
  trip: DamiTrip;
  // 바구니가 보고 일정을 만드는 값. 앞 대화에서 정한 것도 남아 있다.
  basketTrip: DamiTrip;
}

interface OwnedTrips extends Trips {
  owner: TalkOwner;
}

const NO_TRIPS: OwnedTrips = {
  trip: EMPTY_TRIP,
  basketTrip: EMPTY_TRIP,
  owner: null,
};

// 저장하지 못한 여행. 저장소만 읽으면 방금 정한 조건이 다음에 읽을 때 사라진다.
let unsaved: OwnedTrips | null = null;

const isEmptyTrip = (trip: DamiTrip) =>
  sameSnapshot({ trip, basket: [] }, { trip: EMPTY_TRIP, basket: [] });

// 여행 하나만 저장하던 때의 값에는 basketTrip이 없다. 그때 정한 조건을 잃지 않게
// 같은 값으로 채운다.
function parseTrips(value: unknown): Trips | null {
  if (!isRecord(value)) return null;
  const { basketTrip, ...rest } = value;
  const trip = parseTrip(rest);
  return trip && { trip, basketTrip: parseTrip(basketTrip) ?? trip };
}

function read(): OwnedTrips {
  if (unsaved) return unsaved;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const trips = stored ? parseTrips(JSON.parse(stored)) : null;
    if (trips) {
      return { ...trips, owner: localStorage.getItem(OWNER_STORAGE_KEY) };
    }
  } catch {
    // 손상됐거나 읽을 수 없으면 빈 여행으로 본다.
  }
  return NO_TRIPS;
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
function write(trips: OwnedTrips) {
  const { trip, basketTrip, owner } = trips;
  unsaved = null;
  if (isEmptyTrip(trip) && isEmptyTrip(basketTrip)) {
    erase();
    return;
  }
  try {
    // trip의 값을 바깥에 펼쳐 둔다. 아직 새로 고치지 않은 탭도 읽을 수 있다.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...trip, basketTrip }));
    if (owner) localStorage.setItem(OWNER_STORAGE_KEY, owner);
    else localStorage.removeItem(OWNER_STORAGE_KEY);
  } catch {
    // 옛 여행을 남겨 두면 새로고침했을 때 지난 조건으로 돌아간다.
    erase();
    unsaved = trips;
  }
}

export function loadTrips(today: string): Trips {
  const dropPast = (trip: DamiTrip): DamiTrip =>
    trip.tripDate && trip.tripDate.startDate < today
      ? { ...trip, tripDate: null, departTime: null }
      : trip;
  const { trip, basketTrip } = read();
  return { trip: dropPast(trip), basketTrip: dropPast(basketTrip) };
}

export function saveTrips({ trip, basketTrip }: Trips, owner: TalkOwner): void {
  write({ trip, basketTrip, owner: owner ?? read().owner });
}

export function claimTrip(uid: string): void {
  const trips = read();
  const isOthers = trips.owner && trips.owner !== uid;
  write({ ...(isOthers ? NO_TRIPS : trips), owner: uid });
}

export function clearTrip(): void {
  write(NO_TRIPS);
}
