import type { ConfigResponse, ListsData, Session } from '../types';

const DB_NAME = 'gs15_offline_db';
const DB_VERSION = 1;

const STORE_QUERIES = 'queries';
const STORE_OUTBOX = 'outbox';
const STORE_META = 'meta';

const AUTH_SNAPSHOT_ID = 'auth_snapshot';
export const OFFLINE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface OfflineQueryRecord<T = unknown> {
  key: string;
  action: string;
  response: T;
  savedAt: number;
}

export type OutboxItemStatus = 'pending' | 'error' | 'conflict';

export interface OutboxAttendanceSocioItem {
  idSocio: string;
  presente: boolean;
  justificado: boolean;
}

export interface OutboxAttendancePayload {
  modo: 'nuevo';
  rama: string;
  unidad: string;
  fecha: string;
  tipo: string;
  detalle: string;
  suspendida: boolean;
  items: OutboxAttendanceSocioItem[];
}

export interface OutboxAttendanceItem {
  id: string;
  createdAt: number;
  payload: OutboxAttendancePayload;
  status: OutboxItemStatus;
  errorMessage?: string;
}

export interface OfflineMinimalSession {
  nombres: string;
  nickname: string;
  rol: string;
  rolNombre: string;
  alcance: Session['alcance'];
  permisos: Session['permisos'];
}

export interface OfflineAuthSnapshot {
  id: 'auth_snapshot';
  session: OfflineMinimalSession;
  lists: ListsData | null;
  config: ConfigResponse;
  lastOnlineAuthAt: number;
  accountDigest?: string;
}

export async function computeAccountDigest(mail: string): Promise<string> {
  const normalized = mail.trim().toLowerCase();
  if (!normalized) return '';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const data = new TextEncoder().encode(normalized);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback to deterministic non-reversible hash
  }
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `h${(hash >>> 0).toString(16)}`;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('IndexedDB no disponible en este navegador.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_QUERIES)) {
        db.createObjectStore(STORE_QUERIES, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('No se pudo abrir IndexedDB.'));
    };

    req.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB bloqueado.'));
    };
  });

  return dbPromise;
}

function runTx<T>(
  storeNames: string | string[],
  mode: IDBTransactionMode,
  executor: (tx: IDBTransaction) => Promise<T> | IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let resultValue: T;
        let hasResult = false;

        tx.oncomplete = () => {
          resolve(hasResult ? resultValue : (undefined as unknown as T));
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('Error en transacción de IndexedDB.'));
        };
        tx.onabort = () => {
          reject(tx.error ?? new Error('Transacción de IndexedDB abortada.'));
        };

        try {
          const outcome = executor(tx);
          if (outcome instanceof IDBRequest) {
            outcome.onsuccess = () => {
              resultValue = outcome.result;
              hasResult = true;
            };
          } else {
            outcome
              .then((val) => {
                resultValue = val;
                hasResult = true;
              })
              .catch((err) => {
                try {
                  tx.abort();
                } catch {
                  // ignore abort errors
                }
                reject(err);
              });
          }
        } catch (err) {
          try {
            tx.abort();
          } catch {
            // ignore abort errors
          }
          reject(err);
        }
      })
  );
}

export async function getQueryRecord<T = unknown>(
  key: string
): Promise<OfflineQueryRecord<T> | undefined> {
  if (!isIndexedDbAvailable()) return undefined;
  try {
    const res = await runTx<OfflineQueryRecord<T> | undefined>(
      STORE_QUERIES,
      'readonly',
      (tx) => tx.objectStore(STORE_QUERIES).get(key)
    );
    return res ?? undefined;
  } catch {
    return undefined;
  }
}

export async function putQueryRecord<T = unknown>(
  key: string,
  action: string,
  response: T,
  savedAt: number = Date.now()
): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const record: OfflineQueryRecord<T> = {
      key,
      action,
      response,
      savedAt,
    };
    await runTx(STORE_QUERIES, 'readwrite', (tx) =>
      tx.objectStore(STORE_QUERIES).put(record)
    );
  } catch {
    // No bloquea la ejecución si el almacenamiento local falla
  }
}

export async function getAllQueryRecords(): Promise<OfflineQueryRecord[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const all = await runTx<OfflineQueryRecord[]>(
      STORE_QUERIES,
      'readonly',
      (tx) => tx.objectStore(STORE_QUERIES).getAll()
    );
    return Array.isArray(all) ? all : [];
  } catch {
    return [];
  }
}

export async function getQueryRecordsByAction(
  action: string
): Promise<OfflineQueryRecord[]> {
  const all = await getAllQueryRecords();
  return all.filter((r) => r.action === action);
}

export async function clearQueriesStore(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    await runTx(STORE_QUERIES, 'readwrite', (tx) =>
      tx.objectStore(STORE_QUERIES).clear()
    );
  } catch {
    // ignore
  }
}

export async function getOutboxItems(): Promise<OutboxAttendanceItem[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const items = await runTx<OutboxAttendanceItem[]>(
      STORE_OUTBOX,
      'readonly',
      (tx) => tx.objectStore(STORE_OUTBOX).getAll()
    );
    return Array.isArray(items)
      ? items.sort((a, b) => a.createdAt - b.createdAt)
      : [];
  } catch {
    return [];
  }
}

export async function putOutboxItem(item: OutboxAttendanceItem): Promise<void> {
  if (!isIndexedDbAvailable()) {
    throw new Error('IndexedDB no está disponible para guardar asistencias sin conexión.');
  }
  await runTx(STORE_OUTBOX, 'readwrite', (tx) =>
    tx.objectStore(STORE_OUTBOX).put(item)
  );
}

export async function deleteOutboxItem(id: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  await runTx(STORE_OUTBOX, 'readwrite', (tx) =>
    tx.objectStore(STORE_OUTBOX).delete(id)
  );
}

export async function getOfflineAuthSnapshot(): Promise<OfflineAuthSnapshot | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const snap = await runTx<OfflineAuthSnapshot | undefined>(
      STORE_META,
      'readonly',
      (tx) => tx.objectStore(STORE_META).get(AUTH_SNAPSHOT_ID)
    );
    return snap ?? null;
  } catch {
    return null;
  }
}

export async function saveOfflineAuthSnapshot(params: {
  session: Pick<Session, 'nombres' | 'nickname' | 'rol' | 'rolNombre' | 'alcance' | 'permisos'> & {
    mail?: string;
  };
  lists: ListsData | null;
  config: ConfigResponse;
  lastOnlineAuthAt?: number;
  accountDigest?: string;
}): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const digest =
      params.accountDigest ??
      (params.session.mail ? await computeAccountDigest(params.session.mail) : undefined);

    const minimalSession: OfflineMinimalSession = {
      nombres: params.session.nombres ?? '',
      nickname: params.session.nickname ?? '',
      rol: params.session.rol ?? '',
      rolNombre: params.session.rolNombre ?? '',
      alcance: {
        rama: params.session.alcance?.rama ?? '',
        unidad: params.session.alcance?.unidad ?? '',
        todasRamas: Boolean(params.session.alcance?.todasRamas),
        unidadTodas: Boolean(params.session.alcance?.unidadTodas),
      },
      permisos: params.session.permisos,
    };

    const snapshot: OfflineAuthSnapshot = {
      id: AUTH_SNAPSHOT_ID,
      session: minimalSession,
      lists: params.lists,
      config: params.config,
      lastOnlineAuthAt: params.lastOnlineAuthAt ?? Date.now(),
      ...(digest ? { accountDigest: digest } : {}),
    };
    await runTx(STORE_META, 'readwrite', (tx) =>
      tx.objectStore(STORE_META).put(snapshot)
    );
  } catch {
    // ignore
  }
}

export function isOfflineAuthSnapshotValid(
  snapshot: OfflineAuthSnapshot | null,
  now: number = Date.now()
): boolean {
  if (!snapshot || !snapshot.session) return false;
  const legacyEstado = (snapshot.session as { estado?: string }).estado;
  if (legacyEstado && legacyEstado !== 'activo') return false;
  if (typeof snapshot.lastOnlineAuthAt !== 'number') return false;
  return now - snapshot.lastOnlineAuthAt <= OFFLINE_MAX_AGE_MS;
}

export async function clearAllOfflineDb(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    await runTx(
      [STORE_QUERIES, STORE_OUTBOX, STORE_META],
      'readwrite',
      (tx) => {
        tx.objectStore(STORE_QUERIES).clear();
        tx.objectStore(STORE_OUTBOX).clear();
        tx.objectStore(STORE_META).clear();
        return new Promise<void>((resolve) => {
          resolve();
        });
      }
    );
  } catch {
    // ignore
  }
}
