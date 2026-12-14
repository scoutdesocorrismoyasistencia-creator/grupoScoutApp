import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, History, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCacheInvalidation } from '../hooks/useCacheInvalidation';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useQuerySavedAt } from '../hooks/useQuerySavedAt';
import { call, getCached, invalidateCachePrefixes } from '../services/api';
import {
  OFFLINE_DISABLED_TOOLTIP,
  REAUTH_DISABLED_TOOLTIP,
} from '../services/networkStatus';
import {
  ApiError,
  type ActividadDetailResponse,
  type ActividadSummary,
  type AsistenciaResumenItem,
  type ListAsistenciasResponse,
  type PlanillaSocioItem,
} from '../types';
import {
  formatDateDisplay,
  formatPercentage,
  getConcreteUnidadesForRama,
  isUnidadTodas,
  resolveOptionName,
  resolveUnidadFilterName,
  todayISO,
} from '../utils/format';
import { DataTable, type RowAction, type TableColumn } from '../components/ui/DataTable';
import {
  ErrorBanner,
  FormField,
  SelectInput,
  SuccessBanner,
  SwitchToggle,
  TextInput,
} from '../components/ui/FormControls';
import { HistoricoModal } from '../components/ui/HistoricoModal';
import { Modal } from '../components/ui/Modal';
import { OfflineDataBanner } from '../components/ui/OfflineDataBanner';
import { StatCards, type StatItem } from '../components/ui/StatCards';
import { AsistenciasSocioModal } from '../components/AsistenciasSocioModal';

interface AttendanceEditRow {
  idSocio: string;
  nombres: string;
  rol?: string;
  presente: boolean;
  justificado: boolean;
  registrado?: boolean;
}

export const AsistenciasPage: React.FC = () => {
  const { session, lists, t } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const disabledTooltip = isOffline
    ? OFFLINE_DISABLED_TOOLTIP
    : isReadOnly
      ? REAUTH_DISABLED_TOOLTIP
      : undefined;

  const todasRamas = Boolean(session?.alcance.todasRamas);
  const unidadTodas = Boolean(session?.alcance.unidadTodas);
  const canSelectUnidad = todasRamas || unidadTodas;

  const initialRama = session?.alcance.rama || lists?.ramas[0] || '';
  const initialUnidad = canSelectUnidad
    ? !session?.alcance.unidad || isUnidadTodas(session?.alcance.unidad, lists)
      ? ''
      : session?.alcance.unidad
    : session?.alcance.unidad || '';

  const [rama, setRama] = useState<string>(initialRama);
  const [unidad, setUnidad] = useState<string>(initialUnidad);
  const [activos, setActivos] = useState<boolean>(true);
  const [desde, setDesde] = useState<string>('');
  const [hasta, setHasta] = useState<string>('');
  const [filterErrors, setFilterErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const activeFilterParams = useMemo(() => {
    const p: Record<string, unknown> = { rama, unidad, activo: activos };
    if (desde) p.desde = desde;
    if (hasta) p.hasta = hasta;
    return p;
  }, [rama, unidad, activos, desde, hasta]);

  const asistenciasSavedAt = useQuerySavedAt('listAsistencias', activeFilterParams);

  const [data, setData] = useState<ListAsistenciasResponse | null>(
    () =>
      getCached<ListAsistenciasResponse>('listAsistencias', {
        rama: initialRama,
        unidad: initialUnidad,
        activo: true,
      }) ?? null
  );
  const [loading, setLoading] = useState<boolean>(
    () =>
      getCached<ListAsistenciasResponse>('listAsistencias', {
        rama: initialRama,
        unidad: initialUnidad,
        activo: true,
      }) === undefined
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tomar / Corregir modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modo, setModo] = useState<'nuevo' | 'corregir'>('nuevo');
  const [actividadesList, setActividadesList] = useState<ActividadSummary[]>([]);
  const [selectedActividadId, setSelectedActividadId] = useState<string>('');
  const [actividadesLoading, setActividadesLoading] = useState(false);

  const [formRama, setFormRama] = useState<string>(rama);
  const [formUnidad, setFormUnidad] = useState<string>(unidad);
  const [formFecha, setFormFecha] = useState<string>(todayISO());
  const [formTipo, setFormTipo] = useState<string>('');
  const [formDetalle, setFormDetalle] = useState<string>('');
  const [formSuspendida, setFormSuspendida] = useState<boolean>(false);
  const [planillaItems, setPlanillaItems] = useState<AttendanceEditRow[]>([]);
  const [planillaLoading, setPlanillaLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [historicoOpen, setHistoricoOpen] = useState(false);
  const [detailSocio, setDetailSocio] = useState<{
    idSocio: string;
    nombres: string;
  } | null>(null);

  const filterUnidades = useMemo(() => {
    if (!lists) return [];
    return getConcreteUnidadesForRama(lists, rama);
  }, [lists, rama]);

  const formUnidades = useMemo(() => {
    if (!lists) return [];
    return getConcreteUnidadesForRama(lists, formRama);
  }, [lists, formRama]);

  const handleRamaChange = (newRama: string) => {
    setRama(newRama);
    setUnidad('');
    setFilterErrors({});
  };

  const fetchAsistencias = useCallback(
    async (forceRefresh = false, invalidateOwn = false) => {
      const params: Record<string, unknown> = {
        rama,
        unidad,
        activo: activos,
      };
      if (desde) params.desde = desde;
      if (hasta) params.hasta = hasta;

      setFilterErrors({});

      if (!forceRefresh) {
        const cached = getCached<ListAsistenciasResponse>(
          'listAsistencias',
          params
        );
        if (cached !== undefined) {
          setData(cached);
          setLoading(false);
          setError(null);
          return;
        }
      }

      if (invalidateOwn) {
        invalidateCachePrefixes([
          'listAsistencias',
          'getPlanilla',
          'listActividades',
          'getActividad',
          'getAsistenciasSocio',
        ]);
      }
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await call<ListAsistenciasResponse>(
          'listAsistencias',
          params,
          { forceRefresh }
        );
        setData(res);
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.code === 'VALIDATION' && err.fields) setFilterErrors(err.fields);
          setError(err.message);
        } else {
          setError('No se pudieron cargar las asistencias.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [rama, unidad, activos, desde, hasta]
  );

  useEffect(() => {
    void fetchAsistencias();
  }, [fetchAsistencias]);

  useCacheInvalidation(['listAsistencias'], () => {
    void fetchAsistencias(true, false);
  });

  const resolveInitialModalUnit = useCallback(
    (targetRama: string): string => {
      if (!canSelectUnidad) return session?.alcance.unidad || '';
      const concrete = lists ? getConcreteUnidadesForRama(lists, targetRama) : [];
      if (unidad && !isUnidadTodas(unidad, lists) && concrete.some((u) => u.id === unidad)) {
        return unidad;
      }
      return concrete[0]?.id ?? '';
    },
    [canSelectUnidad, lists, session?.alcance.unidad, unidad]
  );

  const loadPlanilla = useCallback(async (targetRama: string, targetUnidad: string) => {
    if (!targetRama || !targetUnidad) {
      setPlanillaItems([]);
      return;
    }
    setPlanillaLoading(true);
    setFormError(null);
    try {
      const rows = await call<PlanillaSocioItem[]>('getPlanilla', {
        rama: targetRama,
        unidad: targetUnidad,
      });
      setPlanillaItems(
        rows.map((r) => ({
          idSocio: r.idSocio,
          nombres: r.nombres,
          rol: r.rol,
          presente: false,
          justificado: false,
        }))
      );
    } catch (err) {
      setPlanillaItems([]);
      setFormError(
        err instanceof ApiError ? err.message : 'No se pudo cargar la lista de socios.'
      );
    } finally {
      setPlanillaLoading(false);
    }
  }, []);

  const openTomarAsistencia = () => {
    const targetRama = todasRamas ? rama : session?.alcance.rama || rama;
    const targetUnidad = resolveInitialModalUnit(targetRama);

    setModo('nuevo');
    setSelectedActividadId('');
    setFormRama(targetRama);
    setFormUnidad(targetUnidad);
    setFormFecha(todayISO());
    setFormTipo(lists?.tiposActividad[0] ?? 'Reunión de Sábado');
    setFormDetalle('');
    setFormSuspendida(false);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
    void loadPlanilla(targetRama, targetUnidad);
  };

  const loadActividadesForCorregir = useCallback(
    async (targetRama: string, targetUnidad: string) => {
      if (!targetRama || !targetUnidad) {
        setActividadesList([]);
        setSelectedActividadId('');
        setPlanillaItems([]);
        return;
      }
      setActividadesLoading(true);
      setFormError(null);
      try {
        const acts = await call<ActividadSummary[]>('listActividades', {
          rama: targetRama,
          unidad: targetUnidad,
        });
        setActividadesList(acts);
        if (acts.length > 0) {
          const first = acts[0];
          setSelectedActividadId(first.idActividad);
          const detail = await call<ActividadDetailResponse>('getActividad', {
            idActividad: first.idActividad,
          });
          setFormFecha(detail.fecha);
          setFormTipo(detail.tipo);
          setFormDetalle(detail.detalle || '');
          setFormSuspendida(detail.estado === 'Suspendida');
          setPlanillaItems(detail.items ?? []);
        } else {
          setSelectedActividadId('');
          setPlanillaItems([]);
        }
      } catch (err) {
        setActividadesList([]);
        setSelectedActividadId('');
        setPlanillaItems([]);
        setFormError(
          err instanceof ApiError ? err.message : 'No se pudieron cargar las actividades.'
        );
      } finally {
        setActividadesLoading(false);
      }
    },
    []
  );

  const openCorregirFecha = () => {
    const targetRama = todasRamas ? rama : session?.alcance.rama || rama;
    const targetUnidad = resolveInitialModalUnit(targetRama);

    setModo('corregir');
    setFormRama(targetRama);
    setFormUnidad(targetUnidad);
    setFormFecha('');
    setFormTipo('');
    setFormDetalle('');
    setFormSuspendida(false);
    setSelectedActividadId('');
    setActividadesList([]);
    setPlanillaItems([]);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
    void loadActividadesForCorregir(targetRama, targetUnidad);
  };

  const handleSelectActividad = async (idAct: string) => {
    setSelectedActividadId(idAct);
    if (!idAct) return;
    setPlanillaLoading(true);
    setFormError(null);
    try {
      const detail = await call<ActividadDetailResponse>('getActividad', {
        idActividad: idAct,
      });
      setFormFecha(detail.fecha);
      setFormTipo(detail.tipo);
      setFormDetalle(detail.detalle || '');
      setFormSuspendida(detail.estado === 'Suspendida');
      setPlanillaItems(detail.items ?? []);
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'No se pudo cargar la actividad.'
      );
    } finally {
      setPlanillaLoading(false);
    }
  };

  const handleFormRamaChange = (newRama: string) => {
    setFormRama(newRama);
    let nextUnidad = '';
    if (lists) {
      const concrete = getConcreteUnidadesForRama(lists, newRama);
      nextUnidad = concrete[0]?.id ?? '';
      setFormUnidad(nextUnidad);
    }
    setFieldErrors({});
    if (modo === 'nuevo') {
      void loadPlanilla(newRama, nextUnidad);
    } else {
      void loadActividadesForCorregir(newRama, nextUnidad);
    }
  };

  const handleFormUnidadChange = (newUnidad: string) => {
    setFormUnidad(newUnidad);
    setFieldErrors({});
    if (modo === 'nuevo') {
      void loadPlanilla(formRama, newUnidad);
    } else {
      void loadActividadesForCorregir(formRama, newUnidad);
    }
  };

  const togglePresente = (idSocio: string, checked: boolean) => {
    setPlanillaItems((prev) =>
      prev.map((row) =>
        row.idSocio === idSocio
          ? {
              ...row,
              presente: checked,
              justificado: checked ? false : row.justificado,
            }
          : row
      )
    );
  };

  const toggleJustificado = (idSocio: string, checked: boolean) => {
    setPlanillaItems((prev) =>
      prev.map((row) =>
        row.idSocio === idSocio && !row.presente
          ? { ...row, justificado: checked }
          : row
      )
    );
  };

  const handleSaveAsistencia = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const errs: Record<string, string> = {};
    const hoy = todayISO();

    if (modo === 'nuevo') {
      if (!formRama) errs.rama = 'Seleccioná una rama.';
      if (!formUnidad) errs.unidad = 'Seleccioná una unidad concreta.';
      if (!formFecha) errs.fecha = 'Seleccioná una fecha.';
      else if (formFecha > hoy) errs.fecha = 'No se permiten fechas futuras.';
      if (!formTipo) errs.tipo = 'Seleccioná el tipo de actividad.';
    }
    if (formTipo === 'Campamento' && !formDetalle.trim()) {
      errs.detalle = 'El detalle es obligatorio para campamentos.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSaving(true);
    try {
      const cleanItems = formSuspendida
        ? []
        : planillaItems.map((i) => ({
            idSocio: i.idSocio,
            presente: i.presente,
            justificado: i.presente ? false : i.justificado,
          }));

      const payload: Record<string, unknown> =
        modo === 'nuevo'
          ? {
              modo: 'nuevo',
              rama: formRama,
              unidad: formUnidad,
              fecha: formFecha,
              tipo: formTipo,
              detalle: formDetalle.trim(),
              suspendida: formSuspendida,
              items: cleanItems,
            }
          : {
              modo: 'corregir',
              idActividad: selectedActividadId,
              detalle: formDetalle.trim(),
              suspendida: formSuspendida,
              items: cleanItems,
            };

      const saved = await call<{ idActividad: string; queuedOffline?: boolean }>(
        'saveAsistencia',
        payload
      );
      setModalOpen(false);
      setSuccessMessage(
        saved?.queuedOffline
          ? 'Asistencia guardada sin conexión. Quedó pendiente para sincronizarse cuando vuelva la señal.'
          : t('asistencias.exito.guardada')
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setFieldErrors(err.fields);
        setFormError(err.message);
      } else {
        setFormError('No se pudo guardar la asistencia.');
      }
    } finally {
      setSaving(false);
    }
  };

  const statItems: StatItem[] = useMemo(
    () => [
      {
        label: t('mensajesGenerales.filtro.rama'),
        value: data?.carteles.rama || rama || '—',
        emphasis: true,
      },
      {
        label: t('mensajesGenerales.filtro.unidad'),
        value: resolveUnidadFilterName(lists, data?.carteles.unidad ?? unidad),
      },
      { label: t('asistencias.cartel.socios'), value: data?.carteles.socios ?? '—' },
    ],
    [data, rama, unidad, lists, t]
  );

  const columns: TableColumn<AsistenciaResumenItem>[] = useMemo(
    () => [
      {
        key: 'nombres',
        header: t('asistencias.col.nombres'),
        accessor: (r) => r.nombres,
      },
      { key: 'rol', header: t('asistencias.col.rol'), accessor: (r) => r.rol || '—' },
      {
        key: 'patrulla',
        header: t('asistencias.col.patrulla'),
        accessor: (r) => resolveOptionName(lists?.patrullas, r.patrulla),
      },
      {
        key: 'asistencias',
        header: t('asistencias.col.todas'),
        accessor: (r) => r.asistencias ?? '—',
        align: 'right',
        tabular: true,
      },
      {
        key: 'sabados',
        header: t('asistencias.col.sabados'),
        accessor: (r) => r.sabados ?? '—',
        align: 'right',
        tabular: true,
      },
      {
        key: 'presentesSabados',
        header: t('asistencias.col.presentesSabados'),
        accessor: (r) => r.presentesSabados ?? '—',
        align: 'right',
        tabular: true,
      },
      {
        key: 'porcentaje',
        header: t('asistencias.col.porcentaje'),
        accessor: (r) => formatPercentage(r.porcentaje),
        align: 'right',
        tabular: true,
      },
    ],
    [lists, t]
  );

  const rowActions: RowAction<AsistenciaResumenItem>[] = useMemo(
    () => [
      {
        label: t('asistencias.accion.verDetalle'),
        onClick: (row) => setDetailSocio({ idSocio: row.idSocio, nombres: row.nombres }),
      },
    ],
    [t]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            {t('asistencias.titulo')}
          </h1>
          <p className="text-sm text-[#55635A]">{t('asistencias.subtitulo')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loading || refreshing || isReadOnly}
            title={disabledTooltip}
            onClick={() => void fetchAsistencias(true, true)}
            className="min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#55635A] ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>{refreshing ? 'Actualizando...' : 'Actualizar'}</span>
          </button>

          <button
            type="button"
            onClick={() => setHistoricoOpen(true)}
            className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <History className="w-4 h-4 text-[#55635A]" />
            <span>{t('historico.boton.ver')}</span>
          </button>

          {session?.permisos.asistencias.corregir && (
            <button
              type="button"
              disabled={isReadOnly}
              title={disabledTooltip}
              onClick={openCorregirFecha}
              className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-55 disabled:cursor-not-allowed rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-[#55635A]" />
              <span>{t('asistencias.boton.corregir')}</span>
            </button>
          )}

          {session?.permisos.asistencias.tomar && (
            <button
              type="button"
              onClick={openTomarAsistencia}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('asistencias.boton.tomar')}</span>
            </button>
          )}
        </div>
      </div>

      <OfflineDataBanner savedAt={asistenciasSavedAt} />

      {successMessage && (
        <SuccessBanner
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      {/* Filters */}
      <div className="bg-white border border-[#DCE2DC] rounded-lg p-4 space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
          <FormField
            label={t('mensajesGenerales.filtro.rama')}
            htmlFor="asist-rama"
            error={filterErrors.rama}
          >
            <SelectInput
              id="asist-rama"
              value={rama}
              disabled={!todasRamas}
              hasError={Boolean(filterErrors.rama)}
              onChange={(e) => handleRamaChange(e.target.value)}
            >
              {(lists?.ramas ?? [rama]).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField
            label={t('mensajesGenerales.filtro.unidad')}
            htmlFor="asist-unidad"
            error={filterErrors.unidad}
          >
            <SelectInput
              id="asist-unidad"
              value={unidad}
              disabled={!canSelectUnidad}
              hasError={Boolean(filterErrors.unidad)}
              onChange={(e) => {
                setUnidad(e.target.value);
                setFilterErrors({});
              }}
            >
              {canSelectUnidad ? (
                <>
                  <option value="">{t('mensajesGenerales.filtro.todas')}</option>
                  {filterUnidades.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                </>
              ) : (
                <option value={unidad}>
                  {resolveUnidadFilterName(lists, unidad)}
                </option>
              )}
            </SelectInput>
          </FormField>

          <FormField label={t('mensajesGenerales.filtro.desde')} htmlFor="asist-desde">
            <TextInput
              id="asist-desde"
              type="date"
              value={desde}
              hasError={Boolean(filterErrors.periodo)}
              onChange={(e) => {
                setDesde(e.target.value);
                setFilterErrors({});
              }}
            />
          </FormField>

          <FormField label={t('mensajesGenerales.filtro.hasta')} htmlFor="asist-hasta">
            <TextInput
              id="asist-hasta"
              type="date"
              value={hasta}
              hasError={Boolean(filterErrors.periodo)}
              onChange={(e) => {
                setHasta(e.target.value);
                setFilterErrors({});
              }}
            />
          </FormField>

          <div className="flex items-center justify-between gap-2 sm:pt-7">
            <SwitchToggle
              id="asist-activos"
              checked={activos}
              onChange={setActivos}
              label={t('mensajesGenerales.filtro.activos')}
            />
            {(desde || hasta) && (
              <button
                type="button"
                onClick={() => {
                  setDesde('');
                  setHasta('');
                  setFilterErrors({});
                }}
                className="text-xs font-medium text-[#1B5E3F] hover:underline whitespace-nowrap cursor-pointer"
              >
                {t('asistencias.filtro.anioCurso')}
              </button>
            )}
          </div>
        </div>
        {filterErrors.periodo && (
          <p role="alert" className="text-xs text-[#B91C1C]">
            {filterErrors.periodo}
          </p>
        )}
      </div>

      <StatCards items={statItems} columns={3} />

      <DataTable
        data={data?.items ?? []}
        columns={columns}
        getRowKey={(r, idx) => r.idSocio || `${idx}`}
        actions={rowActions}
        loading={loading}
        error={error}
        onRetry={() => void fetchAsistencias(true, true)}
        searchPlaceholder={t('asistencias.buscar')}
        emptyTitle={t('asistencias.vacio.titulo')}
        emptyDescription={t('asistencias.vacio.desc')}
        renderBeforeControls={() => (
          <p className="text-xs text-[#55635A] leading-relaxed">
            {t('asistencias.ayudaTabla')}
          </p>
        )}
      />

      {/* Tomar Asistencia / Corregir Fecha Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={
          modo === 'nuevo'
            ? t('asistencias.boton.tomar')
            : t('asistencias.boton.corregir')
        }
        subtitle={
          modo === 'nuevo'
            ? t('asistencias.modal.subtituloNuevo')
            : t('asistencias.modal.subtituloCorregir')
        }
        size="xl"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              {t('mensajesGenerales.boton.cancelar')}
            </button>
            <button
              type="submit"
              form="asistencia-form"
              disabled={
                saving ||
                planillaLoading ||
                actividadesLoading ||
                (modo === 'corregir' && (!selectedActividadId || isReadOnly))
              }
              title={modo === 'corregir' ? disabledTooltip : undefined}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {saving
                ? t('mensajesGenerales.boton.guardando')
                : t('asistencias.modal.botonGuardar')}
            </button>
          </>
        }
      >
        <form id="asistencia-form" onSubmit={handleSaveAsistencia} className="space-y-5">
          {formError && <ErrorBanner message={formError} />}

          {modo === 'corregir' && (
            <FormField
              label={t('asistencias.modal.labelActReg')}
              htmlFor="corregir-act"
            >
              {actividadesLoading ? (
                <div className="text-sm text-[#5B6860] py-2">
                  {t('asistencias.modal.buscandoAct')}
                </div>
              ) : actividadesList.length === 0 ? (
                <div className="text-sm text-[#5B6860] py-2">
                  {t('asistencias.modal.sinAct')}
                </div>
              ) : (
                <SelectInput
                  id="corregir-act"
                  value={selectedActividadId}
                  onChange={(e) => void handleSelectActividad(e.target.value)}
                  disabled={saving}
                >
                  {actividadesList.map((act) => (
                    <option key={act.idActividad} value={act.idActividad}>
                      {formatDateDisplay(act.fecha)} — {act.tipo} ({act.estado})
                    </option>
                  ))}
                </SelectInput>
              )}
            </FormField>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <FormField
              label={t('mensajesGenerales.filtro.rama')}
              htmlFor="form-asist-rama"
              error={fieldErrors.rama}
            >
              <SelectInput
                id="form-asist-rama"
                value={formRama}
                disabled={!todasRamas || saving}
                hasError={Boolean(fieldErrors.rama)}
                onChange={(e) => handleFormRamaChange(e.target.value)}
              >
                {(lists?.ramas ?? [formRama]).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField
              label={t('mensajesGenerales.filtro.unidad')}
              htmlFor="form-asist-unidad"
              error={fieldErrors.unidad}
            >
              <SelectInput
                id="form-asist-unidad"
                value={formUnidad}
                disabled={!canSelectUnidad || saving}
                hasError={Boolean(fieldErrors.unidad)}
                onChange={(e) => handleFormUnidadChange(e.target.value)}
              >
                {formUnidades.length === 0 ? (
                  <option value="">{t('asistencias.modal.sinUnidades')}</option>
                ) : (
                  formUnidades.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))
                )}
              </SelectInput>
            </FormField>

            <FormField
              label={t('asistencias.modal.labelFecha')}
              htmlFor="form-asist-fecha"
              required
              error={fieldErrors.fecha}
            >
              <TextInput
                id="form-asist-fecha"
                type="date"
                max={todayISO()}
                value={formFecha}
                onChange={(e) => setFormFecha(e.target.value)}
                hasError={Boolean(fieldErrors.fecha)}
                disabled={modo === 'corregir' || saving}
              />
            </FormField>

            <FormField
              label={t('asistencias.modal.labelTipo')}
              htmlFor="form-asist-tipo"
              required
              error={fieldErrors.tipo}
            >
              <SelectInput
                id="form-asist-tipo"
                value={formTipo}
                onChange={(e) => setFormTipo(e.target.value)}
                hasError={Boolean(fieldErrors.tipo)}
                disabled={modo === 'corregir' || saving}
              >
                <option value="">{t('mensajesGenerales.select.seleccionar')}</option>
                {(lists?.tiposActividad ?? []).map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </SelectInput>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
            <FormField
              label={t('asistencias.modal.labelDetalle')}
              htmlFor="form-asist-detalle"
              required={formTipo === 'Campamento'}
              error={fieldErrors.detalle}
              helpText={
                formTipo === 'Campamento'
                  ? t('asistencias.modal.ayudaCampamento')
                  : t('asistencias.modal.ayudaOpcional')
              }
              className="sm:col-span-2"
            >
              <TextInput
                id="form-asist-detalle"
                value={formDetalle}
                onChange={(e) => setFormDetalle(e.target.value)}
                hasError={Boolean(fieldErrors.detalle)}
                disabled={saving}
              />
            </FormField>

            <div className="sm:pt-7">
              <label className="inline-flex items-center gap-2.5 min-h-[42px] px-3 py-2 border border-[#CBD3CC] rounded-md bg-white cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formSuspendida}
                  onChange={(e) => setFormSuspendida(e.target.checked)}
                  disabled={saving}
                  className="w-4 h-4 accent-[#1B5E3F]"
                />
                <span className="text-sm font-medium text-[#18201B]">
                  {t('asistencias.modal.suspendida')}
                </span>
              </label>
            </div>
          </div>

          {!formSuspendida && (modo === 'nuevo' || Boolean(selectedActividadId)) && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#E5EAE5] pb-2">
                <h3 className="text-sm font-semibold text-[#18201B]">
                  {t('asistencias.modal.listadoSocios', {
                    cantidad: planillaItems.length,
                  })}
                </h3>
              </div>

              {fieldErrors.items && <ErrorBanner message={fieldErrors.items} />}

              {planillaLoading ? (
                <div className="py-6 text-sm text-[#5B6860] text-center">
                  {t('asistencias.modal.cargandoPlanilla')}
                </div>
              ) : planillaItems.length === 0 ? (
                <div className="py-6 text-sm text-[#5B6860] text-center">
                  {t('asistencias.modal.sinSociosPlanilla')}
                </div>
              ) : (
                <div className="border border-[#DCE2DC] rounded-lg divide-y divide-[#EEF1EE] max-h-[340px] overflow-y-auto">
                  {planillaItems.map((item) => (
                    <div
                      key={item.idSocio}
                      className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white hover:bg-[#F8FAF8]"
                    >
                      <div className="min-w-0">
                        <span className="text-sm font-medium text-[#18201B]">
                          {item.nombres}
                        </span>
                        {item.registrado === false && (
                          <span className="ml-2 text-xs text-[#66736A]">
                            {t('asistencias.modal.sinRegistroPrevio')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-5 shrink-0">
                        <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer text-sm text-[#18201B]">
                          <input
                            type="checkbox"
                            checked={item.presente}
                            onChange={(e) =>
                              togglePresente(item.idSocio, e.target.checked)
                            }
                            disabled={saving}
                            className="w-4 h-4 accent-[#1B5E3F]"
                          />
                          <span>{t('asistencias.modal.presente')}</span>
                        </label>

                        <label
                          className={`inline-flex items-center gap-2 min-h-[36px] text-sm ${
                            item.presente
                              ? 'text-[#9AA69E] cursor-not-allowed'
                              : 'text-[#18201B] cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={item.justificado}
                            disabled={item.presente || saving}
                            onChange={(e) =>
                              toggleJustificado(item.idSocio, e.target.checked)
                            }
                            className="w-4 h-4 accent-[#1B5E3F]"
                          />
                          <span>{t('asistencias.modal.justificado')}</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </form>
      </Modal>

      <HistoricoModal
        open={historicoOpen}
        onClose={() => setHistoricoOpen(false)}
        modulo="asistencias"
        titulo={t('asistencias.titulo')}
        rama={todasRamas ? rama : undefined}
        unidad={canSelectUnidad ? unidad : undefined}
      />

      <AsistenciasSocioModal
        open={Boolean(detailSocio)}
        onClose={() => setDetailSocio(null)}
        idSocio={detailSocio?.idSocio ?? ''}
        socioNombre={detailSocio?.nombres ?? ''}
        rama={rama}
      />
    </div>
  );
};
