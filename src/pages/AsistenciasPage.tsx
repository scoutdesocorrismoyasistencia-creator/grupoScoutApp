import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, History, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { call } from '../services/api';
import {
  ApiError,
  type ActividadDetailResponse,
  type ActividadSummary,
  type AsistenciaResumenItem,
  type ListAsistenciasResponse,
  type PlanillaSocioItem,
} from '../types';
import {
  currentYearRangeISO,
  formatDateDisplay,
  formatPercentage,
  getUnidadTodasId,
  getUnidadesForFilter,
  isUnidadTodas,
  resolveOptionName,
  todayISO,
} from '../utils/format';
import { DataTable, type TableColumn } from '../components/ui/DataTable';
import {
  ErrorBanner,
  FormField,
  SelectInput,
  SwitchToggle,
  TextInput,
} from '../components/ui/FormControls';
import { HistoricoModal } from '../components/ui/HistoricoModal';
import { Modal } from '../components/ui/Modal';
import { StatCards, type StatItem } from '../components/ui/StatCards';

interface AttendanceEditRow {
  idSocio: string;
  nombres: string;
  presente: boolean;
  justificado: boolean;
}

export const AsistenciasPage: React.FC = () => {
  const { session, lists, t } = useAuth();
  const yearRange = useMemo(() => currentYearRangeISO(), []);

  const [rama, setRama] = useState<string>(session?.alcance.rama || lists?.ramas[0] || 'Scout');
  const [unidad, setUnidad] = useState<string>(
    session?.alcance.unidad || getUnidadTodasId(lists)
  );
  const [activos, setActivos] = useState<boolean>(true);
  const [desde, setDesde] = useState<string>(yearRange.desde);
  const [hasta, setHasta] = useState<string>(yearRange.hasta);

  const [data, setData] = useState<ListAsistenciasResponse | null>(null);
  const [loading, setLoading] = useState(true);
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

  const cualquierRama = Boolean(session?.permisos.asistencias.cualquierRama);

  const filterUnidades = useMemo(() => {
    if (!lists) return [];
    return getUnidadesForFilter(lists, rama);
  }, [lists, rama]);

  const formUnidades = useMemo(() => {
    if (!lists) return [];
    return getUnidadesForFilter(lists, formRama);
  }, [lists, formRama]);

  const handleRamaChange = (newRama: string) => {
    setRama(newRama);
    if (lists) {
      const units = getUnidadesForFilter(lists, newRama);
      const nonTodas = units.find((u) => !isUnidadTodas(u.id, lists));
      setUnidad(nonTodas ? nonTodas.id : getUnidadTodasId(lists));
    }
  };

  const fetchAsistencias = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await call<ListAsistenciasResponse>('listAsistencias', {
        rama,
        unidad,
        activo: activos,
        desde,
        hasta,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'No se pudieron cargar las asistencias.'
      );
    } finally {
      setLoading(false);
    }
  }, [rama, unidad, activos, desde, hasta]);

  useEffect(() => {
    void fetchAsistencias();
  }, [fetchAsistencias]);

  const loadPlanilla = useCallback(async (targetRama: string, targetUnidad: string) => {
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
          presente: false,
          justificado: false,
        }))
      );
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'No se pudo cargar la lista de socios.'
      );
    } finally {
      setPlanillaLoading(false);
    }
  }, []);

  const openTomarAsistencia = () => {
    setModo('nuevo');
    setSelectedActividadId('');
    setFormRama(rama);
    setFormUnidad(unidad);
    setFormFecha(todayISO());
    setFormTipo(lists?.tiposActividad[0] ?? 'Reunión de Sábado');
    setFormDetalle('');
    setFormSuspendida(false);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
    void loadPlanilla(rama, unidad);
  };

  const loadActividadesForCorregir = useCallback(
    async (targetRama: string, targetUnidad: string) => {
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
          setPlanillaItems(detail.items);
        } else {
          setSelectedActividadId('');
          setPlanillaItems([]);
        }
      } catch (err) {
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
    setModo('corregir');
    setFormRama(rama);
    setFormUnidad(unidad);
    setFieldErrors({});
    setFormError(null);
    setModalOpen(true);
    void loadActividadesForCorregir(rama, unidad);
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
      setPlanillaItems(detail.items);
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
    let nextUnidad = formUnidad;
    if (lists) {
      const units = getUnidadesForFilter(lists, newRama);
      const nonTodas = units.find((u) => !isUnidadTodas(u.id, lists));
      nextUnidad = nonTodas ? nonTodas.id : getUnidadTodasId(lists);
      setFormUnidad(nextUnidad);
    }
    if (modo === 'nuevo') {
      void loadPlanilla(newRama, nextUnidad);
    } else {
      void loadActividadesForCorregir(newRama, nextUnidad);
    }
  };

  const handleFormUnidadChange = (newUnidad: string) => {
    setFormUnidad(newUnidad);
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

    if (!formFecha) errs.fecha = 'Seleccioná una fecha.';
    else if (formFecha > hoy) errs.fecha = 'No se permiten fechas futuras.';
    if (!formTipo) errs.tipo = 'Seleccioná el tipo de actividad.';
    if (formTipo === 'Campamento' && !formDetalle.trim()) {
      errs.detalle = 'El detalle es obligatorio para campamentos.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSaving(true);
    try {
      await call('saveAsistencia', {
        modo,
        idActividad: modo === 'corregir' ? selectedActividadId : null,
        rama: formRama,
        unidad: formUnidad,
        fecha: formFecha,
        tipo: formTipo,
        detalle: formDetalle.trim(),
        suspendida: formSuspendida,
        items: formSuspendida ? [] : planillaItems,
      });
      setModalOpen(false);
      await fetchAsistencias();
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
      { label: 'Rama', value: data?.carteles.rama ?? rama, emphasis: true },
      {
        label: 'Unidad',
        value: resolveOptionName(lists?.unidades, data?.carteles.unidad ?? unidad),
      },
      { label: 'Socios', value: data?.carteles.socios ?? '—' },
    ],
    [data, rama, unidad, lists]
  );

  const columns: TableColumn<AsistenciaResumenItem>[] = useMemo(
    () => [
      { key: 'nombres', header: 'Nombres y Apellidos', accessor: (r) => r.nombres },
      { key: 'rol', header: 'Rol', accessor: (r) => r.rol },
      {
        key: 'patrulla',
        header: 'Patrulla',
        accessor: (r) => resolveOptionName(lists?.patrullas, r.patrulla),
      },
      {
        key: 'asistencias',
        header: 'Asistencias',
        accessor: (r) => r.asistencias,
        align: 'right',
        tabular: true,
      },
      {
        key: 'sabados',
        header: 'Sábados de Actividad',
        accessor: (r) => r.sabados,
        align: 'right',
        tabular: true,
      },
      {
        key: 'porcentaje',
        header: '% Asistencia',
        accessor: (r) => formatPercentage(r.porcentaje),
        align: 'right',
        tabular: true,
      },
    ],
    [lists]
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
            onClick={() => setHistoricoOpen(true)}
            className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <History className="w-4 h-4 text-[#55635A]" />
            <span>Ver Histórico</span>
          </button>

          {session?.permisos.asistencias.corregir && (
            <button
              type="button"
              onClick={openCorregirFecha}
              className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-[#55635A]" />
              <span>Corregir Fecha</span>
            </button>
          )}

          {session?.permisos.asistencias.tomar && (
            <button
              type="button"
              onClick={openTomarAsistencia}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Tomar Asistencia</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#DCE2DC] rounded-lg p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <FormField label="Rama" htmlFor="asist-rama">
            <SelectInput
              id="asist-rama"
              value={rama}
              disabled={!cualquierRama}
              onChange={(e) => handleRamaChange(e.target.value)}
            >
              {(lists?.ramas ?? [rama]).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField label="Unidad" htmlFor="asist-unidad">
            <SelectInput
              id="asist-unidad"
              value={unidad}
              disabled={!cualquierRama}
              onChange={(e) => setUnidad(e.target.value)}
            >
              {filterUnidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField label="Período desde" htmlFor="asist-desde">
            <TextInput
              id="asist-desde"
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
            />
          </FormField>

          <FormField label="Período hasta" htmlFor="asist-hasta">
            <TextInput
              id="asist-hasta"
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
            />
          </FormField>

          <div className="pb-0.5">
            <SwitchToggle
              id="asist-activos"
              checked={activos}
              onChange={setActivos}
              label="Activos"
            />
          </div>
        </div>
      </div>

      <StatCards items={statItems} columns={3} />

      <DataTable
        data={data?.items ?? []}
        columns={columns}
        getRowKey={(r) => r.idSocio}
        loading={loading}
        error={error}
        onRetry={() => void fetchAsistencias()}
        searchPlaceholder="Buscar por nombre o patrulla..."
        emptyTitle="Sin datos de asistencia"
        emptyDescription="No hay registros para la unidad y período seleccionados."
      />

      {/* Tomar Asistencia / Corregir Fecha Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={modo === 'nuevo' ? 'Tomar Asistencia' : 'Corregir Fecha'}
        subtitle={
          modo === 'nuevo'
            ? 'Registrá el presentismo de la actividad.'
            : 'Seleccioná una actividad tomada para editar su planilla.'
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
              Cancelar
            </button>
            <button
              type="submit"
              form="asistencia-form"
              disabled={
                saving ||
                planillaLoading ||
                actividadesLoading ||
                (modo === 'corregir' && !selectedActividadId)
              }
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar Asistencia'}
            </button>
          </>
        }
      >
        <form id="asistencia-form" onSubmit={handleSaveAsistencia} className="space-y-5">
          {formError && <ErrorBanner message={formError} />}

          {modo === 'corregir' && (
            <FormField label="Actividad registrada" htmlFor="corregir-act">
              {actividadesLoading ? (
                <div className="text-sm text-[#5B6860] py-2">Buscando actividades...</div>
              ) : actividadesList.length === 0 ? (
                <div className="text-sm text-[#5B6860] py-2">
                  No hay actividades registradas para esta rama y unidad.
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
            <FormField label="Rama" htmlFor="form-asist-rama">
              <SelectInput
                id="form-asist-rama"
                value={formRama}
                disabled={!cualquierRama || modo === 'corregir' || saving}
                onChange={(e) => handleFormRamaChange(e.target.value)}
              >
                {(lists?.ramas ?? [formRama]).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField label="Unidad" htmlFor="form-asist-unidad">
              <SelectInput
                id="form-asist-unidad"
                value={formUnidad}
                disabled={!cualquierRama || modo === 'corregir' || saving}
                onChange={(e) => handleFormUnidadChange(e.target.value)}
              >
                {formUnidades.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField
              label="Fecha"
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
                disabled={saving}
              />
            </FormField>

            <FormField
              label="Tipo de Actividad"
              htmlFor="form-asist-tipo"
              required
              error={fieldErrors.tipo}
            >
              <SelectInput
                id="form-asist-tipo"
                value={formTipo}
                onChange={(e) => setFormTipo(e.target.value)}
                hasError={Boolean(fieldErrors.tipo)}
                disabled={saving}
              >
                <option value="">Seleccionar...</option>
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
              label="Detalle Actividad"
              htmlFor="form-asist-detalle"
              required={formTipo === 'Campamento'}
              error={fieldErrors.detalle}
              helpText={
                formTipo === 'Campamento'
                  ? 'Obligatorio cuando el tipo es Campamento.'
                  : 'Opcional.'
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
                  Actividad suspendida
                </span>
              </label>
            </div>
          </div>

          {!formSuspendida && (modo === 'nuevo' || Boolean(selectedActividadId)) && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#E5EAE5] pb-2">
                <h3 className="text-sm font-semibold text-[#18201B]">
                  Listado de socios ({planillaItems.length})
                </h3>
              </div>

              {planillaLoading ? (
                <div className="py-6 text-sm text-[#5B6860] text-center">
                  Cargando planilla...
                </div>
              ) : planillaItems.length === 0 ? (
                <div className="py-6 text-sm text-[#5B6860] text-center">
                  No hay socios activos en esta rama y unidad.
                </div>
              ) : (
                <div className="border border-[#DCE2DC] rounded-lg divide-y divide-[#EEF1EE] max-h-[340px] overflow-y-auto">
                  {planillaItems.map((item) => (
                    <div
                      key={item.idSocio}
                      className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white hover:bg-[#F8FAF8]"
                    >
                      <span className="text-sm font-medium text-[#18201B]">
                        {item.nombres}
                      </span>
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
                          <span>Presente</span>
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
                          <span>Justificado</span>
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
        titulo="Asistencias"
        rama={rama}
        unidad={unidad}
      />
    </div>
  );
};
