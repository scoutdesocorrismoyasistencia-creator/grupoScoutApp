import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { call } from '../services/api';
import {
  OFFLINE_DISABLED_TOOLTIP,
  REAUTH_DISABLED_TOOLTIP,
} from '../services/networkStatus';
import {
  ApiError,
  type ConfigCampo,
  type ConfigCampoTabla,
  type ConfigCampoTablaMeta,
  type ConfigCampoTipo,
  type ConfigCampoTipoMeta,
  type GetConfigCamposResponse,
  type RolOption,
  type SaveConfigCampoResponse,
} from '../types';
import {
  ErrorBanner,
  FormField,
  SelectInput,
  SuccessBanner,
  SwitchToggle,
  TextAreaInput,
  TextInput,
} from './ui/FormControls';
import { Modal } from './ui/Modal';

const TIPO_LABELS: Record<ConfigCampoTipo, string> = {
  texto: 'Texto corto',
  textoLargo: 'Texto largo',
  numero: 'Número',
  fecha: 'Fecha',
  siNo: 'Sí / No',
  lista: 'Lista de opciones',
};

const DEFAULT_TABLAS: ConfigCampoTablaMeta[] = [
  { clave: 'socios', nombre: 'Socios', hoja: 'Base de Socios', columnasLibres: [] },
  { clave: 'datosUnidad', nombre: 'Datos Unidad', hoja: 'Datos Unidad', columnasLibres: [] },
  {
    clave: 'especialidades',
    nombre: 'Especialidades',
    hoja: 'Especialidades',
    columnasLibres: [],
  },
];

const DEFAULT_TIPOS: ConfigCampoTipo[] = [
  'texto',
  'textoLargo',
  'numero',
  'fecha',
  'siNo',
  'lista',
];

const COLUMNA_REGEX = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 ._\/()-]+$/;

function normalizeTipos(
  rawTipos?: ConfigCampoTipoMeta[]
): { clave: ConfigCampoTipo; nombre: string }[] {
  if (!Array.isArray(rawTipos) || rawTipos.length === 0) {
    return DEFAULT_TIPOS.map((clave) => ({ clave, nombre: TIPO_LABELS[clave] }));
  }

  const out: { clave: ConfigCampoTipo; nombre: string }[] = [];
  const seen = new Set<string>();

  for (const item of rawTipos) {
    const claveRaw =
      typeof item === 'string'
        ? item
        : item.clave ?? item.id ?? item.valor ?? '';
    if (!claveRaw || seen.has(claveRaw)) continue;
    const clave = claveRaw as ConfigCampoTipo;
    const nombre =
      typeof item === 'string'
        ? TIPO_LABELS[clave] ?? item
        : item.nombre ?? item.etiqueta ?? item.label ?? TIPO_LABELS[clave] ?? claveRaw;
    seen.add(clave);
    out.push({ clave, nombre });
  }

  return out.length > 0
    ? out
    : DEFAULT_TIPOS.map((clave) => ({ clave, nombre: TIPO_LABELS[clave] }));
}

interface CampoFormState {
  tabla: ConfigCampoTabla;
  etiqueta: string;
  tipo: ConfigCampoTipo;
  opciones: string[];
  longitudMax: string;
  ayuda: string;
  obligatorio: boolean;
  visibleTabla: boolean;
  visibleForm: boolean;
  orden: string;
  visibilidadModo: 'todos' | 'roles';
  roles: string[];
  columnaModo: 'nueva' | 'existente';
  columnaNombreNueva: string;
  columnaNombreExistente: string;
  activo: boolean;
}

interface ConfigCamposTabProps {
  canEdit: boolean;
  refreshTrigger?: number;
  onRefreshingChange?: (refreshing: boolean) => void;
  onConfigMutated?: () => void;
}

export const ConfigCamposTab: React.FC<ConfigCamposTabProps> = ({
  canEdit,
  refreshTrigger = 0,
  onRefreshingChange,
  onConfigMutated,
}) => {
  const { refreshConfig } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const disabledTooltip = isOffline
    ? OFFLINE_DISABLED_TOOLTIP
    : isReadOnly
      ? REAUTH_DISABLED_TOOLTIP
      : undefined;

  const [data, setData] = useState<GetConfigCamposResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCampo, setEditingCampo] = useState<ConfigCampo | null>(null);
  const [originalOpciones, setOriginalOpciones] = useState<string[]>([]);
  const [removedSavedOptionWarning, setRemovedSavedOptionWarning] = useState(false);
  const [form, setForm] = useState<CampoFormState>({
    tabla: 'socios',
    etiqueta: '',
    tipo: 'texto',
    opciones: ['', ''],
    longitudMax: '',
    ayuda: '',
    obligatorio: false,
    visibleTabla: false,
    visibleForm: true,
    orden: '1',
    visibilidadModo: 'todos',
    roles: [],
    columnaModo: 'nueva',
    columnaNombreNueva: '',
    columnaNombreExistente: '',
    activo: true,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Deactivate confirmation modal
  const [deactivateConfirmOpen, setDeactivateConfirmOpen] = useState(false);

  const fetchConfigCampos = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        onRefreshingChange?.(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await call<GetConfigCamposResponse>('getConfigCampos', {});
        setData({
          campos: Array.isArray(res?.campos) ? res.campos : [],
          tablas:
            Array.isArray(res?.tablas) && res.tablas.length > 0
              ? res.tablas
              : DEFAULT_TABLAS,
          roles: Array.isArray(res?.roles) ? res.roles : [],
          tipos: Array.isArray(res?.tipos) ? res.tipos : DEFAULT_TIPOS,
          maximoPorTabla: res?.maximoPorTabla,
        });
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'No se pudieron cargar los campos adicionales.'
        );
      } finally {
        setLoading(false);
        onRefreshingChange?.(false);
      }
    },
    [onRefreshingChange]
  );

  useEffect(() => {
    void fetchConfigCampos(refreshTrigger > 0);
  }, [fetchConfigCampos, refreshTrigger]);

  const tablas = useMemo(
    () => (data?.tablas && data.tablas.length > 0 ? data.tablas : DEFAULT_TABLAS),
    [data?.tablas]
  );

  const tipos = useMemo(() => normalizeTipos(data?.tipos), [data?.tipos]);

  const rolesList = useMemo<RolOption[]>(() => data?.roles ?? [], [data?.roles]);

  const roleNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of rolesList) {
      map[r.id] = r.nombre;
    }
    return map;
  }, [rolesList]);

  const camposByTabla = useMemo(() => {
    const grouped: Record<string, ConfigCampo[]> = {};
    for (const tb of tablas) {
      grouped[tb.clave] = [];
    }
    for (const campo of data?.campos ?? []) {
      if (!grouped[campo.tabla]) grouped[campo.tabla] = [];
      grouped[campo.tabla].push(campo);
    }
    for (const key of Object.keys(grouped)) {
      grouped[key].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
    }
    return grouped;
  }, [data?.campos, tablas]);

  const getSuggestedOrden = useCallback(
    (tablaKey: ConfigCampoTabla): string => {
      const list = camposByTabla[tablaKey] ?? [];
      if (list.length === 0) return '1';
      const maxOrden = list.reduce(
        (max, c) => (typeof c.orden === 'number' && c.orden > max ? c.orden : max),
        0
      );
      return String(maxOrden + 1);
    },
    [camposByTabla]
  );

  const openCreateModal = (initialTabla: ConfigCampoTabla) => {
    if (isReadOnly) return;
    const tablaMeta = tablas.find((t) => t.clave === initialTabla) ?? tablas[0];
    const freeCols = tablaMeta?.columnasLibres ?? [];
    setEditingCampo(null);
    setOriginalOpciones([]);
    setRemovedSavedOptionWarning(false);
    setFieldErrors({});
    setSaveError(null);
    setDeactivateConfirmOpen(false);
    setForm({
      tabla: tablaMeta?.clave ?? initialTabla,
      etiqueta: '',
      tipo: tipos[0]?.clave ?? 'texto',
      opciones: ['', ''],
      longitudMax: '',
      ayuda: '',
      obligatorio: false,
      visibleTabla: false,
      visibleForm: true,
      orden: getSuggestedOrden(tablaMeta?.clave ?? initialTabla),
      visibilidadModo: 'todos',
      roles: [],
      columnaModo: 'nueva',
      columnaNombreNueva: '',
      columnaNombreExistente: freeCols[0] ?? '',
      activo: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (campo: ConfigCampo) => {
    if (isReadOnly) return;
    const existingRoles = Array.isArray(campo.roles) ? campo.roles.filter(Boolean) : [];
    const existingOpciones = Array.isArray(campo.opciones) ? [...campo.opciones] : [];

    setEditingCampo(campo);
    setOriginalOpciones(existingOpciones);
    setRemovedSavedOptionWarning(false);
    setFieldErrors({});
    setSaveError(null);
    setDeactivateConfirmOpen(false);
    setForm({
      tabla: campo.tabla,
      etiqueta: campo.etiqueta,
      tipo: campo.tipo,
      opciones:
        campo.tipo === 'lista'
          ? existingOpciones.length > 0
            ? existingOpciones
            : ['', '']
          : ['', ''],
      longitudMax:
        campo.longitudMax && campo.longitudMax > 0 ? String(campo.longitudMax) : '',
      ayuda: campo.ayuda ?? '',
      obligatorio: Boolean(campo.obligatorio),
      visibleTabla: Boolean(campo.visibleTabla),
      visibleForm: campo.visibleForm !== false,
      orden: String(campo.orden ?? 1),
      visibilidadModo: existingRoles.length > 0 ? 'roles' : 'todos',
      roles: existingRoles,
      columnaModo: 'existente',
      columnaNombreNueva: '',
      columnaNombreExistente: campo.columna ?? '',
      activo: campo.activo !== false,
    });
    setModalOpen(true);
  };

  const handleTablaChangeInCreate = (nextTabla: ConfigCampoTabla) => {
    const tablaMeta = tablas.find((t) => t.clave === nextTabla);
    const freeCols = tablaMeta?.columnasLibres ?? [];
    setForm((prev) => ({
      ...prev,
      tabla: nextTabla,
      orden: getSuggestedOrden(nextTabla),
      columnaModo: freeCols.length === 0 ? 'nueva' : prev.columnaModo,
      columnaNombreExistente: freeCols[0] ?? '',
    }));
  };

  const handleOptionChange = (index: number, value: string) => {
    setForm((prev) => ({
      ...prev,
      opciones: prev.opciones.map((opt, idx) => (idx === index ? value : opt)),
    }));
  };

  const handleAddOption = () => {
    if (form.opciones.length >= 30) return;
    setForm((prev) => ({
      ...prev,
      opciones: [...prev.opciones, ''],
    }));
  };

  const handleMoveOption = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= form.opciones.length) return;
    setForm((prev) => {
      const copy = [...prev.opciones];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return { ...prev, opciones: copy };
    });
  };

  const handleRemoveOption = (index: number) => {
    const removedValue = form.opciones[index]?.trim();
    if (
      editingCampo &&
      removedValue &&
      originalOpciones.some((orig) => orig.trim() === removedValue)
    ) {
      setRemovedSavedOptionWarning(true);
    }
    setForm((prev) => ({
      ...prev,
      opciones: prev.opciones.filter((_, idx) => idx !== index),
    }));
  };

  const handleToggleRole = (roleId: string) => {
    setForm((prev) => {
      const exists = prev.roles.includes(roleId);
      return {
        ...prev,
        roles: exists
          ? prev.roles.filter((r) => r !== roleId)
          : [...prev.roles, roleId],
      };
    });
  };

  const currentTablaMeta = useMemo(
    () => tablas.find((t) => t.clave === form.tabla) ?? tablas[0],
    [tablas, form.tabla]
  );

  const currentFreeCols = currentTablaMeta?.columnasLibres ?? [];

  const validateForm = (): boolean => {
    const errs: Record<string, string> = {};
    const trimmedLabel = form.etiqueta.trim();
    const trimmedAyuda = form.ayuda.trim();

    if (!editingCampo && !form.tabla) {
      errs.tabla = 'Seleccioná una página.';
    }
    if (!trimmedLabel) {
      errs.etiqueta = 'Ingresá el nombre del campo.';
    } else if (trimmedLabel.length > 60) {
      errs.etiqueta = 'Máximo 60 caracteres.';
    }

    if (!editingCampo && !form.tipo) {
      errs.tipo = 'Seleccioná un tipo de campo.';
    }

    if (form.tipo === 'lista') {
      const cleaned = form.opciones.map((o) => o.trim());
      if (cleaned.some((o) => !o)) {
        errs.opciones = 'Completá o quitá las opciones vacías.';
      } else if (cleaned.length < 2 || cleaned.length > 30) {
        errs.opciones = 'Debe haber entre 2 y 30 opciones.';
      } else if (cleaned.some((o) => o.length > 60)) {
        errs.opciones = 'Cada opción admite hasta 60 caracteres.';
      } else if (cleaned.some((o) => o.includes(';'))) {
        errs.opciones = 'Las opciones no pueden contener punto y coma (;).';
      }
    }

    if (
      (form.tipo === 'texto' || form.tipo === 'textoLargo') &&
      form.longitudMax.trim() !== ''
    ) {
      const n = Number(form.longitudMax.trim());
      if (!Number.isInteger(n) || n <= 0) {
        errs.longitudMax = 'Ingresá un número entero mayor a 0.';
      }
    }

    if (trimmedAyuda.length > 200) {
      errs.ayuda = 'Máximo 200 caracteres.';
    }

    const ordenNum = Number(form.orden.trim());
    if (!form.orden.trim() || !Number.isInteger(ordenNum) || ordenNum < 1) {
      errs.orden = 'Ingresá un número entero mayor o igual a 1.';
    }

    if (form.visibilidadModo === 'roles' && form.roles.length === 0) {
      errs.roles = 'Seleccioná al menos un rol o elegí "Todos los que ven esta página".';
    }

    if (!editingCampo) {
      if (form.columnaModo === 'nueva') {
        const colName = form.columnaNombreNueva.trim();
        if (!colName) {
          errs.columna = 'Ingresá el nombre de la nueva columna.';
        } else if (colName.length > 40) {
          errs.columna = 'Máximo 40 caracteres.';
        } else if (!COLUMNA_REGEX.test(colName)) {
          errs.columna =
            'Solo se permiten letras, números, espacios y los símbolos . _ / ( ) -';
        }
      } else {
        if (currentFreeCols.length === 0) {
          errs.columna = 'No hay columnas libres en esa hoja.';
        } else if (!form.columnaNombreExistente) {
          errs.columna = 'Seleccioná una columna existente.';
        }
      }
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const executeSave = async () => {
    if (isReadOnly) return;
    setSaving(true);
    setSaveError(null);
    setDeactivateConfirmOpen(false);

    try {
      const isTextTipo = form.tipo === 'texto' || form.tipo === 'textoLargo';
      const parsedLongitud =
        isTextTipo && form.longitudMax.trim() !== ''
          ? Number(form.longitudMax.trim())
          : null;
      const rolesPayload = form.visibilidadModo === 'todos' ? [] : form.roles;
      const opcionesPayload =
        form.tipo === 'lista' ? form.opciones.map((o) => o.trim()) : [];

      if (editingCampo) {
        await call<SaveConfigCampoResponse>('saveConfigCampo', {
          id: editingCampo.id,
          etiqueta: form.etiqueta.trim(),
          ayuda: form.ayuda.trim(),
          obligatorio: form.obligatorio,
          visibleTabla: form.visibleTabla,
          visibleForm: form.visibleForm,
          orden: Number(form.orden.trim()),
          longitudMax: parsedLongitud,
          opciones: opcionesPayload,
          roles: rolesPayload,
          activo: form.activo,
        });
      } else {
        await call<SaveConfigCampoResponse>('saveConfigCampo', {
          tabla: form.tabla,
          etiqueta: form.etiqueta.trim(),
          tipo: form.tipo,
          obligatorio: form.obligatorio,
          visibleTabla: form.visibleTabla,
          orden: Number(form.orden.trim()),
          longitudMax: parsedLongitud,
          ayuda: form.ayuda.trim(),
          opciones: opcionesPayload,
          roles: rolesPayload,
          columna: {
            modo: form.columnaModo,
            nombre:
              form.columnaModo === 'nueva'
                ? form.columnaNombreNueva.trim()
                : form.columnaNombreExistente,
          },
        });
      }

      setModalOpen(false);
      setSuccessMessage(
        editingCampo
          ? 'Se actualizó el campo adicional correctamente.'
          : 'Se agregó el campo adicional correctamente.'
      );
      onConfigMutated?.();
      await Promise.all([fetchConfigCampos(true), refreshConfig()]);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setFieldErrors(err.fields);
        setSaveError(err.message);
      } else {
        setSaveError('No se pudo guardar el campo adicional.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || isReadOnly) return;
    setSaveError(null);
    if (!validateForm()) return;

    const isDeactivating = Boolean(
      editingCampo && editingCampo.activo !== false && !form.activo
    );
    if (isDeactivating) {
      setDeactivateConfirmOpen(true);
      return;
    }

    void executeSave();
  };

  const sheetNotice = useMemo(() => {
    const hoja = currentTablaMeta?.hoja || '';
    if (!hoja) return '';
    if (form.columnaModo === 'nueva') {
      if (form.tabla === 'socios') {
        return `Se creará en la hoja ${hoja} y también en Historial ${hoja}`;
      }
      return `Se creará en la hoja ${hoja}`;
    }
    if (form.tabla === 'socios') {
      return `Se vinculará en la hoja ${hoja} y también en Historial ${hoja}`;
    }
    return `Se vinculará en la hoja ${hoja}`;
  }, [currentTablaMeta?.hoja, form.columnaModo, form.tabla]);

  return (
    <div className="space-y-5">
      <div className="bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg px-4 py-3 text-sm text-[#2A352E] leading-relaxed">
        Administrá los campos personalizados que aparecen en los formularios y tablas de Socios,
        Datos Unidad y Especialidades.
      </div>

      {!canEdit && (
        <div className="bg-white border border-[#DCE2DC] rounded-lg px-4 py-3 text-xs text-[#55635A]">
          Tu perfil tiene permiso de solo lectura en Configuración. Podés consultar los campos
          configurados, pero no crear ni editar campos.
        </div>
      )}

      {successMessage && (
        <SuccessBanner
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      {error && (
        <ErrorBanner message={error} onRetry={() => void fetchConfigCampos(true)} />
      )}

      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="bg-white border border-[#DCE2DC] rounded-lg p-5 animate-pulse space-y-3"
            >
              <div className="h-5 bg-[#E9EDE9] rounded w-1/4" />
              <div className="h-12 bg-[#F1F4F1] rounded w-full" />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {tablas.map((tb) => {
            const camposTabla = camposByTabla[tb.clave] ?? [];
            const activeCount = camposTabla.filter((c) => c.activo !== false).length;

            return (
              <section
                key={tb.clave}
                className="bg-white border border-[#DCE2DC] rounded-lg overflow-hidden"
              >
                <div className="px-4 sm:px-5 py-3.5 bg-[#F8FAF8] border-b border-[#DCE2DC] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[#18201B]">{tb.nombre}</h2>
                      {data?.maximoPorTabla && data.maximoPorTabla > 0 && (
                        <span className="text-xs text-[#5B6860] tabular-nums">
                          ({activeCount} de {data.maximoPorTabla} activos)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#55635A]">Hoja: {tb.hoja}</p>
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      disabled={isReadOnly}
                      title={disabledTooltip}
                      onClick={() => openCreateModal(tb.clave)}
                      className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar campo</span>
                    </button>
                  )}
                </div>

                {camposTabla.length === 0 ? (
                  <div className="px-4 sm:px-5 py-6 text-sm text-[#5B6860]">
                    No hay campos adicionales configurados en {tb.nombre}.
                  </div>
                ) : (
                  <div className="divide-y divide-[#EEF1EE]">
                    {camposTabla.map((campo) => {
                      const isActive = campo.activo !== false;
                      const roleIds = Array.isArray(campo.roles)
                        ? campo.roles.filter(Boolean)
                        : [];
                      const quienLoVe =
                        roleIds.length === 0
                          ? 'Todos'
                          : roleIds.map((id) => roleNameMap[id] ?? id).join(', ');

                      return (
                        <div
                          key={campo.id}
                          className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFBF9]"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#18201B]">
                                {campo.etiqueta}
                              </span>
                              <span
                                className={`inline-block px-1.5 py-0.5 text-[11px] font-medium rounded border ${
                                  isActive
                                    ? 'bg-[#E8F3EC] text-[#1B5E3F] border-[#C6DFCF]'
                                    : 'bg-[#F3F5F3] text-[#5B6860] border-[#D4DCD5]'
                                }`}
                              >
                                {isActive ? 'Activo' : 'Inactivo'}
                              </span>
                              {campo.obligatorio && (
                                <span className="inline-block px-1.5 py-0.5 text-[11px] font-medium rounded border bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]">
                                  Obligatorio
                                </span>
                              )}
                              {campo.visibleTabla && (
                                <span className="inline-block px-1.5 py-0.5 text-[11px] font-medium rounded border bg-[#F8FAF8] text-[#2A352E] border-[#D4DCD5]">
                                  En la tabla
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#55635A]">
                              <span>
                                Tipo:{' '}
                                <strong className="font-medium text-[#2A352E]">
                                  {TIPO_LABELS[campo.tipo] ?? campo.tipo}
                                </strong>
                              </span>
                              <span>
                                Columna del Sheet:{' '}
                                <strong className="font-mono font-medium text-[#2A352E]">
                                  {campo.columna || '—'}
                                </strong>
                              </span>
                              <span>
                                Quién lo ve:{' '}
                                <strong className="font-medium text-[#2A352E]">
                                  {quienLoVe}
                                </strong>
                              </span>
                            </div>
                          </div>

                          {canEdit && (
                            <div className="shrink-0">
                              <button
                                type="button"
                                disabled={isReadOnly}
                                title={disabledTooltip}
                                onClick={() => openEditModal(campo)}
                                className="min-h-[36px] px-3 py-1.5 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-50 disabled:cursor-not-allowed rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#55635A]" />
                                <span>Editar</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingCampo ? 'Editar campo adicional' : 'Agregar campo'}
        size="lg"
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
              form="config-campo-form"
              disabled={saving || isReadOnly}
              title={disabledTooltip}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-md cursor-pointer"
            >
              {saving
                ? 'Guardando...'
                : editingCampo
                  ? 'Guardar cambios'
                  : 'Agregar campo'}
            </button>
          </>
        }
      >
        <form id="config-campo-form" onSubmit={handleSubmitModal} className="space-y-5">
          {saveError && <ErrorBanner message={saveError} />}

          {editingCampo ? (
            <div className="bg-[#F8FAF8] border border-[#DCE2DC] rounded-lg p-3.5 space-y-3">
              <div className="flex items-start gap-2 text-xs text-[#4A574F]">
                <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#5B6860]" />
                <span>
                  No se pueden cambiar. Si necesitás otro tipo, creá un campo nuevo y desactivá
                  este.
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <span className="text-xs text-[#5B6860] block">Página</span>
                  <span className="font-medium text-[#18201B]">
                    {currentTablaMeta?.nombre ?? form.tabla}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[#5B6860] block">Tipo</span>
                  <span className="font-medium text-[#18201B]">
                    {TIPO_LABELS[form.tipo] ?? form.tipo}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[#5B6860] block">Columna del Sheet</span>
                  <span className="font-mono font-medium text-[#18201B]">
                    {editingCampo.columna || '—'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                label="Página"
                htmlFor="cmp-tabla"
                required
                error={fieldErrors.tabla}
              >
                <SelectInput
                  id="cmp-tabla"
                  value={form.tabla}
                  onChange={(e) =>
                    handleTablaChangeInCreate(e.target.value as ConfigCampoTabla)
                  }
                  hasError={Boolean(fieldErrors.tabla)}
                  disabled={saving}
                >
                  {tablas.map((tb) => (
                    <option key={tb.clave} value={tb.clave}>
                      {tb.nombre}
                    </option>
                  ))}
                </SelectInput>
              </FormField>

              <FormField
                label="Tipo"
                htmlFor="cmp-tipo"
                required
                error={fieldErrors.tipo}
              >
                <SelectInput
                  id="cmp-tipo"
                  value={form.tipo}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      tipo: e.target.value as ConfigCampoTipo,
                    }))
                  }
                  hasError={Boolean(fieldErrors.tipo)}
                  disabled={saving}
                >
                  {tipos.map((tp) => (
                    <option key={tp.clave} value={tp.clave}>
                      {tp.nombre}
                    </option>
                  ))}
                </SelectInput>
              </FormField>
            </div>
          )}

          <FormField
            label="Nombre del campo"
            htmlFor="cmp-etiqueta"
            required
            error={fieldErrors.etiqueta}
            helpText={`${form.etiqueta.length}/60 caracteres`}
          >
            <TextInput
              id="cmp-etiqueta"
              maxLength={60}
              value={form.etiqueta}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, etiqueta: e.target.value }))
              }
              hasError={Boolean(fieldErrors.etiqueta)}
              disabled={saving}
            />
          </FormField>

          {form.tipo === 'lista' && (
            <div className="space-y-2.5 bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-medium text-[#2A352E]">
                    Opciones de la lista <span className="text-[#B91C1C]">*</span>
                  </span>
                  <p className="text-xs text-[#5B6860]">
                    Entre 2 y 30 opciones. Hasta 60 caracteres cada una, sin punto y coma (;).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving || form.opciones.length >= 30}
                  onClick={handleAddOption}
                  className="min-h-[34px] px-2.5 py-1 text-xs font-medium bg-white border border-[#CBD3CC] text-[#1B5E3F] hover:bg-[#F3F5F3] disabled:opacity-40 rounded-md inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar opción</span>
                </button>
              </div>

              {removedSavedOptionWarning && (
                <div
                  role="alert"
                  className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] rounded-md px-3 py-2 flex items-start gap-2 text-xs"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706] mt-0.5" />
                  <span>
                    Los registros que ya tengan esa opción la conservan, pero al editarlos habrá
                    que elegir otra.
                  </span>
                </div>
              )}

              <div className="space-y-2">
                {form.opciones.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs text-[#66736A] w-5 text-right tabular-nums shrink-0">
                      {idx + 1}.
                    </span>
                    <TextInput
                      maxLength={60}
                      value={opt}
                      placeholder={`Opción ${idx + 1}`}
                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                      hasError={Boolean(fieldErrors.opciones)}
                      disabled={saving}
                    />
                    <button
                      type="button"
                      disabled={saving || idx === 0}
                      onClick={() => handleMoveOption(idx, -1)}
                      aria-label={`Subir opción ${idx + 1}`}
                      className="min-h-[38px] min-w-[34px] inline-flex items-center justify-center bg-white border border-[#CBD3CC] text-[#2A352E] hover:bg-[#F3F5F3] disabled:opacity-40 rounded-md cursor-pointer shrink-0"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={saving || idx === form.opciones.length - 1}
                      onClick={() => handleMoveOption(idx, 1)}
                      aria-label={`Bajar opción ${idx + 1}`}
                      className="min-h-[38px] min-w-[34px] inline-flex items-center justify-center bg-white border border-[#CBD3CC] text-[#2A352E] hover:bg-[#F3F5F3] disabled:opacity-40 rounded-md cursor-pointer shrink-0"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleRemoveOption(idx)}
                      aria-label={`Quitar opción ${idx + 1}`}
                      className="min-h-[38px] min-w-[34px] inline-flex items-center justify-center bg-white border border-[#CBD3CC] text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-40 rounded-md cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {fieldErrors.opciones && (
                <p role="alert" className="text-xs text-[#B91C1C]">
                  {fieldErrors.opciones}
                </p>
              )}
            </div>
          )}

          {(form.tipo === 'texto' || form.tipo === 'textoLargo') && (
            <FormField
              label="Longitud máxima (opcional)"
              htmlFor="cmp-maxlen"
              error={fieldErrors.longitudMax}
              helpText="Dejalo vacío si no querés limitar la cantidad de caracteres."
            >
              <TextInput
                id="cmp-maxlen"
                type="number"
                min={1}
                value={form.longitudMax}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, longitudMax: e.target.value }))
                }
                hasError={Boolean(fieldErrors.longitudMax)}
                disabled={saving}
              />
            </FormField>
          )}

          <FormField
            label="Texto de ayuda (opcional)"
            htmlFor="cmp-ayuda"
            error={fieldErrors.ayuda}
            helpText={`${form.ayuda.length}/200 caracteres`}
          >
            <TextAreaInput
              id="cmp-ayuda"
              rows={2}
              maxLength={200}
              value={form.ayuda}
              onChange={(e) => setForm((prev) => ({ ...prev, ayuda: e.target.value }))}
              hasError={Boolean(fieldErrors.ayuda)}
              disabled={saving}
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
            <div className="sm:col-span-2 space-y-2.5 pt-1">
              <label className="flex items-center gap-2.5 text-sm text-[#18201B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.obligatorio}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, obligatorio: e.target.checked }))
                  }
                  disabled={saving}
                  className="w-4 h-4 accent-[#1B5E3F] rounded cursor-pointer"
                />
                <span>Obligatorio</span>
              </label>

              <label className="flex items-center gap-2.5 text-sm text-[#18201B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.visibleTabla}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, visibleTabla: e.target.checked }))
                  }
                  disabled={saving}
                  className="w-4 h-4 accent-[#1B5E3F] rounded cursor-pointer"
                />
                <span>Mostrar en la tabla</span>
              </label>

              {editingCampo && (
                <label className="flex items-center gap-2.5 text-sm text-[#18201B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.visibleForm}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, visibleForm: e.target.checked }))
                    }
                    disabled={saving}
                    className="w-4 h-4 accent-[#1B5E3F] rounded cursor-pointer"
                  />
                  <span>Mostrar en el formulario</span>
                </label>
              )}
            </div>

            <FormField
              label="Orden"
              htmlFor="cmp-orden"
              required
              error={fieldErrors.orden}
            >
              <TextInput
                id="cmp-orden"
                type="number"
                min={1}
                value={form.orden}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, orden: e.target.value }))
                }
                hasError={Boolean(fieldErrors.orden)}
                disabled={saving}
              />
            </FormField>
          </div>

          {/* Visibilidad por roles */}
          <div className="space-y-2.5 bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg p-3.5">
            <span className="text-sm font-medium text-[#2A352E] block">Quién lo ve</span>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-[#18201B] cursor-pointer">
                <input
                  type="radio"
                  name="cmp-visibilidad"
                  checked={form.visibilidadModo === 'todos'}
                  onChange={() =>
                    setForm((prev) => ({ ...prev, visibilidadModo: 'todos' }))
                  }
                  disabled={saving}
                  className="w-4 h-4 accent-[#1B5E3F] cursor-pointer"
                />
                <span>Todos los que ven esta página</span>
              </label>

              <label className="flex items-center gap-2 text-sm text-[#18201B] cursor-pointer">
                <input
                  type="radio"
                  name="cmp-visibilidad"
                  checked={form.visibilidadModo === 'roles'}
                  onChange={() =>
                    setForm((prev) => ({ ...prev, visibilidadModo: 'roles' }))
                  }
                  disabled={saving}
                  className="w-4 h-4 accent-[#1B5E3F] cursor-pointer"
                />
                <span>Solo estos roles</span>
              </label>
            </div>

            {form.visibilidadModo === 'roles' && (
              <div className="pl-6 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {rolesList.map((rol) => (
                  <label
                    key={rol.id}
                    className="flex items-center gap-2 text-sm text-[#18201B] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={form.roles.includes(rol.id)}
                      onChange={() => handleToggleRole(rol.id)}
                      disabled={saving}
                      className="w-4 h-4 accent-[#1B5E3F] rounded cursor-pointer"
                    />
                    <span>{rol.nombre}</span>
                  </label>
                ))}
              </div>
            )}

            <p className="text-xs text-[#5B6860]">El Administrador siempre lo ve.</p>

            {fieldErrors.roles && (
              <p role="alert" className="text-xs text-[#B91C1C]">
                {fieldErrors.roles}
              </p>
            )}
          </div>

          {/* Columna del Sheet (solo en alta) */}
          {!editingCampo && (
            <div className="space-y-3 bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg p-3.5">
              <span className="text-sm font-medium text-[#2A352E] block">
                Columna del Sheet <span className="text-[#B91C1C]">*</span>
              </span>

              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm text-[#18201B] cursor-pointer">
                    <input
                      type="radio"
                      name="cmp-columna-modo"
                      checked={form.columnaModo === 'nueva'}
                      onChange={() =>
                        setForm((prev) => ({ ...prev, columnaModo: 'nueva' }))
                      }
                      disabled={saving}
                      className="w-4 h-4 accent-[#1B5E3F] cursor-pointer"
                    />
                    <span>Crear una columna nueva</span>
                  </label>
                  {form.columnaModo === 'nueva' && (
                    <div className="pl-6 space-y-1">
                      <TextInput
                        maxLength={40}
                        placeholder="Ej.: Obra social"
                        value={form.columnaNombreNueva}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            columnaNombreNueva: e.target.value,
                          }))
                        }
                        hasError={Boolean(fieldErrors.columna)}
                        disabled={saving}
                      />
                      <p className="text-xs text-[#5B6860]">
                        Hasta 40 caracteres: letras, números, espacios y . _ / ( ) -
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    className={`flex items-center gap-2 text-sm ${
                      currentFreeCols.length === 0
                        ? 'text-[#78857C] cursor-not-allowed'
                        : 'text-[#18201B] cursor-pointer'
                    }`}
                  >
                    <input
                      type="radio"
                      name="cmp-columna-modo"
                      checked={form.columnaModo === 'existente'}
                      onChange={() =>
                        setForm((prev) => ({
                          ...prev,
                          columnaModo: 'existente',
                          columnaNombreExistente:
                            prev.columnaNombreExistente || currentFreeCols[0] || '',
                        }))
                      }
                      disabled={saving || currentFreeCols.length === 0}
                      className="w-4 h-4 accent-[#1B5E3F] cursor-pointer disabled:cursor-not-allowed"
                    />
                    <span>Vincular una columna existente</span>
                  </label>

                  {currentFreeCols.length === 0 ? (
                    <p className="pl-6 text-xs text-[#5B6860]">
                      No hay columnas libres en esa hoja
                    </p>
                  ) : (
                    form.columnaModo === 'existente' && (
                      <div className="pl-6">
                        <SelectInput
                          value={form.columnaNombreExistente}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              columnaNombreExistente: e.target.value,
                            }))
                          }
                          hasError={Boolean(fieldErrors.columna)}
                          disabled={saving || currentFreeCols.length === 0}
                        >
                          {currentFreeCols.map((colName) => (
                            <option key={colName} value={colName}>
                              {colName}
                            </option>
                          ))}
                        </SelectInput>
                      </div>
                    )
                  )}
                </div>
              </div>

              {sheetNotice && (
                <p className="text-xs font-medium text-[#2A352E] bg-white border border-[#DCE2DC] rounded px-3 py-2">
                  {sheetNotice}
                </p>
              )}

              {fieldErrors.columna && (
                <p role="alert" className="text-xs text-[#B91C1C]">
                  {fieldErrors.columna}
                </p>
              )}
            </div>
          )}

          {/* Estado activo / inactivo (solo en edición) */}
          {editingCampo && (
            <div className="pt-1 border-t border-[#E5EAE5]">
              <SwitchToggle
                id="cmp-activo"
                checked={form.activo}
                onChange={(checked) =>
                  setForm((prev) => ({ ...prev, activo: checked }))
                }
                disabled={saving}
                label={form.activo ? 'Estado: Activo' : 'Estado: Inactivo'}
              />
            </div>
          )}
        </form>
      </Modal>

      {/* Deactivate Confirmation Modal */}
      <Modal
        open={deactivateConfirmOpen}
        onClose={() => !saving && setDeactivateConfirmOpen(false)}
        title="Desactivar campo adicional"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setDeactivateConfirmOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving || isReadOnly}
              title={disabledTooltip}
              onClick={() => void executeSave()}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-md cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Desactivar'}
            </button>
          </>
        }
      >
        <p className="text-sm text-[#2A352E] leading-relaxed">
          El campo deja de verse en la aplicación. Los datos ya cargados se conservan en el Sheet.
        </p>
      </Modal>
    </div>
  );
};
