export const OFFLINE_DISABLED_TOOLTIP = 'Requiere conexión a internet';

export const REAUTH_DISABLED_TOOLTIP = 'Iniciá sesión para editar o actualizar';

export const OFFLINE_LOGIN_REQUIRED_MESSAGE =
  'Necesitás conexión a internet para iniciar sesión.';

export const OFFLINE_LOGOUT_DISABLED_TOOLTIP =
  'Sin conexión no podrás volver a entrar hasta tener internet. Cerrá sesión cuando tengas señal.';

export const OFFLINE_FORCE_LOGOUT_MESSAGE =
  'Sin conexión no vas a poder volver a entrar hasta tener internet y se perderán los datos guardados y las planillas pendientes. ¿Cerrar sesión de todos modos?';

export const REAUTH_SYNC_NOTICE = 'Iniciá sesión para sincronizar';

export const OFFLINE_WRITE_BLOCKED_MESSAGE =
  'Esta acción requiere conexión a internet. Sin señal solo está habilitada la carga de Asistencias.';

export const OFFLINE_CORREGIR_BLOCKED_MESSAGE =
  'Corregir una asistencia requiere conexión a internet.';

export const OFFLINE_DUPLICATE_ATTENDANCE_MESSAGE =
  'Ya hay una asistencia cargada para esa fecha y tipo.';

export const OFFLINE_CONFLICT_MESSAGE =
  'Ya existe una asistencia para esa fecha y tipo. Puede que se haya sincronizado antes o que la haya tomado otra persona. Revisá la planilla en línea.';

type Listener = () => void;

let networkFailed = false;
let offlineSessionMode = false;
const listeners = new Set<Listener>();
let initialized = false;

function notify() {
  for (const l of Array.from(listeners)) {
    l();
  }
}

function ensureInit() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('online', () => {
    networkFailed = false;
    notify();
  });

  window.addEventListener('offline', () => {
    notify();
  });
}

export function isNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function isAppOnline(): boolean {
  ensureInit();
  return isNavigatorOnline() && !networkFailed;
}

export function markNetworkOffline(): void {
  ensureInit();
  if (!networkFailed) {
    networkFailed = true;
    notify();
  }
}

export function markNetworkOnline(): void {
  ensureInit();
  if (networkFailed) {
    networkFailed = false;
    notify();
  }
}

export function isOfflineSessionMode(): boolean {
  return offlineSessionMode;
}

export function setOfflineSessionMode(active: boolean): void {
  if (offlineSessionMode !== active) {
    offlineSessionMode = active;
    notify();
  }
}

export function subscribeNetworkStatus(listener: Listener): () => void {
  ensureInit();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function formatOfflineSavedAt(savedAt?: number | null): string {
  if (!savedAt || Number.isNaN(savedAt)) return 'copia guardada';
  const date = new Date(savedAt);
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${d}/${m}/${y} ${hh}:${mm}`;
}
