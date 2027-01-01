import { useEffect, useSyncExternalStore } from 'react';
import { aiConsent } from '../services/aiConsent';

// 지금 동의 상태. 처음 그릴 때 기기에 저장한 기록을 읽는다.
export function useAiConsent() {
  useEffect(() => {
    void aiConsent.load();
  }, []);
  return useSyncExternalStore(aiConsent.subscribe, aiConsent.getState);
}
