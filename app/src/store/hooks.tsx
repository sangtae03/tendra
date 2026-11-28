import React, { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

import { asyncKv } from '../services/asyncKv';
import { createRepository } from '../services/db/createRepository';
import { DeviceStore, type StoreState } from './DeviceStore';

const StoreContext = createContext<DeviceStore | null>(null);

/** 앱 전체에 DeviceStore를 하나만 만들어 나눠 준다. */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const store = useMemo(() => new DeviceStore({ kv: asyncKv, createRepo: createRepository }), []);
  useEffect(() => {
    void store.init();
    return () => {
      void store.shutdown();
    };
  }, [store]);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): DeviceStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('StoreProvider 안에서만 쓸 수 있습니다.');
  return store;
}

/** 필요한 값만 골라 구독한다. 고른 값이 그대로면 다시 그리지 않는다. */
export function useStoreSelector<T>(selector: (s: StoreState) => T, equal: (a: T, b: T) => boolean = Object.is): T {
  const store = useStore();
  const cache = useRef<{ state: StoreState; value: T } | null>(null);
  const getSnapshot = (): T => {
    const state = store.getState();
    const prev = cache.current;
    if (prev && prev.state === state) return prev.value;
    const value = selector(state);
    if (prev && equal(prev.value, value)) {
      cache.current = { state, value: prev.value };
      return prev.value;
    }
    cache.current = { state, value };
    return value;
  };
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
