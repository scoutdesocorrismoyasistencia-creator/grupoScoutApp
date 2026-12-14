import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Phone, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCacheInvalidation } from '../hooks/useCacheInvalidation';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useQuerySavedAt } from '../hooks/useQuerySavedAt';
import { call, getCached, invalidateCachePrefixes } from '../services/api';
import {
  OFFLINE_DISABLED_TOOLTIP,
  REAUTH_DISABLED_TOOLTIP,
} from '../services/networkStatus';
import { ApiError, type FamiliaItem, type ListFamiliasResponse } from '../types';
import { resolveOptionName } from '../utils/format';
import { DataTable, type RowAction, type TableColumn } from '../components/ui/DataTable';
import { SuccessBanner } from '../components/ui/FormControls';
import { OfflineDataBanner } from '../components/ui/OfflineDataBanner';
import { useSocioModals } from '../components/SocioModals';

export const DatosFamiliasPage: React.FC = () => {
  const { lists, t } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const disabledTooltip = isOffline
    ? OFFLINE_DISABLED_TOOLTIP
    : isReadOnly
      ? REAUTH_DISABLED_TOOLTIP
      : undefined;
  const familiasSavedAt = useQuerySavedAt('listFamilias', {});
  const [items, setItems] = useState<FamiliaItem[]>(
    () => getCached<ListFamiliasResponse>('listFamilias', {})?.items ?? []
  );
  const [loading, setLoading] = useState<boolean>(
    () => getCached<ListFamiliasResponse>('listFamilias', {}) === undefined
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchFamilias = useCallback(
    async (forceRefresh = false, invalidateOwn = false) => {
      if (!forceRefresh) {
        const cached = getCached<ListFamiliasResponse>('listFamilias', {});
        if (cached !== undefined) {
          setItems(cached.items ?? []);
          setLoading(false);
          setError(null);
          return;
        }
      }

      if (invalidateOwn) {
        invalidateCachePrefixes(['listFamilias', 'getSocio']);
      }
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await call<ListFamiliasResponse>(
          'listFamilias',
          {},
          { forceRefresh }
        );
        setItems(res.items ?? []);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'No se pudieron cargar los datos familiares.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchFamilias();
  }, [fetchFamilias]);

  useCacheInvalidation(['listFamilias'], () => {
    void fetchFamilias(true, false);
  });

  const { openDetail, successMessage, dismissSuccess, modals } = useSocioModals({
    source: 'familias',
  });

  const columns: TableColumn<FamiliaItem>[] = useMemo(
    () => [
      {
        key: 'nombres',
        header: t('familias.columna.nombres'),
        accessor: (r) => r.nombres,
        stickyLeft: true,
        minWidthClass: 'min-w-[190px]',
        render: (r) => <span className="font-medium text-[#18201B]">{r.nombres}</span>,
      },
      {
        key: 'activo',
        header: t('familias.columna.activo'),
        accessor: (r) => r.activo,
        render: (r) => (
          <span className={r.activo === 'Sí' ? 'text-[#1B5E3F] font-medium' : 'text-[#66736A]'}>
            {r.activo}
          </span>
        ),
      },
      {
        key: 'rama',
        header: t('familias.columna.rama'),
        accessor: (r) => r.rama,
      },
      {
        key: 'unidad',
        header: t('familias.columna.unidad'),
        accessor: (r) => resolveOptionName(lists?.unidades, r.unidad),
        minWidthClass: 'min-w-[150px]',
      },
      {
        key: 'posicion',
        header: t('familias.columna.posicion'),
        accessor: (r) => r.posicion,
      },
      {
        key: 'responsableUnico',
        header: t('familias.columna.respUnico'),
        accessor: (r) =>
          r.posicion === 'Adulto' || r.posicion === 'Dirigente'
            ? 'No aplica'
            : r.responsableUnico,
      },
      {
        key: 'responsablesSeparados',
        header: t('familias.columna.respSeparados'),
        accessor: (r) =>
          r.posicion === 'Adulto' || r.posicion === 'Dirigente'
            ? 'No aplica'
            : r.responsablesSeparados,
      },
      // Responsable 1
      {
        key: 'r1Rol',
        header: t('familias.columna.r1Rol'),
        accessor: (r) => r.r1?.rol ?? '',
        minWidthClass: 'min-w-[140px]',
      },
      {
        key: 'r1Nombres',
        header: t('familias.columna.r1Nombres'),
        accessor: (r) => r.r1?.nombres ?? '',
        minWidthClass: 'min-w-[180px]',
      },
      {
        key: 'r1Dni',
        header: t('familias.columna.r1Dni'),
        accessor: (r) => r.r1?.dni ?? '',
        tabular: true,
      },
      {
        key: 'r1Telefono',
        header: t('familias.columna.r1Telefono'),
        accessor: (r) => r.r1?.telefono ?? '',
        tabular: true,
        render: (r) =>
          r.r1?.telefono ? (
            <a
              href={`tel:${r.r1.telefono}`}
              className="text-[#1B5E3F] hover:underline font-mono tabular-nums"
            >
              {r.r1.telefono}
            </a>
          ) : (
            ''
          ),
      },
      {
        key: 'r1Direccion',
        header: t('familias.columna.r1Direccion'),
        accessor: (r) => r.r1?.direccion ?? '',
        minWidthClass: 'min-w-[160px]',
      },
      {
        key: 'r1Localidad',
        header: t('familias.columna.r1Localidad'),
        accessor: (r) => r.r1?.localidad ?? '',
        minWidthClass: 'min-w-[130px]',
      },
      // Responsable 2
      {
        key: 'r2Rol',
        header: t('familias.columna.r2Rol'),
        accessor: (r) => r.r2?.rol ?? '',
        minWidthClass: 'min-w-[120px]',
      },
      {
        key: 'r2Nombres',
        header: t('familias.columna.r2Nombres'),
        accessor: (r) => r.r2?.nombres ?? '',
        minWidthClass: 'min-w-[180px]',
      },
      {
        key: 'r2Dni',
        header: t('familias.columna.r2Dni'),
        accessor: (r) => r.r2?.dni ?? '',
        tabular: true,
      },
      {
        key: 'r2Telefono',
        header: t('familias.columna.r2Telefono'),
        accessor: (r) => r.r2?.telefono ?? '',
        tabular: true,
        render: (r) =>
          r.r2?.telefono ? (
            <a
              href={`tel:${r.r2.telefono}`}
              className="text-[#1B5E3F] hover:underline font-mono tabular-nums"
            >
              {r.r2.telefono}
            </a>
          ) : (
            ''
          ),
      },
      {
        key: 'r2Direccion',
        header: t('familias.columna.r2Direccion'),
        accessor: (r) => r.r2?.direccion ?? '',
        minWidthClass: 'min-w-[160px]',
      },
      {
        key: 'r2Localidad',
        header: t('familias.columna.r2Localidad'),
        accessor: (r) => r.r2?.localidad ?? '',
        minWidthClass: 'min-w-[130px]',
      },
    ],
    [lists, t]
  );

  const rowActions: RowAction<FamiliaItem>[] = useMemo(
    () => [
      {
        label: t('familias.accion.verFicha'),
        onClick: (row) => void openDetail(row.idSocio),
      },
    ],
    [openDetail, t]
  );

  const renderMobileCard = useCallback(
    (row: FamiliaItem, actionMenu: React.ReactNode) => {
      const unidadNombre = resolveOptionName(lists?.unidades, row.unidad);
      const isAdultoODirigente =
        row.posicion === 'Adulto' || row.posicion === 'Dirigente';

      return (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-semibold text-[#18201B] leading-snug">
                {row.nombres}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#55635A]">
                <span>
                  {t('familias.columna.activo')}:{' '}
                  <strong
                    className={
                      row.activo === 'Sí'
                        ? 'text-[#1B5E3F] font-medium'
                        : 'text-[#66736A] font-medium'
                    }
                  >
                    {row.activo}
                  </strong>
                </span>
                <span>{unidadNombre}</span>
                <span>{row.posicion}</span>
              </div>
            </div>
            {actionMenu}
          </div>

          <div className="pt-2.5 border-t border-[#EEF1EE] space-y-2.5">
            {!row.r1 && !row.r2 ? (
              <p className="text-xs text-[#66736A]">{t('familias.tarjeta.sinResp')}</p>
            ) : (
              <>
                {row.r1 && (
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-[#1B5E3F]">
                      {isAdultoODirigente
                        ? t('familias.tarjeta.contactoEmergencia', {
                            rol: row.r1.rol || t('socios.detalle.respContactoFallback'),
                          })
                        : t('familias.tarjeta.responsable1', { rol: row.r1.rol })}
                    </div>
                    <div className="text-[#18201B] font-medium">{row.r1.nombres}</div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#55635A]">
                      {row.r1.dni && (
                        <span className="font-mono tabular-nums">
                          {t('socios.columna.dni')} {row.r1.dni}
                        </span>
                      )}
                      {row.r1.telefono && (
                        <a
                          href={`tel:${row.r1.telefono}`}
                          className="inline-flex items-center gap-1 text-[#1B5E3F] font-mono tabular-nums font-medium hover:underline py-0.5"
                        >
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span>{row.r1.telefono}</span>
                        </a>
                      )}
                    </div>
                    {(row.r1.direccion || row.r1.localidad) && (
                      <div className="text-[#5B6860]">
                        {[row.r1.direccion, row.r1.localidad].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {row.r2 && (
                  <div className="pt-2 border-t border-[#F1F4F1] space-y-1 text-xs">
                    <div className="font-semibold text-[#1B5E3F]">
                      {t('familias.tarjeta.responsable2', { rol: row.r2.rol })}
                    </div>
                    <div className="text-[#18201B] font-medium">{row.r2.nombres}</div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#55635A]">
                      {row.r2.dni && (
                        <span className="font-mono tabular-nums">
                          {t('socios.columna.dni')} {row.r2.dni}
                        </span>
                      )}
                      {row.r2.telefono && (
                        <a
                          href={`tel:${row.r2.telefono}`}
                          className="inline-flex items-center gap-1 text-[#1B5E3F] font-mono tabular-nums font-medium hover:underline py-0.5"
                        >
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span>{row.r2.telefono}</span>
                        </a>
                      )}
                    </div>
                    {(row.r2.direccion || row.r2.localidad) && (
                      <div className="text-[#5B6860]">
                        {[row.r2.direccion, row.r2.localidad].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      );
    },
    [lists, t]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            {t('familias.titulo')}
          </h1>
          <p className="text-sm text-[#55635A]">{t('familias.subtitulo')}</p>
        </div>

        <button
          type="button"
          disabled={loading || refreshing || isReadOnly}
          title={disabledTooltip}
          onClick={() => void fetchFamilias(true, true)}
          className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#55635A] ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Actualizando...' : 'Actualizar'}</span>
        </button>
      </div>

      <OfflineDataBanner savedAt={familiasSavedAt} />

      {successMessage && (
        <SuccessBanner message={successMessage} onDismiss={dismissSuccess} />
      )}

      <DataTable
        data={items}
        columns={columns}
        getRowKey={(r) => r.idSocio}
        actions={rowActions}
        loading={loading}
        error={error}
        onRetry={() => void fetchFamilias(true, true)}
        searchPlaceholder={t('familias.buscar')}
        emptyTitle={t('familias.vacio.titulo')}
        emptyDescription={t('familias.vacio.desc')}
        renderMobileCard={renderMobileCard}
      />

      {modals}
    </div>
  );
};
