import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCacheInvalidation } from '../../hooks/useCacheInvalidation';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useQuerySavedAt } from '../../hooks/useQuerySavedAt';
import { call, getCached, invalidateCachePrefixes } from '../../services/api';
import {
  OFFLINE_DISABLED_TOOLTIP,
  REAUTH_DISABLED_TOOLTIP,
} from '../../services/networkStatus';
import {
  ApiError,
  type HistoricoColumn,
  type HistoricoModulo,
  type HistoricoResponse,
} from '../../types';
import { formatDateDisplay } from '../../utils/format';
import { DataTable, type TableColumn } from './DataTable';
import { FormField, SelectInput, TextInput } from './FormControls';
import { Modal } from './Modal';
import { OfflineDataBanner } from './OfflineDataBanner';

export interface HistoricoSocioOption {
  id: string;
  nombres: string;
}

interface HistoricoModalProps {
  open: boolean;
  onClose: () => void;
  modulo: HistoricoModulo;
  titulo: string;
  rama?: string;
  unidad?: string;
  initialIdSocio?: string;
  showSocioFilter?: boolean;
  sociosOptions?: HistoricoSocioOption[];
}

function normalizeColumn(col: HistoricoColumn): { clave: string; titulo: string } {
  if (typeof col === 'string') {
    return { clave: col, titulo: col };
  }
  return { clave: col.clave, titulo: col.titulo };
}

const HistoricoModalBody: React.FC<{
  modulo: HistoricoModulo;
  rama: string;
  unidad: string;
  initialIdSocio: string;
  showSocioFilter: boolean;
  sociosOptions: HistoricoSocioOption[];
}> = ({ modulo, rama, unidad, initialIdSocio, showSocioFilter, sociosOptions }) => {
  const { t } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const disabledTooltip = isOffline
    ? OFFLINE_DISABLED_TOOLTIP
    : isReadOnly
      ? REAUTH_DISABLED_TOOLTIP
      : undefined;
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [idSocio, setIdSocio] = useState(initialIdSocio);
  const [reloadTick, setReloadTick] = useState(0);
  const forceNextRef = useRef(false);
  const invalidateOwnRef = useRef(false);

  const [data, setData] = useState<HistoricoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const filtros: Record<string, string> = {};
    if (rama) filtros.rama = rama;
    if (unidad) filtros.unidad = unidad;
    if (idSocio) filtros.idSocio = idSocio;
    if (desde) filtros.desde = desde;
    if (hasta) filtros.hasta = hasta;
    return { modulo, filtros };
  }, [modulo, rama, unidad, idSocio, desde, hasta]);
  const savedAt = useQuerySavedAt('getHistorico', queryParams);

  useEffect(() => {
    let cancelled = false;
    const forceRefresh = forceNextRef.current;
    forceNextRef.current = false;
    const invalidateOwn = invalidateOwnRef.current;
    invalidateOwnRef.current = false;

    const filtros: Record<string, string> = {};
    if (rama) filtros.rama = rama;
    if (unidad) filtros.unidad = unidad;
    if (idSocio) filtros.idSocio = idSocio;
    if (desde) filtros.desde = desde;
    if (hasta) filtros.hasta = hasta;

    const params = { modulo, filtros };

    if (!forceRefresh) {
      const cached = getCached<HistoricoResponse>('getHistorico', params);
      if (cached !== undefined) {
        setData(cached);
        setLoading(false);
        setError(null);
        return;
      }
    } else if (invalidateOwn) {
      invalidateCachePrefixes(['getHistorico']);
    }

    setLoading(true);
    setError(null);

    call<HistoricoResponse>('getHistorico', params, { forceRefresh })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'No se pudo cargar el historial de cambios.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [modulo, rama, unidad, idSocio, desde, hasta, reloadTick]);

  useCacheInvalidation(['getHistorico'], () => {
    forceNextRef.current = true;
    invalidateOwnRef.current = false;
    setReloadTick((n) => n + 1);
  });

  const handleRefresh = () => {
    forceNextRef.current = true;
    invalidateOwnRef.current = true;
    setReloadTick((n) => n + 1);
  };

  const columns = useMemo<TableColumn<Record<string, string | number | null>>[]>(() => {
    if (!data?.columnas) return [];
    return data.columnas.map((rawCol) => {
      const { clave, titulo } = normalizeColumn(rawCol);
      const lower = `${clave} ${titulo}`.toLowerCase();
      const isDateCol = lower.includes('fecha');
      return {
        key: clave,
        header: titulo,
        tabular: isDateCol || lower.includes('dni') || lower.includes('presentes'),
        accessor: (row) => {
          const val = row[clave];
          if (val === null || val === undefined || val === '') return '—';
          if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) {
            return formatDateDisplay(val);
          }
          return val;
        },
      };
    });
  }, [data]);

  return (
    <div className="space-y-4">
      <OfflineDataBanner savedAt={savedAt} />
      <div className="bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <FormField label={t('mensajesGenerales.filtro.desde')} htmlFor="hist-desde">
            <TextInput
              id="hist-desde"
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
            />
          </FormField>

          <FormField label={t('mensajesGenerales.filtro.hasta')} htmlFor="hist-hasta">
            <TextInput
              id="hist-hasta"
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
            />
          </FormField>

          {showSocioFilter && (
            <FormField label={t('historico.filtro.socioOpcional')} htmlFor="hist-socio">
              <SelectInput
                id="hist-socio"
                value={idSocio}
                onChange={(e) => setIdSocio(e.target.value)}
              >
                <option value="">{t('historico.filtro.todosSocios')}</option>
                {sociosOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombres}
                  </option>
                ))}
              </SelectInput>
            </FormField>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pb-0.5">
            {(desde || hasta || (showSocioFilter && idSocio)) ? (
              <button
                type="button"
                onClick={() => {
                  setDesde('');
                  setHasta('');
                  if (showSocioFilter) setIdSocio('');
                }}
                className="text-xs font-medium text-[#1B5E3F] hover:underline whitespace-nowrap cursor-pointer"
              >
                {t('historico.filtro.limpiar')}
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              disabled={loading || isReadOnly}
              title={disabledTooltip}
              onClick={handleRefresh}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#55635A] ${loading ? 'animate-spin' : ''}`}
              />
              <span>{loading ? 'Actualizando...' : 'Actualizar'}</span>
            </button>
          </div>
        </div>
      </div>

      {data?.truncado && (
        <div
          role="status"
          className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] rounded-lg px-4 py-3 flex items-center gap-2.5 text-sm"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706]" />
          <span>{t('historico.aviso.truncado')}</span>
        </div>
      )}

      <DataTable
        data={data?.filas ?? []}
        columns={columns}
        getRowKey={(_, idx) => `hist-${idx}`}
        loading={loading}
        error={error}
        onRetry={handleRefresh}
        searchPlaceholder={t('historico.buscar')}
        emptyTitle={t('historico.vacio.titulo')}
        emptyDescription={t('historico.vacio.desc')}
      />
    </div>
  );
};

export const HistoricoModal: React.FC<HistoricoModalProps> = ({
  open,
  onClose,
  modulo,
  titulo,
  rama = '',
  unidad = '',
  initialIdSocio = '',
  showSocioFilter = false,
  sociosOptions = [],
}) => {
  const { t } = useAuth();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('historico.modal.titulo', { titulo })}
      subtitle={t('historico.modal.subtitulo')}
      size="xl"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] rounded-md hover:bg-[#F3F5F3] transition-colors cursor-pointer"
        >
          {t('mensajesGenerales.boton.cerrar')}
        </button>
      }
    >
      {open && (
        <HistoricoModalBody
          modulo={modulo}
          rama={rama}
          unidad={unidad}
          initialIdSocio={initialIdSocio}
          showSocioFilter={showSocioFilter}
          sociosOptions={sociosOptions}
        />
      )}
    </Modal>
  );
};
