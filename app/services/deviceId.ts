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
    await AsyncStorage.setItem(KEY, id);
    return id;
  })().catch((error) => {
    cached = null; // 저장소 실패가 영구 캐시되지 않게 한다.
    throw error;
  });
  return cached;
}
