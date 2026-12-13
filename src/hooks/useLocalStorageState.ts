import { useState, useEffect, useCallback, Dispatch, SetStateAction } from 'react';

/**
 * useState synced to localStorage. Safe against SSR / private mode failures.
 */
export function useLocalStorageState<T>(
  key: string,
  defaultValue: T,
  options?: {
    serialize?: (value: T) => string;
    deserialize?: (raw: string) => T;
  }
): [T, Dispatch<SetStateAction<T>>] {
  const serialize = options?.serialize ?? ((v: T) => JSON.stringify(v));
  const deserialize = options?.deserialize ?? ((raw: string) => JSON.parse(raw) as T);

  const [state, setState] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return defaultValue;
      return deserialize(raw);
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, serialize(state));
    } catch {
      // quota / private mode — ignore
    }
  }, [key, state, serialize]);

  const setBoth = useCallback<Dispatch<SetStateAction<T>>>((updater) => {
    setState(updater);
  }, []);

  return [state, setBoth];
}
