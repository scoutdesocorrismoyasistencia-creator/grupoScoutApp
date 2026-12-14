import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Filter,
  MoreVertical,
  Search,
  X,
} from 'lucide-react';
import { ErrorBanner } from './FormControls';
import { useAuth } from '../../context/AuthContext';

export interface TableColumn<T> {
  key: string;
  header: string;
  accessor: (row: T) => string | number | null | undefined;
  sortAccessor?: (row: T) => string | number | null | undefined;
  render?: (row: T) => React.ReactNode;
  align?: 'left' | 'right';
  tabular?: boolean;
  filterable?: boolean;
  sortable?: boolean;
  hideOnMobile?: boolean;
  stickyLeft?: boolean;
  minWidthClass?: string;
}

export interface RowAction<T> {
  label: string;
  onClick: (row: T) => void;
  visible?: (row: T) => boolean;
  disabled?: (row: T) => boolean;
  disabledTitle?: string;
  danger?: boolean;
}

interface DataTableProps<T> {
  data: T[];
  columns: TableColumn<T>[];
  getRowKey: (row: T, index: number) => string;
  actions?: RowAction<T>[];
  searchPlaceholder?: string;
  getSearchText?: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  toolbarExtra?: React.ReactNode;
  renderBeforeControls?: (filteredRows: T[]) => React.ReactNode;
  renderMobileCard?: (row: T, actionMenu: React.ReactNode) => React.ReactNode;
  getRowClassName?: (row: T) => string;
  renderRowActionsFallback?: (row: T) => React.ReactNode;
  initialSort?: { key: string; dir: 'asc' | 'desc' } | null;
}

export function DataTable<T>({
  data,
  columns,
  getRowKey,
  actions = [],
  searchPlaceholder,
  getSearchText,
  loading = false,
  error = null,
  onRetry,
  emptyTitle,
  emptyDescription,
  emptyAction,
  toolbarExtra,
  renderBeforeControls,
  renderMobileCard,
  getRowClassName,
  renderRowActionsFallback,
  initialSort = null,
}: DataTableProps<T>) {
  const { t } = useAuth();
  const effectiveSearchPlaceholder =
    searchPlaceholder ?? t('mensajesGenerales.tabla.buscar');
  const effectiveEmptyTitle = emptyTitle ?? t('mensajesGenerales.tabla.vacioTitulo');
  const effectiveEmptyDescription =
    emptyDescription ?? t('mensajesGenerales.tabla.vacioDesc');
  const [search, setSearch] = useState('');
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [sortState, setSortState] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(
    initialSort
  );
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleDocClick = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuKey(null);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, []);

  // Distinct values per filterable column based on current dataset
  const columnOptions = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const col of columns) {
      if (col.filterable === false) continue;
      const set = new Set<string>();
      for (const row of data) {
        const raw = col.accessor(row);
        const str = raw === null || raw === undefined || raw === '' ? '—' : String(raw);
        set.add(str);
      }
      map[col.key] = Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
    }
    return map;
  }, [data, columns]);

  const activeFilterCount = Object.values(columnFilters).filter(Boolean).length;

  const processedData = useMemo(() => {
    const q = search.trim().toLowerCase();

    let rows = data.filter((row) => {
      // Column filters
      for (const col of columns) {
        const filterVal = columnFilters[col.key];
        if (!filterVal) continue;
        const raw = col.accessor(row);
        const str = raw === null || raw === undefined || raw === '' ? '—' : String(raw);
        if (str !== filterVal) return false;
      }

      // Global search across columns + optional custom search text
      if (q) {
        const matchesCol = columns.some((col) => {
          const raw = col.accessor(row);
          if (raw === null || raw === undefined) return false;
          return String(raw).toLowerCase().includes(q);
        });
        const matchesExtra = getSearchText
          ? getSearchText(row).toLowerCase().includes(q)
          : false;
        if (!matchesCol && !matchesExtra) return false;
      }

      return true;
    });

    if (sortState) {
      const sortCol = columns.find((c) => c.key === sortState.key);
      if (sortCol) {
        const dir = sortState.dir === 'asc' ? 1 : -1;
        rows = [...rows].sort((a, b) => {
          const getVal = sortCol.sortAccessor ?? sortCol.accessor;
          const va = getVal(a);
          const vb = getVal(b);
          if (va === vb) return 0;
          if (va === null || va === undefined || va === '') return 1;
          if (vb === null || vb === undefined || vb === '') return -1;
          if (typeof va === 'number' && typeof vb === 'number') {
            return (va - vb) * dir;
          }
          return String(va).localeCompare(String(vb), 'es', { numeric: true }) * dir;
        });
      }
    }

    return rows;
  }, [data, columns, columnFilters, search, sortState, getSearchText]);

  const toggleSort = (key: string) => {
    setSortState((prev) => {
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const clearAllFilters = () => {
    setSearch('');
    setColumnFilters({});
    setSortState(null);
  };

  const hasActionsColumn = actions.length > 0;

  return (
    <div className="space-y-4" ref={menuContainerRef}>
      {renderBeforeControls && renderBeforeControls(processedData)}

      {/* Search & toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#66736A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={effectiveSearchPlaceholder}
            aria-label={effectiveSearchPlaceholder}
            className="w-full min-h-[42px] pl-9 pr-8 py-2 text-sm bg-white border border-[#CBD3CC] rounded-md text-[#18201B] placeholder:text-[#78857C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label={t('mensajesGenerales.tabla.limpiarBusqueda')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#66736A] hover:text-[#18201B] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMobileFilters((v) => !v)}
            className="md:hidden inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#2A352E] rounded-md hover:bg-[#F3F5F3] cursor-pointer whitespace-nowrap"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>
              {activeFilterCount > 0
                ? t('mensajesGenerales.boton.filtrosCantidad', {
                    cantidad: activeFilterCount,
                  })
                : t('mensajesGenerales.boton.filtros')}
            </span>
          </button>

          {(activeFilterCount > 0 || search || sortState) && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#55635A] rounded-md hover:text-[#18201B] hover:bg-[#F3F5F3] cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('mensajesGenerales.boton.limpiarFiltros')}</span>
            </button>
          )}

          {toolbarExtra}
        </div>
      </div>

      {/* Mobile filters & sort drawer */}
      {showMobileFilters && (
        <div className="md:hidden bg-white border border-[#DCE2DC] rounded-lg p-3 space-y-2.5">
          {columns.some((c) => c.filterable !== false) && (
            <>
              <div className="text-xs font-semibold text-[#2A352E]">
                {t('mensajesGenerales.tabla.filtrarColumna')}
              </div>
              <div className="grid grid-cols-1 gap-2">
                {columns
                  .filter((c) => c.filterable !== false)
                  .map((col) => (
                    <div key={col.key} className="flex flex-col gap-1">
                      <label className="text-xs text-[#55635A]">{col.header}</label>
                      <select
                        value={columnFilters[col.key] ?? ''}
                        onChange={(e) =>
                          setColumnFilters((prev) => ({ ...prev, [col.key]: e.target.value }))
                        }
                        className="min-h-[40px] px-2.5 py-1.5 text-xs bg-white border border-[#CBD3CC] rounded-md text-[#18201B]"
                      >
                        <option value="">{t('mensajesGenerales.tabla.todos')}</option>
                        {(columnOptions[col.key] ?? []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
              </div>
            </>
          )}
          <div
            className={`${
              columns.some((c) => c.filterable !== false)
                ? 'pt-2 border-t border-[#E5EAE5]'
                : ''
            } flex flex-col gap-1`}
          >
            <label className="text-xs text-[#55635A]">
              {t('mensajesGenerales.tabla.ordenarPor')}
            </label>
            <div className="flex gap-2">
              <select
                value={sortState?.key ?? ''}
                onChange={(e) =>
                  setSortState(
                    e.target.value ? { key: e.target.value, dir: sortState?.dir ?? 'asc' } : null
                  )
                }
                className="flex-1 min-h-[40px] px-2.5 py-1.5 text-xs bg-white border border-[#CBD3CC] rounded-md"
              >
                <option value="">{t('mensajesGenerales.tabla.sinOrden')}</option>
                {columns
                  .filter((c) => c.sortable !== false)
                  .map((col) => (
                    <option key={col.key} value={col.key}>
                      {col.header}
                    </option>
                  ))}
              </select>
              {sortState && (
                <button
                  type="button"
                  onClick={() =>
                    setSortState((prev) =>
                      prev ? { ...prev, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : null
                    )
                  }
                  className="min-h-[40px] px-3 text-xs font-medium bg-[#F3F5F3] border border-[#CBD3CC] rounded-md"
                >
                  {sortState.dir === 'asc' ? 'A-Z' : 'Z-A'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={onRetry} />}

      {loading ? (
        <div className="bg-white border border-[#DCE2DC] rounded-lg overflow-hidden">
          <div className="divide-y divide-[#EEF1EE]">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="px-4 py-3.5 flex items-center gap-4 animate-pulse">
                <div className="h-4 bg-[#E9EDE9] rounded w-1/4" />
                <div className="h-4 bg-[#E9EDE9] rounded w-1/5" />
                <div className="h-4 bg-[#E9EDE9] rounded w-1/6" />
                <div className="h-4 bg-[#E9EDE9] rounded w-1/5 ml-auto" />
              </div>
            ))}
          </div>
        </div>
      ) : processedData.length === 0 ? (
        <div className="bg-white border border-[#DCE2DC] rounded-lg px-6 py-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#18201B]">{effectiveEmptyTitle}</p>
          <p className="text-xs text-[#5B6860] max-w-md mx-auto">
            {effectiveEmptyDescription}
          </p>
          {emptyAction && <div className="pt-2">{emptyAction}</div>}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block bg-white border border-[#DCE2DC] rounded-lg overflow-visible">
            <div className="overflow-x-auto rounded-lg">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#DCE2DC] bg-[#F8FAF8]">
                    {columns.map((col) => {
                      const isSorted = sortState?.key === col.key;
                      return (
                        <th
                          key={col.key}
                          className={`px-3.5 py-2.5 text-xs font-semibold text-[#334038] align-top ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          } ${col.minWidthClass ?? ''} ${
                            col.stickyLeft
                              ? 'md:sticky md:left-0 md:z-20 bg-[#F8FAF8] md:border-r md:border-[#DCE2DC]'
                              : ''
                          }`}
                        >
                          <div className="flex flex-col gap-1.5">
                            {col.sortable !== false ? (
                              <button
                                type="button"
                                onClick={() => toggleSort(col.key)}
                                className={`inline-flex items-center gap-1 hover:text-[#1B5E3F] transition-colors cursor-pointer whitespace-nowrap ${
                                  col.align === 'right' ? 'justify-end ml-auto' : ''
                                }`}
                              >
                                <span>{col.header}</span>
                                {isSorted ? (
                                  sortState.dir === 'asc' ? (
                                    <ArrowUp className="w-3.5 h-3.5 text-[#1B5E3F]" />
                                  ) : (
                                    <ArrowDown className="w-3.5 h-3.5 text-[#1B5E3F]" />
                                  )
                                ) : (
                                  <ArrowUpDown className="w-3 h-3 text-[#8B978F]" />
                                )}
                              </button>
                            ) : (
                              <span className="whitespace-nowrap">{col.header}</span>
                            )}

                            {col.filterable !== false && (
                              <select
                                aria-label={t('mensajesGenerales.tabla.filtrarPor', {
                                  columna: col.header,
                                })}
                                value={columnFilters[col.key] ?? ''}
                                onChange={(e) =>
                                  setColumnFilters((prev) => ({
                                    ...prev,
                                    [col.key]: e.target.value,
                                  }))
                                }
                                className="w-full min-w-[78px] max-w-[160px] h-7 px-1.5 text-[11px] font-normal bg-white border border-[#D4DCD5] rounded text-[#2A352E] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#1B5E3F]"
                              >
                                <option value="">{t('mensajesGenerales.tabla.todos')}</option>
                                {(columnOptions[col.key] ?? []).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </th>
                      );
                    })}
                    {hasActionsColumn && (
                      <th
                        className="w-12 px-2 py-2.5"
                        aria-label={t('mensajesGenerales.tabla.acciones')}
                      />
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1EE]">
                  {processedData.map((row, rowIndex) => {
                    const rowKey = getRowKey(row, rowIndex);
                    const visibleActions = actions.filter((a) => !a.visible || a.visible(row));
                    const isMenuOpen = openMenuKey === rowKey;
                    const openUpwards =
                      processedData.length > 2 && rowIndex >= processedData.length - 2;
                    return (
                      <tr
                        key={rowKey}
                        className={`group hover:bg-[#F7F9F7] transition-colors text-sm text-[#18201B] ${
                          getRowClassName ? getRowClassName(row) : ''
                        }`}
                      >
                        {columns.map((col) => (
                          <td
                            key={col.key}
                            className={`px-3.5 py-2.5 align-middle ${
                              col.align === 'right' ? 'text-right' : 'text-left'
                            } ${col.tabular ? 'tabular-nums font-mono text-[13px]' : ''} ${
                              col.minWidthClass ?? ''
                            } ${
                              col.stickyLeft
                                ? 'md:sticky md:left-0 md:z-10 bg-white group-hover:bg-[#F7F9F7] md:border-r md:border-[#EEF1EE]'
                                : ''
                            }`}
                          >
                            {col.render ? col.render(row) : (col.accessor(row) ?? '—')}
                          </td>
                        ))}
                        {hasActionsColumn && (
                          <td className="px-2 py-1.5 text-right relative">
                            {visibleActions.length > 0 ? (
                              <div className="inline-block relative">
                                <button
                                  type="button"
                                  aria-label={t('mensajesGenerales.tabla.abrirAcciones')}
                                  aria-expanded={isMenuOpen}
                                  onClick={() =>
                                    setOpenMenuKey(isMenuOpen ? null : rowKey)
                                  }
                                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-[#55635A] hover:text-[#18201B] hover:bg-[#EAEFEA] transition-colors cursor-pointer"
                                >
                                  <MoreVertical className="w-4 h-4" />
                                </button>
                                {isMenuOpen && (
                                  <div
                                    role="menu"
                                    className={`absolute right-0 w-48 bg-white border border-[#D4DCD5] rounded-lg shadow-lg py-1 z-30 text-left ${
                                      openUpwards ? 'bottom-full mb-1' : 'mt-1'
                                    }`}
                                  >
                                    {visibleActions.map((act) => {
                                      const isDisabled = act.disabled ? act.disabled(row) : false;
                                      return (
                                        <button
                                          key={act.label}
                                          type="button"
                                          role="menuitem"
                                          disabled={isDisabled}
                                          title={isDisabled ? act.disabledTitle : undefined}
                                          onClick={() => {
                                            if (isDisabled) return;
                                            setOpenMenuKey(null);
                                            act.onClick(row);
                                          }}
                                          className={`w-full px-3.5 py-2 text-sm text-left transition-colors ${
                                            isDisabled
                                              ? 'text-[#9CA8A0] cursor-not-allowed'
                                              : act.danger
                                                ? 'text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer'
                                                : 'text-[#18201B] hover:bg-[#F3F6F3] cursor-pointer'
                                          }`}
                                        >
                                          {act.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : (
                              renderRowActionsFallback?.(row) ?? null
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-2.5">
            {processedData.map((row, rowIndex) => {
              const rowKey = getRowKey(row, rowIndex);
              const visibleActions = actions.filter((a) => !a.visible || a.visible(row));
              const isMenuOpen = openMenuKey === rowKey;

              const actionMenuNode =
                visibleActions.length > 0 ? (
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      aria-label={t('mensajesGenerales.tabla.abrirAcciones')}
                      aria-expanded={isMenuOpen}
                      onClick={() => setOpenMenuKey(isMenuOpen ? null : rowKey)}
                      className="min-h-[44px] min-w-[44px] -mr-1.5 -mt-1.5 inline-flex items-center justify-center rounded-md text-[#55635A] hover:text-[#18201B] hover:bg-[#F2F4F2] cursor-pointer"
                    >
                      <MoreVertical className="w-5 h-5" />
                    </button>
                    {isMenuOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 mt-1 w-48 bg-white border border-[#D4DCD5] rounded-lg shadow-lg py-1 z-30"
                      >
                        {visibleActions.map((act) => {
                          const isDisabled = act.disabled ? act.disabled(row) : false;
                          return (
                            <button
                              key={act.label}
                              type="button"
                              role="menuitem"
                              disabled={isDisabled}
                              title={isDisabled ? act.disabledTitle : undefined}
                              onClick={() => {
                                if (isDisabled) return;
                                setOpenMenuKey(null);
                                act.onClick(row);
                              }}
                              className={`w-full px-3.5 py-2.5 text-sm text-left ${
                                isDisabled
                                  ? 'text-[#9CA8A0] cursor-not-allowed'
                                  : act.danger
                                    ? 'text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer'
                                    : 'text-[#18201B] hover:bg-[#F3F6F3] cursor-pointer'
                              }`}
                            >
                              {act.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null;

              if (renderMobileCard) {
                return (
                  <div
                    key={rowKey}
                    className="bg-white border border-[#DCE2DC] rounded-lg p-3.5 relative"
                  >
                    {renderMobileCard(row, actionMenuNode)}
                  </div>
                );
              }

              const primaryCol = columns[0];
              const detailCols = columns.slice(1).filter((c) => !c.hideOnMobile);

              return (
                <div
                  key={rowKey}
                  className="bg-white border border-[#DCE2DC] rounded-lg p-3.5 space-y-2.5 relative"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-medium text-[#5B6860] block">
                        {primaryCol.header}
                      </span>
                      <div className="text-sm font-semibold text-[#18201B] truncate">
                        {primaryCol.render
                          ? primaryCol.render(row)
                          : (primaryCol.accessor(row) ?? '—')}
                      </div>
                    </div>

                    {actionMenuNode}
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2 border-t border-[#EEF1EE]">
                    {detailCols.map((col) => (
                      <div key={col.key} className="min-w-0">
                        <span className="text-[11px] text-[#5B6860] block truncate">
                          {col.header}
                        </span>
                        <span
                          className={`text-xs text-[#18201B] block truncate ${
                            col.tabular ? 'tabular-nums font-mono' : ''
                          }`}
                        >
                          {col.render ? col.render(row) : (col.accessor(row) ?? '—')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="text-xs text-[#5B6860] tabular-nums flex items-center justify-between px-0.5">
            <span>
              {t('mensajesGenerales.tabla.resumen', {
                mostrados: processedData.length,
                total: data.length,
              })}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
