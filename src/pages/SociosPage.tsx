import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { History, Plus, RefreshCw } from 'lucide-react';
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
  type ListSociosResponse,
  type SocioSummary,
} from '../types';
import { resolveOptionName } from '../utils/format';
import { DataTable, type RowAction, type TableColumn } from '../components/ui/DataTable';
import { SuccessBanner } from '../components/ui/FormControls';
import { HistoricoModal } from '../components/ui/HistoricoModal';
import { OfflineDataBanner } from '../components/ui/OfflineDataBanner';
import { StatCards, type StatItem } from '../components/ui/StatCards';
import { buildExtraTableColumns, getCamposForTabla } from '../components/ExtraFields';
import { useSocioModals } from '../components/SocioModals';

interface SociosPageProps {
  initialSocioId?: string | null;
  onConsumeInitialSocio?: () => void;
}

export const SociosPage: React.FC<SociosPageProps> = ({
  initialSocioId,
  onConsumeInitialSocio,
}) => {
  const { session, lists, configCampos, t } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const disabledTooltip = isOffline
    ? OFFLINE_DISABLED_TOOLTIP
    : isReadOnly
      ? REAUTH_DISABLED_TOOLTIP
      : undefined;
  const sociosSavedAt = useQuerySavedAt('listSocios', {});
  const [data, setData] = useState<ListSociosResponse | null>(
    () => getCached<ListSociosResponse>('listSocios', {}) ?? null
  );
  const [loading, setLoading] = useState<boolean>(
    () => getCached<ListSociosResponse>('listSocios', {}) === undefined
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historicoOpen, setHistoricoOpen] = useState(false);
  const [historicoSocioId, setHistoricoSocioId] = useState<string>('');
  const [historicoFromMenu, setHistoricoFromMenu] = useState(false);

  const fetchSocios = useCallback(
    async (forceRefresh = false, invalidateOwn = false) => {
      if (!forceRefresh) {
        const cached = getCached<ListSociosResponse>('listSocios', {});
        if (cached !== undefined) {
          setData(cached);
          setLoading(false);
          setError(null);
          return;
        }
      }

      if (invalidateOwn) {
        invalidateCachePrefixes(['listSocios', 'getSocio']);
      }
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await call<ListSociosResponse>(
          'listSocios',
          {},
          { forceRefresh }
        );
        setData(res);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'No se pudo cargar la lista de socios.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchSocios();
  }, [fetchSocios]);

  useCacheInvalidation(['listSocios'], () => {
    void fetchSocios(true, false);
  });

  const { openDetail, openNewForm, successMessage, dismissSuccess, modals } =
    useSocioModals({
      source: 'socios',
    });

  useEffect(() => {
    if (initialSocioId) {
      void openDetail(initialSocioId);
      onConsumeInitialSocio?.();
    }
  }, [initialSocioId, openDetail, onConsumeInitialSocio]);

  const statItems: StatItem[] = useMemo(
    () => [
      {
        label: t('socios.cartel.totalSocios'),
        value: data?.totales.socios ?? '—',
        emphasis: true,
      },
      { label: t('socios.cartel.asegurados'), value: data?.totales.asegurados ?? '—' },
    ],
    [data, t]
  );

  const columns: TableColumn<SocioSummary>[] = useMemo(
    () => [
      {
        key: 'activo',
        header: t('socios.columna.activo'),
        accessor: (r) => r.activo,
        render: (r) => (
          <span className={r.activo === 'Sí' ? 'text-[#1B5E3F] font-medium' : 'text-[#66736A]'}>
            {r.activo}
          </span>
        ),
      },
      {
        key: 'nombres',
        header: t('socios.columna.nombres'),
        accessor: (r) => r.nombres,
      },
      {
        key: 'dni',
        header: t('socios.columna.dni'),
        accessor: (r) => r.dni,
        tabular: true,
      },
      {
        key: 'rama',
        header: t('socios.columna.rama'),
        accessor: (r) => r.rama,
      },
      {
        key: 'unidad',
        header: t('socios.columna.unidad'),
        accessor: (r) => resolveOptionName(lists?.unidades, r.unidad),
      },
      {
        key: 'edad',
        header: t('socios.columna.edad'),
        accessor: (r) => r.edad,
        align: 'right',
        tabular: true,
      },
      {
        key: 'posicion',
        header: t('socios.columna.posicion'),
        accessor: (r) => r.posicion,
      },
      {
        key: 'seguro',
        header: t('socios.columna.seguro'),
        accessor: (r) => r.seguro,
        render: (r) => (
          <span className={r.seguro === 'Sí' ? 'text-[#18201B]' : 'text-[#B91C1C] font-medium'}>
            {r.seguro}
          </span>
        ),
      },
      ...buildExtraTableColumns<SocioSummary>(
        getCamposForTabla(configCampos, 'socios'),
        (r) => r.extras
      ),
    ],
    [lists, configCampos, t]
  );

  const canVerHistorico = session?.permisos.historico?.socios !== false;

  const rowActions: RowAction<SocioSummary>[] = useMemo(
    () => [
      {
        label: t('socios.accion.verFicha'),
        onClick: (row) => void openDetail(row.id),
      },
      {
        label: t('socios.accion.verHistorico'),
        visible: () => canVerHistorico,
        onClick: (row) => {
          setHistoricoSocioId(row.id);
          setHistoricoFromMenu(true);
          setHistoricoOpen(true);
        },
      },
    ],
    [openDetail, canVerHistorico, t]
  );

  const historicoSociosOptions = useMemo(
    () => (data?.items ?? []).map((s) => ({ id: s.id, nombres: s.nombres })),
    [data?.items]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            {t('socios.titulo')}
          </h1>
          <p className="text-sm text-[#55635A]">{t('socios.subtitulo')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loading || refreshing || isReadOnly}
            title={disabledTooltip}
            onClick={() => void fetchSocios(true, true)}
            className="min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#55635A] ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Actualizando...' : 'Actualizar'}</span>
          </button>
          {canVerHistorico && (
            <button
              type="button"
              onClick={() => {
                setHistoricoSocioId('');
                setHistoricoFromMenu(false);
                setHistoricoOpen(true);
              }}
              className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <History className="w-4 h-4 text-[#55635A]" />
              <span>{t('historico.boton.ver')}</span>
            </button>
          )}
          {session?.permisos.socios.crear && (
            <button
              type="button"
              disabled={isReadOnly}
              title={disabledTooltip}
              onClick={openNewForm}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-55 disabled:cursor-not-allowed text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('socios.boton.nuevo')}</span>
            </button>
          )}
        </div>
      </div>

      <OfflineDataBanner savedAt={sociosSavedAt} />

      {successMessage && (
        <SuccessBanner message={successMessage} onDismiss={dismissSuccess} />
      )}

      <StatCards items={statItems} columns={2} />

      <DataTable
        data={data?.items ?? []}
        columns={columns}
        getRowKey={(r) => r.id}
        actions={rowActions}
        loading={loading}
        error={error}
        onRetry={() => void fetchSocios(true, true)}
        searchPlaceholder={t('socios.buscar')}
        emptyTitle={t('socios.vacio.titulo')}
        emptyDescription={t('socios.vacio.desc')}
      />

      {modals}

      <HistoricoModal
        open={historicoOpen}
        onClose={() => setHistoricoOpen(false)}
        modulo="socios"
        titulo={t('socios.historicoTitulo')}
        initialIdSocio={historicoSocioId}
        showSocioFilter={historicoFromMenu}
        sociosOptions={historicoSociosOptions}
      />
    </div>
  );
};
