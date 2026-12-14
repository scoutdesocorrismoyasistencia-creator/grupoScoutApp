import { useEffect, useSyncExternalStore } from 'react';
import {
  buildCacheKey,
  getQuerySavedAt,
  recordQuerySavedAt,
  subscribeQuerySavedAt,
} from '../services/apiCore';
import { getQueryRecord } from '../services/offlineDb';

const EMPTY_PARAMS: Record<string, unknown> = {};

export function useQuerySavedAt(
  action: string,
  params: Record<string, unknown> = EMPTY_PARAMS
): number | null {
  const paramsJson = JSON.stringify(params);
  const key = `${action}${paramsJson}`;

  const savedAt = useSyncExternalStore(
    subscribeQuerySavedAt,
    () => getQuerySavedAt(action, JSON.parse(paramsJson) as Record<string, unknown>),
    () => null
  );

  useEffect(() => {
    if (savedAt !== null) return;
    let active = true;
    const parsedParams = JSON.parse(paramsJson) as Record<string, unknown>;
    const cacheKey = buildCacheKey(action, parsedParams);
    void getQueryRecord(cacheKey).then((rec) => {
      if (active && rec?.savedAt) {
        recordQuerySavedAt(cacheKey, rec.savedAt);
      }
    });
    return () => {
      active = false;
    };
  }, [action, key, paramsJson, savedAt]);

  return savedAt;
}
