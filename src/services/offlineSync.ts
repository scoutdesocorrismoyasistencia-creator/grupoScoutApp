import { REAL_ACTIONS } from '../config/constants';
import {
  ApiError,
  type ActividadDetailResponse,
  type ActividadSummary,
  type AsistenciasSocioResponse,
  type ListAsistenciasResponse,
  type ListDatosRamaResponse,
  type ListSociosResponse,
  type PlanillaSocioItem,
} from '../types';
import {
  buildCacheKey,
  clearApiCache,
  emitCacheInvalidation,
  executeRealCall,
  getAuthToken,
  INVALIDATION_MAP,
  invalidateCachePrefixes,
  notifyNoAuth,
  recordQuerySavedAt,
} from './apiCore';
import { mockCall } from './mockDb';
import {
  isAppOnline,
  markNetworkOffline,
  markNetworkOnline,
  OFFLINE_CONFLICT_MESSAGE,
  OFFLINE_DUPLICATE_ATTENDANCE_MESSAGE,
} from './networkStatus';
import {
  deleteOutboxItem,
  getOutboxItems,
  getQueryRecord,
  getQueryRecordsByAction,
  putOutboxItem,
  putQueryRecord,
  type OutboxAttendanceItem,
  type OutboxAttendancePayload,
} from './offlineDb';

export interface OutboxSnapshot {
  items: OutboxAttendanceItem[];
  pendingCount: number;
  errorCount: number;
  conflictCount: number;
  totalCount: number;
  syncing: boolean;
  syncNeedsReauth: boolean;
  lastSyncSummary: string | null;
}

const EMPTY_SNAPSHOT: OutboxSnapshot = {
  items: [],
  pendingCount: 0,
  errorCount: 0,
  conflictCount: 0,
  totalCount: 0,
  syncing: false,
  syncNeedsReauth: false,
  lastSyncSummary: null,
};

let currentSnapshot: OutboxSnapshot = EMPTY_SNAPSHOT;
let snapshotLoaded = false;
let isSyncing = false;
let syncNeedsReauth = false;
let lastSyncSummary: string | null = null;
let activeSyncPromise: Promise<OutboxSnapshot> | null = null;
const outboxListeners = new Set<() => void>();

function generateOutboxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `att-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function parseQueryParamsFromKey(
  key: string,
  action: string
): Record<string, unknown> | null {
  if (!key.startsWith(action)) return null;
  const rawJson = key.slice(action.length);
  if (!rawJson.startsWith('{')) return null;
  try {
    return JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function computeSnapshot(items: OutboxAttendanceItem[]): OutboxSnapshot {
  let pendingCount = 0;
  let errorCount = 0;
  let conflictCount = 0;
  for (const item of items) {
    if (item.status === 'conflict') conflictCount += 1;
    else if (item.status === 'error') errorCount += 1;
    else pendingCount += 1;
  }
  return {
    items,
    pendingCount,
    errorCount,
    conflictCount,
    totalCount: items.length,
    syncing: isSyncing,
    syncNeedsReauth,
    lastSyncSummary,
  };
}

function emitOutboxUpdate(items: OutboxAttendanceItem[]): OutboxSnapshot {
  currentSnapshot = computeSnapshot(items);
  snapshotLoaded = true;
  for (const listener of Array.from(outboxListeners)) {
    listener();
  }
  return currentSnapshot;
}

export async function refreshOutboxSnapshot(): Promise<OutboxSnapshot> {
  const items = await getOutboxItems();
  return emitOutboxUpdate(items);
}

export function getOutboxSnapshot(): OutboxSnapshot {
  if (!snapshotLoaded) {
    snapshotLoaded = true;
    void refreshOutboxSnapshot();
  }
  return currentSnapshot;
}

export function subscribeOutbox(listener: () => void): () => void {
  outboxListeners.add(listener);
  if (!snapshotLoaded) {
    void refreshOutboxSnapshot();
  }
  return () => {
    outboxListeners.delete(listener);
  };
}

export function clearSyncAlerts(): void {
  syncNeedsReauth = false;
  lastSyncSummary = null;
  currentSnapshot = computeSnapshot(currentSnapshot.items);
  for (const listener of Array.from(outboxListeners)) {
    listener();
  }
}

export function resetOutboxMemoryState(): void {
  isSyncing = false;
  syncNeedsReauth = false;
  lastSyncSummary = null;
  activeSyncPromise = null;
  emitOutboxUpdate([]);
}

function isSabadoActivity(tipo: string): boolean {
  const norm = tipo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return norm.includes('sabado');
}

async function applyLocalAttendanceToQueries(
  outboxId: string,
  payload: OutboxAttendancePayload
): Promise<void> {
  const now = Date.now();
  const newAct: ActividadSummary = {
    idActividad: `offline-${outboxId}`,
    fecha: payload.fecha,
    tipo: payload.tipo,
    estado: payload.suspendida ? 'Suspendida' : 'Activa',
    detalle: payload.detalle,
    unidad: payload.unidad,
  };

  // 1. Update matching listActividades entries (or create exact entry)
  const actRecords = await getQueryRecordsByAction('listActividades');
  const exactActKey = buildCacheKey('listActividades', {
    rama: payload.rama,
    unidad: payload.unidad,
  });
  let exactUpdated = false;

  for (const rec of actRecords) {
    const p = parseQueryParamsFromKey(rec.key, 'listActividades');
    const recRama = typeof p?.rama === 'string' ? p.rama : '';
    const recUnidad = typeof p?.unidad === 'string' ? p.unidad : '';
    if (recRama === payload.rama && (!recUnidad || recUnidad === payload.unidad)) {
      const current = Array.isArray(rec.response)
        ? (rec.response as ActividadSummary[])
        : [];
      const updated = [newAct, ...current];
      await putQueryRecord(rec.key, 'listActividades', updated, rec.savedAt);
      if (rec.key === exactActKey) exactUpdated = true;
    }
  }
  if (!exactUpdated) {
    await putQueryRecord(exactActKey, 'listActividades', [newAct], now);
    recordQuerySavedAt(exactActKey, now);
  }

  // 2. Update cached listAsistencias summaries locally
  if (!payload.suspendida) {
    const itemMap = new Map(payload.items.map((it) => [it.idSocio, it]));
    const sabado = isSabadoActivity(payload.tipo);
    const asistRecords = await getQueryRecordsByAction('listAsistencias');

    for (const rec of asistRecords) {
      const p = parseQueryParamsFromKey(rec.key, 'listAsistencias');
      if (!p) continue;
      const recRama = typeof p.rama === 'string' ? p.rama : '';
      const recUnidad = typeof p.unidad === 'string' ? p.unidad : '';
      const desde = typeof p.desde === 'string' ? p.desde : '';
      const hasta = typeof p.hasta === 'string' ? p.hasta : '';

      if (recRama && recRama !== payload.rama) continue;
      if (recUnidad && recUnidad !== payload.unidad) continue;
      if (desde && payload.fecha < desde) continue;
      if (hasta && payload.fecha > hasta) continue;

      const current = rec.response as ListAsistenciasResponse | undefined;
      if (!current || !Array.isArray(current.items)) continue;

      const updatedItems = current.items.map((row) => {
        const entry = itemMap.get(row.idSocio);
        if (!entry) return row;
        const asistencias = (row.asistencias ?? 0) + (entry.presente ? 1 : 0);
        const sabados = (row.sabados ?? 0) + (sabado ? 1 : 0);
        const presentesSabados =
          (row.presentesSabados ?? 0) + (sabado && entry.presente ? 1 : 0);
        const porcentaje =
          sabados > 0
            ? Math.round((presentesSabados / sabados) * 100)
            : row.porcentaje;

        return {
          ...row,
          asistencias,
          sabados,
          presentesSabados,
          porcentaje,
        };
      });

      await putQueryRecord(
        rec.key,
        'listAsistencias',
        { ...current, items: updatedItems },
        rec.savedAt
      );
    }

    // 3. Update any cached getAsistenciasSocio details for those socios
    const socioAsistRecords = await getQueryRecordsByAction('getAsistenciasSocio');
    for (const rec of socioAsistRecords) {
      const p = parseQueryParamsFromKey(rec.key, 'getAsistenciasSocio');
      if (!p) continue;
      const idSocio = typeof p.idSocio === 'string' ? p.idSocio : '';
      const recRama = typeof p.rama === 'string' ? p.rama : '';
      const desde = typeof p.desde === 'string' ? p.desde : '';
      const hasta = typeof p.hasta === 'string' ? p.hasta : '';
      if (!idSocio || (recRama && recRama !== payload.rama)) continue;
      if (desde && payload.fecha < desde) continue;
      if (hasta && payload.fecha > hasta) continue;

      const entry = itemMap.get(idSocio);
      if (!entry) continue;
      const current = rec.response as AsistenciasSocioResponse | undefined;
      if (!current || !Array.isArray(current.items)) continue;

      const estadoLabel = entry.presente
        ? 'Presente'
        : entry.justificado
          ? 'Ausente Justificado'
          : 'Ausente';

      const newSocioAct = {
        idActividad: `offline-${outboxId}`,
        fecha: payload.fecha,
        tipo: payload.tipo,
        detalle: payload.detalle,
        unidad: payload.unidad,
        estado: estadoLabel,
      };

      const resumen = {
        ...current.resumen,
        presentes: current.resumen.presentes + (entry.presente ? 1 : 0),
        justificados:
          current.resumen.justificados + (!entry.presente && entry.justificado ? 1 : 0),
        ausentes:
          current.resumen.ausentes + (!entry.presente && !entry.justificado ? 1 : 0),
        total: current.resumen.total + 1,
      };

      await putQueryRecord(
        rec.key,
        'getAsistenciasSocio',
        {
          ...current,
          resumen,
          items: [newSocioAct, ...current.items],
        },
        rec.savedAt
      );
    }
  }
}

export async function queueOfflineAttendance(
  params: Record<string, unknown>
): Promise<{ idActividad: string; queuedOffline: true }> {
  const normalized: OutboxAttendancePayload = {
    modo: 'nuevo',
    rama: String(params.rama ?? ''),
    unidad: String(params.unidad ?? ''),
    fecha: String(params.fecha ?? ''),
    tipo: String(params.tipo ?? ''),
    detalle: String(params.detalle ?? ''),
    suspendida: Boolean(params.suspendida),
    items: Array.isArray(params.items)
      ? params.items.map((it) => ({
          idSocio: String((it as { idSocio?: unknown }).idSocio ?? ''),
          presente: Boolean((it as { presente?: unknown }).presente),
          justificado: Boolean((it as { justificado?: unknown }).justificado),
        }))
      : [],
  };

  // Duplicate check 1: Outbox queue
  const existingOutbox = await getOutboxItems();
  const duplicateInOutbox = existingOutbox.some(
    (it) =>
      it.payload.rama === normalized.rama &&
      it.payload.unidad === normalized.unidad &&
      it.payload.fecha === normalized.fecha &&
      it.payload.tipo === normalized.tipo
  );
  if (duplicateInOutbox) {
    throw new ApiError({
      code: 'CONFLICT',
      message: OFFLINE_DUPLICATE_ATTENDANCE_MESSAGE,
    });
  }

  // Duplicate check 2: Local IndexedDB listActividades & getActividad
  const actRecords = await getQueryRecordsByAction('listActividades');
  for (const rec of actRecords) {
    const p = parseQueryParamsFromKey(rec.key, 'listActividades');
    const recRama = typeof p?.rama === 'string' ? p.rama : '';
    const recUnidad = typeof p?.unidad === 'string' ? p.unidad : '';
    if (recRama && recRama !== normalized.rama) continue;

    const list = Array.isArray(rec.response)
      ? (rec.response as ActividadSummary[])
      : [];
    for (const act of list) {
      const actUnidad = act.unidad || recUnidad;
      if (
        act.fecha === normalized.fecha &&
        act.tipo === normalized.tipo &&
        (!actUnidad || actUnidad === normalized.unidad)
      ) {
        throw new ApiError({
          code: 'CONFLICT',
          message: OFFLINE_DUPLICATE_ATTENDANCE_MESSAGE,
        });
      }
    }
  }

  const detailRecords = await getQueryRecordsByAction('getActividad');
  for (const rec of detailRecords) {
    const det = rec.response as Partial<ActividadDetailResponse> | undefined;
    if (
      det &&
      det.fecha === normalized.fecha &&
      det.tipo === normalized.tipo &&
      (!det.rama || det.rama === normalized.rama) &&
      (!det.unidad || det.unidad === normalized.unidad)
    ) {
      throw new ApiError({
        code: 'CONFLICT',
        message: OFFLINE_DUPLICATE_ATTENDANCE_MESSAGE,
      });
    }
  }

  const newItem: OutboxAttendanceItem = {
    id: generateOutboxId(),
    createdAt: Date.now(),
    payload: normalized,
    status: 'pending',
  };

  await putOutboxItem(newItem);
  await applyLocalAttendanceToQueries(newItem.id, normalized);
  await refreshOutboxSnapshot();

  const prefixes = ['listAsistencias', 'listActividades', 'getAsistenciasSocio'];
  invalidateCachePrefixes(prefixes);
  emitCacheInvalidation({ clearAll: false, prefixes });

  return {
    idActividad: `offline-${newItem.id}`,
    queuedOffline: true,
  };
}

export async function buildFallbackPlanillaFromQueries(
  rama: string,
  unidad: string
): Promise<{ items: PlanillaSocioItem[]; savedAt: number } | null> {
  if (!rama || !unidad) return null;

  // 1. Exact listAsistencias with unidad & activo: true (or any activo)
  const exactAsist = await getQueryRecord<ListAsistenciasResponse>(
    buildCacheKey('listAsistencias', { rama, unidad, activo: true })
  );
  if (exactAsist && Array.isArray(exactAsist.response?.items)) {
    return {
      items: exactAsist.response.items.map((r) => ({
        idSocio: r.idSocio,
        nombres: r.nombres,
        rol: r.rol,
        patrulla: r.patrulla,
      })),
      savedAt: exactAsist.savedAt,
    };
  }

  // 2. listDatosRama with exact unidad
  const exactDr = await getQueryRecord<ListDatosRamaResponse>(
    buildCacheKey('listDatosRama', { rama, unidad, activo: true })
  );
  if (exactDr && Array.isArray(exactDr.response?.items)) {
    return {
      items: exactDr.response.items.map((r) => ({
        idSocio: r.idSocio,
        nombres: r.nombres,
        rol: r.rol,
        patrulla: r.patrulla,
      })),
      savedAt: exactDr.savedAt,
    };
  }

  // 3. listSocios fallback filtered by rama & unidad & activo === 'Sí'
  const sociosRec = await getQueryRecord<ListSociosResponse>(
    buildCacheKey('listSocios', {})
  );
  if (sociosRec && Array.isArray(sociosRec.response?.items)) {
    const filtered = sociosRec.response.items.filter(
      (s) => s.activo === 'Sí' && s.rama === rama && s.unidad === unidad
    );
    if (filtered.length > 0) {
      return {
        items: filtered.map((s) => ({
          idSocio: s.id,
          nombres: s.nombres,
          rol: s.posicion,
          patrulla: '',
        })),
        savedAt: sociosRec.savedAt,
      };
    }
  }

  return null;
}

export async function discardOutboxItem(id: string): Promise<void> {
  await deleteOutboxItem(id);
  await refreshOutboxSnapshot();
}

export async function syncOutbox(): Promise<OutboxSnapshot> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    const allItems = await getOutboxItems();
    if (allItems.length === 0) {
      isSyncing = false;
      syncNeedsReauth = false;
      return emitOutboxUpdate(allItems);
    }

    const syncable = allItems.filter(
      (it) => it.status === 'pending' || it.status === 'error'
    );
    if (syncable.length === 0) {
      isSyncing = false;
      return emitOutboxUpdate(allItems);
    }

    if (!isAppOnline()) {
      isSyncing = false;
      return emitOutboxUpdate(allItems);
    }

    const token = getAuthToken();
    const isReal = REAL_ACTIONS.includes('saveAsistencia');
    if (isReal && !token) {
      isSyncing = false;
      syncNeedsReauth = true;
      return emitOutboxUpdate(allItems);
    }

    isSyncing = true;
    syncNeedsReauth = false;
    lastSyncSummary = null;
    emitOutboxUpdate(allItems);

    let syncedCount = 0;

    try {
      for (const item of syncable) {
        if (!isAppOnline()) {
          break;
        }

        try {
          if (isReal) {
            await executeRealCall<{ idActividad: string }>(
              'saveAsistencia',
              item.payload as unknown as Record<string, unknown>,
              token
            );
            markNetworkOnline();
          } else {
            await mockCall(
              'saveAsistencia',
              item.payload as unknown as Record<string, unknown>
            );
          }

          await deleteOutboxItem(item.id);
          syncedCount += 1;
          await refreshOutboxSnapshot();
        } catch (err) {
          if (err instanceof ApiError && err.isNetworkError) {
            markNetworkOffline();
            break;
          }

          if (err instanceof ApiError && err.code === 'NO_AUTH') {
            syncNeedsReauth = true;
            clearApiCache();
            notifyNoAuth();
            break;
          }

          if (err instanceof ApiError && err.code === 'CONFLICT') {
            await putOutboxItem({
              ...item,
              status: 'conflict',
              errorMessage: OFFLINE_CONFLICT_MESSAGE,
            });
            await refreshOutboxSnapshot();
            continue;
          }

          const message =
            err instanceof ApiError
              ? err.message
              : 'No se pudo sincronizar la planilla de asistencia.';
          await putOutboxItem({
            ...item,
            status: 'error',
            errorMessage: message,
          });
          await refreshOutboxSnapshot();
        }
      }
    } finally {
      isSyncing = false;
      activeSyncPromise = null;
    }

    if (syncedCount > 0) {
      lastSyncSummary =
        syncedCount === 1
          ? 'Se sincronizó 1 planilla de asistencia pendiente.'
          : `Se sincronizaron ${syncedCount} planillas de asistencia pendientes.`;
      const prefixes = INVALIDATION_MAP.saveAsistencia;
      invalidateCachePrefixes(prefixes);
      emitCacheInvalidation({ clearAll: false, prefixes });
    }

    return await refreshOutboxSnapshot();
  })();

  return activeSyncPromise;
}
