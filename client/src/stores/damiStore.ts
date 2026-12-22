import { create } from "zustand";

import { planDamiActions } from "@/lib/dami/actions";
import {
  activeReply,
  errorMessage,
  historyPlaces,
  latestChange,
  retryableMessageId,
  retryTextOf,
} from "@/lib/dami/chat";
import {
  clearDamiChat,
  loadDamiChat,
  saveDamiChat,
} from "@/lib/dami/chatStorage";
import {
  applyStep,
  diffSnapshots,
  droppedByRegion,
  EMPTY_TRIP,
  sameSnapshot,
  tripRegionOf,
} from "@/lib/dami/snapshot";
import { withEulReul } from "@/lib/dami/surfaceRules";
import { dateToKey } from "@/lib/date";
import { getContentSummaries } from "@/services/contentService";
import type { DamiSendInput } from "@/services/damiService";
import { useBasketStore } from "@/stores/basketStore";
import type { Content } from "@/types/content";
import type {
  DamiAction,
  DamiChange,
  DamiChangeRow,
  DamiHistoryTurn,
  DamiLocalMessage,
  DamiMessage,
  DamiReply,
  DamiSnapshot,
  DamiStep,
  DamiTrip,
} from "@/types/dami";
import { REGIONS, type Region } from "@/types/region";

const BASKET_STORAGE_KEY = "pick-trip-basket";
const MAX_TURNS = 20;
const KEEP_BASKET = "바꾸지 않았어요. 지금 바구니를 그대로 둘게요.";
const APPLY_FAILED =
  "바꾸는 중에 문제가 생겨 아무것도 바꾸지 않았어요. 잠시 후 다시 말해 주세요.";
const UNDO_FAILED = "되돌리지 못했어요. 잠시 후 다시 시도해 주세요.";
const OTHER_REGION = "지금 지역과 다른 곳은 담지 않았어요.";
const INTERRUPTED = "답을 받기 전에 화면이 닫혔어요.";
const BASKET_FAILED = "바구니를 바꾸지 못했어요. 다시 시도해 주세요.";
const ALL_ADDED = "이미 모두 담았어요";

type LocalMessageInput = Omit<DamiLocalMessage, "id" | "role">;

// 요청에는 로그인 정보가 필요해 훅이 넘겨준다.
export interface DamiRequester {
  request: (input: DamiSendInput) => Promise<DamiReply>;
  isGuest: boolean;
}

interface DamiState {
  // 초기 렌더는 빈 대화이고, 마운트 시 sessionStorage에서 1회 로드한다.
  hydrated: boolean;
  messages: DamiMessage[];
  // 서버에 보낼 이전 턴. 답을 받은 턴만 쌓아, 실패한 말을 다시 보내도 겹치지 않는다.
  turns: DamiHistoryTurn[];
  trip: DamiTrip;
  owner: string | null;
  // 답을 기다리거나 바꾸는 중. 이 동안 다른 조작은 받지 않는다.
  pending: boolean;
  awaitingReply: boolean;
  regionConfirm: { region: Region; dropCount: number } | null;
  // 대화를 비울 때마다 1씩 오른다. 그 전에 시작한 일의 결과는 버린다.
  epoch: number;
  draft: string | null;

  hydrate: () => void;
  // 비회원 대화는 이어받고, 다른 회원의 대화면 비운다. 바구니의 claim과 같은 규칙이다.
  claim: (uid: string) => void;
  release: () => void;
  reset: () => void;
  queueDraft: (text: string) => void;
  sendDraft: (requester: DamiRequester) => Promise<void>;
  send: (text: string, requester: DamiRequester) => Promise<void>;
  retry: (messageId: string, requester: DamiRequester) => Promise<void>;
  undo: (messageId: string) => void;
  applyAction: (messageId: string, action: DamiAction) => Promise<void>;
  toggleBasket: (content: Content) => Promise<string | null>;
  addAll: (contents: Content[]) => Promise<string | null>;
  prepareRegion: (region: Region) => Promise<boolean>;
  answerRegionConfirm: (ok: boolean) => void;
  say: (message: LocalMessageInput) => void;
}

// 이 페이지에서 로그인이 확인된 회원. 대화를 비운 뒤 새 대화의 주인을 정하는 데 쓴다.
let memberUid: string | null = null;
// 묻고 있는 지역 확인의 답을 기다리는 쪽.
let resolveRegionConfirm: ((ok: boolean) => void) | null = null;
// 답은 왔지만 변경을 아직 적용하지 않았다. 이때 저장하면 새로고침 뒤에 적용되지 않은
// 답만 남으므로, 끝날 때까지 "답을 기다리는 중"인 저장본을 그대로 둔다.
let isApplyingReply = false;
let messageCount = 0;

// http 환경에는 crypto.randomUUID가 없다. 페이지마다 다른 앞자리를 붙여 새로고침으로
// 복구한 id와 겹치지 않게 한다.
const pageId = crypto.getRandomValues(new Uint32Array(2)).join("-");

function nextId(): string {
  messageCount += 1;
  return `${pageId}-${messageCount}`;
}

const toLocal = (message: LocalMessageInput): DamiLocalMessage => ({
  ...message,
  id: nextId(),
  role: "local",
});

// 다른 탭에서 바꾼 바구니는 이 탭의 스토어에 알려지지 않는다. 옛 값으로 덮지 않게
// 바구니를 읽기 전에 저장된 값과 맞춘다.
function latestBasket() {
  const { hydrated, hydrate, items } = useBasketStore.getState();
  if (!hydrated) {
    hydrate();
    return useBasketStore.getState().items;
  }
  try {
    const stored = localStorage.getItem(BASKET_STORAGE_KEY) ?? "[]";
    if (stored !== JSON.stringify(items)) {
      useBasketStore.setState({ items: [], hydrated: false });
      hydrate();
    }
  } catch {
    // 저장소를 읽을 수 없으면 이 탭의 값이 유일한 값이다.
  }
  return useBasketStore.getState().items;
}

// 지금 여행 지역의 장소만 담는다. 지역이 없으면 첫 장소의 지역으로 정한다.
function addInRegion(snapshot: DamiSnapshot, places: Content[]) {
  const region = tripRegionOf(snapshot) ?? places[0]?.region ?? null;
  const base =
    tripRegionOf(snapshot) === region
      ? snapshot
      : { ...snapshot, trip: { ...snapshot.trip, region } };
  const inBasket = new Set(snapshot.basket.map((i) => i.content.id));
  const inRegion = places.filter((c) => c.region === region);
  return {
    after: applyStep(
      base,
      { kind: "addPlaces", contentIds: inRegion.map((c) => c.id) },
      inRegion,
    ),
    skipped: places.some((c) => c.region !== region && !inBasket.has(c.id)),
  };
}

interface TripPlan {
  after: DamiSnapshot;
  // 바뀌는 지역과 그 때문에 바구니에서 빠지는 곳 수. 0보다 크면 먼저 묻는다.
  region: Region | null;
  dropCount: number;
  // 지역이 달라 담지 않은 장소가 있다.
  skipped: boolean;
}

function runSteps(
  before: DamiSnapshot,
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
    plan.after = applyStep(plan.after, step);
  }
  return plan;
}

// 화면에서 직접 담을 때의 step. 다른 지역 장소면 그 지역으로 바꾼 뒤 담는다.
function stepsToAdd(snapshot: DamiSnapshot, contents: Content[]): DamiStep[] {
  const [first] = contents;
  if (!first) return [];
  const region = tripRegionOf(snapshot);
  const add: DamiStep = {
    kind: "addPlaces",
    contentIds: contents.map((c) => c.id),
  };
  return region === null || region === first.region
    ? [add]
    : [{ kind: "region", region: first.region }, add];
}

const byId = (contents: Content[]) => new Map(contents.map((c) => [c.id, c]));

// 이미 대화나 바구니에 있는 장소는 다시 받지 않는다.
async function loadContents(
  actions: DamiAction[],
  messages: DamiMessage[],
): Promise<Map<string, Content>> {
  const known = byId(latestBasket().map((item) => item.content));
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
      before: DamiSnapshot;
      plan: TripPlan;
      rows: DamiChangeRow[];
    };

export const useDamiStore = create<DamiState>((set, get) => {
  const isLive = (epoch: number) => get().epoch === epoch;

  const readSnapshot = (): DamiSnapshot => ({
    trip: get().trip,
    basket: latestBasket(),
  });

  const persist = () => {
    if (isApplyingReply) return;
    const { messages, turns, trip, owner } = get();
    // 빈 대화에는 주인이 없다. 남겨 두면 다음 비회원의 대화를 앞사람 것으로 잘못 안다.
    if (messages.length === 0 && trip === EMPTY_TRIP) clearDamiChat();
    else saveDamiChat({ messages, turns, trip, owner });
  };

  const answerConfirm = (ok: boolean) => {
    const resolve = resolveRegionConfirm;
    resolveRegionConfirm = null;
    set({ regionConfirm: null });
    resolve?.(ok);
  };

  // 새 대화로 시작한다. 묻던 확인은 거절로 끝내고, 하던 일의 결과는 버린다.
  const startOver = (owner: string | null) => {
    isApplyingReply = false;
    set((s) => ({
      messages: [],
      turns: [],
      trip: EMPTY_TRIP,
      owner,
      pending: false,
      awaitingReply: false,
      epoch: s.epoch + 1,
    }));
    answerConfirm(false);
    persist();
  };

  // 다른 일을 하는 중이면 null. 시작했으면 반드시 settle로 끝낸다.
  const begin = (): number | null => {
    get().hydrate();
    if (get().pending) return null;
    set({ pending: true });
    return get().epoch;
  };

  const settle = (epoch: number) => {
    if (!isLive(epoch)) return;
    isApplyingReply = false;
    set({ pending: false, awaitingReply: false });
    persist();
  };

  const append = (message: DamiMessage) =>
    set((s) => ({ messages: [...s.messages, message] }));

  // 같은 안내를 연달아 누르면 말풍선을 또 붙이지 않는다.
  const appendLocal = (message: LocalMessageInput) => {
    const last = get().messages.at(-1);
    if (last?.role === "local" && last.text === message.text) return;
    append(toLocal(message));
  };

  const updateChanges = (
    messageId: string,
    update: (changes: DamiChange[]) => DamiChange[],
  ) =>
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === messageId && m.role === "dami"
          ? { ...m, changes: update(m.changes) }
          : m,
      ),
    }));

  // 바구니 저장이 실패하면 던지고, 그때는 여행 조건도 바뀌지 않는다.
  const commit = (before: DamiSnapshot, after: DamiSnapshot) => {
    const isBasketChanged =
      after.basket.length !== before.basket.length ||
      after.basket.some((item, i) => item !== before.basket[i]);
    if (isBasketChanged) {
      useBasketStore.getState().save(after.basket);
    }
    set({ trip: after.trip });
  };

  const askRegion = (region: Region, dropCount: number) =>
    new Promise<boolean>((resolve) => {
      resolveRegionConfirm = resolve;
      set({ regionConfirm: { region, dropCount } });
    });

  // 여행 상태를 바꾸는 한 곳. 빠질 곳이 있으면 먼저 묻고, 답한 순간의 최신 상태에서 끝
  // 상태를 다시 계산해 한 번에 저장한다. 묻는 사이 빠질 곳이 늘었으면 다시 묻는다.
  const changeTrip = async (
    epoch: number,
    makePlan: (before: DamiSnapshot) => TripPlan,
  ): Promise<TripResult> => {
    let approved = 0;
    while (true) {
      const before = readSnapshot();
      const plan = makePlan(before);
      if (plan.region === null || plan.dropCount <= approved) {
        const rows = diffSnapshots(before, plan.after);
        commit(before, plan.after);
        return { status: "saved", before, plan, rows };
      }
      const ok = await askRegion(plan.region, plan.dropCount);
      // 묻는 사이 대화를 비웠으면 거절로 끝나 있다.
      if (!ok || !isLive(epoch)) return { status: "declined" };
      approved = plan.dropCount;
    }
  };

  // 담이 답과 부품 조작이 함께 쓴다. 변경 카드는 그 답에 덧붙인다.
  const applyActions = async (
    epoch: number,
    messageId: string,
    actions: DamiAction[],
  ) => {
    try {
      const contents = await loadContents(actions, get().messages);
      if (!isLive(epoch)) return;
      const result = await changeTrip(epoch, (before) =>
        runSteps(
          before,
          planDamiActions(actions, {
            region: tripRegionOf(before),
            tripDate: before.trip.tripDate,
          }),
          contents,
        ),
      );
      if (!isLive(epoch)) return;
      if (result.status !== "saved") {
        appendLocal({ mood: "neutral", text: KEEP_BASKET, actions: [] });
        return;
      }
      const { before, plan, rows } = result;
      if (rows.length > 0) {
        updateChanges(messageId, (changes) => [
          ...changes,
          { rows, before, after: plan.after, undo: "available" },
        ]);
      }
      if (plan.skipped) {
        appendLocal({ mood: "neutral", text: OTHER_REGION, actions: [] });
      }
    } catch (error) {
      console.warn("[dami] 변경 적용 실패", error);
      if (isLive(epoch)) {
        appendLocal({ mood: "sad", text: APPLY_FAILED, actions: [] });
      }
    }
  };

  // 보낼 말풍선은 이미 messages에 있다. begin으로 잡은 pending을 끝까지 쥔다.
  const converse = async (
    epoch: number,
    text: string,
    { request, isGuest }: DamiRequester,
  ) => {
    set({ awaitingReply: true });
    persist();
    try {
      const reply = await request({
        message: text,
        history: get().turns,
        snapshot: readSnapshot(),
        today: dateToKey(new Date()),
      });
      if (!isLive(epoch)) return;
      isApplyingReply = true;
      const id = nextId();
      const turn = {
        user: text,
        dami: reply.text,
        places: historyPlaces(reply),
      };
      set((s) => ({
        awaitingReply: false,
        messages: [
          ...s.messages,
          { id, role: "dami", reply, changes: [], frozen: null },
        ],
        turns: [...s.turns, turn].slice(-MAX_TURNS),
      }));
      await applyActions(epoch, id, reply.actions);
    } catch (error) {
      if (isLive(epoch)) appendLocal(errorMessage(error, text, isGuest));
    } finally {
      settle(epoch);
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

  return {
    hydrated: false,
    messages: [],
    turns: [],
    trip: EMPTY_TRIP,
    owner: null,
    pending: false,
    awaitingReply: false,
    regionConfirm: null,
    epoch: 0,
    draft: null,

    hydrate: () => {
      if (get().hydrated) return;
      const stored = loadDamiChat();
      set({ hydrated: true, ...stored });
      const last = stored?.messages.at(-1);
      if (last?.role === "user") {
        appendLocal({
          mood: "sad",
          text: INTERRUPTED,
          actions: [{ kind: "retry", text: last.text }],
        });
        persist();
      }
    },

    // 세션 확인은 /chat이 아닌 화면에서도 일어나므로 저장된 대화를 먼저 불러와 비교한다.
    claim: (uid) => {
      memberUid = uid;
      get().hydrate();
      const { owner } = get();
      if (owner !== null && owner !== uid) {
        startOver(uid);
        return;
      }
      set({ owner: uid });
      persist();
    },

    release: () => {
      memberUid = null;
      set({ hydrated: true, draft: null });
      startOver(null);
    },

    reset: () => {
      set({ hydrated: true });
      startOver(memberUid);
    },

    queueDraft: (text) => set({ draft: text.trim() || null }),

    // 꺼내는 것과 비우는 것이 한 번에 일어나 effect가 두 번 돌아도 한 번만 보낸다.
    sendDraft: async (requester) => {
      const { draft, pending } = get();
      if (draft === null || pending) return;
      set({ draft: null });
      await get().send(draft, requester);
    },

    send: async (text, requester) => {
      const message = text.trim();
      if (!message) return;
      const epoch = begin();
      if (epoch === null) return;
      // 보내는 순간 직전 답의 부품을 지금 값으로 굳힌다.
      const frozen = readSnapshot();
      const active = activeReply(get().messages);
      set((s) => ({
        messages: [
          ...s.messages.map((m) =>
            m === active && active.reply.surface ? { ...active, frozen } : m,
          ),
          { id: nextId(), role: "user", text: message },
        ],
      }));
      await converse(epoch, message, requester);
    },

    // 사용자 말풍선은 처음 보낼 때 이미 있다. 실패 말풍선만 지우고 다시 보낸다.
    retry: async (messageId, requester) => {
      const { messages } = get();
      const failed = messages.find((m) => m.id === messageId);
      if (
        failed?.role !== "local" ||
        retryableMessageId(messages) !== messageId
      ) {
        return;
      }
      const text = retryTextOf(failed);
      const epoch = text === null ? null : begin();
      if (text === null || epoch === null) return;
      set((s) => ({ messages: s.messages.filter((m) => m.id !== messageId) }));
      await converse(epoch, text, requester);
    },

    // 지금 상태가 카드의 "이후"와 같을 때만 "이전"을 복원한다. 사용자가 그 뒤에 손으로
    // 바꾼 것을 덮지 않는다.
    undo: (messageId) => {
      const latest = latestChange(get().messages);
      if (
        get().pending ||
        latest?.messageId !== messageId ||
        latest.change.undo !== "available"
      ) {
        return;
      }
      const { before, after } = latest.change;
      const mark = (undo: DamiChange["undo"]) =>
        updateChanges(messageId, (changes) =>
          changes.map((c, i) => (i === latest.index ? { ...c, undo } : c)),
        );
      const now = readSnapshot();
      if (sameSnapshot(now, after)) {
        try {
          commit(now, before);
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
      if (activeReply(get().messages)?.id !== messageId) return;
      const epoch = begin();
      if (epoch === null) return;
      await applyActions(epoch, messageId, [action]);
      settle(epoch);
    },

    toggleBasket: (content) =>
      editBasket(async (epoch) => {
        const name = withEulReul(content.name);
        if (latestBasket().some((item) => item.content.id === content.id)) {
          useBasketStore.getState().remove(content.id);
          return `${name} 바구니에서 뺐어요`;
        }
        const result = await changeTrip(epoch, (before) =>
          runSteps(before, stepsToAdd(before, [content]), byId([content])),
        );
        return result.status === "saved" ? `${name} 바구니에 담았어요` : null;
      }),

    addAll: (contents) =>
      editBasket(async (epoch) => {
        const inBasket = new Set(latestBasket().map((i) => i.content.id));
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

    prepareRegion: async (region) => {
      const epoch = begin();
      if (epoch === null) return false;
      try {
        const result = await changeTrip(epoch, (before) => {
          const dropCount = droppedByRegion(before, region);
          if (dropCount === 0) {
            return { after: before, region: null, dropCount, skipped: false };
          }
          const after = applyStep(before, { kind: "region", region });
          // 여행 지역은 그대로고 다른 지역 장소만 빠지면 정해 둔 출발 시각을 지킨다.
          const { departTime } =
            tripRegionOf(before) === region ? before.trip : after.trip;
          return {
            after: { ...after, trip: { ...after.trip, departTime } },
            region,
            dropCount,
            skipped: false,
          };
        });
        return result.status === "saved";
      } catch (error) {
        console.warn("[dami] 지역 정리 실패", error);
        if (isLive(epoch)) {
          appendLocal({ mood: "sad", text: APPLY_FAILED, actions: [] });
        }
        return false;
      } finally {
        settle(epoch);
      }
    },

    answerRegionConfirm: answerConfirm,

    say: (message) => {
      get().hydrate();
      appendLocal(message);
      persist();
    },
  };
});
