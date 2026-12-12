import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Edit3, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { call } from '../services/api';
import {
  ApiError,
  type FondoMovimientoItem,
  type ListFondosResponse,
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
import { StatCards } from '../components/ui/StatCards';

export const FondosPage: React.FC = () => {
  const { session, lists } = useAuth();
  const canEdit = Boolean(session?.permisos?.finanzas?.editar);

  const [ramaFilter, setRamaFilter] = useState('');
  const [incluirAnulados, setIncluirAnulados] = useState(false);

  const [data, setData] = useState<ListFondosResponse | null>(null);
  const [loading, setLoading] = useState(true);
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

  const fetchFondos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await call<ListFondosResponse>('listFondos', {
        rama: ramaFilter,
        incluirAnulados,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cargar el listado de fondos.'
      );
    } finally {
      setLoading(false);
    }
  }, [ramaFilter, incluirAnulados]);

  useEffect(() => {
    void fetchFondos();
  }, [fetchFondos]);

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

  const openEditModal = (mov: FondoMovimientoItem) => {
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
  };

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
      await call('saveMovimientoFondo', {
        id: editingMov?.id ?? null,
        fecha,
        tipo,
        rama,
        categoria,
        descripcion: descripcion.trim(),
        monto: parsedMonto,
      });
      setModalOpen(false);
      setSuccessMessage(
        editingMov
          ? 'Movimiento actualizado correctamente.'
          : 'Movimiento registrado correctamente.'
      );
      await fetchFondos();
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
      await call('anularMovimientoFondo', { id: anularTarget.id });
      setAnularTarget(null);
      setSuccessMessage('Movimiento anulado correctamente.');
      await fetchFondos();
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

  const movimientos = data?.movimientos ?? [];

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

        {canEdit && (
          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo movimiento</span>
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <StatCards
        columns={3}
        items={[
          {
            label: 'Total Ingresos',
            value: data ? formatCurrency(data.totales.ingresos) : '—',
          },
          {
            label: 'Total Egresos',
            value: data ? formatCurrency(data.totales.egresos) : '—',
          },
          {
            label: 'Saldo Neto',
            value: data ? formatCurrency(data.totales.saldo) : '—',
            emphasis: true,
          },
        ]}
      />

      {successMessage && (
        <SuccessBanner
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-[#DCE2DC] rounded-lg p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="w-full sm:w-64">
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
          </div>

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

      {error && <ErrorBanner message={error} onRetry={() => void fetchFondos()} />}

      {loading ? (
        <div className="bg-white border border-[#DCE2DC] rounded-lg overflow-hidden">
          <div className="divide-y divide-[#EEF1EE]">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="px-4 py-3.5 flex items-center gap-4 animate-pulse"
              >
                <div className="h-4 bg-[#E9EDE9] rounded w-1/6" />
                <div className="h-4 bg-[#E9EDE9] rounded w-1/6" />
                <div className="h-4 bg-[#E9EDE9] rounded w-1/3" />
                <div className="h-4 bg-[#E9EDE9] rounded w-1/6 ml-auto" />
              </div>
            ))}
          </div>
        </div>
      ) : movimientos.length === 0 ? (
        <div className="bg-white border border-[#DCE2DC] rounded-lg px-6 py-10 text-center space-y-1.5">
          <p className="text-sm font-semibold text-[#18201B]">
            Sin movimientos registrados
          </p>
          <p className="text-xs text-[#5B6860]">
            No hay movimientos de fondos para el filtro seleccionado.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-[#DCE2DC] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#DCE2DC] bg-[#F8FAF8]">
                    <th className="px-3.5 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                      Fecha
                    </th>
                    <th className="px-3.5 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                      Tipo
                    </th>
                    <th className="px-3.5 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                      Rama
                    </th>
                    <th className="px-3.5 py-2.5 text-xs font-semibold text-[#334038] whitespace-nowrap">
                      Categoría
                    </th>
                    <th className="px-3.5 py-2.5 text-xs font-semibold text-[#334038]">
                      Descripción
                    </th>
                    <th className="px-3.5 py-2.5 text-xs font-semibold text-[#334038] text-right whitespace-nowrap">
                      Monto
                    </th>
                    <th className="px-3.5 py-2.5 text-xs font-semibold text-[#334038] text-right whitespace-nowrap">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1EE]">
                  {movimientos.map((mov) => {
                    const isAnulado = mov.estadoRegistro === 'Anulado';
                    const isIngreso = mov.tipo === 'Ingreso';
                    const strikeClass = isAnulado ? 'line-through text-[#78857C]' : '';

                    return (
                      <tr
                        key={mov.id}
                        className={`text-sm transition-colors ${
                          isAnulado
                            ? 'bg-[#FAFAFA] text-[#78857C]'
                            : 'bg-white text-[#18201B] hover:bg-[#F7F9F7]'
                        }`}
                      >
                        <td
                          className={`px-3.5 py-3 whitespace-nowrap tabular-nums ${strikeClass}`}
                        >
                          {formatDateDisplay(mov.fecha)}
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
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
                        </td>
                        <td
                          className={`px-3.5 py-3 whitespace-nowrap ${strikeClass}`}
                        >
                          {mov.rama}
                        </td>
                        <td
                          className={`px-3.5 py-3 whitespace-nowrap ${strikeClass}`}
                        >
                          {mov.categoria}
                        </td>
                        <td className={`px-3.5 py-3 ${strikeClass}`}>
                          {mov.descripcion}
                        </td>
                        <td
                          className={`px-3.5 py-3 text-right whitespace-nowrap tabular-nums font-medium ${
                            isAnulado
                              ? 'line-through text-[#78857C]'
                              : isIngreso
                                ? 'text-[#1B5E3F]'
                                : 'text-[#991B1B]'
                          }`}
                        >
                          {formatCurrency(mov.monto)}
                        </td>
                        <td className="px-3.5 py-3 text-right whitespace-nowrap">
                          {isAnulado ? (
                            <span className="inline-block px-2 py-0.5 rounded bg-[#F3F4F6] text-[#6B7280] text-xs font-medium">
                              Anulado
                            </span>
                          ) : mov.esCalculado ? (
                            <span className="inline-block px-2 py-0.5 rounded bg-[#EFF3EF] text-[#334038] text-xs font-medium">
                              Automático (Cuotas)
                            </span>
                          ) : mov.editable && canEdit ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(mov)}
                                className="min-h-[32px] px-2.5 py-1 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Editar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAnularError(null);
                                  setAnularTarget(mov);
                                }}
                                className="min-h-[32px] px-2.5 py-1 text-xs font-medium bg-white border border-[#FCA5A5] text-[#B91C1C] hover:bg-[#FEF2F2] rounded inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Anular</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[#8B978F]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {movimientos.map((mov) => {
              const isAnulado = mov.estadoRegistro === 'Anulado';
              const isIngreso = mov.tipo === 'Ingreso';
              const strikeClass = isAnulado ? 'line-through text-[#78857C]' : '';

              return (
                <div
                  key={mov.id}
                  className={`border rounded-lg p-3.5 space-y-2.5 ${
                    isAnulado
                      ? 'bg-[#FAFAFA] border-[#E5E7EB]'
                      : 'bg-white border-[#DCE2DC]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className={`text-sm font-semibold ${strikeClass || 'text-[#18201B]'}`}>
                        {mov.descripcion}
                      </div>
                      <div className={`text-xs ${strikeClass || 'text-[#55635A]'}`}>
                        {formatDateDisplay(mov.fecha)} · {mov.rama} · {mov.categoria}
                      </div>
                    </div>
                    <div
                      className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                        isAnulado
                          ? 'line-through text-[#78857C]'
                          : isIngreso
                            ? 'text-[#1B5E3F]'
                            : 'text-[#991B1B]'
                      }`}
                    >
                      {formatCurrency(mov.monto)}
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
                    ) : mov.editable && canEdit ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(mov)}
                          className="min-h-[34px] px-3 py-1 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAnularError(null);
                            setAnularTarget(mov);
                          }}
                          className="min-h-[34px] px-3 py-1 text-xs font-medium bg-white border border-[#FCA5A5] text-[#B91C1C] rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Anular</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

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
