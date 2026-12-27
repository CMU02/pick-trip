import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Basket } from '../types/basket';
import { toPhotoUrl } from '../utils/placePhoto';

const STORAGE_KEY = 'pick-trip:basket';

export const EMPTY_BASKET: Basket = {
  basketId: null,
  conditions: {
    region: null,
    travelDate: null,
    duration: null,
    companion: null,
    stylePrefs: [],
  },
  items: [],
};

export async function loadBasket(): Promise<Basket> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return EMPTY_BASKET;
  const basket = JSON.parse(raw) as Basket;
  // 예전에 담은 장소에는 앱에서 막히는 http 사진 주소가 저장돼 있다.
  return {
    ...basket,
    items: basket.items.map((item) => ({ ...item, thumbnailUrl: toPhotoUrl(item.thumbnailUrl) })),
  };
}

export async function saveBasket(basket: Basket): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(basket));
}
