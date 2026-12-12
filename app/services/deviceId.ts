import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

const KEY = 'dami.deviceId';
let cached: Promise<string> | null = null;

// 비로그인 담이 호출의 rate limit 키다. 한 번 만들면 기기에 남긴다.
export function getDeviceId(): Promise<string> {
  cached ??= (async () => {
    const stored = await AsyncStorage.getItem(KEY);
    if (stored) {
      return stored;
    }
    const id = Crypto.randomUUID();
    // 저장에 실패해도 이번 실행 동안은 같은 id를 쓴다.
    await AsyncStorage.setItem(KEY, id).catch((error) => {
      console.warn('[dami] 기기 id 저장 실패', error);
    });
    return id;
  })().catch((error) => {
    cached = null; // 읽기 실패가 영구 캐시되지 않게 한다.
    throw error;
  });
  return cached;
}
