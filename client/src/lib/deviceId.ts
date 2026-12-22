const STORAGE_KEY = "pick-trip-device-id";

let cached: string | null = null;

// crypto.randomUUID는 https(또는 localhost)에서만 있어, 없으면 직접 만든다.
function createId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// 비로그인 담이 호출의 rate limit 키다. 한 번 만들면 브라우저에 남긴다.
export function getDeviceId(): string {
  if (cached) return cached;
  try {
    cached = localStorage.getItem(STORAGE_KEY);
  } catch {
    // 저장소를 읽을 수 없으면 새로 만든다.
  }
  if (cached) return cached;
  cached = createId();
  try {
    localStorage.setItem(STORAGE_KEY, cached);
  } catch {
    // 저장에 실패해도 이 페이지 동안은 같은 값을 쓴다.
  }
  return cached;
}
