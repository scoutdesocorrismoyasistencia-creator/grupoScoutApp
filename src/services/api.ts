import {
  activeCache,
  actionEpochs,
  buildCacheKey,
  CACHEABLE_ACTIONS,
  FULL_CLEAR_ACTIONS,
  getAuthToken,
  getGlobalClearEpoch,
  inFlightRequests,
  INVALIDATION_MAP,
  invalidateCachePrefixes,
  emitCacheInvalidation,
  clearApiCache,
  READ_ONLY_HELPER_ACTIONS,
  recordQuerySavedAt,
  runRequest,
  setCached as setCachedMemory,
  type CallOptions,
} from './apiCore';
import {
  isAppOnline,
  isOfflineSessionMode,
  markNetworkOffline,
  OFFLINE_CORREGIR_BLOCKED_MESSAGE,
  OFFLINE_WRITE_BLOCKED_MESSAGE,
} from './networkStatus';
import { getQueryRecord, putQueryRecord } from './offlineDb';
import {
  buildFallbackPlanillaFromQueries,
  queueOfflineAttendance,
} from './offlineSync';
import { ApiError } from '../types';

export {
  bindCacheMap,
  buildCacheKey,
  clearApiCache,
  clearQuerySavedAtMap,
  emitCacheInvalidation,
  getAuthToken,
  getCached,
  getQuerySavedAt,
  invalidateCachePrefixes,
  registerNoAuthHandler,
  setAuthToken,
  subscribeCacheInvalidation,
  subscribeQuerySavedAt,
  type CacheInvalidationEvent,
  type CacheInvalidationListener,
  type CallOptions,
} from './apiCore';

export function setCached(
  action: string,
  params: Record<string, unknown>,
  value: unknown,
  persistToOfflineDb = false
): void {
  setCachedMemory(action, params, value);
  if (persistToOfflineDb && CACHEABLE_ACTIONS.has(action)) {
    const key = buildCacheKey(action, params);
    const now = Date.now();
    recordQuerySavedAt(key, now);
    void putQueryRecord(key, action, value, now);
  }
}

async function readQueryFromOfflineDb<T>(
  action: string,
  params: Record<string, unknown>,
  key: string,
  cache: Map<string, unknown>
): Promise<T | null> {
  const record = await getQueryRecord<T>(key);
  if (record) {
    cache.set(key, record.response);
    recordQuerySavedAt(key, record.savedAt);
    return record.response;
  }

  if (action === 'getPlanilla') {
    const fallback = await buildFallbackPlanillaFromQueries(
      String(params.rama ?? ''),
      String(params.unidad ?? '')
    );
    if (fallback) {
      cache.set(key, fallback.items);
      recordQuerySavedAt(key, fallback.savedAt);
      return fallback.items as unknown as T;
    }
  }

  return null;
}

export async function call<T = unknown>(
  action: string,
  params: Record<string, unknown> = {},
  options?: CallOptions
): Promise<T> {
  const isCacheable = CACHEABLE_ACTIONS.has(action);
  const isReadHelper = READ_ONLY_HELPER_ACTIONS.has(action);
  const forceRefresh = Boolean(options?.forceRefresh);

  const isReadOnlyLocalSession = isOfflineSessionMode() && !getAuthToken();

  if (isCacheable) {
    const key = buildCacheKey(action, params);
    const cache = activeCache();

    // Offline or unauthenticated local viewing path: serve from IndexedDB/RAM without network fetch
    if (!isAppOnline() || isReadOnlyLocalSession) {
      const offlineData = await readQueryFromOfflineDb<T>(
        action,
        params,
        key,
        cache
      );
      if (offlineData !== null) {
        return offlineData;
      }
      if (!forceRefresh && cache.has(key)) {
        return cache.get(key) as T;
      }
      throw new ApiError({
        code: 'SERVER',
        message: 'Sin conexión y sin copia local guardada para esta consulta.',
      });
    }

    if (!forceRefresh && cache.has(key)) {
      return cache.get(key) as T;
    }

    if (inFlightRequests.has(key) && !forceRefresh) {
      return (await inFlightRequests.get(key)) as T;
    }

    const startGlobalEpoch = getGlobalClearEpoch();
    const startActionEpoch = actionEpochs.get(action) ?? 0;

    const promise = runRequest<T>(action, params)
      .then((res) => {
        const now = Date.now();
        if (
          startGlobalEpoch === getGlobalClearEpoch() &&
          startActionEpoch === (actionEpochs.get(action) ?? 0)
        ) {
          cache.set(key, res);
        }
        recordQuerySavedAt(key, now);
        void putQueryRecord(key, action, res, now);
        return res;
      })
      .catch(async (err) => {
        if (err instanceof ApiError && err.isNetworkError) {
          markNetworkOffline();
          const offlineData = await readQueryFromOfflineDb<T>(
            action,
            params,
            key,
            cache
          );
          if (offlineData !== null) {
            return offlineData;
          }
        }
        throw err;
      })
      .finally(() => {
        if (inFlightRequests.get(key) === promise) {
          inFlightRequests.delete(key);
        }
      });

    inFlightRequests.set(key, promise);
    return await promise;
  }

  if (isReadHelper) {
    if (!isAppOnline() || isReadOnlyLocalSession) {
      throw new ApiError({
        code: 'SERVER',
        message: isReadOnlyLocalSession
          ? 'Iniciá sesión para actualizar o consultar este dato.'
          : 'Esta consulta requiere conexión a internet.',
      });
    }
    return await runRequest<T>(action, params);
  }

  // Write actions: block offline unless saveAsistencia + modo === 'nuevo'
  const handleOfflineWrite = async (): Promise<T> => {
    if (action !== 'saveAsistencia') {
      throw new ApiError({
        code: 'SERVER',
        message: OFFLINE_WRITE_BLOCKED_MESSAGE,
      });
    }
    if (params.modo !== 'nuevo') {
      throw new ApiError({
        code: 'SERVER',
        message: OFFLINE_CORREGIR_BLOCKED_MESSAGE,
      });
    }
    return (await queueOfflineAttendance(params)) as unknown as T;
  };

  if (!isAppOnline() || isReadOnlyLocalSession) {
    return await handleOfflineWrite();
  }

  let res: T;
  try {
    res = await runRequest<T>(action, params);
  } catch (err) {
    if (err instanceof ApiError && err.isNetworkError) {
      markNetworkOffline();
      return await handleOfflineWrite();
    }
    throw err;
  }

  if (FULL_CLEAR_ACTIONS.has(action)) {
    clearApiCache();
    emitCacheInvalidation({ clearAll: true, prefixes: [] });
  } else if (Object.prototype.hasOwnProperty.call(INVALIDATION_MAP, action)) {
    const prefixes = INVALIDATION_MAP[action];
    invalidateCachePrefixes(prefixes);
    emitCacheInvalidation({ clearAll: false, prefixes });
  }

  return res;
}
