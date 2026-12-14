import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useQuerySavedAt } from '../hooks/useQuerySavedAt';
import { call } from '../services/api';
import { OFFLINE_DISABLED_TOOLTIP } from '../services/networkStatus';
import {
  ApiError,
  type ConfigRegistroFila,
  type ListConfigRegistroResponse,
  type SaveConfigTextosCambio,
  type SaveConfigTextosResponse,
  type TextCatalogEntry,
} from '../types';
import { formatDateDisplay } from '../utils/format';
import {
  computeConfigChanges,
  EDITABLE_TEXT_CATALOG,
  getSavedEffectiveText,
  getSavedOverrideText,
  TEXT_CATALOG_PAGINAS,
  validateConfigTextValue,
} from '../utils/texts';
import { DataTable, type TableColumn } from '../components/ui/DataTable';
import {
  ErrorBanner,
  SuccessBanner,
  SwitchToggle,
} from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';
import { OfflineDataBanner } from '../components/ui/OfflineDataBanner';
import { ConfigCamposTab } from '../components/ConfigCamposTab';

const BATCH_LIMIT = 200;

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export const ConfiguracionPage: React.FC = () => {
  const {
    session,
    configTextos,
    offlineSnapshotAt,
    draftEdits,
    previewActive,
    refreshConfig,
    setPreviewActive,
    updateDraftText,
    restoreDraftText,
    discardDraft,
    clearSavedDraftKeys,
  } = useAuth();
  const { isOffline } = useOnlineStatus();

  const canEdit = Boolean(session?.permisos.configuracion.editar);

  const [activeTab, setActiveTab] = useState<'textos' | 'campos' | 'registro'>('textos');

  // Textos tab state
  const [search, setSearch] = useState('');
  const [paginaFilter, setPaginaFilter] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Restore all modal state
  const [restoreAllOpen, setRestoreAllOpen] = useState(false);
  const [restoringAll, setRestoringAll] = useState(false);
  const [restoreAllError, setRestoreAllError] = useState<string | null>(null);

  // Textos / Campos refresh state
  const [textosRefreshing, setTextosRefreshing] = useState(false);
  const [camposRefreshTrigger, setCamposRefreshTrigger] = useState(0);
  const [camposRefreshing, setCamposRefreshing] = useState(false);

  // Registro de cambios tab state
  const [registroLimit, setRegistroLimit] = useState<number>(200);
  const [registroData, setRegistroData] = useState<ListConfigRegistroResponse | null>(
    null
  );
  const [registroLoading, setRegistroLoading] = useState(false);
  const [registroRefreshing, setRegistroRefreshing] = useState(false);
  const [registroError, setRegistroError] = useState<string | null>(null);
  const [registroLoadedOnce, setRegistroLoadedOnce] = useState(false);
  const [registroStale, setRegistroStale] = useState(false);

  const camposSavedAt = useQuerySavedAt('getConfigCampos', {});
  const registroSavedAt = useQuerySavedAt('listConfigRegistro', {
    limite: registroLimit,
  });
  const activeSavedAt =
    activeTab === 'textos'
      ? offlineSnapshotAt
      : activeTab === 'campos'
        ? (camposSavedAt ?? offlineSnapshotAt)
        : (registroSavedAt ?? offlineSnapshotAt);

  const getCurrentValue = useCallback(
    (entry: TextCatalogEntry): string => {
      if (Object.prototype.hasOwnProperty.call(draftEdits, entry.clave)) {
        return draftEdits[entry.clave];
      }
      return getSavedEffectiveText(configTextos, entry);
    },
    [configTextos, draftEdits]
  );

  // Per-entry validation errors across all editable keys
  const validationErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (!canEdit) return errs;
    for (const entry of EDITABLE_TEXT_CATALOG) {
      const val = getCurrentValue(entry);
      const err = validateConfigTextValue(entry, val);
      if (err) {
        errs[entry.clave] = err;
      }
    }
    return errs;
  }, [canEdit, getCurrentValue]);

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const pendingChanges = useMemo(
    () => computeConfigChanges(configTextos, draftEdits),
    [configTextos, draftEdits]
  );

  const hasDraftKeys = Object.keys(draftEdits).length > 0;

  const serverOverrideEntries = useMemo(
    () =>
      EDITABLE_TEXT_CATALOG.filter(
        (entry) => getSavedOverrideText(configTextos, entry) !== ''
      ),
    [configTextos]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/\u00A0/g, ' ');
    return EDITABLE_TEXT_CATALOG.filter((entry) => {
      if (paginaFilter && entry.pagina !== paginaFilter) return false;
      if (!q) return true;
      const currentVal = getCurrentValue(entry);
      return (
        entry.clave.toLowerCase().includes(q) ||
        entry.descripcion.toLowerCase().replace(/\u00A0/g, ' ').includes(q) ||
        entry.textoOriginal.toLowerCase().replace(/\u00A0/g, ' ').includes(q) ||
        currentVal.toLowerCase().replace(/\u00A0/g, ' ').includes(q) ||
        entry.pagina.toLowerCase().includes(q)
      );
    });
  }, [search, paginaFilter, getCurrentValue]);

  const handleTextChange = (clave: string, value: string) => {
    setSuccessMessage(null);
    setSaveError(null);
    setServerErrors((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, clave)) return prev;
      const next = { ...prev };
      delete next[clave];
      return next;
    });
    updateDraftText(clave, value);
  };

  const handleRestoreRow = (clave: string) => {
    setSuccessMessage(null);
    setSaveError(null);
    setServerErrors((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, clave)) return prev;
      const next = { ...prev };
      delete next[clave];
      return next;
    });
    restoreDraftText(clave);
  };

  const handleDiscardDraft = () => {
    discardDraft();
    setServerErrors({});
    setSaveError(null);
    setSuccessMessage(null);
  };

  const handleSaveChanges = async () => {
    if (!canEdit || isOffline || pendingChanges.length === 0 || hasValidationErrors) return;

    setSaving(true);
    setSaveError(null);
    setServerErrors({});
    setSuccessMessage(null);

    const chunks = chunkArray(pendingChanges, BATCH_LIMIT);
    let totalSaved = 0;
    let savedAnyBatch = false;

    try {
      for (let i = 0; i < chunks.length; i++) {
        setBatchProgress({ current: i + 1, total: chunks.length });
        const res = await call<SaveConfigTextosResponse>('saveConfigTextos', {
          cambios: chunks[i],
        });
        savedAnyBatch = true;
        totalSaved += res?.guardados ?? chunks[i].length;
        clearSavedDraftKeys(chunks[i].map((c) => c.clave));
      }

      await refreshConfig();
      discardDraft();
      setRegistroStale(true);
      setSuccessMessage(
        totalSaved === 1
          ? 'Se guardó 1 cambio correctamente.'
          : `Se guardaron ${totalSaved} cambios correctamente.`
      );
    } catch (err) {
      if (savedAnyBatch) {
        await refreshConfig().catch(() => undefined);
        setRegistroStale(true);
      }
      if (err instanceof ApiError) {
        if (err.fields) {
          setServerErrors(err.fields);
        }
        setSaveError(err.message);
      } else {
        setSaveError('No se pudieron guardar los cambios de configuración.');
      }
    } finally {
      setSaving(false);
      setBatchProgress(null);
    }
  };

  const handleConfirmRestoreAll = async () => {
    if (!canEdit || isOffline) return;

    const overridesToClear: SaveConfigTextosCambio[] = serverOverrideEntries.map(
      (entry) => ({
        clave: entry.clave,
        texto: '',
      })
    );

    if (overridesToClear.length === 0) {
      discardDraft();
      setServerErrors({});
      setRestoreAllOpen(false);
      setSuccessMessage('Todos los textos ya coinciden con los valores originales.');
      return;
    }

    setRestoringAll(true);
    setRestoreAllError(null);
    setSaveError(null);
    setServerErrors({});

    const chunks = chunkArray(overridesToClear, BATCH_LIMIT);
    let savedAnyBatch = false;

    try {
      for (let i = 0; i < chunks.length; i++) {
        setBatchProgress({ current: i + 1, total: chunks.length });
        await call<SaveConfigTextosResponse>('saveConfigTextos', {
          cambios: chunks[i],
        });
        savedAnyBatch = true;
      }

      await refreshConfig();
      discardDraft();
      setRestoreAllOpen(false);
      setRegistroStale(true);
      setSuccessMessage('Se restauraron todos los textos originales de la aplicación.');
    } catch (err) {
      if (savedAnyBatch) {
        await refreshConfig().catch(() => undefined);
        setRegistroStale(true);
      }
      setRestoreAllError(
        err instanceof ApiError
          ? err.message
          : 'No se pudieron restaurar todos los textos.'
      );
    } finally {
      setRestoringAll(false);
      setBatchProgress(null);
    }
  };

  const fetchRegistro = useCallback(async (limite: number, isRefresh = false) => {
    if (isRefresh) {
      setRegistroRefreshing(true);
    } else {
      setRegistroLoading(true);
    }
    setRegistroError(null);
    try {
      const res = await call<ListConfigRegistroResponse>('listConfigRegistro', {
        limite,
      });
      setRegistroData({
        filas: res?.filas ?? [],
        total: res?.total ?? res?.filas?.length ?? 0,
      });
      setRegistroLoadedOnce(true);
      setRegistroStale(false);
    } catch (err) {
      setRegistroError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cargar el registro de cambios.'
      );
    } finally {
      setRegistroLoading(false);
      setRegistroRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'registro' && (!registroLoadedOnce || registroStale)) {
      void fetchRegistro(registroLimit);
    }
  }, [activeTab, registroLoadedOnce, registroStale, registroLimit, fetchRegistro]);

  const handleLoadMoreRegistro = () => {
    if (isOffline) return;
    const nextLimit = registroLimit < 500 ? 500 : 1000;
    setRegistroLimit(nextLimit);
    void fetchRegistro(nextLimit, true);
  };

  const handleRefreshActiveTab = async () => {
    if (isOffline) return;
    if (activeTab === 'textos') {
      setTextosRefreshing(true);
      setSaveError(null);
      try {
        await refreshConfig();
      } catch (err) {
        setSaveError(
          err instanceof ApiError
            ? err.message
            : 'No se pudieron actualizar los textos de configuración.'
        );
      } finally {
        setTextosRefreshing(false);
      }
      return;
    }

    if (activeTab === 'campos') {
      setCamposRefreshTrigger((n) => n + 1);
      return;
    }

    await fetchRegistro(registroLimit, true);
  };

  const isRefreshingActiveTab =
    activeTab === 'textos'
      ? textosRefreshing
      : activeTab === 'campos'
        ? camposRefreshing
        : registroLoading || registroRefreshing;

  const registroColumns: TableColumn<ConfigRegistroFila>[] = useMemo(
    () => [
      {
        key: 'fecha',
        header: 'Fecha',
        accessor: (r) => formatDateDisplay(r.fecha),
        sortAccessor: (r) => r.fecha || '',
        tabular: true,
        minWidthClass: 'min-w-[130px]',
      },
      {
        key: 'usuario',
        header: 'Usuario',
        accessor: (r) => r.usuario || '—',
        minWidthClass: 'min-w-[160px]',
      },
      {
        key: 'que',
        header: 'Qué cambió',
        accessor: (r) => r.que || '—',
        minWidthClass: 'min-w-[170px]',
      },
      {
        key: 'anterior',
        header: 'Valor anterior',
        accessor: (r) => r.anterior || '—',
        minWidthClass: 'min-w-[180px]',
      },
      {
        key: 'nuevo',
        header: 'Valor nuevo',
        accessor: (r) => r.nuevo || '—',
        minWidthClass: 'min-w-[180px]',
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            Configuración
          </h1>
          <p className="text-sm text-[#55635A]">
            Personalización de textos de la interfaz y consulta del registro de cambios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isRefreshingActiveTab || isOffline}
            title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
            onClick={() => void handleRefreshActiveTab()}
            className="min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#55635A] ${isRefreshingActiveTab ? 'animate-spin' : ''}`}
            />
            <span>{isRefreshingActiveTab ? 'Actualizando...' : 'Actualizar'}</span>
          </button>

          {activeTab === 'textos' && canEdit && (
            <button
              type="button"
              disabled={
                isOffline || saving || restoringAll || serverOverrideEntries.length === 0
              }
              title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
              onClick={() => {
                setRestoreAllError(null);
                setRestoreAllOpen(true);
              }}
              className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-[#55635A]" />
              <span>Restaurar todos los textos</span>
            </button>
          )}
        </div>
      </div>

      <OfflineDataBanner savedAt={activeSavedAt} />

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Secciones de Configuración"
        className="inline-flex flex-wrap p-1 bg-[#EAEFEA] rounded-lg border border-[#DCE2DC]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'textos'}
          onClick={() => setActiveTab('textos')}
          className={`min-h-[38px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'textos'
              ? 'bg-white text-[#18201B] shadow-xs'
              : 'text-[#55635A] hover:text-[#18201B]'
          }`}
        >
          Textos
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'campos'}
          onClick={() => setActiveTab('campos')}
          className={`min-h-[38px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'campos'
              ? 'bg-white text-[#18201B] shadow-xs'
              : 'text-[#55635A] hover:text-[#18201B]'
          }`}
        >
          Campos adicionales
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'registro'}
          onClick={() => setActiveTab('registro')}
          className={`min-h-[38px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'registro'
              ? 'bg-white text-[#18201B] shadow-xs'
              : 'text-[#55635A] hover:text-[#18201B]'
          }`}
        >
          Registro de cambios
        </button>
      </div>

      {activeTab === 'textos' ? (
        <div className="space-y-4">
          <div className="bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg px-4 py-3 text-sm text-[#2A352E] leading-relaxed">
            Acá podés cambiar los textos de la aplicación. Los datos (nombres, listas,
            roles) no se editan desde acá.
          </div>

          {!canEdit && (
            <div className="bg-white border border-[#DCE2DC] rounded-lg px-4 py-3 text-xs text-[#55635A]">
              Tu perfil tiene permiso de solo lectura en Configuración. Podés consultar los
              textos actuales, pero no modificarlos.
            </div>
          )}

          {successMessage && (
            <SuccessBanner
              message={successMessage}
              onDismiss={() => setSuccessMessage(null)}
            />
          )}

          {saveError && <ErrorBanner message={saveError} />}

          {/* Search and Page Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#66736A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por clave, descripción o texto..."
                aria-label="Buscar textos configurables"
                className="w-full min-h-[42px] pl-9 pr-8 py-2 text-sm bg-white border border-[#CBD3CC] rounded-md text-[#18201B] placeholder:text-[#78857C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#66736A] hover:text-[#18201B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar por página"
                value={paginaFilter}
                onChange={(e) => setPaginaFilter(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-sm bg-white border border-[#CBD3CC] rounded-md text-[#18201B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F]"
              >
                <option value="">Todas las páginas</option>
                {TEXT_CATALOG_PAGINAS.map((pag) => (
                  <option key={pag} value={pag}>
                    {pag}
                  </option>
                ))}
              </select>

              {(search || paginaFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPaginaFilter('');
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#55635A] rounded-md hover:text-[#18201B] hover:bg-[#F3F5F3] cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Limpiar filtros</span>
                </button>
              )}
            </div>
          </div>

          {filteredEntries.length === 0 ? (
            <div className="bg-white border border-[#DCE2DC] rounded-lg px-6 py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-[#18201B]">
                No se encontraron textos
              </p>
              <p className="text-xs text-[#5B6860] max-w-md mx-auto">
                Probá ajustando el texto buscado o seleccionando otra página.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block bg-white border border-[#DCE2DC] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#DCE2DC] bg-[#F8FAF8] text-xs font-semibold text-[#334038]">
                        <th className="px-3.5 py-2.5 w-36">Página</th>
                        <th className="px-3.5 py-2.5 min-w-[230px]">Dónde aparece</th>
                        <th className="px-3.5 py-2.5 min-w-[210px]">Texto original</th>
                        <th className="px-3.5 py-2.5 min-w-[260px]">Texto actual</th>
                        {canEdit && <th className="px-3.5 py-2.5 w-28 text-right">Acción</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF1EE]">
                      {filteredEntries.map((entry) => {
                        const currentVal = getCurrentValue(entry);
                        const isModified = currentVal !== entry.textoOriginal;
                        const fieldError =
                          validationErrors[entry.clave] ?? serverErrors[entry.clave];

                        return (
                          <tr
                            key={entry.clave}
                            className="align-top text-sm text-[#18201B] hover:bg-[#FAFBF9]"
                          >
                            <td className="px-3.5 py-3 text-xs font-medium text-[#2A352E] whitespace-nowrap">
                              {entry.pagina}
                            </td>
                            <td className="px-3.5 py-3 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-[#18201B]">
                                  {entry.descripcion}
                                </span>
                                {isModified && (
                                  <span className="inline-block px-1.5 py-0.5 text-[11px] font-medium bg-[#E8F3EC] text-[#1B5E3F] border border-[#C6DFCF] rounded">
                                    Modificado
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-[#66736A] break-all">
                                {entry.clave}
                              </div>
                              {entry.variables.length > 0 && (
                                <div className="text-[11px] text-[#55635A]">
                                  Variables permitidas:{' '}
                                  {entry.variables.map((v) => `{${v}}`).join(', ')}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-3 text-xs text-[#4A574F] leading-relaxed">
                              {entry.textoOriginal}
                            </td>
                            <td className="px-3.5 py-3">
                              {canEdit ? (
                                <div className="space-y-1">
                                  <textarea
                                    rows={2}
                                    value={currentVal}
                                    onChange={(e) =>
                                      handleTextChange(entry.clave, e.target.value)
                                    }
                                    disabled={saving || restoringAll || isOffline}
                                    title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
                                    aria-label={`Texto actual para ${entry.descripcion}`}
                                    aria-invalid={Boolean(fieldError)}
                                    className={`w-full px-2.5 py-1.5 text-sm bg-white border rounded-md text-[#18201B] focus:outline-none focus-visible:ring-2 transition-colors resize-y ${
                                      fieldError
                                        ? 'border-[#C62828] focus-visible:ring-[#C62828]'
                                        : 'border-[#CBD3CC] focus-visible:ring-[#1B5E3F]'
                                    } disabled:bg-[#F3F5F3] disabled:text-[#66736A] disabled:cursor-not-allowed`}
                                  />
                                  {fieldError && (
                                    <p role="alert" className="text-xs text-[#B91C1C]">
                                      {fieldError}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-sm text-[#18201B] leading-relaxed">
                                  {currentVal}
                                </span>
                              )}
                            </td>
                            {canEdit && (
                              <td className="px-3.5 py-3 text-right">
                                <button
                                  type="button"
                                  disabled={!isModified || saving || restoringAll || isOffline}
                                  title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
                                  onClick={() => handleRestoreRow(entry.clave)}
                                  className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer whitespace-nowrap"
                                >
                                  Restaurar
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {filteredEntries.map((entry) => {
                  const currentVal = getCurrentValue(entry);
                  const isModified = currentVal !== entry.textoOriginal;
                  const fieldError =
                    validationErrors[entry.clave] ?? serverErrors[entry.clave];

                  return (
                    <div
                      key={entry.clave}
                      className="bg-white border border-[#DCE2DC] rounded-lg p-3.5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <span className="text-[11px] font-medium text-[#5B6860] block">
                            {entry.pagina}
                          </span>
                          <div className="text-sm font-semibold text-[#18201B]">
                            {entry.descripcion}
                          </div>
                          <div className="text-[11px] font-mono text-[#66736A] break-all">
                            {entry.clave}
                          </div>
                        </div>
                        {isModified && (
                          <span className="shrink-0 inline-block px-1.5 py-0.5 text-[11px] font-medium bg-[#E8F3EC] text-[#1B5E3F] border border-[#C6DFCF] rounded">
                            Modificado
                          </span>
                        )}
                      </div>

                      {entry.variables.length > 0 && (
                        <div className="text-[11px] text-[#55635A]">
                          Variables permitidas:{' '}
                          {entry.variables.map((v) => `{${v}}`).join(', ')}
                        </div>
                      )}

                      <div className="pt-2 border-t border-[#EEF1EE] space-y-1">
                        <span className="text-[11px] text-[#5B6860] block">
                          Texto original
                        </span>
                        <p className="text-xs text-[#334038] leading-relaxed">
                          {entry.textoOriginal}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-medium text-[#2A352E] block">
                          Texto actual
                        </label>
                        {canEdit ? (
                          <>
                            <textarea
                              rows={2}
                              value={currentVal}
                              onChange={(e) =>
                                handleTextChange(entry.clave, e.target.value)
                              }
                              disabled={saving || restoringAll || isOffline}
                              title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
                              aria-invalid={Boolean(fieldError)}
                              className={`w-full px-2.5 py-2 text-sm bg-white border rounded-md text-[#18201B] focus:outline-none focus-visible:ring-2 resize-y ${
                                fieldError
                                  ? 'border-[#C62828] focus-visible:ring-[#C62828]'
                                  : 'border-[#CBD3CC] focus-visible:ring-[#1B5E3F]'
                              } disabled:bg-[#F3F5F3] disabled:text-[#66736A] disabled:cursor-not-allowed`}
                            />
                            {fieldError && (
                              <p role="alert" className="text-xs text-[#B91C1C]">
                                {fieldError}
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-sm text-[#18201B]">{currentVal}</p>
                        )}
                      </div>

                      {canEdit && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={!isModified || saving || restoringAll || isOffline}
                            title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
                            onClick={() => handleRestoreRow(entry.clave)}
                            className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
                          >
                            Restaurar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="text-xs text-[#5B6860] tabular-nums px-0.5">
                Mostrando {filteredEntries.length} de {EDITABLE_TEXT_CATALOG.length}{' '}
                textos configurables
              </div>
            </>
          )}

          {canEdit && <div className="h-24" aria-hidden="true" />}

          {/* Fixed Bottom Draft & Preview Bar */}
          {canEdit && (
            <div className="fixed bottom-14 md:bottom-0 left-0 md:left-60 lg:left-64 right-0 z-30 bg-white/95 backdrop-blur border-t border-[#D4DCD5] shadow-lg px-4 sm:px-6 py-3">
              <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <SwitchToggle
                    id="cfg-preview-switch"
                    checked={previewActive}
                    onChange={setPreviewActive}
                    disabled={saving || restoringAll || isOffline}
                    label="Vista previa"
                  />
                  <span className="text-xs text-[#55635A]">
                    {saving && batchProgress
                      ? `Guardando lote ${batchProgress.current} de ${batchProgress.total}...`
                      : hasValidationErrors
                        ? 'Corregí los errores marcados antes de guardar.'
                        : pendingChanges.length === 0
                          ? 'Sin cambios pendientes.'
                          : `${pendingChanges.length} cambio${
                              pendingChanges.length === 1 ? '' : 's'
                            } pendiente${pendingChanges.length === 1 ? '' : 's'}.`}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={
                      isOffline || saving || restoringAll || (!hasDraftKeys && !previewActive)
                    }
                    title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
                    onClick={handleDiscardDraft}
                    className="min-h-[40px] px-3.5 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-40 disabled:cursor-not-allowed rounded-md cursor-pointer"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    disabled={
                      isOffline ||
                      saving ||
                      restoringAll ||
                      pendingChanges.length === 0 ||
                      hasValidationErrors
                    }
                    title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
                    onClick={() => void handleSaveChanges()}
                    className="min-h-[40px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-md cursor-pointer whitespace-nowrap"
                  >
                    {saving && batchProgress
                      ? `Guardando (${batchProgress.current}/${batchProgress.total})...`
                      : `Guardar cambios (${pendingChanges.length})`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'campos' ? (
        <ConfigCamposTab
          canEdit={canEdit}
          refreshTrigger={camposRefreshTrigger}
          onRefreshingChange={setCamposRefreshing}
          onConfigMutated={() => setRegistroStale(true)}
        />
      ) : (
        <div className="space-y-4">
          {registroData && registroData.total > registroData.filas.length && (
            <div className="bg-[#FFFBEB] border border-[#F59E0B]/40 text-[#92400E] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span>
                Se muestran los {registroData.filas.length} más recientes de un total de{' '}
                {registroData.total}
              </span>
              {registroLimit < 1000 && (
                <button
                  type="button"
                  disabled={registroLoading || isOffline}
                  title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
                  onClick={handleLoadMoreRegistro}
                  className="min-h-[34px] px-3 py-1 font-semibold bg-white border border-[#F59E0B]/60 text-[#92400E] hover:bg-[#FEF3C7] disabled:opacity-50 disabled:cursor-not-allowed rounded-md cursor-pointer whitespace-nowrap"
                >
                  {registroLoading ? 'Cargando...' : 'Ver más'}
                </button>
              )}
            </div>
          )}

          <DataTable
            data={registroData?.filas ?? []}
            columns={registroColumns}
            getRowKey={(r, idx) => `${r.fecha}-${r.que}-${idx}`}
            loading={registroLoading}
            error={registroError}
            onRetry={() => void fetchRegistro(registroLimit, true)}
            searchPlaceholder="Buscar por usuario, campo o valor..."
            emptyTitle="Sin cambios registrados"
            emptyDescription="Todavía no se registraron modificaciones en la configuración."
            initialSort={{ key: 'fecha', dir: 'desc' }}
          />
        </div>
      )}

      {/* Restore All Confirmation Modal */}
      <Modal
        open={restoreAllOpen}
        onClose={() => !restoringAll && setRestoreAllOpen(false)}
        title="Restaurar todos los textos"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={restoringAll}
              onClick={() => setRestoreAllOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={restoringAll || isOffline}
              title={isOffline ? OFFLINE_DISABLED_TOOLTIP : undefined}
              onClick={() => void handleConfirmRestoreAll()}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-md cursor-pointer"
            >
              {restoringAll && batchProgress
                ? `Restaurando (${batchProgress.current}/${batchProgress.total})...`
                : restoringAll
                  ? 'Restaurando...'
                  : 'Confirmar restauración'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {restoreAllError && <ErrorBanner message={restoreAllError} />}
          <p className="text-sm text-[#2A352E] leading-relaxed">
            Se volverá a los textos originales de toda la aplicación
          </p>
          <p className="text-xs text-[#55635A]">
            Se restaurarán {serverOverrideEntries.length} texto
            {serverOverrideEntries.length === 1 ? '' : 's'} personalizado
            {serverOverrideEntries.length === 1 ? '' : 's'}.
          </p>
        </div>
      </Modal>
    </div>
  );
};
