import { create } from "zustand";

import { addReasons, planDamiActions } from "@/lib/dami/actions";
import {
  activeReply,
  errorMessage,
  historyPlaces,
  latestChange,
  retryableMessageId,
  retryTextOf,
} from "@/lib/dami/chat";
import {
  applyStep,
  diffSnapshots,
  droppedByRegion,
  EMPTY_TRIP,
  sameSnapshot,
  tripRegionOf,
} from "@/lib/dami/snapshot";
import { withEulReul } from "@/lib/dami/surfaceRules";
import {
  type CurrentTalk,
  clearTalks,
  listTalks,
  loadTalk,
  moveGuestTalks,
  readCurrentTalk,
  removeTalk as removeSavedTalk,
  saveTalk,
  takeLegacyChat,
  writeCurrentTalk,
} from "@/lib/dami/talkStorage";
import { INTERRUPTED, restoreMessages, summarizeTalk } from "@/lib/dami/talks";
import {
  claimTrip,
  clearTrip,
  loadTrips,
  saveTrips,
  type Trips,
} from "@/lib/dami/tripStorage";
import { dateToKey } from "@/lib/date";
import { getContentSummaries } from "@/services/contentService";
import type { DamiSendInput } from "@/services/damiService";
import { latestBasketItems, useBasketStore } from "@/stores/basketStore";
import { tripKeyOf, useDayStartStore } from "@/stores/dayStartStore";
import { showNotice } from "@/stores/noticeStore";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type {
  DamiAction,
  DamiChange,
  DamiChangeRow,
  DamiHistoryTurn,
  DamiLocalMessage,
  DamiMapView,
  DamiMessage,
  DamiReply,
  DamiReplyMessage,
  DamiSnapshot,
  DamiStep,
  DamiTrip,
} from "@/types/dami";
import { REGIONS, type Region } from "@/types/region";
import type { TalkOwner, TalkRecord, TalkSummary } from "@/types/talk";

const MAX_TURNS = 20;
const KEEP_BASKET = "바꾸지 않았어요. 지금 바구니를 그대로 둘게요.";
const APPLY_FAILED =
  "바꾸는 중에 문제가 생겨 아무것도 바꾸지 않았어요. 잠시 후 다시 말해 주세요.";
const QUIET_FAILED = "바꾸지 못했어요. 잠시 후 다시 시도해 주세요.";
const UNDO_FAILED = "되돌리지 못했어요. 잠시 후 다시 시도해 주세요.";
const OTHER_REGION = "지금 지역과 다른 곳은 담지 않았어요.";
const BASKET_FAILED = "바구니를 바꾸지 못했어요. 다시 시도해 주세요.";
const ALL_ADDED = "이미 모두 담았어요";
const SAVE_FAILED =
  "이 브라우저에 대화를 저장하지 못했어요. 지금 대화는 계속할 수 있어요.";
const RESTORE_FAILED = "대화를 되돌리지 못했어요.";

type LocalMessageInput = Omit<DamiLocalMessage, "id" | "role">;

// 요청에는 로그인 정보가 필요해 훅이 넘겨준다.
export interface DamiRequester {
  request: (input: DamiSendInput) => Promise<DamiReply>;
  isGuest: boolean;
}

export interface DamiSendOptions {
  // 지도가 보이는 화면에서 물을 때만 넘긴다.
  mapView?: DamiMapView | null;
}

export interface TripEditOptions {
  // 대화가 아닌 화면에서 바꾼다. 실패해도 말풍선을 남기지 않고 알림으로만 알린다.
  isQuiet?: boolean;
}

export interface RegionConfirm {
  region: Region;
  dropCount: number;
  // 이 지역이라 바구니에 남는 곳 수.
  keepCount: number;
}

interface DamiState {
  // 불러오기를 마쳤는지. 누구의 대화를 불러올지는 로그인 상태를 확인해야 안다.
  hydrated: boolean;
  talkId: string | null;
  messages: DamiMessage[];
  // 서버에 보낼 이전 턴. 답을 받은 턴만 쌓아, 실패한 말을 다시 보내도 겹치지 않는다.
  turns: DamiHistoryTurn[];
  // 지금 여행 가운데 담이가 보는 값. 이 대화에서 정한 것이다. 대화와 따로 저장하고
  // 모든 탭이 함께 쓴다.
  trip: DamiTrip;
  // 지금 여행의 값 전체. 바구니가 보고 일정을 만드는 값이라 새 대화를 시작해도 남는다.
  basketTrip: DamiTrip;
  // 이 대화를 저장할 회원. 세션이 끝나도 바뀌지 않는다.
  owner: TalkOwner;
  // 지난 대화를 열어 보기만 하는 중. 새로 물으면 보통 대화로 돌아온다.
  isReopened: boolean;
  // 다시 연 대화를 마지막으로 저장할 때의 여행과 바구니.
  frozenSnapshot: DamiSnapshot | null;
  talks: TalkSummary[];
  // 답을 기다리거나 바꾸는 중. 이 동안 다른 조작은 받지 않는다.
  pending: boolean;
  awaitingReply: boolean;
  regionConfirm: RegionConfirm | null;
  // 담이의 마지막 답이 여행 지역을 바꾸려 하는데 아직 정해지지 않았는지. 물어보는
  // 동안과 그 앞뒤로 적용하는 동안이다.
  isMoving: boolean;
  // 대화를 바꿀 때마다 1씩 오른다. 그 전에 시작한 일의 결과는 버린다.
  epoch: number;
  draft: string | null;

  // 회원이 아니라고 확인됐을 때. 이미 불러왔으면 아무것도 하지 않는다.
  startGuest: () => void;
  // 비로그인 대화와 여행을 이 회원의 것으로 옮기고, 이 회원의 것만 보여 준다.
  claim: (uid: string) => void;
  // 로그아웃. 화면과 지금 여행만 비우고 저장된 대화는 남긴다. 다른 탭에서 끝난
  // 세션이면 여행은 그 탭이 남긴 것을 따른다.
  release: (endedIn?: "here" | "elsewhere") => void;
  // 탈퇴. 저장된 대화까지 지운다.
  forget: () => void;
  reset: () => void;
  // 답을 기다리는 중이면 아무것도 하지 않고 false. isForced면 그 답을 버리고 시작한다.
  newTalk: (options?: { isForced?: boolean }) => boolean;
  // 기다리는 중이거나 없는 대화면 false.
  openTalk: (id: string) => boolean;
  // 되돌리는 함수를 준다. 답을 기다리는 지금 대화는 지우지 않고 null. 다른 탭에서 이미
  // 지워 되돌릴 것이 없으면 "gone".
  removeTalk: (id: string) => (() => void) | "gone" | null;
  removeAllTalks: () => boolean;
  // 다른 탭이 바꾼 목록을 다시 읽는다.
  refreshTalks: () => void;
  queueDraft: (text: string) => void;
  sendDraft: (requester: DamiRequester) => Promise<void>;
  send: (
    text: string,
    requester: DamiRequester,
    options?: DamiSendOptions,
  ) => Promise<void>;
  retry: (messageId: string, requester: DamiRequester) => Promise<void>;
  undo: (messageId: string) => void;
  // 고른 값이 여행에 들어가 이어서 말해도 되면 true.
  applyAction: (messageId: string, action: DamiAction) => Promise<boolean>;
  // 신고했다고 표시한다. 보내는 사이 다른 대화로 옮겼을 수 있어 대화까지 받는다.
  markReported: (talkId: string, messageId: string) => void;
  // 바뀐 조건으로 이어서 물어도 되면 true. 변경 카드는 붙이지 않는다.
  changeConditions: (
    steps: DamiStep[],
    options?: TripEditOptions,
  ) => Promise<boolean>;
  // 빼는 것은 답을 기다리는 중에도 바로 한다.
  toggleBasket: (content: Content) => Promise<string | null>;
  addAll: (contents: Content[]) => Promise<string | null>;
  prepareRegion: (
    region: Region,
    options?: TripEditOptions,
  ) => Promise<boolean>;
  answerRegionConfirm: (ok: boolean) => void;
  say: (message: LocalMessageInput) => void;
}

// 묻고 있는 지역 확인의 답을 기다리는 쪽.
let resolveRegionConfirm: ((ok: boolean) => void) | null = null;
// 답은 왔지만 변경을 아직 적용하지 않았다. 이때 저장하면 새로고침 뒤에 적용되지 않은
// 답만 남으므로, 끝날 때까지 "답을 기다리는 중"인 저장본을 그대로 둔다.
let isApplyingReply = false;
// 지금 대화를 마지막으로 저장한 모습. 길어서 앞이 잘린 채 다시 연 대화도 제목과 수를 잇는다.
let saved: TalkSummary | null = null;
// 그 저장이 됐는지. 저장본이 없을 때 다른 탭에서 지운 것과 저장하지 못한 것을 가른다.
let isStored = false;
// 저장하지 못했다고 이미 알린 대화.
const toldFailures = new Set<string>();
// 저장된 대화를 한꺼번에 지우거나 로그아웃할 때마다 오른다. 그 전에 지운 것은 되살리지 않는다.
let wipeCount = 0;
let messageCount = 0;

// http 환경에는 crypto.randomUUID가 없다. 페이지마다 다른 앞자리를 붙여 저장된 대화의
// id와 겹치지 않게 한다.
const pageId = crypto.getRandomValues(new Uint32Array(2)).join("-");

function nextId(): string {
  messageCount += 1;
  return `${pageId}-${messageCount}`;
}

const sameTrip = (a: DamiTrip, b: DamiTrip) =>
  sameSnapshot({ trip: a, basket: [] }, { trip: b, basket: [] });

const toLocal = (message: LocalMessageInput): DamiLocalMessage => ({
  ...message,
  id: nextId(),
  role: "local",
});

// 여행의 두 값과 바구니. 여행을 바꾸는 일은 모두 이것을 받아 새로 만든다.
type TripState = DamiSnapshot & Trips;

const toSnapshot = ({ trip, basket }: TripState): DamiSnapshot => ({
  trip,
  basket,
});

const sameTrips = (a: Trips, b: Trips) =>
  sameTrip(a.trip, b.trip) && sameTrip(a.basketTrip, b.basketTrip);

// 새 대화의 담이가 이어서 보는 값. 취향과 이동수단은 여행마다 새로 정하지 않는다.
const tastesOf = ({ styles, travelModes }: DamiTrip): DamiTrip => ({
  ...EMPTY_TRIP,
  styles,
  travelModes,
});

// 두 값에 똑같이 적용한다. 다만 지역이나 날짜가 바구니에 이미 있던 값이면 그대로인
// 여행이라 출발 시각을 지킨다.
function applyToBoth(
  state: TripState,
  step: DamiStep,
  added?: Content[],
): TripState {
  const { trip, basket } = applyStep(toSnapshot(state), step, added);
  // 여행 지역은 그대로고 다른 지역 장소만 빠질 때다.
  if (step.kind === "region" && tripRegionOf(state) === step.region) {
    trip.departTime = state.trip.departTime;
  }
  const old = state.basketTrip;
  const next = applyStep({ trip: old, basket: state.basket }, step).trip;
  const keyOf = (value: DamiTrip) =>
    tripKeyOf({
      ...value,
      region: tripRegionOf({ trip: value, basket: state.basket }),
    });
  const hasMoved = keyOf(next) !== keyOf(old);
  const basketTrip = {
    ...next,
    departTime:
      hasMoved || step.kind === "departTime" ? trip.departTime : old.departTime,
  };
  // 앞 대화에서 고른 동행이 남아 있으면 이 대화에서 말한 동행이 묻힌다.
  if (step.kind === "companionNote" && step.note && !trip.companion) {
    basketTrip.companion = null;
    basketTrip.companionNote = step.note;
  }
  return { trip, basketTrip, basket };
}

// 지금 여행 지역의 장소만 담는다. 지역이 없으면 첫 장소의 지역으로 정한다.
function addInRegion(state: TripState, places: Content[]) {
  const current = tripRegionOf(state);
  const region = current ?? places[0]?.region ?? null;
  let base = state;
  if (region && !current) {
    base = applyToBoth(state, { kind: "region", region });
    // 정하지 않았던 지역이 정해졌을 뿐이면 먼저 정한 출발 시각을 지킨다.
    const { departTime } = state.trip;
    const kept = state.basketTrip.region ? base : state;
    base = {
      ...base,
      trip: { ...base.trip, departTime },
      basketTrip: {
        ...base.basketTrip,
        departTime: departTime ?? kept.basketTrip.departTime,
      },
    };
  }
  const inBasket = new Set(state.basket.map((i) => i.content.id));
  const inRegion = places.filter((c) => c.region === region);
  return {
    after: applyToBoth(
      base,
      { kind: "addPlaces", contentIds: inRegion.map((c) => c.id) },
      inRegion,
    ),
    skipped: places.some((c) => c.region !== region && !inBasket.has(c.id)),
  };
}

interface TripPlan {
  after: TripState;
  // 바뀌는 지역과 그 때문에 바구니에서 빠지는 곳 수. 0보다 크면 먼저 묻는다.
  region: Region | null;
  dropCount: number;
  // 지역이 달라 담지 않은 장소가 있다.
  skipped: boolean;
}

function runSteps(
  before: TripState,
  steps: DamiStep[],
  contents: Map<string, Content>,
): TripPlan {
  const plan: TripPlan = {
    after: before,
    region: null,
    dropCount: 0,
    skipped: false,
  };
  for (const step of steps) {
    if (step.kind === "addPlaces") {
      const places = step.contentIds.flatMap((id) => contents.get(id) ?? []);
      const added = addInRegion(plan.after, places);
      plan.after = added.after;
      plan.skipped ||= added.skipped;
      continue;
    }
    if (step.kind === "region") {
      plan.region = step.region;
      plan.dropCount += droppedByRegion(plan.after, step.region);
    }
    plan.after = applyToBoth(plan.after, step);
  }
  return plan;
}

// 화면에서 직접 담을 때의 step. 다른 지역 장소면 그 지역으로 바꾼 뒤 담는다. 예전에
// 묻지 않고 담아 다른 지역의 장소가 섞여 있을 때도 이 지역만 남긴다.
function stepsToAdd(state: TripState, contents: Content[]): DamiStep[] {
  const [first] = contents;
  if (!first) return [];
  const { trip, basketTrip, basket } = state;
  const add: DamiStep = {
    kind: "addPlaces",
    contentIds: contents.map((c) => c.id),
  };
  const isHere =
    droppedByRegion(state, first.region) === 0 &&
    [trip, basketTrip].every(
      (value) => tripRegionOf({ trip: value, basket }) === first.region,
    );
  return isHere || tripRegionOf(state) === null
    ? [add]
    : [{ kind: "region", region: first.region }, add];
}

// 답을 기다리는 동안 바구니에서 뺀 곳은 그 답이 담으라고 해도 다시 담지 않는다.
// sentIds는 물을 때 담겨 있던 곳이다.
function withoutRemoved(
  actions: DamiAction[],
  sentIds: Set<string>,
  basket: BasketItem[],
): DamiAction[] {
  const isRemoved = (id: string) =>
    sentIds.has(id) && !basket.some((item) => item.content.id === id);
  return actions.map((action) =>
    action.type === "ADD_PLACES" && action.contentIds
      ? {
          ...action,
          contentIds: action.contentIds.filter((id) => !isRemoved(id)),
        }
      : action,
  );
}

const byId = (contents: Content[]) => new Map(contents.map((c) => [c.id, c]));

// 이미 대화나 바구니에 있는 장소는 다시 받지 않는다.
async function loadContents(
  actions: DamiAction[],
  messages: DamiMessage[],
): Promise<Map<string, Content>> {
  const known = byId(latestBasketItems().map((item) => item.content));
  for (const message of messages) {
    if (message.role !== "dami") continue;
    const { places, surface } = message.reply;
    for (const { content } of [
      ...Object.values(surface?.places ?? {}),
      ...places,
    ]) {
      known.set(content.id, content);
    }
  }
  const missing = new Set(
    actions
      .filter((action) => action.type === "ADD_PLACES")
      .flatMap((action) => action.contentIds ?? [])
      .filter((id) => !known.has(id)),
  );
  if (missing.size > 0) {
    for (const content of await getContentSummaries([...missing])) {
      if (REGIONS.includes(content.region)) known.set(content.id, content);
    }
  }
  return known;
}

type TripResult =
  | { status: "declined" }
  | {
      status: "saved";
      before: TripState;
      plan: TripPlan;
      rows: DamiChangeRow[];
    };

export const useDamiStore = create<DamiState>((set, get) => {
  const isLive = (epoch: number) => get().epoch === epoch;

  // 다른 탭이 바꾼 여행을 옛 값으로 덮지 않게 바구니처럼 읽기 전에 저장된 값과 맞춘다.
  const latestTrips = (): Trips => {
    const stored = loadTrips(dateToKey(new Date()));
    if (!sameTrips(stored, get())) set(stored);
    const { trip, basketTrip } = get();
    return { trip, basketTrip };
  };

  const readState = (): TripState => ({
    ...latestTrips(),
    basket: latestBasketItems(),
  });

  // 담이가 보는 여행 상태.
  const readSnapshot = (): DamiSnapshot => toSnapshot(readState());

  // 대화를 새로 시작할 때 담이가 보는 값만 비운다.
  const forgetDecided = () => {
    const { trip, basketTrip } = latestTrips();
    saveTrips({ trip: tastesOf(trip), basketTrip }, get().owner);
  };

  // hasSpoken은 이 탭에서 묻거나 답을 받았는지다. 담기나 되돌리기로는 목록의 순서를
  // 바꾸지 않고, 다른 탭에서 이어 간 대화를 옛 모습으로 덮거나 지운 대화를 되살리지 않는다.
  const persist = (hasSpoken = false) => {
    const { messages, turns, talkId, owner, isReopened } = get();
    // 다시 연 대화에는 그때의 여행이 남아 있다. 지금 여행으로 덮지 않는다.
    if (isApplyingReply || isReopened || talkId === null) return;
    const summary = summarizeTalk(messages);
    if (!summary) return;
    if (saved && !hasSpoken) {
      const stored = loadTalk(owner, talkId);
      if (stored ? stored.updatedAt > saved.updatedAt : isStored) {
        set({ talks: listTalks(owner) });
        return;
      }
    }
    const now = Date.now();
    const talk: TalkSummary = {
      id: talkId,
      title: saved?.title ?? summary.title,
      region: summary.region ?? saved?.region ?? null,
      placeCount: Math.max(summary.placeCount, saved?.placeCount ?? 0),
      thumb: summary.thumb ?? saved?.thumb ?? null,
      createdAt: saved?.createdAt ?? now,
      updatedAt: saved && !hasSpoken ? saved.updatedAt : now,
    };
    saved = talk;
    isStored = saveTalk(owner, {
      ...talk,
      messages,
      turns,
      snapshot: readSnapshot(),
    });
    if (!isStored && !toldFailures.has(talkId)) {
      toldFailures.add(talkId);
      showNotice(SAVE_FAILED);
    }
    writeCurrentTalk({ owner, id: talkId, isReopened });
    set({ talks: listTalks(owner) });
  };

  const answerConfirm = (ok: boolean) => {
    const resolve = resolveRegionConfirm;
    resolveRegionConfirm = null;
    set({ regionConfirm: null });
    resolve?.(ok);
  };

  // 화면의 대화를 통째로 바꾼다. talk이 없으면 새 대화다. 묻던 확인은 거절로 끝내고,
  // 하던 일의 결과는 버린다.
  const show = (
    owner: TalkOwner,
    talk: TalkRecord | null = null,
    isReopened = false,
  ) => {
    isApplyingReply = false;
    const messages = talk ? [...talk.messages] : [];
    const last = messages.at(-1);
    if (!isReopened && last?.role === "user") {
      messages.push(
        toLocal({
          mood: "sad",
          text: INTERRUPTED,
          actions: [{ kind: "retry", text: last.text }],
        }),
      );
    }
    const shown = isReopened
      ? restoreMessages(messages, tripRegionOf(readSnapshot()), nextId)
      : messages;
    saved = talk;
    isStored = talk !== null;
    const trips = latestTrips();
    set((s) => ({
      ...trips,
      hydrated: true,
      talkId: talk?.id ?? nextId(),
      messages: shown,
      turns: talk?.turns ?? [],
      owner,
      isReopened,
      frozenSnapshot: isReopened && talk ? talk.snapshot : null,
      talks: listTalks(owner),
      pending: false,
      awaitingReply: false,
      isMoving: false,
      epoch: s.epoch + 1,
    }));
    answerConfirm(false);
  };

  const showCurrent = (owner: TalkOwner, current: CurrentTalk | null) => {
    const talk = current && loadTalk(owner, current.id);
    show(owner, talk, talk !== null && current?.isReopened);
    writeCurrentTalk(talk && current ? { ...current, owner } : null);
  };

  // 대화를 하나만 저장하던 때의 값을 목록으로 옮긴다. 이 사람이 이어 가도 되면 true.
  const adoptLegacy = (owner: TalkOwner): boolean => {
    const legacy = takeLegacyChat();
    if (!legacy) return false;
    const { messages, turns, trip } = legacy;
    const isMine = legacy.owner === null || legacy.owner === owner;
    if (isMine && !sameTrip(trip, EMPTY_TRIP)) {
      saveTrips({ trip, basketTrip: trip }, owner);
    }
    const summary = summarizeTalk(messages);
    if (!summary) return false;
    const now = Date.now();
    const talk: TalkRecord = {
      ...summary,
      id: nextId(),
      createdAt: now,
      updatedAt: now,
      messages,
      turns,
      // 앞사람의 대화에 지금 바구니를 붙이지 않는다.
      snapshot: { trip, basket: isMine ? latestBasketItems() : [] },
    };
    if (!isMine) {
      saveTalk(legacy.owner, talk);
      return false;
    }
    show(owner, talk);
    // 아직 저장한 적이 없는 대화다.
    isStored = false;
    persist();
    return true;
  };

  // 다른 일을 하는 중이면 null. 시작했으면 반드시 settle로 끝낸다.
  const begin = (): number | null => {
    if (get().pending) return null;
    set({ pending: true });
    return get().epoch;
  };

  const settle = (epoch: number, hasSpoken = false) => {
    if (!isLive(epoch)) return;
    isApplyingReply = false;
    set({ pending: false, awaitingReply: false, isMoving: false });
    persist(hasSpoken);
  };

  const append = (message: DamiMessage) =>
    set((s) => ({ messages: [...s.messages, message] }));

  // 같은 안내를 연달아 누르면 말풍선을 또 붙이지 않는다.
  const appendLocal = (message: LocalMessageInput) => {
    const last = get().messages.at(-1);
    if (last?.role === "local" && last.text === message.text) return;
    append(toLocal(message));
  };

  const updateReply = (
    messageId: string,
    update: (message: DamiReplyMessage) => Partial<DamiReplyMessage>,
  ) =>
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === messageId && m.role === "dami" ? { ...m, ...update(m) } : m,
      ),
    }));

  // 바구니 저장이 실패하면 던지고, 그때는 여행 조건도 바뀌지 않는다.
  const commit = (before: TripState, after: TripState) => {
    const isBasketChanged =
      after.basket.length !== before.basket.length ||
      after.basket.some((item, i) => item !== before.basket[i]);
    if (isBasketChanged) {
      useBasketStore.getState().save(after.basket);
    }
    if (sameTrips(before, after)) return;
    const { trip, basketTrip } = after;
    saveTrips({ trip, basketTrip }, get().owner);
    set({ trip, basketTrip });
    if (tripKeyOf(before.basketTrip) !== tripKeyOf(basketTrip)) {
      useDayStartStore.getState().reset();
    }
  };

  const askRegion = (request: RegionConfirm) =>
    new Promise<boolean>((resolve) => {
      resolveRegionConfirm = resolve;
      set({ regionConfirm: request });
    });

  // 여행 상태를 바꾸는 한 곳. 빠질 곳이 있으면 먼저 묻고, 답한 순간의 최신 상태에서 끝
  // 상태를 다시 계산해 한 번에 저장한다. 묻는 사이 빠질 곳이 늘었으면 다시 묻는다.
  const changeTrip = async (
    epoch: number,
    makePlan: (before: TripState) => TripPlan,
  ): Promise<TripResult> => {
    let approved = 0;
    while (true) {
      const before = readState();
      const plan = makePlan(before);
      const { region, dropCount } = plan;
      if (region === null || dropCount <= approved) {
        const rows = diffSnapshots(before, plan.after);
        commit(before, plan.after);
        return { status: "saved", before, plan, rows };
      }
      const left = new Set(plan.after.basket.map((item) => item.content.id));
      const keepCount = before.basket.filter((item) =>
        left.has(item.content.id),
      ).length;
      const ok = await askRegion({ region, dropCount, keepCount });
      // 묻는 사이 대화를 비웠으면 거절로 끝나 있다.
      if (!ok || !isLive(epoch)) return { status: "declined" };
      approved = dropCount;
    }
  };

  const planFrom = (before: DamiSnapshot, actions: DamiAction[]) =>
    planDamiActions(actions, {
      region: tripRegionOf(before),
      tripDate: before.trip.tripDate,
    });

  // 담이 답과 부품 조작이 함께 쓴다. 변경 카드는 그 답에 덧붙인다. declined는
  // 지역 확인에서 그만둔 것이다. note는 답에서 들은, 고를 말에 없는 동행이다. sentIds는
  // 답을 물을 때 바구니에 있던 곳이다.
  const applyActions = async (
    epoch: number,
    messageId: string,
    actions: DamiAction[],
    note: string | null = null,
    sentIds = new Set<string>(),
  ): Promise<"applied" | "declined" | "failed"> => {
    const latestActions = (basket: BasketItem[]) =>
      withoutRemoved(actions, sentIds, basket);
    try {
      const contents = await loadContents(
        latestActions(latestBasketItems()),
        get().messages,
      );
      if (!isLive(epoch)) return "failed";
      const result = await changeTrip(epoch, (before) =>
        runSteps(
          before,
          [
            ...planFrom(before, latestActions(before.basket)),
            ...(note ? [{ kind: "companionNote" as const, note }] : []),
          ],
          contents,
        ),
      );
      if (!isLive(epoch)) return "failed";
      if (result.status !== "saved") {
        appendLocal({ mood: "neutral", text: KEEP_BASKET, actions: [] });
        return "declined";
      }
      const { before, rows } = result;
      const { after, skipped } = result.plan;
      if (rows.length > 0) {
        const applied = latestActions(before.basket).filter(
          (a) => planFrom(before, [a]).length > 0,
        );
        const change: DamiChange = {
          rows: addReasons(rows, applied, after.basket),
          before: toSnapshot(before),
          after: toSnapshot(after),
          basketTripBefore: before.basketTrip,
          basketTripAfter: after.basketTrip,
          undo: "available",
        };
        updateReply(messageId, ({ changes }) => ({
          changes: [...changes, change],
        }));
      }
      if (skipped) {
        appendLocal({ mood: "neutral", text: OTHER_REGION, actions: [] });
      }
      return "applied";
    } catch (error) {
      console.warn("[dami] 변경 적용 실패", error);
      if (isLive(epoch)) {
        appendLocal({ mood: "sad", text: APPLY_FAILED, actions: [] });
      }
      return "failed";
    }
  };

  // 보낼 말풍선은 이미 messages에 있다. begin으로 잡은 pending을 끝까지 쥔다.
  const converse = async (
    epoch: number,
    text: string,
    mapView: DamiMapView | null,
    { request, isGuest }: DamiRequester,
  ) => {
    set({ awaitingReply: true });
    persist(true);
    const snapshot = readSnapshot();
    const sentIds = new Set(snapshot.basket.map((item) => item.content.id));
    try {
      const reply = await request({
        message: text,
        history: get().turns,
        snapshot,
        today: dateToKey(new Date()),
        mapView,
      });
      if (!isLive(epoch)) return;
      isApplyingReply = true;
      const id = nextId();
      const turn = {
        user: text,
        dami: reply.text,
        places: historyPlaces(reply),
      };
      const isMoving = planFrom(readSnapshot(), reply.actions).some(
        (step) => step.kind === "region",
      );
      set((s) => ({
        awaitingReply: false,
        isMoving,
        messages: [
          ...s.messages,
          { id, role: "dami", reply, changes: [], frozen: null },
        ],
        turns: [...s.turns, turn].slice(-MAX_TURNS),
      }));
      const outcome = await applyActions(
        epoch,
        id,
        reply.actions,
        reply.companionNote,
        sentIds,
      );
      if (!isLive(epoch)) return;
      const tripRegion = tripRegionOf(readSnapshot());
      updateReply(id, () => ({
        tripRegion,
        ...(outcome === "declined" && { declined: true as const }),
      }));
    } catch (error) {
      if (isLive(epoch)) appendLocal(errorMessage(error, text, isGuest));
    } finally {
      settle(epoch, true);
    }
  };

  // 화면에서 바구니를 직접 바꿀 때 쓴다. 돌려준 문구를 화면이 잠깐 띄운다.
  const editBasket = async (
    edit: (epoch: number) => Promise<string | null>,
  ): Promise<string | null> => {
    const epoch = begin();
    if (epoch === null) return null;
    try {
      return await edit(epoch);
    } catch (error) {
      console.warn("[dami] 바구니 변경 실패", error);
      return BASKET_FAILED;
    } finally {
      settle(epoch);
    }
  };

  const tellFailed = (epoch: number, isQuiet = false) => {
    if (!isLive(epoch)) return;
    if (isQuiet) showNotice(QUIET_FAILED);
    else appendLocal({ mood: "sad", text: APPLY_FAILED, actions: [] });
  };

  return {
    hydrated: false,
    talkId: null,
    messages: [],
    turns: [],
    trip: EMPTY_TRIP,
    basketTrip: EMPTY_TRIP,
    owner: null,
    isReopened: false,
    frozenSnapshot: null,
    talks: [],
    pending: false,
    awaitingReply: false,
    regionConfirm: null,
    isMoving: false,
    epoch: 0,
    draft: null,

    startGuest: () => {
      if (get().hydrated) return;
      if (adoptLegacy(null)) return;
      const current = readCurrentTalk();
      if (current && current.owner !== null) {
        // 세션을 확인하지 못했을 뿐일 수 있다. 그 회원으로 확인되면 이어서 연다.
        show(null);
        return;
      }
      showCurrent(null, current);
    },

    claim: (uid) => {
      const { hydrated, owner, messages, talkId, isReopened } = get();
      if (hydrated && owner === uid) return;
      claimTrip(uid);
      const shownId = talkId ?? readCurrentTalk()?.id;
      const wasStored = talkId !== null && loadTalk(null, talkId) !== null;
      moveGuestTalks(uid, shownId);
      // 자리가 없어 옮기지 못한 것을 다른 탭에서 지운 것으로 보지 않게 한다.
      if (wasStored && !loadTalk(uid, talkId)) isStored = false;
      if (hydrated && owner === null && messages.length > 0) {
        set({ owner: uid });
        if (talkId !== null && readCurrentTalk()?.id === talkId) {
          writeCurrentTalk({ owner: uid, id: talkId, isReopened });
        }
        latestTrips();
        persist();
        set({ talks: listTalks(uid) });
        return;
      }
      // 앞 회원이 적어 두고 보내지 않은 말은 이 회원의 이름으로 보내지 않는다.
      if (owner !== null) set({ draft: null });
      if (adoptLegacy(uid)) return;
      const current = readCurrentTalk();
      const isMine = current?.owner === null || current?.owner === uid;
      showCurrent(uid, isMine ? current : null);
    },

    release: (endedIn = "here") => {
      wipeCount += 1;
      // 로그아웃한 탭은 이미 비웠다. 여기서 또 비우면 세션이 저절로 끝났을 뿐인 탭이나
      // 그사이 로그인한 다음 사람의 여행을 지운다.
      if (endedIn === "here") clearTrip();
      set({ draft: null });
      show(null);
      writeCurrentTalk(null);
    },

    forget: () => {
      clearTalks(get().owner);
      get().release();
    },

    reset: () => {
      const { hydrated, owner } = get();
      clearTrip();
      show(owner);
      writeCurrentTalk(null);
      // 아직 누구인지 모르면 불러오기를 마친 것이 아니다.
      set({ hydrated });
    },

    newTalk: ({ isForced = false } = {}) => {
      const { hydrated, pending, owner } = get();
      if (pending && !isForced) return false;
      forgetDecided();
      show(owner);
      writeCurrentTalk(null);
      // 아직 누구인지 모르면 불러오기를 마친 것이 아니다.
      set({ hydrated });
      return true;
    },

    openTalk: (id) => {
      const { hydrated, pending, owner, talkId, messages } = get();
      if (!hydrated || pending) return false;
      if (id === talkId && messages.length > 0) return true;
      const talk = loadTalk(owner, id);
      if (!talk) {
        // 다른 탭에서 지운 대화가 목록에 남아 있지 않게 한다.
        set({ talks: listTalks(owner) });
        return false;
      }
      show(owner, talk, true);
      writeCurrentTalk({ owner, id, isReopened: true });
      return true;
    },

    removeTalk: (id) => {
      const { owner, talkId, messages, isReopened, pending } = get();
      const isCurrent = id === talkId && messages.length > 0;
      if (isCurrent && pending) return null;
      const trips = latestTrips();
      const removed = removeSavedTalk(owner, id);
      if (isCurrent) {
        // 다시 연 대화는 지금 여행과 상관이 없다.
        if (!isReopened) forgetDecided();
        show(owner);
        writeCurrentTalk(null);
      } else {
        set({ talks: listTalks(owner) });
      }
      if (!removed) return "gone";
      const blankId = get().talkId;
      const wipedAt = wipeCount;
      let isRestored = false;
      return () => {
        // 그사이 로그아웃했거나 모두 지웠으면 되살리지 않는다.
        if (isRestored) return;
        if (get().owner !== owner || wipeCount !== wipedAt) return;
        isRestored = true;
        if (!saveTalk(owner, removed)) {
          showNotice(RESTORE_FAILED);
          return;
        }
        const now = get();
        const isUntouched =
          now.talkId === blankId && now.messages.length === 0 && !now.pending;
        if (!isCurrent || !isUntouched) {
          set({ talks: listTalks(owner) });
          return;
        }
        // 그사이 고친 조건이 있으면 그것을 지킨다.
        const cleared = { ...trips, trip: tastesOf(trips.trip) };
        if (!isReopened && sameTrips(latestTrips(), cleared)) {
          saveTrips(trips, owner);
        }
        show(owner, removed, isReopened);
        writeCurrentTalk({ owner, id, isReopened });
      };
    },

    removeAllTalks: () => {
      const { owner, messages, isReopened, pending } = get();
      if (pending) return false;
      wipeCount += 1;
      clearTalks(owner);
      if (messages.length > 0 && !isReopened) forgetDecided();
      if (messages.length > 0) show(owner);
      else set({ talks: [] });
      writeCurrentTalk(null);
      return true;
    },

    refreshTalks: () => {
      const { hydrated, owner } = get();
      if (hydrated) set({ talks: listTalks(owner) });
    },

    markReported: (talkId, messageId) => {
      const { owner, talkId: shownId } = get();
      const reported = { reported: true as const };
      if (shownId === talkId) updateReply(messageId, () => reported);
      // persist는 다시 연 대화를 저장하지 않고 저장본을 지금 여행으로 덮는다. 저장된 그 답에만
      // 적는다. 아직 저장하지 않은 답이면 다음에 저장할 때 함께 남는다.
      const stored = loadTalk(owner, talkId);
      if (!stored?.messages.some(({ id }) => id === messageId)) return;
      saveTalk(owner, {
        ...stored,
        messages: stored.messages.map((message) =>
          message.id === messageId && message.role === "dami"
            ? { ...message, ...reported }
            : message,
        ),
      });
    },

    queueDraft: (text) => set({ draft: text.trim() || null }),

    // 꺼내는 것과 비우는 것이 한 번에 일어나 effect가 두 번 돌아도 한 번만 보낸다.
    sendDraft: async (requester) => {
      const { draft, pending, hydrated } = get();
      if (draft === null || pending || !hydrated) return;
      set({ draft: null });
      await get().send(draft, requester);
    },

    send: async (text, requester, options) => {
      const message = text.trim();
      if (!message) return;
      // 아직 누구의 대화인지 모른다. 불러온 뒤에 보내게 맡겨 둔다.
      if (!get().hydrated) {
        get().queueDraft(message);
        return;
      }
      const epoch = begin();
      if (epoch === null) return;
      const now = readSnapshot();
      const mapView = options?.mapView ?? null;
      const sentFrom = mapView && { mapView, region: tripRegionOf(now) };
      // 보내는 순간 직전 답의 부품을 지금 값으로 굳힌다. 다시 연 대화는 보이던 값이다.
      const frozen = get().frozenSnapshot ?? now;
      const active = activeReply(get().messages);
      set((s) => ({
        isReopened: false,
        frozenSnapshot: null,
        messages: [
          ...s.messages.map((m) =>
            m === active && active.reply.surface ? { ...active, frozen } : m,
          ),
          {
            id: nextId(),
            role: "user",
            text: message,
            ...(sentFrom && { sentFrom }),
          },
        ],
      }));
      await converse(epoch, message, mapView, requester);
    },

    // 사용자 말풍선은 처음 보낼 때 이미 있다. 실패 말풍선만 지우고 다시 보낸다.
    retry: async (messageId, requester) => {
      const { messages, hydrated } = get();
      const failed = messages.find((m) => m.id === messageId);
      if (
        !hydrated ||
        failed?.role !== "local" ||
        retryableMessageId(messages) !== messageId
      ) {
        return;
      }
      const text = retryTextOf(failed);
      const epoch = text === null ? null : begin();
      if (text === null || epoch === null) return;
      const asked = messages.findLast((m) => m.role === "user");
      const sentFrom = asked?.role === "user" ? asked.sentFrom : undefined;
      // 지역을 옮긴 뒤라면 그때 보던 범위는 앞 지역이다.
      const mapView =
        sentFrom && sentFrom.region === tripRegionOf(readSnapshot())
          ? sentFrom.mapView
          : null;
      // 직전 답의 부품은 이 말을 처음 보낼 때 이미 굳었다.
      set((s) => ({
        isReopened: false,
        frozenSnapshot: null,
        messages: s.messages.filter((m) => m.id !== messageId),
      }));
      await converse(epoch, text, mapView, requester);
    },

    // 지금 상태가 카드의 "이후"와 같을 때만 "이전"을 복원한다. 사용자가 그 뒤에 손으로
    // 바꾼 것을 덮지 않는다.
    undo: (messageId) => {
      const latest = latestChange(get().messages);
      if (
        get().pending ||
        get().isReopened ||
        latest?.messageId !== messageId ||
        latest.change.undo !== "available"
      ) {
        return;
      }
      const { before, after, basketTripBefore, basketTripAfter } =
        latest.change;
      const mark = (undo: DamiChange["undo"]) =>
        updateReply(messageId, ({ changes }) => ({
          changes: changes.map((c, i) =>
            i === latest.index ? { ...c, undo } : c,
          ),
        }));
      const now = readState();
      const isUntouched =
        sameSnapshot(now, after) &&
        (!basketTripAfter || sameTrip(now.basketTrip, basketTripAfter));
      if (isUntouched) {
        try {
          commit(now, {
            ...before,
            basketTrip: basketTripBefore ?? before.trip,
          });
          mark("undone");
        } catch (error) {
          console.warn("[dami] 되돌리기 실패", error);
          appendLocal({ mood: "sad", text: UNDO_FAILED, actions: [] });
        }
      } else {
        mark("changed");
      }
      persist();
    },

    applyAction: async (messageId, action) => {
      const { isReopened, messages } = get();
      if (isReopened || activeReply(messages)?.id !== messageId) {
        return false;
      }
      const epoch = begin();
      if (epoch === null) return false;
      const outcome = await applyActions(epoch, messageId, [action]);
      settle(epoch);
      return outcome === "applied" && isLive(epoch);
    },

    changeConditions: async (steps, { isQuiet } = {}) => {
      const epoch = begin();
      if (epoch === null) return false;
      try {
        const result = await changeTrip(epoch, (before) =>
          runSteps(before, steps, new Map()),
        );
        return result.status === "saved" && isLive(epoch);
      } catch (error) {
        console.warn("[dami] 조건 변경 실패", error);
        tellFailed(epoch, isQuiet);
        return false;
      } finally {
        settle(epoch);
      }
    },

    toggleBasket: async (content) => {
      const name = withEulReul(content.name);
      if (latestBasketItems().some((item) => item.content.id === content.id)) {
        try {
          useBasketStore.getState().remove(content.id);
        } catch (error) {
          console.warn("[dami] 바구니 변경 실패", error);
          return BASKET_FAILED;
        }
        persist();
        return `${name} 바구니에서 뺐어요`;
      }
      return editBasket(async (epoch) => {
        const result = await changeTrip(epoch, (before) =>
          runSteps(before, stepsToAdd(before, [content]), byId([content])),
        );
        return result.status === "saved" ? `${name} 바구니에 담았어요` : null;
      });
    },

    addAll: (contents) =>
      editBasket(async (epoch) => {
        const inBasket = new Set(latestBasketItems().map((i) => i.content.id));
        const fresh = contents.filter((c) => !inBasket.has(c.id));
        if (fresh.length === 0) return ALL_ADDED;
        // 여러 지역이 섞여 있으면 첫 장소의 지역만 담는다.
        const toAdd = fresh.filter((c) => c.region === fresh[0].region);
        const result = await changeTrip(epoch, (before) =>
          runSteps(before, stepsToAdd(before, toAdd), byId(toAdd)),
        );
        return result.status === "saved"
          ? `${toAdd.length}곳을 바구니에 담았어요`
          : null;
      }),

    prepareRegion: async (region, { isQuiet } = {}) => {
      const epoch = begin();
      if (epoch === null) return false;
      try {
        const result = await changeTrip(epoch, (before) => {
          const dropCount = droppedByRegion(before, region);
          const isHere = (trip: DamiTrip) =>
            tripRegionOf({ trip, basket: before.basket }) === region;
          if (
            dropCount === 0 &&
            isHere(before.trip) &&
            isHere(before.basketTrip)
          ) {
            return { after: before, region: null, dropCount, skipped: false };
          }
          const after = applyToBoth(before, { kind: "region", region });
          return { after, region, dropCount, skipped: false };
        });
        return result.status === "saved";
      } catch (error) {
        console.warn("[dami] 지역 정리 실패", error);
        tellFailed(epoch, isQuiet);
        return false;
      } finally {
        settle(epoch);
      }
    },

    answerRegionConfirm: answerConfirm,

    say: (message) => {
      appendLocal(message);
      persist();
    },
  };
});
