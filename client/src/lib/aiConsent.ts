import { ApiError } from "@/lib/errors";

// 담이와 AI 일정 생성은 내용을 Anthropic에 보낸다. 보내도 된다고 한 것을 기기에 남긴다.
// 보내는 내용이나 받는 곳이 바뀌면 버전을 올려 다시 묻는다.
const STORAGE_KEY = "ai.consent";
const VERSION = "1";

// 저장소에 적지 못했을 때만 쓴다. 이 페이지 동안은 저장소보다 먼저 본다.
let unsaved: boolean | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

// 다른 탭에서 동의하거나 거뒀다. 이 탭이 기억하던 것보다 나중이므로 저장소를 따른다. 보이는
// 화면이 없어도 따라야 해서 구독과 상관없이 듣는다.
if (typeof window !== "undefined") {
  window.addEventListener("storage", ({ key }) => {
    // 저장소를 통째로 비우면 key가 null이다.
    if (key !== STORAGE_KEY && key !== null) return;
    unsaved = null;
    notify();
  });
}

// 다른 탭에서 거둔 것을 바로 따르도록 부를 때마다 저장소를 읽는다.
export function hasAiConsent(): boolean {
  if (unsaved !== null) return unsaved;
  try {
    return localStorage.getItem(STORAGE_KEY) === VERSION;
  } catch {
    return false;
  }
}

function save(isAgreed: boolean) {
  try {
    if (isAgreed) localStorage.setItem(STORAGE_KEY, VERSION);
    else localStorage.removeItem(STORAGE_KEY);
    unsaved = null;
  } catch {
    unsaved = isAgreed;
  }
  notify();
}

export const grantAiConsent = () => save(true);
export const revokeAiConsent = () => save(false);

export function subscribeAiConsent(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** AI로 보내기 직전의 마지막 관문. 묻는 것을 빠뜨린 길이 있어도 여기서 멈춘다. */
export function assertAiConsent(): void {
  if (hasAiConsent()) return;
  throw new ApiError(
    0,
    "AI 이용에 동의하면 이어서 할 수 있어요.",
    "AI_CONSENT_REQUIRED",
  );
}
