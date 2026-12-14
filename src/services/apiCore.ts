import { BACKEND_URL, REAL_ACTIONS } from '../config/constants';
import { ApiError, type ApiErrorPayload } from '../types';
import { mockCall } from './mockDb';
import { markNetworkOffline, markNetworkOnline } from './networkStatus';

export interface CallOptions {
  forceRefresh?: boolean;
}

export interface CacheInvalidationEvent {
  clearAll: boolean;
  prefixes: readonly string[];
}

export type CacheInvalidationListener = (event: CacheInvalidationEvent) => void;

export const CACHEABLE_ACTIONS = new Set<string>([
  'getInicio',
  'listSocios',
  'getSocio',
  'listFamilias',
  'listDatosRama',
  'getDatosRama',
  'listEspecialidades',
  'listAsistencias',
  'getPlanilla',
  'listActividades',
  'getActividad',
  'getAsistenciasSocio',
  'listCuotasAnual',
  'listFondos',
  'getFinanzasConfig',
  'listUsuarios',
  'getHistorico',
  'listConfigRegistro',
  'getConfigCampos',
]);

export const READ_ONLY_HELPER_ACTIONS = new Set<string>([
  'getBootstrap',
  'getSession',
  'getConfig',
  'getLists',
  'getSociosParaEspecialidad',
  'getSociosParaUsuario',
]);

export const FINANZAS_INVALIDATION_PREFIXES: readonly string[] = [
  'listCuotasAnual',
  'listFondos',
  'getFinanzasConfig',
];

export const INVALIDATION_MAP: Record<string, readonly string[]> = {
  saveSocio: [
    'getInicio',
    'listSocios',
    'getSocio',
    'listFamilias',
    'listDatosRama',
    'getDatosRama',
    'listEspecialidades',
    'listAsistencias',
    'getPlanilla',
    'listCuotasAnual',
    'getHistorico',
  ],
  saveEspecialidad: [
    'listDatosRama',
    'getDatosRama',
    'listEspecialidades',
    'getInicio',
    'getHistorico',
  ],
  saveDatosRama: [
    'listDatosRama',
    'getDatosRama',
    'getInicio',
    'getHistorico',
  ],
  saveAsistencia: [
    'listAsistencias',
    'getPlanilla',
    'listActividades',
    'getActividad',
    'getAsistenciasSocio',
    'listDatosRama',
    'getHistorico',
  ],
  registrarCobroCuota: FINANZAS_INVALIDATION_PREFIXES,
  anularCobroCuota: FINANZAS_INVALIDATION_PREFIXES,
  saveEstadoAnualSocio: FINANZAS_INVALIDATION_PREFIXES,
  saveValoresVigentes: FINANZAS_INVALIDATION_PREFIXES,
  saveMovimientoFondo: FINANZAS_INVALIDATION_PREFIXES,
  anularMovimientoFondo: FINANZAS_INVALIDATION_PREFIXES,
  saveUsuario: ['listUsuarios'],
  deleteUsuario: ['listUsuarios'],
};

export const FULL_CLEAR_ACTIONS = new Set<string>([
  'saveConfigTextos',
  'saveConfigCampo',
]);

let inMemoryIdToken: string | null = null;
let noAuthHandler: (() => void) | null = null;

const fallbackCache = new Map<string, unknown>();
let boundCacheMap: Map<string, unknown> | null = null;
export const inFlightRequests = new Map<string, Promise<unknown>>();
export const actionEpochs = new Map<string, number>();
let globalClearEpoch = 0;

const querySavedAtMap = new Map<string, number>();
const querySavedAtListeners = new Set<() => void>();
const invalidationListeners = new Set<CacheInvalidationListener>();

export function activeCache(): Map<string, unknown> {
  return boundCacheMap ?? fallbackCache;
}

export function getGlobalClearEpoch(): number {
  return globalClearEpoch;
}

export function bindCacheMap(map: Map<string, unknown> | null) {
  boundCacheMap = map;
}

export function subscribeCacheInvalidation(
  listener: CacheInvalidationListener
): () => void {
  invalidationListeners.add(listener);
  return () => {
    invalidationListeners.delete(listener);
  };
}

export function emitCacheInvalidation(event: CacheInvalidationEvent): void {
  for (const listener of Array.from(invalidationListeners)) {
    listener(event);
  }
}

export function buildCacheKey(
  action: string,
  params: Record<string, unknown> = {}
): string {
  return action + JSON.stringify(params);
}

export function keyMatchesPrefix(key: string, prefix: string): boolean {
  return (
    key === prefix ||
    key.startsWith(`${prefix}{`) ||
    key.startsWith(`${prefix}[`)
  );
}

export function recordQuerySavedAt(key: string, savedAt: number): void {
  if (querySavedAtMap.get(key) === savedAt) return;
  querySavedAtMap.set(key, savedAt);
  for (const l of Array.from(querySavedAtListeners)) {
    l();
  }
}

export function getQuerySavedAt(
  action: string,
  params: Record<string, unknown> = {}
): number | null {
  const key = buildCacheKey(action, params);
  return querySavedAtMap.get(key) ?? null;
}

export function clearQuerySavedAtMap(): void {
  if (querySavedAtMap.size === 0) return;
  querySavedAtMap.clear();
  for (const l of Array.from(querySavedAtListeners)) {
    l();
  }
}

export function subscribeQuerySavedAt(listener: () => void): () => void {
  querySavedAtListeners.add(listener);
  return () => {
    querySavedAtListeners.delete(listener);
  };
}

export function getCached<T = unknown>(
  action: string,
  params: Record<string, unknown> = {}
): T | undefined {
  if (!CACHEABLE_ACTIONS.has(action)) return undefined;
  const key = buildCacheKey(action, params);
  const cache = activeCache();
  if (!cache.has(key)) return undefined;
  return cache.get(key) as T;
}

export function setCached(
  action: string,
  params: Record<string, unknown>,
  value: unknown
): void {
  if (!CACHEABLE_ACTIONS.has(action)) return;
  const key = buildCacheKey(action, params);
  activeCache().set(key, value);
}

export function invalidateCachePrefixes(prefixes: readonly string[]): void {
  const cache = activeCache();
  for (const prefix of prefixes) {
    actionEpochs.set(prefix, (actionEpochs.get(prefix) ?? 0) + 1);
  }
  for (const key of Array.from(cache.keys())) {
    if (prefixes.some((prefix) => keyMatchesPrefix(key, prefix))) {
      cache.delete(key);
    }
  }
  for (const key of Array.from(inFlightRequests.keys())) {
    if (prefixes.some((prefix) => keyMatchesPrefix(key, prefix))) {
      inFlightRequests.delete(key);
    }
  }
}

export function clearApiCache(): void {
  globalClearEpoch += 1;
  actionEpochs.clear();
  activeCache().clear();
  fallbackCache.clear();
  inFlightRequests.clear();
}

export function setAuthToken(token: string | null) {
  inMemoryIdToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryIdToken;
}

export function registerNoAuthHandler(handler: (() => void) | null) {
  noAuthHandler = handler;
}

export function notifyNoAuth(): void {
  noAuthHandler?.();
}

interface BackendEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: ApiErrorPayload;
}

export async function executeRealCall<T>(
  action: string,
  params: Record<string, unknown>,
  token: string | null
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BACKEND_URL, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        token: token ?? '',
        action,
        params,
      }),
      redirect: 'follow',
    });
  } catch {
    throw new ApiError({
      code: 'SERVER',
      message:
        'No se pudo conectar con el servidor. Verificá tu conexión e intentá nuevamente.',
      isNetworkError: true,
    });
  }

  let parsed: BackendEnvelope<T>;
  try {
    parsed = (await response.json()) as BackendEnvelope<T>;
  } catch {
    throw new ApiError({
      code: 'SERVER',
      message: 'La respuesta del servidor no tiene un formato válido.',
    });
  }

  if (!parsed.ok) {
    throw new ApiError(
      parsed.error ?? {
        code: 'SERVER',
        message: 'Ocurrió un error inesperado en el servidor.',
      }
    );
  }

  markNetworkOnline();
  return parsed.data as T;
}

export async function runRequest<T>(
  action: string,
  params: Record<string, unknown>
): Promise<T> {
  if (!REAL_ACTIONS.includes(action)) {
    markNetworkOnline();
    return (await mockCall(action, params)) as T;
  }

  try {
    return await executeRealCall<T>(action, params, inMemoryIdToken);
  } catch (err) {
    if (err instanceof ApiError && err.isNetworkError) {
      markNetworkOffline();
    } else if (err instanceof ApiError && err.code === 'NO_AUTH') {
      clearApiCache();
      noAuthHandler?.();
    }
    throw err;
  }
}
