import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { call } from '../services/api';
import {
  ApiError,
  type AltaRecienteItem,
  type InicioData,
  type PageId,
  type RegistroSinCompletarItem,
} from '../types';
import { formatDateDisplay } from '../utils/format';
import { DataTable, type RowAction, type TableColumn } from '../components/ui/DataTable';
import { ErrorBanner } from '../components/ui/FormControls';
import { StatCards, type StatItem } from '../components/ui/StatCards';

interface InicioPageProps {
  onNavigateToSocio?: (idSocio: string) => void;
  onNavigate?: (page: PageId) => void;
}

export const InicioPage: React.FC<InicioPageProps> = ({
  onNavigateToSocio,
}) => {
  const { session, t } = useAuth();
  const [data, setData] = useState<InicioData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'altas' | 'sinCompletar'>('altas');

  const fetchInicio = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await call<InicioData>('getInicio', {});
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cargar el resumen inicial.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchInicio();
  }, [fetchInicio]);

  const statItems: StatItem[] = useMemo(
    () => [
      { label: 'Total socios', value: data?.totales.socios ?? '—', emphasis: true },
      { label: 'Beneficiarios', value: data?.totales.beneficiarios ?? '—' },
      { label: 'Dirigentes', value: data?.totales.dirigentes ?? '—' },
      { label: 'Ayudantes', value: data?.totales.ayudantes ?? '—' },
      { label: 'Altas recientes (30 días)', value: data?.totales.altasRecientes ?? '—' },
    ],
    [data]
  );

  const altasColumns: TableColumn<AltaRecienteItem>[] = useMemo(
    () => [
      {
        key: 'nombres',
        header: 'Nombres y Apellidos',
        accessor: (r) => r.nombres,
      },
      {
        key: 'posicion',
        header: 'Posición',
        accessor: (r) => r.posicion,
      },
      {
        key: 'rama',
        header: 'Rama',
        accessor: (r) => r.rama,
      },
      {
        key: 'fechaAlta',
        header: 'Fecha de alta',
        accessor: (r) => formatDateDisplay(r.fechaAlta),
        tabular: true,
      },
    ],
    []
  );

  const sinCompletarColumns: TableColumn<RegistroSinCompletarItem>[] = useMemo(
    () => [
      {
        key: 'nombres',
        header: 'Nombres y Apellidos',
        accessor: (r) => r.nombres,
      },
      {
        key: 'motivo',
        header: 'Motivo pendiente',
        accessor: (r) => r.motivo,
      },
    ],
    []
  );

  const canVerSocios = Boolean(session?.permisos.socios.ver);

  const altasActions: RowAction<AltaRecienteItem>[] = useMemo(
    () =>
      canVerSocios && onNavigateToSocio
        ? [
            {
              label: 'Ver ficha del socio',
              onClick: (row) => onNavigateToSocio(row.idSocio),
            },
          ]
        : [],
    [canVerSocios, onNavigateToSocio]
  );

  const sinCompletarActions: RowAction<RegistroSinCompletarItem>[] = useMemo(
    () =>
      canVerSocios && onNavigateToSocio
        ? [
            {
              label: 'Completar en Socios',
              onClick: (row) => onNavigateToSocio(row.idSocio),
            },
          ]
        : [],
    [canVerSocios, onNavigateToSocio]
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
          {t('inicio.bienvenida')} {session?.nickname || session?.nombres}
        </h1>
        <p className="text-sm text-[#55635A]">{t('inicio.subtitulo')}</p>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void fetchInicio()} />}

      <StatCards items={statItems} columns={5} />

      <section className="space-y-4">
        <div
          role="tablist"
          aria-label="Seguimiento de registros"
          className="inline-flex p-1 bg-[#EAEFEA] rounded-lg border border-[#DCE2DC]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'altas'}
            onClick={() => setActiveTab('altas')}
            className={`min-h-[38px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'altas'
                ? 'bg-white text-[#18201B] shadow-xs'
                : 'text-[#55635A] hover:text-[#18201B]'
            }`}
          >
            Altas recientes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sinCompletar'}
            onClick={() => setActiveTab('sinCompletar')}
            className={`min-h-[38px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'sinCompletar'
                ? 'bg-white text-[#18201B] shadow-xs'
                : 'text-[#55635A] hover:text-[#18201B]'
            }`}
          >
            Registros sin completar
          </button>
        </div>

        {activeTab === 'altas' ? (
          <DataTable
            data={data?.altasRecientes ?? []}
            columns={altasColumns}
            getRowKey={(r, idx) => `${r.idSocio}-${idx}`}
            actions={altasActions}
            loading={loading}
            searchPlaceholder="Buscar en altas recientes..."
            emptyTitle="No hay altas recientes"
            emptyDescription="No se registraron ingresos en los últimos 30 días."
          />
        ) : (
          <DataTable
            data={data?.sinCompletar ?? []}
            columns={sinCompletarColumns}
            getRowKey={(r, idx) => `${r.idSocio}-${idx}`}
            actions={sinCompletarActions}
            loading={loading}
            searchPlaceholder="Buscar en registros sin completar..."
            emptyTitle="Todos los registros están completos"
            emptyDescription="No hay fichas con datos faltantes en el padrón actual."
          />
        )}
      </section>
    </div>
  );
};
