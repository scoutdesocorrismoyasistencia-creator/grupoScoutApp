import { BACKEND_URL, USE_MOCK } from '../config/constants';
import { ApiError, type ApiErrorPayload } from '../types';
import { mockCall } from './mockDb';

let inMemoryIdToken: string | null = null;
let reauthHandler: (() => Promise<string | null>) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryIdToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryIdToken;
}

export function registerReauthHandler(handler: (() => Promise<string | null>) | null) {
  reauthHandler = handler;
}

interface BackendEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: ApiErrorPayload;
}

async function executeRealCall<T>(action: string, params: Record<string, unknown>, token: string | null): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BACKEND_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        token: token ?? '',
        action,
        params,
      }),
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

export async function call<T = unknown>(
  action: string,
  params: Record<string, unknown> = {}
): Promise<T> {
  if (USE_MOCK) {
    return (await mockCall(action, params)) as T;
  }

  try {
    return await executeRealCall<T>(action, params, inMemoryIdToken);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'NO_AUTH' && reauthHandler) {
      const freshToken = await reauthHandler();
      if (freshToken) {
        inMemoryIdToken = freshToken;
        return await executeRealCall<T>(action, params, freshToken);
      }
    }
    throw err;
  }
}
