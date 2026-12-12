import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Edit3,
  Eye,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { call, getCached } from '../services/api';
import {
  ApiError,
  type CuotaAnualSocioItem,
  type CuotaCobroItem,
  type FinanzasConfig,
  type ListCuotasAnualResponse,
} from '../types';
import { formatCurrency, formatDateDisplay, todayISO } from '../utils/format';
import {
  ErrorBanner,
  FormField,
  SelectInput,
  SuccessBanner,
  TextInput,
} from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';

const MESES_CORTOS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const MESES_LARGOS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const INSCRIPCION_OPCIONES = ['Pendiente', '1 pago', 'Pagada', 'Exento'];
const DEFAULT_BECAS = ['0%', '25%', '50%', '75%', '100%'];

function parseBecaPercent(beca: string): number {
  const match = /(\d+(?:[.,]\d+)?)/.exec(beca || '');
  if (!match) return 0;
  const num = Number(match[1].replace(',', '.'));
  if (Number.isNaN(num)) return 0;
  return Math.min(100, Math.max(0, num));
}

function calculateMontoConBeca(cuotaBase: number, beca: string): number {
  const pct = parseBecaPercent(beca);
  return Math.max(0, Math.round(cuotaBase * (1 - pct / 100) * 100) / 100);
}

function getFallbackDueMonths(targetYear: number): Set<number> {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const set = new Set<number>();
  if (targetYear < currentYear) {
    for (let m = 1; m <= 12; m++) set.add(m);
  } else if (targetYear === currentYear) {
    for (let m = 1; m < currentMonth; m++) set.add(m);
  }
  return set;
}

function recordDueMonthsFromItems(
  map: Map<number, Set<number>>,
  targetYear: number,
  items: CuotaAnualSocioItem[]
): void {
  const existing = map.get(targetYear) ?? new Set<number>();
  for (const item of items) {
    for (const m of item.mesesAdeudados) {
      existing.add(m);
    }
  }
  if (existing.size > 0) {
    map.set(targetYear, existing);
  }
}

function getKnownDueMonths(
  map: Map<number, Set<number>>,
  targetYear: number,
  items: CuotaAnualSocioItem[]
): Set<number> {
  const combined = new Set<number>(map.get(targetYear) ?? []);
  for (const item of items) {
    for (const m of item.mesesAdeudados) {
      combined.add(m);
    }
  }
  return combined.size > 0 ? combined : getFallbackDueMonths(targetYear);
}

export const CuotasPage: React.FC = () => {
  const { session, lists } = useAuth();
  const canEdit = Boolean(session?.permisos?.finanzas?.editar);
  const currentYear = new Date().getFullYear();

  const [anio, setAnio] = useState<number>(currentYear);
  const [incluirAnulados, setIncluirAnulados] = useState(false);
  const [ramaFilter, setRamaFilter] = useState('');
  const [estadoFilter, setEstadoFilter] = useState<
    'todos' | 'morosidad' | 'inscripcionPendiente'
  >('todos');
  const [searchFilter, setSearchFilter] = useState('');

  const initialCached = getCached<ListCuotasAnualResponse>('listCuotasAnual', {
    anio: currentYear,
    incluirAnulados: false,
  });

  const dueMonthsByYearRef = useRef<Map<number, Set<number>>>(new Map());
  if (initialCached) {
    recordDueMonthsFromItems(
      dueMonthsByYearRef.current,
      initialCached.anio ?? currentYear,
      initialCached.items ?? []
    );
  }

  const [data, setData] = useState<ListCuotasAnualResponse | null>(
    () => initialCached ?? null
  );
  const [loading, setLoading] = useState<boolean>(
    () => initialCached === undefined
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);

  // Modal Actualizar montos
  const [valoresModalOpen, setValoresModalOpen] = useState(false);
  const [valoresLoading, setValoresLoading] = useState(false);
  const [cuotaInput, setCuotaInput] = useState('');
  const [inscripcionInput, setInscripcionInput] = useState('');
  const [ultimaModValores, setUltimaModValores] = useState<string | undefined>(
    undefined
  );
  const [valoresSaving, setValoresSaving] = useState(false);
  const [valoresError, setValoresError] = useState<string | null>(null);
  const [valoresFieldErrors, setValoresFieldErrors] = useState<
    Record<string, string>
  >({});

  // Modal Confirmar cambio de inscripción
  const [inscripcionDraft, setInscripcionDraft] = useState<{
    socio: CuotaAnualSocioItem;
    nuevoEstado: string;
  } | null>(null);
  const [inscripcionFechaPago, setInscripcionFechaPago] = useState(todayISO());
  const [inscripcionSaving, setInscripcionSaving] = useState(false);
  const [inscripcionError, setInscripcionError] = useState<string | null>(null);
  const [inscripcionFieldErrors, setInscripcionFieldErrors] = useState<
    Record<string, string>
  >({});

  // Modal Registrar cobro mensual
  const [cobroDraft, setCobroDraft] = useState<{
    socio: CuotaAnualSocioItem;
    mes: number;
  } | null>(null);
  const [cobroFechaPago, setCobroFechaPago] = useState(todayISO());
  const [cobroSaving, setCobroSaving] = useState(false);
  const [cobroError, setCobroError] = useState<string | null>(null);
  const [cobroFieldErrors, setCobroFieldErrors] = useState<Record<string, string>>(
    {}
  );

  // Modal Detalle cobros del socio
  const [detailSocioId, setDetailSocioId] = useState<string | null>(null);

  // Modal Confirmar anular cobro
  const [anularTarget, setAnularTarget] = useState<CuotaCobroItem | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [anularError, setAnularError] = useState<string | null>(null);

  const yearOptions = useMemo(
    () => [currentYear - 2, currentYear - 1, currentYear, currentYear + 1],
    [currentYear]
  );

  const becaOptions = useMemo(() => {
    const base =
      lists?.becas && lists.becas.length > 0 ? lists.becas : DEFAULT_BECAS;
    return base;
  }, [lists?.becas]);

  const fetchCuotas = useCallback(async (forceRefresh = false) => {
    const params = {
      anio,
      incluirAnulados,
    };
    const cached = !forceRefresh
      ? getCached<ListCuotasAnualResponse>('listCuotasAnual', params)
      : undefined;
    if (cached !== undefined) {
      recordDueMonthsFromItems(
        dueMonthsByYearRef.current,
        cached.anio ?? anio,
        cached.items ?? []
      );
      setData(cached);
      setLoading(false);
      setError(null);
      return;
    }

    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await call<ListCuotasAnualResponse>(
        'listCuotasAnual',
        params,
        { forceRefresh }
      );
      recordDueMonthsFromItems(
        dueMonthsByYearRef.current,
        res.anio ?? anio,
        res.items ?? []
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cargar el listado de cuotas.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [anio, incluirAnulados]);

  useEffect(() => {
    void fetchCuotas();
  }, [fetchCuotas]);

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    const q = searchFilter.trim().toLowerCase();

    return items.filter((item) => {
      if (ramaFilter && item.rama !== ramaFilter) return false;
      if (estadoFilter === 'morosidad' && !item.alertaMorosidad) return false;
      if (
        estadoFilter === 'inscripcionPendiente' &&
        item.estadoInscripcion !== 'Pendiente'
      ) {
        return false;
      }
      if (q) {
        const matchesName = item.nombres.toLowerCase().includes(q);
        const matchesDni = String(item.dni || '').toLowerCase().includes(q);
        if (!matchesName && !matchesDni) return false;
      }
      return true;
    });
  }, [data?.items, ramaFilter, estadoFilter, searchFilter]);

  const detailSocio = useMemo(() => {
    if (!detailSocioId || !data?.items) return null;
    return data.items.find((i) => i.idSocio === detailSocioId) ?? null;
  }, [data?.items, detailSocioId]);

  const openValoresModal = useCallback(async () => {
    setValoresError(null);
    setValoresFieldErrors({});
    setCuotaInput(
      data?.valoresVigentes ? String(data.valoresVigentes.cuota) : ''
    );
    setInscripcionInput(
      data?.valoresVigentes ? String(data.valoresVigentes.inscripcion) : ''
    );
    setUltimaModValores(undefined);
    setValoresModalOpen(true);
    setValoresLoading(true);
    try {
      const cfg = await call<FinanzasConfig>('getFinanzasConfig', {});
      setCuotaInput(String(cfg.cuota ?? ''));
      setInscripcionInput(String(cfg.inscripcion ?? ''));
      setUltimaModValores(cfg.ultimaModificacion);
    } catch (err) {
      if (err instanceof ApiError) {
        setValoresError(err.message);
      }
    } finally {
      setValoresLoading(false);
    }
  }, [data?.valoresVigentes]);

  const handleSaveValores = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setValoresError(null);

    const parsedCuota = Number(cuotaInput.replace(',', '.'));
    const parsedInscripcion = Number(inscripcionInput.replace(',', '.'));
    const errs: Record<string, string> = {};

    if (cuotaInput.trim() === '' || Number.isNaN(parsedCuota) || parsedCuota < 0) {
      errs.cuota = 'Ingresá un monto válido mayor o igual a 0.';
    }
    if (
      inscripcionInput.trim() === '' ||
      Number.isNaN(parsedInscripcion) ||
      parsedInscripcion < 0
    ) {
      errs.inscripcion = 'Ingresá un monto válido mayor o igual a 0.';
    }

    if (Object.keys(errs).length > 0) {
      setValoresFieldErrors(errs);
      return;
    }

    setValoresSaving(true);
    setValoresFieldErrors({});
    try {
      await call('saveValoresVigentes', {
        cuota: parsedCuota,
        inscripcion: parsedInscripcion,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              valoresVigentes: {
                cuota: parsedCuota,
                inscripcion: parsedInscripcion,
              },
            }
          : prev
      );
      setValoresModalOpen(false);
      setSuccessMessage('Valores vigentes actualizados correctamente.');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setValoresFieldErrors(err.fields);
        setValoresError(err.message);
      } else {
        setValoresError('No se pudieron actualizar los montos.');
      }
    } finally {
      setValoresSaving(false);
    }
  };

  const handleChangeBeca = async (
    socio: CuotaAnualSocioItem,
    nuevaBeca: string
  ) => {
    if (!canEdit || nuevaBeca === socio.becaVigente) return;
    setInlineError(null);
    setSavingRowId(socio.idSocio);
    try {
      await call('saveEstadoAnualSocio', {
        idSocio: socio.idSocio,
        anio,
        becaVigente: nuevaBeca,
      });
      setData((prev) => {
        if (!prev) return prev;
        const dueMonths = getKnownDueMonths(
          dueMonthsByYearRef.current,
          prev.anio ?? anio,
          prev.items
        );
        return {
          ...prev,
          items: prev.items.map((item) => {
            if (item.idSocio !== socio.idSocio) return item;
            const isBeca100 = parseBecaPercent(nuevaBeca) === 100;
            const wasBeca100 = parseBecaPercent(item.becaVigente) === 100;
            let nextMeses = item.mesesAdeudados;
            if (isBeca100) {
              nextMeses = [];
            } else if (wasBeca100) {
              const paidMonths = new Set(
                item.cobros
                  .filter(
                    (c) =>
                      c.estadoRegistro === 'Válido' && c.mesCuota !== null
                  )
                  .map((c) => c.mesCuota as number)
              );
              nextMeses = Array.from(dueMonths)
                .filter((m) => !paidMonths.has(m))
                .sort((a, b) => a - b);
            }
            return {
              ...item,
              becaVigente: nuevaBeca,
              mesesAdeudados: nextMeses,
              alertaMorosidad: !isBeca100 && nextMeses.length > 0,
            };
          }),
        };
      });
      setSuccessMessage(
        `Beca actualizada a ${nuevaBeca} para ${socio.nombres}.`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        const fieldMsg = err.fields
          ? Object.values(err.fields).filter(Boolean).join(' ')
          : '';
        setInlineError(fieldMsg ? `${err.message} (${fieldMsg})` : err.message);
      } else {
        setInlineError('No se pudo actualizar la beca vigente.');
      }
    } finally {
      setSavingRowId(null);
    }
  };

  const handleStartInscripcionChange = (
    socio: CuotaAnualSocioItem,
    nuevoEstado: string
  ) => {
    if (!canEdit || nuevoEstado === socio.estadoInscripcion) return;
    setInscripcionError(null);
    setInscripcionFieldErrors({});
    setInscripcionFechaPago(todayISO());
    setInscripcionDraft({ socio, nuevoEstado });
  };

  const handleConfirmInscripcion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inscripcionDraft || !canEdit) return;
    setInscripcionError(null);
    setInscripcionFieldErrors({});

    if (!inscripcionFechaPago) {
      setInscripcionFieldErrors({
        fechaPago: 'Seleccioná la fecha del registro.',
      });
      return;
    }

    setInscripcionSaving(true);
    try {
      const targetIdSocio = inscripcionDraft.socio.idSocio;
      const nombre = inscripcionDraft.socio.nombres;
      const estado = inscripcionDraft.nuevoEstado;
      await call('saveEstadoAnualSocio', {
        idSocio: targetIdSocio,
        anio,
        estadoInscripcion: estado,
        fechaPago: inscripcionFechaPago,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.idSocio === targetIdSocio
                  ? { ...item, estadoInscripcion: estado }
                  : item
              ),
            }
          : prev
      );
      setInscripcionDraft(null);
      setSuccessMessage(
        `Inscripción actualizada a "${estado}" para ${nombre}.`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setInscripcionFieldErrors(err.fields);
        setInscripcionError(err.message);
      } else {
        setInscripcionError('No se pudo actualizar el estado de inscripción.');
      }
    } finally {
      setInscripcionSaving(false);
    }
  };

  const handleOpenCobroModal = (socio: CuotaAnualSocioItem, mes: number) => {
    if (!canEdit) return;
    setCobroError(null);
    setCobroFieldErrors({});
    setCobroFechaPago(todayISO());
    setCobroDraft({ socio, mes });
  };

  const handleConfirmCobro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cobroDraft || !canEdit) return;
    setCobroError(null);
    setCobroFieldErrors({});

    if (!cobroFechaPago) {
      setCobroFieldErrors({ fechaPago: 'Seleccioná la fecha de pago.' });
      return;
    }

    setCobroSaving(true);
    try {
      const targetSocio = cobroDraft.socio;
      const targetMes = cobroDraft.mes;
      const baseCuota = data?.valoresVigentes?.cuota ?? 0;
      const res = await call<{
        id?: string;
        montoCobrado?: number;
        becaAplicada?: string;
      }>('registrarCobroCuota', {
        idSocio: targetSocio.idSocio,
        anio,
        mesCuota: targetMes,
        fechaPago: cobroFechaPago,
      });
      const newCobro: CuotaCobroItem = {
        id: res?.id || `cobro-${Date.now()}`,
        fechaPago: cobroFechaPago,
        ramaMomento: targetSocio.rama,
        concepto: 'Cuota mensual',
        mesCuota: targetMes,
        montoBase: baseCuota,
        becaAplicada: res?.becaAplicada ?? targetSocio.becaVigente,
        montoCobrado:
          typeof res?.montoCobrado === 'number'
            ? res.montoCobrado
            : calculateMontoConBeca(baseCuota, targetSocio.becaVigente),
        estadoRegistro: 'Válido',
        modificadoPor:
          session?.nickname || session?.nombres || session?.mail || '',
      };
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) => {
                if (item.idSocio !== targetSocio.idSocio) return item;
                const nextMeses = item.mesesAdeudados.filter(
                  (m) => m !== targetMes
                );
                const isBeca100 = parseBecaPercent(item.becaVigente) === 100;
                return {
                  ...item,
                  cobros: [...item.cobros, newCobro],
                  mesesAdeudados: nextMeses,
                  alertaMorosidad: !isBeca100 && nextMeses.length > 0,
                };
              }),
            }
          : prev
      );
      const mesNombre = MESES_LARGOS[targetMes - 1];
      const socioNombre = targetSocio.nombres;
      setCobroDraft(null);
      setSuccessMessage(
        `Cobro de ${mesNombre} ${anio} registrado para ${socioNombre}.`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setCobroFieldErrors(err.fields);
        setCobroError(err.message);
      } else {
        setCobroError('No se pudo registrar el cobro mensual.');
      }
    } finally {
      setCobroSaving(false);
    }
  };

  const handleConfirmAnularCobro = async () => {
    if (!anularTarget || !canEdit) return;
    setAnularError(null);
    setAnulando(true);
    try {
      const targetCobroId = anularTarget.id;
      await call('anularCobroCuota', { id: targetCobroId });
      setData((prev) => {
        if (!prev) return prev;
        const dueMonths = getKnownDueMonths(
          dueMonthsByYearRef.current,
          prev.anio ?? anio,
          prev.items
        );
        return {
          ...prev,
          items: prev.items.map((item) => {
            if (!item.cobros.some((c) => c.id === targetCobroId)) return item;
            const nextCobros = item.cobros.map((c) =>
              c.id === targetCobroId
                ? { ...c, estadoRegistro: 'Anulado' }
                : c
            );
            const targetCobro = item.cobros.find((c) => c.id === targetCobroId);
            const isBeca100 = parseBecaPercent(item.becaVigente) === 100;
            let nextMeses = item.mesesAdeudados;
            if (isBeca100) {
              nextMeses = [];
            } else if (
              targetCobro?.mesCuota &&
              dueMonths.has(targetCobro.mesCuota) &&
              !nextCobros.some(
                (c) =>
                  c.mesCuota === targetCobro.mesCuota &&
                  c.estadoRegistro === 'Válido'
              ) &&
              !nextMeses.includes(targetCobro.mesCuota)
            ) {
              nextMeses = [...nextMeses, targetCobro.mesCuota].sort(
                (a, b) => a - b
              );
            }
            return {
              ...item,
              cobros: nextCobros,
              mesesAdeudados: nextMeses,
              alertaMorosidad: !isBeca100 && nextMeses.length > 0,
            };
          }),
        };
      });
      setAnularTarget(null);
      setSuccessMessage('Cobro anulado correctamente.');
    } catch (err) {
      setAnularError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo anular el cobro seleccionado.'
      );
    } finally {
      setAnulando(false);
    }
  };

  const cuotaVigente = data?.valoresVigentes?.cuota ?? 0;
  const inscripcionVigente = data?.valoresVigentes?.inscripcion ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            Cuotas
          </h1>
          <p className="text-sm text-[#55635A]">
            Seguimiento anual de cuotas sociales, becas e inscripciones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => void fetchCuotas(true)}
            className="min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#55635A] ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>Actualizar</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => void openValoresModal()}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
              <span>Actualizar montos</span>
            </button>
          )}
        </div>
      </div>

      {/* Valores vigentes summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-white border border-[#DCE2DC] rounded-lg px-4 py-3.5 flex flex-col justify-between gap-1">
          <span className="text-xs font-medium text-[#55635A]">
            Valor vigente de Cuota
          </span>
          <span className="text-xl font-semibold tracking-tight tabular-nums text-[#1B5E3F]">
            {data ? formatCurrency(cuotaVigente) : '—'}
          </span>
        </div>
        <div className="bg-white border border-[#DCE2DC] rounded-lg px-4 py-3.5 flex flex-col justify-between gap-1">
          <span className="text-xs font-medium text-[#55635A]">
            Valor vigente de Inscripción
          </span>
          <span className="text-xl font-semibold tracking-tight tabular-nums text-[#18201B]">
            {data ? formatCurrency(inscripcionVigente) : '—'}
          </span>
        </div>
        <div className="bg-white border border-[#DCE2DC] rounded-lg px-4 py-3.5 flex flex-col justify-between gap-1">
          <span className="text-xs font-medium text-[#55635A]">
            Socios con alerta de morosidad ({anio})
          </span>
          <span className="text-xl font-semibold tracking-tight tabular-nums text-[#B91C1C]">
            {data
              ? data.items.filter((i) => i.alertaMorosidad).length
              : '—'}
          </span>
        </div>
      </div>

      {successMessage && (
        <SuccessBanner
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      {inlineError && (
        <ErrorBanner
          message={inlineError}
          onRetry={() => setInlineError(null)}
        />
      )}

      {/* Filter bar */}
      <div className="bg-white border border-[#DCE2DC] rounded-lg p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <FormField label="Año" htmlFor="cuotas-anio">
            <SelectInput
              id="cuotas-anio"
              value={anio}
              onChange={(e) => setAnio(Number(e.target.value))}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField label="Rama" htmlFor="cuotas-rama">
            <SelectInput
              id="cuotas-rama"
              value={ramaFilter}
              onChange={(e) => setRamaFilter(e.target.value)}
            >
              <option value="">Todas</option>
              {(lists?.ramas ?? []).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField label="Estado" htmlFor="cuotas-estado">
            <SelectInput
              id="cuotas-estado"
              value={estadoFilter}
              onChange={(e) =>
                setEstadoFilter(
                  e.target.value as
                    | 'todos'
                    | 'morosidad'
                    | 'inscripcionPendiente'
                )
              }
            >
              <option value="todos">Todos</option>
              <option value="morosidad">Con alerta de morosidad</option>
              <option value="inscripcionPendiente">
                Inscripción pendiente
              </option>
            </SelectInput>
          </FormField>

          <FormField label="Buscar socio" htmlFor="cuotas-buscar">
            <div className="relative">
              <Search className="w-4 h-4 text-[#66736A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="cuotas-buscar"
                type="search"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Nombre o DNI..."
                className="w-full min-h-[42px] pl-9 pr-8 py-2 text-sm bg-white border border-[#CBD3CC] rounded-md text-[#18201B] placeholder:text-[#78857C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F]"
              />
              {searchFilter && (
                <button
                  type="button"
                  onClick={() => setSearchFilter('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#66736A] hover:text-[#18201B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </FormField>

          <div className="flex items-center min-h-[42px]">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-[#2A352E] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={incluirAnulados}
                onChange={(e) => setIncluirAnulados(e.target.checked)}
                className="w-4 h-4 rounded border-[#CBD3CC] text-[#1B5E3F] focus:ring-[#1B5E3F]"
              />
              <span>Ver anulados</span>
            </label>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void fetchCuotas(true)} />}

      {loading ? (
        <div className="bg-white border border-[#DCE2DC] rounded-lg overflow-hidden">
          <div className="divide-y divide-[#EEF1EE]">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="px-4 py-4 flex items-center gap-4 animate-pulse"
              >
                <div className="h-4 bg-[#E9EDE9] rounded w-1/5" />
                <div className="h-4 bg-[#E9EDE9] rounded w-1/6" />
                <div className="h-4 bg-[#E9EDE9] rounded w-2/5" />
                <div className="h-4 bg-[#E9EDE9] rounded w-1/6 ml-auto" />
              </div>
            ))}
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-[#DCE2DC] rounded-lg px-6 py-10 text-center space-y-1.5">
          <p className="text-sm font-semibold text-[#18201B]">
            Sin socios para mostrar
          </p>
          <p className="text-xs text-[#5B6860]">
            No se encontraron registros que coincidan con los filtros seleccionados.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block bg-white border border-[#DCE2DC] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#DCE2DC] bg-[#F8FAF8]">
                    <th className="px-3.5 py-2.5 text-xs font-semibold text-[#334038] min-w-[200px]">
                      Socio
                    </th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                      Rama
                    </th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                      Beca vigente
                    </th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                      Inscripción
                    </th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] min-w-[460px]">
                      Meses ({anio})
                    </th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                      Adeuda
                    </th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] text-right whitespace-nowrap">
                      Detalle
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1EE]">
                  {filteredItems.map((item) => {
                    const rowDisabled = savingRowId === item.idSocio;
                    const becasForSelect = becaOptions.includes(item.becaVigente)
                      ? becaOptions
                      : [item.becaVigente, ...becaOptions].filter(Boolean);
                    const inscForSelect = INSCRIPCION_OPCIONES.includes(
                      item.estadoInscripcion
                    )
                      ? INSCRIPCION_OPCIONES
                      : [item.estadoInscripcion, ...INSCRIPCION_OPCIONES].filter(
                          Boolean
                        );

                    return (
                      <tr
                        key={item.idSocio}
                        className={`text-sm transition-colors ${
                          item.alertaMorosidad
                            ? 'bg-[#FEF2F2] hover:bg-[#FEE2E2]/60'
                            : 'bg-white hover:bg-[#F7F9F7]'
                        }`}
                      >
                        <td className="px-3.5 py-3 align-top">
                          <div className="space-y-1">
                            <div className="font-semibold text-[#18201B]">
                              {item.nombres}
                            </div>
                            <div className="text-xs text-[#55635A] tabular-nums">
                              DNI {item.dni || '—'} · {item.posicion}
                            </div>
                            {item.alertaMorosidad && (
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] text-[11px] font-semibold">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>
                                  Debe {item.mesesAdeudados.length}{' '}
                                  {item.mesesAdeudados.length === 1
                                    ? 'mes'
                                    : 'meses'}
                                </span>
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-3 align-top text-xs text-[#2A352E] whitespace-nowrap">
                          {item.rama}
                        </td>

                        <td className="px-3 py-3 align-top">
                          <select
                            aria-label={`Beca vigente de ${item.nombres}`}
                            value={item.becaVigente}
                            disabled={!canEdit || rowDisabled}
                            onChange={(e) =>
                              void handleChangeBeca(item, e.target.value)
                            }
                            className="min-h-[34px] px-2 py-1 text-xs bg-white border border-[#CBD3CC] rounded text-[#18201B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F] disabled:bg-[#F1F3F1] disabled:text-[#66736A] disabled:cursor-not-allowed"
                          >
                            {becasForSelect.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="px-3 py-3 align-top">
                          <select
                            aria-label={`Inscripción de ${item.nombres}`}
                            value={item.estadoInscripcion}
                            disabled={!canEdit || rowDisabled}
                            onChange={(e) =>
                              handleStartInscripcionChange(item, e.target.value)
                            }
                            className="min-h-[34px] px-2 py-1 text-xs bg-white border border-[#CBD3CC] rounded text-[#18201B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F] disabled:bg-[#F1F3F1] disabled:text-[#66736A] disabled:cursor-not-allowed"
                          >
                            {inscForSelect.map((est) => (
                              <option key={est} value={est}>
                                {est}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="px-3 py-3 align-top">
                          <div className="grid grid-cols-6 gap-1">
                            {MESES_CORTOS.map((mesLabel, idx) => {
                              const mesNum = idx + 1;
                              const cobroValido = item.cobros.find(
                                (c) =>
                                  c.mesCuota === mesNum &&
                                  c.estadoRegistro === 'Válido'
                              );
                              const tieneAnulado =
                                !cobroValido &&
                                incluirAnulados &&
                                item.cobros.some(
                                  (c) =>
                                    c.mesCuota === mesNum &&
                                    c.estadoRegistro === 'Anulado'
                                );
                              const esAdeudado =
                                !cobroValido &&
                                item.mesesAdeudados.includes(mesNum);

                              if (cobroValido) {
                                const esBeca100 =
                                  cobroValido.montoCobrado === 0 ||
                                  cobroValido.becaAplicada === '100%';
                                const displayVal = esBeca100
                                  ? '$0 Beca 100%'
                                  : formatCurrency(cobroValido.montoCobrado);

                                return (
                                  <div
                                    key={mesNum}
                                    title={`${MESES_LARGOS[idx]}: ${displayVal} (${formatDateDisplay(cobroValido.fechaPago)})`}
                                    className="px-1.5 py-1 rounded border bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46] flex flex-col items-center justify-center text-center min-h-[40px]"
                                  >
                                    <span className="text-[10px] font-semibold leading-tight">
                                      {mesLabel}
                                    </span>
                                    <span className="text-[10px] tabular-nums leading-tight truncate max-w-full">
                                      {displayVal}
                                    </span>
                                  </div>
                                );
                              }

                              const pendingClasses = esAdeudado
                                ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
                                : 'bg-[#F8FAF8] border-[#DCE2DC] text-[#5B6860]';

                              const labelEstado = esAdeudado
                                ? 'Adeuda'
                                : 'Pendiente';

                              if (canEdit) {
                                return (
                                  <button
                                    key={mesNum}
                                    type="button"
                                    onClick={() =>
                                      handleOpenCobroModal(item, mesNum)
                                    }
                                    title={`Registrar cobro de ${MESES_LARGOS[idx]} ${anio}${tieneAnulado ? ' (tiene cobro anulado)' : ''}`}
                                    className={`px-1.5 py-1 rounded border flex flex-col items-center justify-center text-center min-h-[40px] transition-colors hover:border-[#1B5E3F] hover:bg-[#EFF5F1] hover:text-[#1B5E3F] cursor-pointer ${pendingClasses}`}
                                  >
                                    <span className="text-[10px] font-semibold leading-tight">
                                      {mesLabel}
                                    </span>
                                    <span className="text-[10px] leading-tight">
                                      {tieneAnulado ? 'Anulado' : labelEstado}
                                    </span>
                                  </button>
                                );
                              }

                              return (
                                <div
                                  key={mesNum}
                                  className={`px-1.5 py-1 rounded border flex flex-col items-center justify-center text-center min-h-[40px] ${pendingClasses}`}
                                >
                                  <span className="text-[10px] font-semibold leading-tight">
                                    {mesLabel}
                                  </span>
                                  <span className="text-[10px] leading-tight">
                                    {tieneAnulado ? 'Anulado' : labelEstado}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </td>

                        <td className="px-3 py-3 align-top text-xs whitespace-nowrap tabular-nums">
                          {item.mesesAdeudados.length === 0 ? (
                            <span className="text-[#1B5E3F] font-medium">
                              Al día
                            </span>
                          ) : (
                            <span className="text-[#991B1B] font-semibold">
                              {item.mesesAdeudados.length}{' '}
                              {item.mesesAdeudados.length === 1 ? 'mes' : 'meses'}
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-3 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setDetailSocioId(item.idSocio)}
                            className="min-h-[34px] px-2.5 py-1 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Cobros ({item.cobros.length})</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Tablet Cards */}
          <div className="lg:hidden space-y-3">
            {filteredItems.map((item) => {
              const rowDisabled = savingRowId === item.idSocio;
              const becasForSelect = becaOptions.includes(item.becaVigente)
                ? becaOptions
                : [item.becaVigente, ...becaOptions].filter(Boolean);
              const inscForSelect = INSCRIPCION_OPCIONES.includes(
                item.estadoInscripcion
              )
                ? INSCRIPCION_OPCIONES
                : [item.estadoInscripcion, ...INSCRIPCION_OPCIONES].filter(
                    Boolean
                  );

              return (
                <div
                  key={item.idSocio}
                  className={`border rounded-lg p-4 space-y-3 ${
                    item.alertaMorosidad
                      ? 'bg-[#FEF2F2] border-[#FCA5A5]'
                      : 'bg-white border-[#DCE2DC]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-semibold text-[#18201B]">
                        {item.nombres}
                      </div>
                      <div className="text-xs text-[#55635A] tabular-nums">
                        DNI {item.dni || '—'} · {item.rama} · {item.posicion}
                      </div>
                      {item.alertaMorosidad && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] text-[11px] font-semibold">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>
                            Debe {item.mesesAdeudados.length}{' '}
                            {item.mesesAdeudados.length === 1 ? 'mes' : 'meses'}
                          </span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setDetailSocioId(item.idSocio)}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Cobros ({item.cobros.length})</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E6EAE6]">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#55635A] block">
                        Beca vigente
                      </label>
                      <select
                        value={item.becaVigente}
                        disabled={!canEdit || rowDisabled}
                        onChange={(e) =>
                          void handleChangeBeca(item, e.target.value)
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-white border border-[#CBD3CC] rounded text-[#18201B] disabled:bg-[#F1F3F1]"
                      >
                        {becasForSelect.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#55635A] block">
                        Inscripción
                      </label>
                      <select
                        value={item.estadoInscripcion}
                        disabled={!canEdit || rowDisabled}
                        onChange={(e) =>
                          handleStartInscripcionChange(item, e.target.value)
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-white border border-[#CBD3CC] rounded text-[#18201B] disabled:bg-[#F1F3F1]"
                      >
                        {inscForSelect.map((est) => (
                          <option key={est} value={est}>
                            {est}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 pt-1">
                    {MESES_CORTOS.map((mesLabel, idx) => {
                      const mesNum = idx + 1;
                      const cobroValido = item.cobros.find(
                        (c) =>
                          c.mesCuota === mesNum && c.estadoRegistro === 'Válido'
                      );
                      const tieneAnulado =
                        !cobroValido &&
                        incluirAnulados &&
                        item.cobros.some(
                          (c) =>
                            c.mesCuota === mesNum &&
                            c.estadoRegistro === 'Anulado'
                        );
                      const esAdeudado =
                        !cobroValido && item.mesesAdeudados.includes(mesNum);

                      if (cobroValido) {
                        const esBeca100 =
                          cobroValido.montoCobrado === 0 ||
                          cobroValido.becaAplicada === '100%';
                        const displayVal = esBeca100
                          ? '$0 Beca 100%'
                          : formatCurrency(cobroValido.montoCobrado);
                        return (
                          <div
                            key={mesNum}
                            className="px-1.5 py-1.5 rounded border bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46] flex flex-col items-center justify-center text-center min-h-[42px]"
                          >
                            <span className="text-[10px] font-semibold">
                              {mesLabel}
                            </span>
                            <span className="text-[10px] tabular-nums truncate max-w-full">
                              {displayVal}
                            </span>
                          </div>
                        );
                      }

                      const pendingClasses = esAdeudado
                        ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
                        : 'bg-[#F8FAF8] border-[#DCE2DC] text-[#5B6860]';

                      if (canEdit) {
                        return (
                          <button
                            key={mesNum}
                            type="button"
                            onClick={() => handleOpenCobroModal(item, mesNum)}
                            className={`px-1.5 py-1.5 rounded border flex flex-col items-center justify-center text-center min-h-[42px] cursor-pointer ${pendingClasses}`}
                          >
                            <span className="text-[10px] font-semibold">
                              {mesLabel}
                            </span>
                            <span className="text-[10px]">
                              {tieneAnulado
                                ? 'Anulado'
                                : esAdeudado
                                  ? 'Adeuda'
                                  : 'Pend.'}
                            </span>
                          </button>
                        );
                      }

                      return (
                        <div
                          key={mesNum}
                          className={`px-1.5 py-1.5 rounded border flex flex-col items-center justify-center text-center min-h-[42px] ${pendingClasses}`}
                        >
                          <span className="text-[10px] font-semibold">
                            {mesLabel}
                          </span>
                          <span className="text-[10px]">
                            {tieneAnulado
                              ? 'Anulado'
                              : esAdeudado
                                ? 'Adeuda'
                                : 'Pend.'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modal: Actualizar montos */}
      <Modal
        open={valoresModalOpen}
        onClose={() => !valoresSaving && setValoresModalOpen(false)}
        title="Actualizar montos vigentes"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={valoresSaving}
              onClick={() => setValoresModalOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="valores-vigentes-form"
              disabled={valoresSaving || valoresLoading}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {valoresSaving ? 'Guardando...' : 'Guardar montos'}
            </button>
          </>
        }
      >
        <form
          id="valores-vigentes-form"
          onSubmit={handleSaveValores}
          className="space-y-4"
        >
          {valoresError && <ErrorBanner message={valoresError} />}

          <div className="bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed">
            Los cambios aplican únicamente a cobros nuevos; no modifican cobros
            ya registrados.
          </div>

          <FormField
            label="Cuota mensual ($)"
            htmlFor="cfg-cuota"
            required
            error={valoresFieldErrors.cuota}
          >
            <TextInput
              id="cfg-cuota"
              type="number"
              min="0"
              step="any"
              value={cuotaInput}
              onChange={(e) => setCuotaInput(e.target.value)}
              hasError={Boolean(valoresFieldErrors.cuota)}
              disabled={valoresSaving || valoresLoading}
            />
          </FormField>

          <FormField
            label="Inscripción anual ($)"
            htmlFor="cfg-inscripcion"
            required
            error={valoresFieldErrors.inscripcion}
          >
            <TextInput
              id="cfg-inscripcion"
              type="number"
              min="0"
              step="any"
              value={inscripcionInput}
              onChange={(e) => setInscripcionInput(e.target.value)}
              hasError={Boolean(valoresFieldErrors.inscripcion)}
              disabled={valoresSaving || valoresLoading}
            />
          </FormField>

          {ultimaModValores && (
            <p className="text-xs text-[#5B6860]">
              Última modificación: {formatDateDisplay(ultimaModValores)}
            </p>
          )}
        </form>
      </Modal>

      {/* Modal: Confirmar cambio de inscripción */}
      <Modal
        open={Boolean(inscripcionDraft)}
        onClose={() => !inscripcionSaving && setInscripcionDraft(null)}
        title="Confirmar cambio de inscripción"
        subtitle={inscripcionDraft?.socio.nombres}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={inscripcionSaving}
              onClick={() => setInscripcionDraft(null)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="inscripcion-confirm-form"
              disabled={inscripcionSaving}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {inscripcionSaving ? 'Guardando...' : 'Confirmar'}
            </button>
          </>
        }
      >
        <form
          id="inscripcion-confirm-form"
          onSubmit={handleConfirmInscripcion}
          className="space-y-4"
        >
          {inscripcionError && <ErrorBanner message={inscripcionError} />}

          <p className="text-sm text-[#2A352E]">
            Vas a cambiar el estado de inscripción ({anio}) de{' '}
            <strong className="font-semibold">
              {inscripcionDraft?.socio.estadoInscripcion}
            </strong>{' '}
            a{' '}
            <strong className="font-semibold">
              {inscripcionDraft?.nuevoEstado}
            </strong>
            .
          </p>

          <FormField
            label="Fecha de pago / registro"
            htmlFor="insc-fecha-pago"
            required
            error={
              inscripcionFieldErrors.fechaPago ||
              inscripcionFieldErrors.estadoInscripcion
            }
          >
            <TextInput
              id="insc-fecha-pago"
              type="date"
              value={inscripcionFechaPago}
              onChange={(e) => setInscripcionFechaPago(e.target.value)}
              hasError={Boolean(inscripcionFieldErrors.fechaPago)}
              disabled={inscripcionSaving}
            />
          </FormField>
        </form>
      </Modal>

      {/* Modal: Registrar cobro mensual */}
      <Modal
        open={Boolean(cobroDraft)}
        onClose={() => !cobroSaving && setCobroDraft(null)}
        title="Registrar cobro mensual"
        subtitle={
          cobroDraft
            ? `${cobroDraft.socio.nombres} · ${MESES_LARGOS[cobroDraft.mes - 1]} ${anio}`
            : undefined
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={cobroSaving}
              onClick={() => setCobroDraft(null)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="cobro-mensual-form"
              disabled={cobroSaving}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {cobroSaving ? 'Registrando...' : 'Registrar cobro'}
            </button>
          </>
        }
      >
        {cobroDraft && (
          <form
            id="cobro-mensual-form"
            onSubmit={handleConfirmCobro}
            className="space-y-4"
          >
            {cobroError && <ErrorBanner message={cobroError} />}

            <div className="bg-[#F8FAF8] border border-[#DCE2DC] rounded-lg p-3.5 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#55635A]">Cuota vigente</span>
                <span className="font-medium tabular-nums text-[#18201B]">
                  {formatCurrency(cuotaVigente)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#55635A]">Beca vigente a aplicar</span>
                <span className="font-medium text-[#18201B]">
                  {cobroDraft.socio.becaVigente}
                </span>
              </div>
              <div className="pt-2 border-t border-[#DCE2DC] flex items-center justify-between gap-2">
                <span className="font-semibold text-[#18201B]">
                  Total resultante
                </span>
                <span className="text-base font-bold tabular-nums text-[#1B5E3F]">
                  {parseBecaPercent(cobroDraft.socio.becaVigente) === 100
                    ? '$0 (Beca 100%)'
                    : formatCurrency(
                        calculateMontoConBeca(
                          cuotaVigente,
                          cobroDraft.socio.becaVigente
                        )
                      )}
                </span>
              </div>
            </div>

            <FormField
              label="Fecha de pago"
              htmlFor="cobro-fecha-pago"
              required
              error={cobroFieldErrors.fechaPago || cobroFieldErrors.mesCuota}
            >
              <TextInput
                id="cobro-fecha-pago"
                type="date"
                value={cobroFechaPago}
                onChange={(e) => setCobroFechaPago(e.target.value)}
                hasError={Boolean(cobroFieldErrors.fechaPago)}
                disabled={cobroSaving}
              />
            </FormField>
          </form>
        )}
      </Modal>

      {/* Modal: Detalle de cobros del socio */}
      <Modal
        open={Boolean(detailSocio)}
        onClose={() => setDetailSocioId(null)}
        title={`Detalle de cobros (${anio})`}
        subtitle={
          detailSocio
            ? `${detailSocio.nombres} · ${detailSocio.rama} · Beca ${detailSocio.becaVigente}`
            : undefined
        }
        size="xl"
        footer={
          <button
            type="button"
            onClick={() => setDetailSocioId(null)}
            className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
          >
            Cerrar
          </button>
        }
      >
        {detailSocio && (
          <div className="space-y-4">
            {detailSocio.cobros.length === 0 ? (
              <p className="text-sm text-[#55635A] py-4 text-center">
                No hay cobros registrados para este socio en {anio}.
              </p>
            ) : (
              <div className="border border-[#DCE2DC] rounded-lg overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#DCE2DC] bg-[#F8FAF8]">
                      <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                        Fecha
                      </th>
                      <th className="px-3 py-2.5 text-xs font-semibold text-[#334038]">
                        Concepto
                      </th>
                      <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                        Mes
                      </th>
                      <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] text-right whitespace-nowrap">
                        Monto Base
                      </th>
                      <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                        Beca
                      </th>
                      <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] text-right whitespace-nowrap">
                        Monto Cobrado
                      </th>
                      <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                        Estado
                      </th>
                      {canEdit && (
                        <th className="px-3 py-2.5 text-xs font-semibold text-[#334038] text-right whitespace-nowrap">
                          Acción
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF1EE]">
                    {detailSocio.cobros.map((cobro) => {
                      const isAnulado = cobro.estadoRegistro === 'Anulado';
                      return (
                        <tr
                          key={cobro.id}
                          className={
                            isAnulado
                              ? 'bg-[#FAFAFA] text-[#78857C]'
                              : 'bg-white text-[#18201B]'
                          }
                        >
                          <td
                            className={`px-3 py-2.5 whitespace-nowrap tabular-nums ${isAnulado ? 'line-through' : ''}`}
                          >
                            {formatDateDisplay(cobro.fechaPago)}
                          </td>
                          <td
                            className={`px-3 py-2.5 ${isAnulado ? 'line-through' : ''}`}
                          >
                            {cobro.concepto}
                          </td>
                          <td
                            className={`px-3 py-2.5 whitespace-nowrap ${isAnulado ? 'line-through' : ''}`}
                          >
                            {cobro.mesCuota &&
                            cobro.mesCuota >= 1 &&
                            cobro.mesCuota <= 12
                              ? MESES_LARGOS[cobro.mesCuota - 1]
                              : '—'}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right whitespace-nowrap tabular-nums ${isAnulado ? 'line-through' : ''}`}
                          >
                            {formatCurrency(cobro.montoBase)}
                          </td>
                          <td
                            className={`px-3 py-2.5 whitespace-nowrap ${isAnulado ? 'line-through' : ''}`}
                          >
                            {cobro.becaAplicada || '0%'}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right whitespace-nowrap tabular-nums font-medium ${isAnulado ? 'line-through' : ''}`}
                          >
                            {formatCurrency(cobro.montoCobrado)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                                isAnulado
                                  ? 'bg-[#F3F4F6] text-[#6B7280]'
                                  : 'bg-[#ECFDF5] text-[#065F46]'
                              }`}
                            >
                              {cobro.estadoRegistro}
                            </span>
                          </td>
                          {canEdit && (
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              {cobro.estadoRegistro === 'Válido' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAnularError(null);
                                    setAnularTarget(cobro);
                                  }}
                                  className="min-h-[32px] px-2.5 py-1 text-xs font-medium text-[#B91C1C] bg-white border border-[#FCA5A5] hover:bg-[#FEF2F2] rounded inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Anular</span>
                                </button>
                              ) : (
                                <span className="text-xs text-[#8B978F]">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal: Confirmar anular cobro */}
      <Modal
        open={Boolean(anularTarget)}
        onClose={() => !anulando && setAnularTarget(null)}
        title="Anular cobro"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={anulando}
              onClick={() => setAnularTarget(null)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={anulando}
              onClick={() => void handleConfirmAnularCobro()}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {anulando ? 'Anulando...' : 'Anular cobro'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {anularError && <ErrorBanner message={anularError} />}
          <p className="text-sm text-[#2A352E] leading-relaxed">
            ¿Confirmás la anulación del cobro{' '}
            <strong className="font-semibold">
              {anularTarget?.concepto}
            </strong>{' '}
            del{' '}
            <strong className="font-semibold">
              {formatDateDisplay(anularTarget?.fechaPago)}
            </strong>{' '}
            por{' '}
            <strong className="font-semibold">
              {formatCurrency(anularTarget?.montoCobrado)}
            </strong>
            ?
          </p>
        </div>
      </Modal>
    </div>
  );
};
