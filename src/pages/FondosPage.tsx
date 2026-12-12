import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { call, getCached } from '../services/api';
import {
  ApiError,
  type FondoMovimientoItem,
  type ListFondosResponse,
} from '../types';
import { formatCurrency, formatDateDisplay, todayISO } from '../utils/format';
import { DataTable, type RowAction, type TableColumn } from '../components/ui/DataTable';
import {
  ErrorBanner,
  FormField,
  SelectInput,
  SuccessBanner,
  TextInput,
} from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';
import { StatCards } from '../components/ui/StatCards';

const MESES_OPCIONES: readonly { value: string; label: string }[] = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

function recalculateFondosTotales(movimientos: FondoMovimientoItem[]) {
  let ingresos = 0;
  let egresos = 0;
  for (const mov of movimientos) {
    if (mov.estadoRegistro === 'Anulado') continue;
    if (mov.tipo === 'Ingreso') ingresos += mov.monto;
    else if (mov.tipo === 'Egreso') egresos += mov.monto;
  }
  ingresos = Math.round(ingresos * 100) / 100;
  egresos = Math.round(egresos * 100) / 100;
  const saldo = Math.round((ingresos - egresos) * 100) / 100;
  return { ingresos, egresos, saldo };
}

export const FondosPage: React.FC = () => {
  const { session, lists } = useAuth();
  const canEdit = Boolean(session?.permisos?.finanzas?.editar);

  // Backend filters (unchanged)
  const [ramaFilter, setRamaFilter] = useState('');
  const [incluirAnulados, setIncluirAnulados] = useState(false);

  const initialCached = getCached<ListFondosResponse>('listFondos', {
    rama: '',
    incluirAnulados: false,
  });
  const currentYearStr = String(new Date().getFullYear());
  const initialAnio = initialCached
    ? initialCached.movimientos.some(
        (m) => (m.fecha || '').slice(0, 4) === currentYearStr
      )
      ? currentYearStr
      : ''
    : '';

  // Client-side top filters
  const [anioFilter, setAnioFilter] = useState(initialAnio);
  const [mesFilter, setMesFilter] = useState('');
  const [tipoFilter, setTipoFilter] = useState('');
  const [categoriaFilter, setCategoriaFilter] = useState('');
  const yearInitializedRef = useRef(Boolean(initialCached));

  const [data, setData] = useState<ListFondosResponse | null>(
    () => initialCached ?? null
  );
  const [loading, setLoading] = useState<boolean>(
    () => initialCached === undefined
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMov, setEditingMov] = useState<FondoMovimientoItem | null>(
    null
  );
  const [fecha, setFecha] = useState(todayISO());
  const [tipo, setTipo] = useState<'Ingreso' | 'Egreso'>('Ingreso');
  const [rama, setRama] = useState('General');
  const [categoria, setCategoria] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [monto, setMonto] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Anular confirmation modal
  const [anularTarget, setAnularTarget] = useState<FondoMovimientoItem | null>(
    null
  );
  const [anulando, setAnulando] = useState(false);
  const [anularError, setAnularError] = useState<string | null>(null);

  const ramaFormOptions = useMemo(() => {
    const base = ['General', ...(lists?.ramas ?? [])];
    if (rama && !base.includes(rama)) {
      return [...base, rama];
    }
    return base;
  }, [lists?.ramas, rama]);

  const categoriaOptions = useMemo(() => {
    const base = lists?.categoriasFondos ?? [];
    if (categoria && !base.includes(categoria)) {
      return [...base, categoria];
    }
    return base;
  }, [lists?.categoriasFondos, categoria]);

  const fetchFondos = useCallback(async (forceRefresh = false) => {
    const params = {
      rama: ramaFilter,
      incluirAnulados,
    };
    const cached = !forceRefresh
      ? getCached<ListFondosResponse>('listFondos', params)
      : undefined;
    if (cached !== undefined) {
      if (!yearInitializedRef.current) {
        yearInitializedRef.current = true;
        const currentYear = String(new Date().getFullYear());
        const hasCurrentYear = cached.movimientos.some(
          (m) => (m.fecha || '').slice(0, 4) === currentYear
        );
        setAnioFilter(hasCurrentYear ? currentYear : '');
      }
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
      const res = await call<ListFondosResponse>('listFondos', params, {
        forceRefresh,
      });
      if (!yearInitializedRef.current) {
        yearInitializedRef.current = true;
        const currentYear = String(new Date().getFullYear());
        const hasCurrentYear = res.movimientos.some(
          (m) => (m.fecha || '').slice(0, 4) === currentYear
        );
        setAnioFilter(hasCurrentYear ? currentYear : '');
      }
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cargar el listado de fondos.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [ramaFilter, incluirAnulados]);

  useEffect(() => {
    void fetchFondos();
  }, [fetchFondos]);

  const yearFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const mov of data?.movimientos ?? []) {
      const y = (mov.fecha || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    }
    if (anioFilter && /^\d{4}$/.test(anioFilter)) {
      set.add(anioFilter);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data?.movimientos, anioFilter]);

  const categoriaFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const mov of data?.movimientos ?? []) {
      if (mov.categoria) set.add(mov.categoria);
    }
    if (categoriaFilter) set.add(categoriaFilter);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [data?.movimientos, categoriaFilter]);

  const hasActiveTopFilters = Boolean(
    ramaFilter || anioFilter || mesFilter || tipoFilter || categoriaFilter
  );

  const handleClearTopFilters = useCallback(() => {
    setRamaFilter('');
    setAnioFilter('');
    setMesFilter('');
    setTipoFilter('');
    setCategoriaFilter('');
  }, []);

  const topFilteredMovimientos = useMemo(() => {
    const items = data?.movimientos ?? [];
    return items.filter((mov) => {
      if (anioFilter && (mov.fecha || '').slice(0, 4) !== anioFilter) return false;
      if (mesFilter && (mov.fecha || '').slice(5, 7) !== mesFilter) return false;
      if (tipoFilter && mov.tipo !== tipoFilter) return false;
      if (categoriaFilter && mov.categoria !== categoriaFilter) return false;
      return true;
    });
  }, [data?.movimientos, anioFilter, mesFilter, tipoFilter, categoriaFilter]);

  const openNewModal = () => {
    if (!canEdit) return;
    setEditingMov(null);
    setFecha(todayISO());
    setTipo('Ingreso');
    setRama(ramaFilter || 'General');
    setCategoria(lists?.categoriasFondos?.[0] ?? '');
    setDescripcion('');
    setMonto('');
    setFieldErrors({});
    setSaveError(null);
    setModalOpen(true);
  };

  const openEditModal = useCallback(
    (mov: FondoMovimientoItem) => {
      if (!canEdit || !mov.editable || mov.esCalculado) return;
      setEditingMov(mov);
      setFecha(mov.fecha || todayISO());
      setTipo(mov.tipo === 'Egreso' ? 'Egreso' : 'Ingreso');
      setRama(mov.rama || 'General');
      setCategoria(mov.categoria || '');
      setDescripcion(mov.descripcion || '');
      setMonto(String(mov.monto ?? ''));
      setFieldErrors({});
      setSaveError(null);
      setModalOpen(true);
    },
    [canEdit]
  );

  const handleSaveMovimiento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaveError(null);

    const errs: Record<string, string> = {};
    const parsedMonto = Number(monto.replace(',', '.'));

    if (!fecha) errs.fecha = 'Seleccioná la fecha.';
    if (!tipo) errs.tipo = 'Seleccioná el tipo de movimiento.';
    if (!rama) errs.rama = 'Seleccioná una rama o General.';
    if (!categoria) errs.categoria = 'Seleccioná una categoría.';
    if (!descripcion.trim()) errs.descripcion = 'Ingresá una descripción.';
    if (monto.trim() === '' || Number.isNaN(parsedMonto) || parsedMonto <= 0) {
      errs.monto = 'Ingresá un monto mayor a 0.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSaving(true);
    setFieldErrors({});
    try {
      const trimmedDesc = descripcion.trim();
      const res = await call<{ id?: string }>('saveMovimientoFondo', {
        id: editingMov?.id ?? null,
        fecha,
        tipo,
        rama,
        categoria,
        descripcion: trimmedDesc,
        monto: parsedMonto,
      });
      const actor =
        session?.nickname || session?.nombres || session?.mail || '';
      setData((prev) => {
        if (!prev) return prev;
        let nextMovimientos: FondoMovimientoItem[];
        if (editingMov) {
          nextMovimientos = prev.movimientos
            .map((m) =>
              m.id === editingMov.id
                ? {
                    ...m,
                    fecha,
                    tipo,
                    rama,
                    categoria,
                    descripcion: trimmedDesc,
                    monto: parsedMonto,
                    modificadoPor: actor || m.modificadoPor,
                  }
                : m
            )
            .filter((m) => !ramaFilter || m.rama === ramaFilter);
        } else {
          const newMov: FondoMovimientoItem = {
            id: res?.id || `mov-${Date.now()}`,
            fecha,
            tipo,
            rama,
            categoria,
            descripcion: trimmedDesc,
            monto: parsedMonto,
            estadoRegistro: 'Válido',
            esCalculado: false,
            editable: true,
            modificadoPor: actor,
          };
          nextMovimientos =
            !ramaFilter || newMov.rama === ramaFilter
              ? [newMov, ...prev.movimientos]
              : prev.movimientos;
        }
        return {
          totales: recalculateFondosTotales(nextMovimientos),
          movimientos: nextMovimientos,
        };
      });
      setModalOpen(false);
      setSuccessMessage(
        editingMov
          ? 'Movimiento actualizado correctamente.'
          : 'Movimiento registrado correctamente.'
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setFieldErrors(err.fields);
        setSaveError(err.message);
      } else {
        setSaveError('No se pudo guardar el movimiento.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAnular = async () => {
    if (!anularTarget || !canEdit) return;
    setAnularError(null);
    setAnulando(true);
    try {
      const targetId = anularTarget.id;
      await call('anularMovimientoFondo', { id: targetId });
      setData((prev) => {
        if (!prev) return prev;
        const nextMovimientos = incluirAnulados
          ? prev.movimientos.map((m) =>
              m.id === targetId ? { ...m, estadoRegistro: 'Anulado' } : m
            )
          : prev.movimientos.filter((m) => m.id !== targetId);
        return {
          totales: recalculateFondosTotales(nextMovimientos),
          movimientos: nextMovimientos,
        };
      });
      setAnularTarget(null);
      setSuccessMessage('Movimiento anulado correctamente.');
    } catch (err) {
      setAnularError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo anular el movimiento.'
      );
    } finally {
      setAnulando(false);
    }
  };

  const columns: TableColumn<FondoMovimientoItem>[] = useMemo(
    () => [
      {
        key: 'fecha',
        header: 'Fecha',
        accessor: (r) => formatDateDisplay(r.fecha),
        sortAccessor: (r) => r.fecha,
        filterable: false,
        tabular: true,
        render: (r) => (
          <span
            className={
              r.estadoRegistro === 'Anulado' ? 'line-through text-[#78857C]' : ''
            }
          >
            {formatDateDisplay(r.fecha)}
          </span>
        ),
      },
      {
        key: 'tipo',
        header: 'Tipo',
        accessor: (r) => r.tipo,
        filterable: false,
        render: (r) => {
          const isAnulado = r.estadoRegistro === 'Anulado';
          const isIngreso = r.tipo === 'Ingreso';
          return (
            <span
              className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                isAnulado
                  ? 'bg-[#F3F4F6] text-[#6B7280] line-through'
                  : isIngreso
                    ? 'bg-[#ECFDF5] text-[#065F46]'
                    : 'bg-[#FEF2F2] text-[#991B1B]'
              }`}
            >
              {r.tipo}
            </span>
          );
        },
      },
      {
        key: 'rama',
        header: 'Rama',
        accessor: (r) => r.rama,
        filterable: false,
        render: (r) => (
          <span
            className={
              r.estadoRegistro === 'Anulado' ? 'line-through text-[#78857C]' : ''
            }
          >
            {r.rama}
          </span>
        ),
      },
      {
        key: 'categoria',
        header: 'Categoría',
        accessor: (r) => r.categoria,
        filterable: false,
        render: (r) => (
          <span
            className={
              r.estadoRegistro === 'Anulado' ? 'line-through text-[#78857C]' : ''
            }
          >
            {r.categoria}
          </span>
        ),
      },
      {
        key: 'descripcion',
        header: 'Descripción',
        accessor: (r) => r.descripcion,
        filterable: false,
        render: (r) => (
          <span
            className={
              r.estadoRegistro === 'Anulado' ? 'line-through text-[#78857C]' : ''
            }
          >
            {r.descripcion}
          </span>
        ),
      },
      {
        key: 'monto',
        header: 'Monto',
        accessor: (r) => formatCurrency(r.monto),
        sortAccessor: (r) => r.monto,
        filterable: false,
        align: 'right',
        tabular: true,
        render: (r) => {
          const isAnulado = r.estadoRegistro === 'Anulado';
          const isIngreso = r.tipo === 'Ingreso';
          return (
            <span
              className={`font-medium ${
                isAnulado
                  ? 'line-through text-[#78857C]'
                  : isIngreso
                    ? 'text-[#1B5E3F]'
                    : 'text-[#991B1B]'
              }`}
            >
              {formatCurrency(r.monto)}
            </span>
          );
        },
      },
    ],
    []
  );

  const rowActions: RowAction<FondoMovimientoItem>[] = useMemo(
    () => [
      {
        label: 'Editar',
        visible: (r) =>
          canEdit &&
          r.editable &&
          !r.esCalculado &&
          r.estadoRegistro !== 'Anulado',
        onClick: (r) => openEditModal(r),
      },
      {
        label: 'Anular',
        danger: true,
        visible: (r) =>
          canEdit &&
          r.editable &&
          !r.esCalculado &&
          r.estadoRegistro !== 'Anulado',
        onClick: (r) => {
          setAnularError(null);
          setAnularTarget(r);
        },
      },
    ],
    [canEdit, openEditModal]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            Fondos
          </h1>
          <p className="text-sm text-[#55635A]">
            Movimientos manuales e ingresos calculados por cuotas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => void fetchFondos(true)}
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
              onClick={openNewModal}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo movimiento</span>
            </button>
          )}
        </div>
      </div>

      {successMessage && (
        <SuccessBanner
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      <DataTable
        data={topFilteredMovimientos}
        columns={columns}
        getRowKey={(r) => r.id}
        actions={rowActions}
        loading={loading}
        error={error}
        onRetry={() => void fetchFondos(true)}
        searchPlaceholder="Buscar por descripción, categoría, fecha o monto..."
        emptyTitle="Sin movimientos registrados"
        emptyDescription="No hay movimientos de fondos para los filtros seleccionados."
        getRowClassName={(r) =>
          r.estadoRegistro === 'Anulado' ? 'bg-[#FAFAFA] text-[#78857C]' : ''
        }
        renderRowActionsFallback={(r) =>
          r.estadoRegistro === 'Anulado' ? (
            <span className="inline-block px-2 py-0.5 rounded bg-[#F3F4F6] text-[#6B7280] text-xs font-medium whitespace-nowrap">
              Anulado
            </span>
          ) : r.esCalculado ? (
            <span className="inline-block px-2 py-0.5 rounded bg-[#EFF3EF] text-[#334038] text-xs font-medium whitespace-nowrap">
              Automático (Cuotas)
            </span>
          ) : (
            <span className="text-xs text-[#8B978F]">—</span>
          )
        }
        renderBeforeControls={(visibleRows) => {
          let ingresos = 0;
          let egresos = 0;
          for (const mov of visibleRows) {
            if (mov.estadoRegistro === 'Anulado') continue;
            if (mov.tipo === 'Ingreso') ingresos += mov.monto;
            else if (mov.tipo === 'Egreso') egresos += mov.monto;
          }
          ingresos = Math.round(ingresos * 100) / 100;
          egresos = Math.round(egresos * 100) / 100;
          const saldo = Math.round((ingresos - egresos) * 100) / 100;

          const showDash = loading && !data;

          return (
            <div className="space-y-4">
              {/* Dynamic KPI Cards */}
              <StatCards
                columns={3}
                items={[
                  {
                    label: 'Total Ingresos',
                    value: showDash ? '—' : formatCurrency(ingresos),
                  },
                  {
                    label: 'Total Egresos',
                    value: showDash ? '—' : formatCurrency(egresos),
                  },
                  {
                    label: 'Saldo Neto',
                    value: showDash ? '—' : formatCurrency(saldo),
                    emphasis: true,
                  },
                ]}
              />

              {/* Top Filter Bar */}
              <div className="bg-white border border-[#DCE2DC] rounded-lg p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                  <FormField label="Rama" htmlFor="fondos-rama">
                    <SelectInput
                      id="fondos-rama"
                      value={ramaFilter}
                      onChange={(e) => setRamaFilter(e.target.value)}
                    >
                      <option value="">Todas</option>
                      <option value="General">General</option>
                      {(lists?.ramas ?? []).map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  <FormField label="Año" htmlFor="fondos-anio">
                    <SelectInput
                      id="fondos-anio"
                      value={anioFilter}
                      onChange={(e) => setAnioFilter(e.target.value)}
                    >
                      <option value="">Todos</option>
                      {yearFilterOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  <FormField label="Mes" htmlFor="fondos-mes">
                    <SelectInput
                      id="fondos-mes"
                      value={mesFilter}
                      onChange={(e) => setMesFilter(e.target.value)}
                    >
                      <option value="">Todos</option>
                      {MESES_OPCIONES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  <FormField label="Tipo" htmlFor="fondos-tipo">
                    <SelectInput
                      id="fondos-tipo"
                      value={tipoFilter}
                      onChange={(e) => setTipoFilter(e.target.value)}
                    >
                      <option value="">Todos</option>
                      <option value="Ingreso">Ingreso</option>
                      <option value="Egreso">Egreso</option>
                    </SelectInput>
                  </FormField>

                  <FormField label="Categoría" htmlFor="fondos-categoria">
                    <SelectInput
                      id="fondos-categoria"
                      value={categoriaFilter}
                      onChange={(e) => setCategoriaFilter(e.target.value)}
                    >
                      <option value="">Todas</option>
                      {categoriaFilterOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-[#2A352E] cursor-pointer select-none min-h-[36px]">
                    <input
                      type="checkbox"
                      checked={incluirAnulados}
                      onChange={(e) => setIncluirAnulados(e.target.checked)}
                      className="w-4 h-4 rounded border-[#CBD3CC] text-[#1B5E3F] focus:ring-[#1B5E3F]"
                    />
                    <span>Ver anulados</span>
                  </label>

                  {hasActiveTopFilters && (
                    <button
                      type="button"
                      onClick={handleClearTopFilters}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium bg-white border border-[#CBD3CC] text-[#55635A] rounded-md hover:text-[#18201B] hover:bg-[#F3F5F3] cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Limpiar filtros</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        }}
        renderMobileCard={(mov, actionMenuNode) => {
          const isAnulado = mov.estadoRegistro === 'Anulado';
          const isIngreso = mov.tipo === 'Ingreso';
          const strikeClass = isAnulado ? 'line-through text-[#78857C]' : '';

          return (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div
                    className={`text-sm font-semibold ${strikeClass || 'text-[#18201B]'}`}
                  >
                    {mov.descripcion}
                  </div>
                  <div className={`text-xs ${strikeClass || 'text-[#55635A]'}`}>
                    {formatDateDisplay(mov.fecha)} · {mov.rama} · {mov.categoria}
                  </div>
                </div>

                <div className="flex items-start gap-1 shrink-0">
                  <div
                    className={`text-sm font-bold tabular-nums whitespace-nowrap pt-0.5 ${
                      isAnulado
                        ? 'line-through text-[#78857C]'
                        : isIngreso
                          ? 'text-[#1B5E3F]'
                          : 'text-[#991B1B]'
                    }`}
                  >
                    {formatCurrency(mov.monto)}
                  </div>
                  {actionMenuNode}
                </div>
              </div>

              <div className="pt-2 border-t border-[#EEF1EE] flex items-center justify-between gap-2">
                <span
                  className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                    isAnulado
                      ? 'bg-[#F3F4F6] text-[#6B7280] line-through'
                      : isIngreso
                        ? 'bg-[#ECFDF5] text-[#065F46]'
                        : 'bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                >
                  {mov.tipo}
                </span>

                {isAnulado ? (
                  <span className="inline-block px-2 py-0.5 rounded bg-[#F3F4F6] text-[#6B7280] text-xs font-medium">
                    Anulado
                  </span>
                ) : mov.esCalculado ? (
                  <span className="inline-block px-2 py-0.5 rounded bg-[#EFF3EF] text-[#334038] text-xs font-medium">
                    Automático (Cuotas)
                  </span>
                ) : null}
              </div>
            </div>
          );
        }}
      />

      {/* Modal: Nuevo / Editar movimiento */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingMov ? 'Editar movimiento' : 'Nuevo movimiento'}
        size="md"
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
              form="movimiento-fondo-form"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {saving
                ? 'Guardando...'
                : editingMov
                  ? 'Guardar cambios'
                  : 'Registrar movimiento'}
            </button>
          </>
        }
      >
        <form
          id="movimiento-fondo-form"
          onSubmit={handleSaveMovimiento}
          className="space-y-4"
        >
          {saveError && <ErrorBanner message={saveError} />}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              label="Fecha"
              htmlFor="mov-fecha"
              required
              error={fieldErrors.fecha}
            >
              <TextInput
                id="mov-fecha"
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                hasError={Boolean(fieldErrors.fecha)}
                disabled={saving}
              />
            </FormField>

            <FormField
              label="Tipo"
              htmlFor="mov-tipo"
              required
              error={fieldErrors.tipo}
            >
              <SelectInput
                id="mov-tipo"
                value={tipo}
                onChange={(e) =>
                  setTipo(e.target.value === 'Egreso' ? 'Egreso' : 'Ingreso')
                }
                hasError={Boolean(fieldErrors.tipo)}
                disabled={saving}
              >
                <option value="Ingreso">Ingreso</option>
                <option value="Egreso">Egreso</option>
              </SelectInput>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              label="Rama"
              htmlFor="mov-rama"
              required
              error={fieldErrors.rama}
            >
              <SelectInput
                id="mov-rama"
                value={rama}
                onChange={(e) => setRama(e.target.value)}
                hasError={Boolean(fieldErrors.rama)}
                disabled={saving}
              >
                {ramaFormOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField
              label="Categoría"
              htmlFor="mov-categoria"
              required
              error={fieldErrors.categoria}
            >
              <SelectInput
                id="mov-categoria"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                hasError={Boolean(fieldErrors.categoria)}
                disabled={saving}
              >
                <option value="">Seleccioná una categoría</option>
                {categoriaOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectInput>
            </FormField>
          </div>

          <FormField
            label="Descripción"
            htmlFor="mov-descripcion"
            required
            error={fieldErrors.descripcion}
          >
            <TextInput
              id="mov-descripcion"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Ej. Compra de materiales para campamento"
              hasError={Boolean(fieldErrors.descripcion)}
              disabled={saving}
            />
          </FormField>

          <FormField
            label="Monto ($)"
            htmlFor="mov-monto"
            required
            error={fieldErrors.monto}
          >
            <TextInput
              id="mov-monto"
              type="number"
              min="0.01"
              step="any"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="0"
              hasError={Boolean(fieldErrors.monto)}
              disabled={saving}
            />
          </FormField>
        </form>
      </Modal>

      {/* Modal: Confirmar anular movimiento */}
      <Modal
        open={Boolean(anularTarget)}
        onClose={() => !anulando && setAnularTarget(null)}
        title="Anular movimiento"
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
              onClick={() => void handleConfirmAnular()}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {anulando ? 'Anulando...' : 'Anular movimiento'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {anularError && <ErrorBanner message={anularError} />}
          <p className="text-sm text-[#2A352E] leading-relaxed">
            ¿Confirmás la anulación del movimiento{' '}
            <strong className="font-semibold">
              {anularTarget?.descripcion}
            </strong>{' '}
            ({anularTarget?.tipo}) por{' '}
            <strong className="font-semibold">
              {formatCurrency(anularTarget?.monto)}
            </strong>
            ?
          </p>
        </div>
      </Modal>
    </div>
  );
};
