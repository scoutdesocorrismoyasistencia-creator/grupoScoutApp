import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCacheInvalidation } from '../hooks/useCacheInvalidation';
import { useQuerySavedAt } from '../hooks/useQuerySavedAt';
import { call, getCached, invalidateCachePrefixes } from '../services/api';
import {
  ApiError,
  type AsistenciaSocioActividadItem,
  type AsistenciasSocioResponse,
} from '../types';
import { formatDateDisplay, resolveOptionName } from '../utils/format';
import { DataTable, type TableColumn } from './ui/DataTable';
import { ErrorBanner, FormField, TextInput } from './ui/FormControls';
import { Modal } from './ui/Modal';
import { OfflineDataBanner } from './ui/OfflineDataBanner';
import { StatCards, type StatItem } from './ui/StatCards';

interface AsistenciasSocioModalProps {
  open: boolean;
  onClose: () => void;
  idSocio: string;
  socioNombre: string;
  rama: string;
}

function getEstadoLabelClass(estado: string): string {
  switch (estado) {
    case 'Presente':
      return 'text-[#1B5E3F] font-semibold';
    case 'Ausente':
      return 'text-[#B91C1C] font-semibold';
    case 'Ausente Justificado':
      return 'text-[#B45309] font-semibold';
    default:
      return 'text-[#5B6860] font-medium';
  }
}

const AsistenciasSocioModalBody: React.FC<{
  idSocio: string;
  rama: string;
}> = ({ idSocio, rama }) => {
  const { lists, t } = useAuth();
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const forceNextRef = useRef(false);
  const invalidateOwnRef = useRef(false);

  const [data, setData] = useState<AsistenciasSocioResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [periodoError, setPeriodoError] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const p: Record<string, unknown> = { idSocio, rama };
    if (desde) p.desde = desde;
    if (hasta) p.hasta = hasta;
    return p;
  }, [idSocio, rama, desde, hasta]);
  const savedAt = useQuerySavedAt('getAsistenciasSocio', queryParams);

  useEffect(() => {
    let cancelled = false;
    const forceRefresh = forceNextRef.current;
    forceNextRef.current = false;
    const invalidateOwn = invalidateOwnRef.current;
    invalidateOwnRef.current = false;

    const params: Record<string, unknown> = { idSocio, rama };
    if (desde) params.desde = desde;
    if (hasta) params.hasta = hasta;

    if (!forceRefresh) {
      const cached = getCached<AsistenciasSocioResponse>(
        'getAsistenciasSocio',
        params
      );
      if (cached !== undefined) {
        setData(cached);
        setLoading(false);
        setError(null);
        setPeriodoError(null);
        return;
      }
    } else if (invalidateOwn) {
      invalidateCachePrefixes(['getAsistenciasSocio']);
    }

    setLoading(true);
    setError(null);
    setPeriodoError(null);

    call<AsistenciasSocioResponse>('getAsistenciasSocio', params, {
      forceRefresh,
    })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError) {
          if (err.code === 'VALIDATION' && err.fields?.periodo) {
            setPeriodoError(err.fields.periodo);
          } else {
            setError(err.message);
          }
        } else {
          setError('No se pudo cargar el detalle de asistencias del socio.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [idSocio, rama, desde, hasta, reloadTick]);

  useCacheInvalidation(['getAsistenciasSocio'], () => {
    forceNextRef.current = true;
    invalidateOwnRef.current = false;
    setReloadTick((n) => n + 1);
  });

  const sortedItems = useMemo(() => {
    const raw = data?.items ?? [];
    return [...raw].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  }, [data?.items]);

  const summaryItems: StatItem[] = useMemo(
    () => [
      {
        label: t('asistencias.detalleSocio.resumenPresentes'),
        value: data?.resumen.presentes ?? '—',
        emphasis: true,
      },
      {
        label: t('asistencias.detalleSocio.resumenJustificados'),
        value: data?.resumen.justificados ?? '—',
      },
      {
        label: t('asistencias.detalleSocio.resumenAusentes'),
        value: data?.resumen.ausentes ?? '—',
      },
      {
        label: t('asistencias.detalleSocio.resumenSinRegistro'),
        value: data?.resumen.sinRegistro ?? '—',
      },
      {
        label: t('asistencias.detalleSocio.resumenTotal'),
        value: data?.resumen.total ?? '—',
      },
    ],
    [data, t]
  );

  const columns: TableColumn<AsistenciaSocioActividadItem>[] = useMemo(
    () => [
      {
        key: 'fecha',
        header: t('asistencias.detalleSocio.colFecha'),
        accessor: (r) => formatDateDisplay(r.fecha),
        sortAccessor: (r) => r.fecha || '',
        tabular: true,
      },
      {
        key: 'tipo',
        header: t('asistencias.detalleSocio.colTipo'),
        accessor: (r) => r.tipo || '—',
      },
      {
        key: 'detalle',
        header: t('asistencias.detalleSocio.colDetalle'),
        accessor: (r) => r.detalle || '—',
      },
      {
        key: 'unidad',
        header: t('asistencias.detalleSocio.colUnidad'),
        accessor: (r) => resolveOptionName(lists?.unidades, r.unidad),
      },
      {
        key: 'estado',
        header: t('asistencias.detalleSocio.colEstado'),
        accessor: (r) => r.estado || t('asistencias.detalleSocio.sinRegistroVal'),
        render: (r) => (
          <span className={getEstadoLabelClass(r.estado)}>
            {r.estado || t('asistencias.detalleSocio.sinRegistroVal')}
          </span>
        ),
      },
    ],
    [lists, t]
  );

  return (
    <div className="space-y-5">
      <OfflineDataBanner savedAt={savedAt} />
      {data?.socio && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#55635A] bg-[#FAFBF9] border border-[#E5EAE5] rounded-lg px-3.5 py-2.5">
          <span>
            {t('mensajesGenerales.filtro.rama')}:{' '}
            <strong className="text-[#18201B]">{data.socio.rama}</strong> ·{' '}
            {t('mensajesGenerales.filtro.unidad')}:{' '}
            <strong className="text-[#18201B]">
              {resolveOptionName(lists?.unidades, data.socio.unidad)}
            </strong>
          </span>
          {data.desde && data.hasta && (
            <span className="font-mono tabular-nums text-[#2A352E]">
              {t('asistencias.detalleSocio.periodoRango', {
                desde: formatDateDisplay(data.desde),
                hasta: formatDateDisplay(data.hasta),
              })}
            </span>
          )}
        </div>
      )}

      <div className="bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg p-3.5 space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <FormField label={t('mensajesGenerales.filtro.desde')} htmlFor="asoc-desde">
            <TextInput
              id="asoc-desde"
              type="date"
              value={desde}
              hasError={Boolean(periodoError)}
              onChange={(e) => setDesde(e.target.value)}
            />
          </FormField>

          <FormField label={t('mensajesGenerales.filtro.hasta')} htmlFor="asoc-hasta">
            <TextInput
              id="asoc-hasta"
              type="date"
              value={hasta}
              hasError={Boolean(periodoError)}
              onChange={(e) => setHasta(e.target.value)}
            />
          </FormField>

          <div className="pb-0.5">
            <button
              type="button"
              onClick={() => {
                setDesde('');
                setHasta('');
                setPeriodoError(null);
              }}
              className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-white border border-[#CBD3CC] text-[#1B5E3F] hover:bg-[#F3F5F3] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('asistencias.detalleSocio.anioActual')}
            </button>
          </div>
        </div>
        {periodoError && (
          <p role="alert" className="text-xs text-[#B91C1C]">
            {periodoError}
          </p>
        )}
      </div>

      {error ? (
        <ErrorBanner
          message={error}
          onRetry={() => {
            forceNextRef.current = true;
            invalidateOwnRef.current = true;
            setReloadTick((n) => n + 1);
          }}
        />
      ) : (
        <>
          <StatCards items={summaryItems} columns={5} />

          <DataTable
            data={sortedItems}
            columns={columns}
            getRowKey={(r, idx) => r.idActividad || `${r.fecha}-${idx}`}
            loading={loading}
            initialSort={{ key: 'fecha', dir: 'desc' }}
            searchPlaceholder={t('asistencias.detalleSocio.buscar')}
            emptyTitle={t('asistencias.detalleSocio.vacioTitulo')}
            emptyDescription={t('asistencias.detalleSocio.vacioDesc')}
            renderMobileCard={(row) => (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono tabular-nums text-[#55635A]">
                    {formatDateDisplay(row.fecha)}
                  </span>
                  <span className={`text-xs ${getEstadoLabelClass(row.estado)}`}>
                    {row.estado || t('asistencias.detalleSocio.sinRegistroVal')}
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#18201B]">
                  {row.tipo || '—'}
                </div>
                <div className="text-xs text-[#55635A] space-y-0.5">
                  <div>
                    {t('asistencias.detalleSocio.colUnidad')}:{' '}
                    <span className="text-[#18201B]">
                      {resolveOptionName(lists?.unidades, row.unidad)}
                    </span>
                  </div>
                  {row.detalle && (
                    <div>
                      {t('asistencias.detalleSocio.colDetalle')}:{' '}
                      <span className="text-[#18201B]">{row.detalle}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          />
        </>
      )}
    </div>
  );
};

export const AsistenciasSocioModal: React.FC<AsistenciasSocioModalProps> = ({
  open,
  onClose,
  idSocio,
  socioNombre,
  rama,
}) => {
  const { t } = useAuth();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('asistencias.detalleSocio.titulo', {
        nombre: socioNombre || t('asistencias.detalleSocio.nombreDefecto'),
      })}
      subtitle={t('asistencias.detalleSocio.subtitulo')}
      size="xl"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
        >
          {t('mensajesGenerales.boton.cerrar')}
        </button>
      }
    >
      {open && idSocio && (
        <AsistenciasSocioModalBody idSocio={idSocio} rama={rama} />
      )}
    </Modal>
  );
};
