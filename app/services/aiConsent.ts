import AsyncStorage from '@react-native-async-storage/async-storage';

// 담이와 AI 일정은 대화·조건을 Anthropic에 보낸다. 보내기 전에 기기에서 한 번 동의를 받는다.
// 보내는 내용이 바뀌면 버전을 올린다. 저장된 버전이 다르면 다시 묻는다.
const KEY = 'ai.consent';
const VERSION = '1';

export type AiConsentKind = 'chat' | 'itinerary';

export interface AiConsentState {
  granted: boolean;
  // 띄워 둔 동의 창. 없으면 null.
  asking: AiConsentKind | null;
}

type ConsentStorage = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>;

export function createAiConsent(storage: ConsentStorage) {
  let state: AiConsentState = { granted: false, asking: null };
  const listeners = new Set<() => void>();
  const set = (next: Partial<AiConsentState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };

  // 늦게 끝난 저장이 방금 지운 기록을 되살리지 않도록 부른 순서대로 쓴다.
  let lastWrite: Promise<unknown> = Promise.resolve();
  const write = (job: () => Promise<void>) => {
    const result = lastWrite.then(job);
    lastWrite = result.catch(() => {});
    return result;
  };

  // 기록을 읽기 전에 동의하거나 지웠으면 늦게 읽은 옛 기록을 쓰지 않는다.
  let changed = false;
  let loading: Promise<void> | null = null;
  const load = () => {
    loading ??= storage
      .getItem(KEY)
      .then((stored) => {
        if (!changed && stored === VERSION) set({ granted: true });
      })
      .catch((error) => {
        loading = null; // 읽기 실패가 계속 남지 않게 한다.
        console.warn('[consent] 동의 기록 읽기 실패', error);
      });
    return loading;
  };

  let busy = false;
  let resolveAsk: ((agreed: boolean) => void) | null = null;

  // 동의했으면 true. 창이 떠 있는 동안 온 다른 요청은 무시한다(false).
  const request = async (kind: AiConsentKind): Promise<boolean> => {
    if (state.granted) return true;
    if (busy) return false;
    busy = true;
    try {
      await load();
      if (state.granted) return true;
      return await new Promise<boolean>((resolve) => {
        resolveAsk = resolve;
        set({ asking: kind });
      });
    } finally {
      busy = false;
    }
  };

  const answer = (agreed: boolean) => {
    const resolve = resolveAsk;
    if (!resolve) return;
    resolveAsk = null;
    set({ asking: null, granted: agreed });
    if (agreed) {
      changed = true;
      // 저장에 실패해도 이번 실행 동안은 다시 묻지 않는다.
      write(() => storage.setItem(KEY, VERSION)).catch((error) =>
        console.warn('[consent] 동의 저장 실패', error),
      );
    }
    resolve(agreed);
  };

  // 기기에서 지웠으면 true. 지우지 못해도 이번 실행에서는 동의하지 않은 것으로 본다.
  const clear = async (): Promise<boolean> => {
    changed = true;
    set({ granted: false });
    try {
      await write(() => storage.removeItem(KEY));
      return true;
    } catch (error) {
      console.warn('[consent] 동의 지우기 실패', error);
      return false;
    }
  };

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load,
    request,
    answer,
    clear,
    // 사용자가 거두기. 기록이 남으면 다음 실행에 동의한 것이 되므로, 실패하면 되돌려 다시 거둘 수 있게 한다.
    revoke: async (): Promise<boolean> => {
      const cleared = await clear();
      if (!cleared) set({ granted: true });
      return cleared;
    },
    // 서버로 보내기 직전의 마지막 관문. 앞에서 빠뜨린 길이 있어도 동의 없이 나가지 않는다.
    require: async (): Promise<void> => {
      await load();
      if (!state.granted) throw new Error('AI 이용 동의가 없어 보내지 않았습니다.');
    },
  };
}

export const aiConsent = createAiConsent(AsyncStorage);

// 일정 만들기 앞에서 묻는다. 비로그인 일정은 앱이 규칙으로 만들어 AI로 가는 것이 없다.
export const requestItineraryConsent = (isGuest: boolean): Promise<boolean> =>
  isGuest ? Promise.resolve(true) : aiConsent.request('itinerary');
