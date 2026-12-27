import { PHASE_PRODUCTION_BUILD } from "next/constants";

const RETRY_INTERVAL_MS = 5_000;
// Next는 한 화면을 만드는 데 60초가 넘으면 실패로 본다. 마지막 요청이 끝날 여유를 남긴다.
const RETRY_LIMIT_MS = 45_000;

const isBuilding = () => process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD;

/**
 * 빌드 중에 받지 못한 화면을 안내 문구로 만들어도 되는지. 운영 배포에서는 그 문구가 다시
 * 만들 때까지 남으므로 안 된다. 던지면 배포가 실패하고 앞서 배포한 화면이 남는다.
 */
export function canBuildWithoutContents(): boolean {
  return isBuilding() && process.env.VERCEL_ENV !== "production";
}

/**
 * 빌드 중에 API 서버가 배포로 잠깐 끊겨도 화면이 빈 채 만들어지지 않게 다시 시도한다.
 * 빌드가 아니면 한 번만 부른다.
 */
export async function retryDuringBuild<T>(load: () => Promise<T>): Promise<T> {
  const giveUpAt = Date.now() + RETRY_LIMIT_MS;
  for (;;) {
    try {
      return await load();
    } catch (err) {
      if (!isBuilding() || Date.now() + RETRY_INTERVAL_MS > giveUpAt) throw err;
      await new Promise((resolve) => setTimeout(resolve, RETRY_INTERVAL_MS));
    }
  }
}
