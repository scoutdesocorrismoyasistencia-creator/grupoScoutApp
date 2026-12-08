import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { call } from '../services/api';
import {
  ApiError,
  type AsistenciaSocioActividadItem,
  type AsistenciasSocioResponse,
} from '../types';
import { formatDateDisplay, resolveOptionName } from '../utils/format';
import { DataTable, type TableColumn } from './ui/DataTable';
import { ErrorBanner, FormField, TextInput } from './ui/FormControls';
import { Modal } from './ui/Modal';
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
  const { lists } = useAuth();
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [data, setData] = useState<AsistenciasSocioResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [periodoError, setPeriodoError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPeriodoError(null);

    const params: Record<string, unknown> = { idSocio, rama };
    if (desde) params.desde = desde;
    if (hasta) params.hasta = hasta;

    call<AsistenciasSocioResponse>('getAsistenciasSocio', params)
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

  const sortedItems = useMemo(() => {
    const raw = data?.items ?? [];
    return [...raw].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  }, [data?.items]);

  const summaryItems: StatItem[] = useMemo(
    () => [
      { label: 'Presentes', value: data?.resumen.presentes ?? '—', emphasis: true },
      { label: 'Justificados', value: data?.resumen.justificados ?? '—' },
      { label: 'Ausentes', value: data?.resumen.ausentes ?? '—' },
      { label: 'Sin registro', value: data?.resumen.sinRegistro ?? '—' },
      { label: 'Total', value: data?.resumen.total ?? '—' },
    ],
    [data]
  );

  const columns: TableColumn<AsistenciaSocioActividadItem>[] = useMemo(
    () => [
      {
        key: 'fecha',
        header: 'Fecha',
        accessor: (r) => formatDateDisplay(r.fecha),
        sortAccessor: (r) => r.fecha || '',
        tabular: true,
      },
      {
        key: 'tipo',
        header: 'Tipo de actividad',
        accessor: (r) => r.tipo || '—',
      },
      {
        key: 'detalle',
        header: 'Detalle',
        accessor: (r) => r.detalle || '—',
      },
      {
        key: 'unidad',
        header: 'Unidad',
        accessor: (r) => resolveOptionName(lists?.unidades, r.unidad),
      },
      {
        key: 'estado',
        header: 'Estado',
        accessor: (r) => r.estado || 'Sin registro',
        render: (r) => (
          <span className={getEstadoLabelClass(r.estado)}>
            {r.estado || 'Sin registro'}
          </span>
        ),
      },
    ],
    [lists]
  );

  return (
    <div className="space-y-5">
      {data?.socio && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#55635A] bg-[#FAFBF9] border border-[#E5EAE5] rounded-lg px-3.5 py-2.5">
          <span>
            Rama: <strong className="text-[#18201B]">{data.socio.rama}</strong> · Unidad:{' '}
            <strong className="text-[#18201B]">
              {resolveOptionName(lists?.unidades, data.socio.unidad)}
            </strong>
          </span>
          {data.desde && data.hasta && (
            <span className="font-mono tabular-nums text-[#2A352E]">
              Período: {formatDateDisplay(data.desde)} a {formatDateDisplay(data.hasta)}
            </span>
          )}
        </div>
      )}

      <div className="bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg p-3.5 space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <FormField label="Período desde" htmlFor="asoc-desde">
            <TextInput
              id="asoc-desde"
              type="date"
              value={desde}
              hasError={Boolean(periodoError)}
              onChange={(e) => setDesde(e.target.value)}
            />
          </FormField>

          <FormField label="Período hasta" htmlFor="asoc-hasta">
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
              Año actual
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
          onRetry={() => setReloadTick((n) => n + 1)}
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
            searchPlaceholder="Buscar por tipo, detalle, unidad o estado..."
            emptyTitle="Sin actividades en el período"
            emptyDescription="No se encontraron actividades registradas para este socio en el período seleccionado."
            renderMobileCard={(row) => (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono tabular-nums text-[#55635A]">
                    {formatDateDisplay(row.fecha)}
                  </span>
                  <span className={`text-xs ${getEstadoLabelClass(row.estado)}`}>
                    {row.estado || 'Sin registro'}
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#18201B]">
                  {row.tipo || '—'}
                </div>
                <div className="text-xs text-[#55635A] space-y-0.5">
                  <div>
                    Unidad:{' '}
                    <span className="text-[#18201B]">
                      {resolveOptionName(lists?.unidades, row.unidad)}
                    </span>
                  </div>
                  {row.detalle && (
                    <div>
                      Detalle: <span className="text-[#18201B]">{row.detalle}</span>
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
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Asistencia de ${socioNombre || 'socio'}`}
      subtitle="Detalle de asistencia por actividad en modo solo lectura."
      size="xl"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
        >
          Cerrar
        </button>
      }
    >
      {open && idSocio && (
        <AsistenciasSocioModalBody idSocio={idSocio} rama={rama} />
      )}
    </Modal>
  );
};
