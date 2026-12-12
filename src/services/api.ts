import { BACKEND_URL, REAL_ACTIONS } from '../config/constants';
import { ApiError, type ApiErrorPayload } from '../types';
import { mockCall } from './mockDb';

export interface CallOptions {
  forzarRed?: boolean;
  forceRefresh?: boolean;
  skipCache?: boolean;
}

const WRITE_ACTIONS = new Set<string>([
  'saveSocio',
  'saveDatosRama',
  'saveEspecialidad',
  'saveAsistencia',
  'saveUsuario',
  'deleteUsuario',
  'saveConfigTextos',
  'saveConfigCampo',
  'saveValoresVigentes',
  'saveEstadoAnualSocio',
  'registrarCobroCuota',
  'anularCobroCuota',
  'saveMovimientoFondo',
  'anularMovimientoFondo',
]);

let inMemoryIdToken: string | null = null;
let noAuthHandler: (() => void) | null = null;
let activeCacheMap: Map<string, unknown> = new Map<string, unknown>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const actionEpochs = new Map<string, number>();
let cacheEpoch = 0;

function getActionEpoch(action: string): number {
  return actionEpochs.get(action) ?? 0;
}

export function bindCacheMap(map: Map<string, unknown>) {
  activeCacheMap = map;
}

export function getCacheKey(
  action: string,
  params: Record<string, unknown> = {}
): string {
  return action + JSON.stringify(params);
}

export function getCached<T = unknown>(
  action: string,
  params: Record<string, unknown> = {}
): T | undefined {
  const key = getCacheKey(action, params);
  if (!activeCacheMap.has(key)) return undefined;
  return activeCacheMap.get(key) as T;
}

export function setCached(
  action: string,
  params: Record<string, unknown>,
  value: unknown
): void {
  const key = getCacheKey(action, params);
  activeCacheMap.set(key, value);
}

export function clearApiCache(): void {
  cacheEpoch += 1;
  actionEpochs.clear();
  activeCacheMap.clear();
  inFlightRequests.clear();
}

export function invalidarCacheModulo(_accion?: string): void {
  clearApiCache();
}

export function isWriteAction(action: string): boolean {
  return WRITE_ACTIONS.has(action) || /^(save|delete|registrar|anular)/i.test(action);
}

export function setAuthToken(token: string | null) {
  inMemoryIdToken = token;
  if (!token) {
    clearApiCache();
  }
}

export function getAuthToken(): string | null {
  return inMemoryIdToken;
}

export function registerNoAuthHandler(handler: (() => void) | null) {
  noAuthHandler = handler;
}

interface BackendEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: ApiErrorPayload;
}

async function executeRealCall<T>(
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
      message: 'No se pudo conectar con el servidor. Verificá tu conexión e intentá nuevamente.',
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

  return parsed.data as T;
}

async function performCall<T>(
  action: string,
  params: Record<string, unknown>
): Promise<T> {
  if (!REAL_ACTIONS.includes(action)) {
    return (await mockCall(action, params)) as T;
  }

  try {
    return await executeRealCall<T>(action, params, inMemoryIdToken);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'NO_AUTH') {
      noAuthHandler?.();
    }
    throw err;
  }
}

export async function call<T = unknown>(
  action: string,
  params: Record<string, unknown> = {},
  options: CallOptions = {}
): Promise<T> {
  if (isWriteAction(action)) {
    const result = await performCall<T>(action, params);
    invalidarCacheModulo(action);
    return result;
  }

  const bypassCache = options.skipCache || action === 'getBootstrap';
  if (bypassCache) {
    return performCall<T>(action, params);
  }

  const forzarRed = Boolean(options.forzarRed || options.forceRefresh);
  const cacheKey = getCacheKey(action, params);

  if (forzarRed) {
    activeCacheMap.delete(cacheKey);
    inFlightRequests.delete(cacheKey);
  } else {
    if (activeCacheMap.has(cacheKey)) {
      return activeCacheMap.get(cacheKey) as T;
    }

    if (inFlightRequests.has(cacheKey)) {
      return inFlightRequests.get(cacheKey) as Promise<T>;
    }
  }

  const requestEpoch = cacheEpoch;
  const requestActionEpoch = getActionEpoch(action);
  const requestToken = inMemoryIdToken;

  const promise = performCall<T>(action, params)
    .then((data) => {
      if (
        cacheEpoch === requestEpoch &&
        getActionEpoch(action) === requestActionEpoch &&
        inMemoryIdToken === requestToken
      ) {
        activeCacheMap.set(cacheKey, data);
      }
      return data;
    })
    .finally(() => {
      if (inFlightRequests.get(cacheKey) === promise) {
        inFlightRequests.delete(cacheKey);
      }
    });

  inFlightRequests.set(cacheKey, promise);
  return promise;
}
