import { create } from "zustand";

import type { ParsedApiError } from "@/lib/errors";
import { withEmptyDays } from "@/lib/itineraryEdit";
import {
  activeVariantOf,
  applySuggestion,
  openSuggestions,
  suggestionKey,
} from "@/lib/itineraryVariants";
import {
  type KeptItineraryDraft,
  keepInTab,
  type OwnedDraft,
  parseItineraryDraft,
} from "@/lib/tabDrafts";
import { showNotice } from "@/stores/noticeStore";
import type { BasketItem } from "@/types/basket";
import type {
  Day,
  ItineraryGenerateRequest,
  ItineraryGenerateResponse,
  ItineraryResponse,
  ItinerarySuggestion,
} from "@/types/itinerary";
import type { Region } from "@/types/region";
import type { CompanionCondition } from "@/types/travel-condition";

export interface DraftRequest {
  region: Region;
  startDate: string;
  nights: number;
  companions: CompanionCondition[];
  options: ItineraryGenerateRequest;
  // 만들 때의 바구니. 저장하면 이 장소들만 바구니에서 뺀다.
  items: BasketItem[];
}

export type DraftPhase =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "preview";
      data: ItineraryGenerateResponse;
      error?: ParsedApiError;
    }
  | { status: "loginPreview"; data: ItineraryGenerateResponse }
  | { status: "saving"; data: ItineraryGenerateResponse }
  | { status: "saved"; data: ItineraryResponse }
  | { status: "error"; error: ParsedApiError };

interface ItineraryDraftState extends OwnedDraft {
  phase: DraftPhase;
  request: DraftRequest | null;
  // start와 reset이 올린다. 요청을 보낼 때의 값과 다르면 늦게 온 응답이다.
  turn: number;
  variantIndex: number;
  // 안마다 고친 일정.
  edited: Record<number, Day[]>;
  // 받아들였거나 괜찮다고 한 제안.
  closedSuggestions: string[];
  selectedDay: number;
  start: (request: DraftRequest) => number;
  // 차례가 지났으면 버리고 false를 준다.
  finish: (turn: number, phase: DraftPhase) => boolean;
  chooseVariant: (index: number) => void;
  selectDay: (index: number) => void;
  // change는 장소가 없는 날까지 여행 일수만큼 받는다. 저장하는 동안에는 고치지 않는다.
  edit: (change: (days: Day[]) => Day[]) => void;
  acceptSuggestion: (suggestion: ItinerarySuggestion) => void;
  rejectSuggestion: (suggestion: ItinerarySuggestion) => void;
  beginSave: () => { turn: number; data: ItineraryGenerateResponse } | null;
  reset: () => void;
}

const GENERATE_INTERRUPTED =
  "만드는 중에 화면이 새로 고쳐졌어요. 일정 만들기를 다시 눌러 주세요.";
const SAVE_INTERRUPTED =
  "저장하는 중에 화면이 새로 고쳐졌어요. 이미 저장됐을 수 있으니 내 일정을 먼저 확인해 주세요.";

const EMPTY_DAYS: Day[] = [];

const EMPTY_DRAFT = {
  variantIndex: 0,
  edited: {},
  closedSuggestions: [],
  selectedDay: 0,
};

/** 지금 보일 일정. 고친 것이 있으면 고친 것이다. */
export function draftDays(state: ItineraryDraftState): Day[] {
  const { phase, variantIndex, edited } = state;
  switch (phase.status) {
    case "preview":
    case "loginPreview":
    case "saving":
      return (
        edited[variantIndex] ?? activeVariantOf(phase.data, variantIndex).days
      );
    default:
      return EMPTY_DAYS;
  }
}

/**
 * 지금 물어볼 순서 바꾸기 제안. 서버는 첫 안의 시각으로만 제안한다. 부를 때마다 새
 * 배열을 주므로 스토어의 selector로 쓰면 끝없이 다시 그린다.
 */
export function draftSuggestions(
  state: ItineraryDraftState,
): ItinerarySuggestion[] {
  const { phase, variantIndex, closedSuggestions } = state;
  if (phase.status !== "preview" && phase.status !== "loginPreview") return [];
  if (variantIndex !== 0) return [];
  return openSuggestions(
    draftDays(state),
    phase.data.suggestions,
    closedSuggestions,
  );
}

// 저장하는 동안 고치면 보낸 일정과 달라지고, 응답이 오면 사라진다.
function editDays(
  state: ItineraryDraftState,
  change: (days: Day[]) => Day[],
): Partial<ItineraryDraftState> {
  const { phase, variantIndex, edited } = state;
  if (phase.status !== "preview" && phase.status !== "loginPreview") return {};
  const days = change(withEmptyDays(draftDays(state), phase.data.duration));
  return { edited: { ...edited, [variantIndex]: days } };
}

/** 만드는 중이거나 만든 일정. 화면을 옮기거나 새로 고쳐도 이 탭에 남는다. */
export const useItineraryDraftStore = create<ItineraryDraftState>(
  (set, get) => ({
    phase: { status: "idle" },
    request: null,
    turn: 0,
    owner: null,
    ...EMPTY_DRAFT,

    claim: (uid) => tabDraft.claim(uid),

    forgetMember: () => tabDraft.forgetMember(),

    release: () => {
      get().reset();
      set({ owner: null });
    },

    start: (request) => {
      const turn = get().turn + 1;
      set({ ...EMPTY_DRAFT, phase: { status: "loading" }, request, turn });
      return turn;
    },

    finish: (turn, phase) => {
      if (turn !== get().turn) return false;
      set({ phase });
      return true;
    },

    chooseVariant: (index) => {
      const { phase } = get();
      if (phase.status !== "preview" && phase.status !== "loginPreview") return;
      if (phase.data.variants[index]) set({ variantIndex: index });
    },

    selectDay: (index) => set({ selectedDay: index }),

    edit: (change) => set((state) => editDays(state, change)),

    acceptSuggestion: (suggestion) =>
      set((state) => {
        const key = suggestionKey(suggestion);
        if (!draftSuggestions(state).some((s) => suggestionKey(s) === key)) {
          return state;
        }
        return {
          ...editDays(state, (days) => applySuggestion(days, suggestion)),
          closedSuggestions: [...state.closedSuggestions, key],
        };
      }),

    rejectSuggestion: (suggestion) =>
      set(({ closedSuggestions }) => ({
        closedSuggestions: [...closedSuggestions, suggestionKey(suggestion)],
      })),

    beginSave: () => {
      const { phase, turn } = get();
      if (phase.status !== "preview") return null;
      set({ phase: { status: "saving", data: phase.data } });
      return { turn, data: phase.data };
    },

    reset: () =>
      set(({ turn }) => ({
        ...EMPTY_DRAFT,
        phase: { status: "idle" },
        request: null,
        turn: turn + 1,
      })),
  }),
);

// 새로 고치면 보낸 요청의 답을 받을 수 없다. 만드는 중이던 것은 그랬다는 것만 남긴다.
function keptOf(state: ItineraryDraftState): KeptItineraryDraft | null {
  const { phase, request, edited, closedSuggestions } = state;
  switch (phase.status) {
    case "idle":
    case "error":
      return null;
    case "loading":
    case "saved":
      return { phase };
    default: {
      const { variantIndex, selectedDay } = state;
      return request
        ? {
            phase,
            request,
            edited,
            closedSuggestions,
            variantIndex,
            selectedDay,
          }
        : null;
    }
  }
}

function revive(kept: KeptItineraryDraft): Partial<ItineraryDraftState> {
  const { phase } = kept;
  switch (phase.status) {
    // 저절로 다시 만들면 AI를 두 번 부른다. 어느 화면에서든 바로 알리고, 새 idle을 주어
    // 저장소의 표시를 지운다. 남겨 두면 한참 뒤 일정 화면에서 까닭 모를 안내가 나온다.
    case "loading":
      showNotice(GENERATE_INTERRUPTED);
      return { phase: { status: "idle" } };
    case "saving":
      return {
        ...kept,
        phase: {
          status: "preview",
          data: phase.data,
          error: { message: SAVE_INTERRUPTED },
        },
      };
    default:
      return kept;
  }
}

const tabDraft = keepInTab(useItineraryDraftStore, {
  name: "itinerary",
  groups: [
    ["phase", "request", "edited", "closedSuggestions"],
    ["variantIndex", "selectedDay"],
  ],
  pick: keptOf,
  parse: parseItineraryDraft,
  revive,
  isBlank: ({ phase }) => phase.status === "loading",
});

/**
 * 이 탭의 저장소에 남은 일정의 상태. 세션을 확인한 뒤에도 보던 일정이 없는데 남아 있으면
 * 세션이 풀린 회원의 것이다.
 */
export function keptDraftStatus():
  | KeptItineraryDraft["phase"]["status"]
  | null {
  return tabDraft.peek()?.phase.status ?? null;
}
