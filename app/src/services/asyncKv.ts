import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeyValueStore } from './storage';

/** 휴대폰 저장소(AsyncStorage)를 KeyValueStore 규칙에 맞춘 것 */
export const asyncKv: KeyValueStore = {
  getItem: (k) => AsyncStorage.getItem(k),
  setItem: (k, v) => AsyncStorage.setItem(k, v),
  removeItem: (k) => AsyncStorage.removeItem(k),
};
