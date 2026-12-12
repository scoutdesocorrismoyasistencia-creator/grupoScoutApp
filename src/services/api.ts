import { BACKEND_URL, REAL_ACTIONS } from '../config/constants';
import { ApiError, type ApiErrorPayload } from '../types';
import { mockCall } from './mockDb';

export interface CallOptions {
  forzarRed?: boolean;
  forceRefresh?: boolean;
  skipCache?: boolean;
}

const CACHE_INVALIDATION_MAP: Record<string, readonly string[] | '*'> = {
  // Finanzas
  saveValoresVigentes: ['listCuotasAnual', 'listFondos', 'getFinanzasConfig'],
  saveEstadoAnualSocio: ['listCuotasAnual', 'listFondos', 'getFinanzasConfig'],
  registrarCobroCuota: ['listCuotasAnual', 'listFondos', 'getFinanzasConfig'],
  anularCobroCuota: ['listCuotasAnual', 'listFondos', 'getFinanzasConfig'],
  saveMovimientoFondo: ['listCuotasAnual', 'listFondos', 'getFinanzasConfig'],
  anularMovimientoFondo: ['listCuotasAnual', 'listFondos', 'getFinanzasConfig'],
  // Socios
  saveSocio: [
    'getInicio',
    'listSocios',
    'getSocio',
    'listFamilias',
    'listDatosRama',
    'listCuotasAnual',
    'getHistorico',
  ],
  // Datos Ramas y Especialidades
  saveDatosRama: [
    'getInicio',
    'listDatosRama',
    'getDatosRama',
    'listEspecialidades',
    'getHistorico',
  ],
  saveEspecialidad: [
    'getInicio',
    'listDatosRama',
    'getDatosRama',
    'listEspecialidades',
    'getHistorico',
  ],
  // Asistencias
  saveAsistencia: [
    'listAsistencias',
    'getPlanilla',
    'listActividades',
    'getActividad',
    'getAsistenciasSocio',
    'listDatosRama',
    'getHistorico',
  ],
  // Usuarios
  saveUsuario: ['listUsuarios'],
  deleteUsuario: ['listUsuarios'],
  // Configuración
  saveConfigTextos: '*',
  saveConfigCampo: '*',
};

let inMemoryIdToken: string | null = null;
let noAuthHandler: (() => void) | null = null;
let activeCacheMap: Map<string, unknown> = new Map<string, unknown>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const actionEpochs = new Map<string, number>();
let cacheEpoch = 0;

function getActionEpoch(action: string): number {
  return actionEpochs.get(action) ?? 0;
}

function keyMatchesAction(cacheKey: string, action: string): boolean {
  return cacheKey === action || cacheKey.startsWith(`${action}{`);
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

export function invalidateCacheActions(actions: readonly string[]): void {
  if (actions.length === 0) return;

  for (const action of actions) {
    actionEpochs.set(action, getActionEpoch(action) + 1);
  }

  for (const key of Array.from(activeCacheMap.keys())) {
    if (actions.some((a) => keyMatchesAction(key, a))) {
      activeCacheMap.delete(key);
    }
  }

  for (const key of Array.from(inFlightRequests.keys())) {
    if (actions.some((a) => keyMatchesAction(key, a))) {
      inFlightRequests.delete(key);
    }
  }
}

export function clearApiCache(): void {
  cacheEpoch += 1;
  actionEpochs.clear();
  activeCacheMap.clear();
  inFlightRequests.clear();
}

export function invalidarCacheModulo(accion: string): void {
  const target = CACHE_INVALIDATION_MAP[accion];
  if (!target || target === '*') {
    clearApiCache();
    return;
  }
  invalidateCacheActions(target);
}

export function isWriteAction(action: string): boolean {
  return /^(save|delete|registrar|anular)/i.test(action);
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
