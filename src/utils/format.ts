import { UNIDAD_TODAS_ID } from '../config/constants';
import type { ListsData, UnidadOption, PatrullaOption, JerarquiaOption, ProgresionOption } from '../types';

/**
 * Formats an ISO date string (YYYY-MM-DD) or timestamp to DD/MM/AAAA.
 * Returns "—" when empty or invalid.
 */
export function formatDateDisplay(value?: string | null): string {
  if (!value) return '—';
  const trimmed = value.trim();
  if (!trimmed) return '—';

  // YYYY-MM-DD or YYYY-MM-DDTHH:mm...
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const timeMatch = /T(\d{2}):(\d{2})/.exec(trimmed);
    if (timeMatch) {
      return `${d}/${m}/${y} ${timeMatch[1]}:${timeMatch[2]}`;
    }
    return `${d}/${m}/${y}`;
  }

  return trimmed;
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentYearRangeISO(): { desde: string; hasta: string } {
  const year = new Date().getFullYear();
  return {
    desde: `${year}-01-01`,
    hasta: `${year}-12-31`,
  };
}

export function calculateAge(fechaNacimiento?: string): number {
  if (!fechaNacimiento) return 0;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaNacimiento);
  if (!match) return 0;
  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]) - 1;
  const birthDay = Number(match[3]);
  const today = new Date();
  let age = today.getFullYear() - birthYear;
  const mDiff = today.getMonth() - birthMonth;
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birthDay)) {
    age--;
  }
  return Math.max(0, age);
}

export function digitsOnly(value: string, maxLength?: number): string {
  const cleaned = value.replace(/\D/g, '');
  return maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

export function isValidDni(value: string): boolean {
  return /^\d{6,8}$/.test(value.trim());
}

export function isValidTelefono(value: string): boolean {
  return /^\d{10}$/.test(value.trim());
}

export function isValidUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveOptionName(
  items: { id: string; nombre: string }[] | undefined,
  idOrName?: string | null
): string {
  if (!idOrName) return '—';
  if (!items || items.length === 0) return idOrName;
  const found = items.find((item) => item.id === idOrName);
  return found ? found.nombre : idOrName;
}

export function isUnidadTodasOption(u: UnidadOption): boolean {
  return (
    u.id === UNIDAD_TODAS_ID ||
    u.nombre.trim().toLowerCase() === 'todas' ||
    (u.activa && !u.rama)
  );
}

export function getUnidadTodasId(lists?: ListsData | null): string {
  const found = lists?.unidades.find((u) => isUnidadTodasOption(u));
  return found?.id ?? UNIDAD_TODAS_ID;
}

export function isUnidadTodas(id?: string | null, lists?: ListsData | null): boolean {
  if (!id) return false;
  if (id === UNIDAD_TODAS_ID) return true;
  const found = lists?.unidades.find((u) => u.id === id);
  return found ? isUnidadTodasOption(found) : false;
}

export function getUnidadesForSocioForm(
  lists: ListsData,
  rama: string,
  posicion: string
): UnidadOption[] {
  const allowTodas = posicion === 'Dirigente' || posicion === 'Adulto';
  return lists.unidades.filter((u) => {
    if (!u.activa) return false;
    if (isUnidadTodasOption(u)) return allowTodas;
    if (!rama) return false;
    return u.rama === rama;
  });
}

export function getUnidadesForFilter(lists: ListsData, rama: string): UnidadOption[] {
  return lists.unidades.filter((u) => {
    if (!u.activa) return false;
    if (isUnidadTodasOption(u)) return true;
    if (!rama) return true;
    return u.rama === rama;
  });
}

export function getConcreteUnidadesForRama(lists: ListsData, rama: string): UnidadOption[] {
  return lists.unidades.filter((u) => {
    if (!u.activa || isUnidadTodasOption(u)) return false;
    if (!rama) return false;
    return u.rama === rama;
  });
}

export function resolveUnidadFilterName(
  lists: ListsData | null | undefined,
  unidadId?: string | null
): string {
  if (!unidadId || isUnidadTodas(unidadId, lists)) return 'Todas';
  return resolveOptionName(lists?.unidades, unidadId);
}

export function getPatrullasForUnidad(
  lists: ListsData,
  rama: string,
  unidadId: string
): PatrullaOption[] {
  return lists.patrullas.filter((p) => {
    if (p.rama !== rama) return false;
    if (!p.unidad) return true;
    return p.unidad === unidadId;
  });
}

export function getJerarquiasForRamaAndRol(
  lists: ListsData,
  rama: string,
  rol: string
): JerarquiaOption[] {
  const isDirigente = rol === 'Dirigente';
  return lists.jerarquias.filter((j) => {
    if (isDirigente) {
      return j.posicion === 'Dirigente' && (!j.rama || j.rama === '');
    }
    return j.posicion === 'Beneficiario' && j.rama === rama;
  });
}

export function getProgresionesForRamaAndRol(
  lists: ListsData,
  rama: string,
  rol: string
): ProgresionOption[] {
  const isDirigente = rol === 'Dirigente';
  return lists.progresiones.filter((p) => {
    if (isDirigente) {
      return p.posicion === 'Dirigente' && (!p.rama || p.rama === '');
    }
    return p.posicion === 'Beneficiario' && p.rama === rama;
  });
}

export function isLobatosOrRover(rama: string): boolean {
  const r = rama.trim().toLowerCase();
  return r === 'lobatos' || r === 'rover';
}

export function formatPercentage(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${Math.round(value)}%`;
}

export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}
