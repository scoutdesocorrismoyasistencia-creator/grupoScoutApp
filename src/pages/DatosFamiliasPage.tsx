import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Phone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { call } from '../services/api';
import { ApiError, type FamiliaItem, type ListFamiliasResponse } from '../types';
import { resolveOptionName } from '../utils/format';
import { DataTable, type RowAction, type TableColumn } from '../components/ui/DataTable';
import { SuccessBanner } from '../components/ui/FormControls';
import { useSocioModals } from '../components/SocioModals';

export const DatosFamiliasPage: React.FC = () => {
  const { lists, t } = useAuth();
  const [items, setItems] = useState<FamiliaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchFamilias = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await call<ListFamiliasResponse>('listFamilias', {});
      setItems(res.items ?? []);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'No se pudieron cargar los datos familiares.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchFamilias();
  }, [fetchFamilias]);

  const { openDetail, successMessage, dismissSuccess, modals } = useSocioModals({
    source: 'familias',
    onSaved: fetchFamilias,
  });

  const columns: TableColumn<FamiliaItem>[] = useMemo(
    () => [
      {
        key: 'nombres',
        header: 'Nombres y Apellidos',
        accessor: (r) => r.nombres,
        stickyLeft: true,
        minWidthClass: 'min-w-[190px]',
        render: (r) => <span className="font-medium text-[#18201B]">{r.nombres}</span>,
      },
      {
        key: 'activo',
        header: 'Activo',
        accessor: (r) => r.activo,
        render: (r) => (
          <span className={r.activo === 'Sí' ? 'text-[#1B5E3F] font-medium' : 'text-[#66736A]'}>
            {r.activo}
          </span>
        ),
      },
      {
        key: 'rama',
        header: 'Rama',
        accessor: (r) => r.rama,
      },
      {
        key: 'unidad',
        header: 'Unidad',
        accessor: (r) => resolveOptionName(lists?.unidades, r.unidad),
        minWidthClass: 'min-w-[150px]',
      },
      {
        key: 'posicion',
        header: 'Posición',
        accessor: (r) => r.posicion,
      },
      {
        key: 'responsableUnico',
        header: 'Responsable Único',
        accessor: (r) =>
          r.posicion === 'Adulto' || r.posicion === 'Dirigente'
            ? 'No aplica'
            : r.responsableUnico,
      },
      {
        key: 'responsablesSeparados',
        header: 'Responsables Separados',
        accessor: (r) =>
          r.posicion === 'Adulto' || r.posicion === 'Dirigente'
            ? 'No aplica'
            : r.responsablesSeparados,
      },
      // Responsable 1
      {
        key: 'r1Rol',
        header: 'R1 · Rol',
        accessor: (r) => r.r1?.rol ?? '',
        minWidthClass: 'min-w-[140px]',
      },
      {
        key: 'r1Nombres',
        header: 'R1 · Nombres y Apellidos',
        accessor: (r) => r.r1?.nombres ?? '',
        minWidthClass: 'min-w-[180px]',
      },
      {
        key: 'r1Dni',
        header: 'R1 · DNI',
        accessor: (r) => r.r1?.dni ?? '',
        tabular: true,
      },
      {
        key: 'r1Telefono',
        header: 'R1 · Teléfono',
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
        header: 'R1 · Dirección',
        accessor: (r) => r.r1?.direccion ?? '',
        minWidthClass: 'min-w-[160px]',
      },
      {
        key: 'r1Localidad',
        header: 'R1 · Localidad',
        accessor: (r) => r.r1?.localidad ?? '',
        minWidthClass: 'min-w-[130px]',
      },
      // Responsable 2
      {
        key: 'r2Rol',
        header: 'R2 · Rol',
        accessor: (r) => r.r2?.rol ?? '',
        minWidthClass: 'min-w-[120px]',
      },
      {
        key: 'r2Nombres',
        header: 'R2 · Nombres y Apellidos',
        accessor: (r) => r.r2?.nombres ?? '',
        minWidthClass: 'min-w-[180px]',
      },
      {
        key: 'r2Dni',
        header: 'R2 · DNI',
        accessor: (r) => r.r2?.dni ?? '',
        tabular: true,
      },
      {
        key: 'r2Telefono',
        header: 'R2 · Teléfono',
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
        header: 'R2 · Dirección',
        accessor: (r) => r.r2?.direccion ?? '',
        minWidthClass: 'min-w-[160px]',
      },
      {
        key: 'r2Localidad',
        header: 'R2 · Localidad',
        accessor: (r) => r.r2?.localidad ?? '',
        minWidthClass: 'min-w-[130px]',
      },
    ],
    [lists]
  );

  const rowActions: RowAction<FamiliaItem>[] = useMemo(
    () => [
      {
        label: 'Ver ficha',
        onClick: (row) => void openDetail(row.idSocio),
      },
    ],
    [openDetail]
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
                  Activo:{' '}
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
              <p className="text-xs text-[#66736A]">Sin responsable cargado.</p>
            ) : (
              <>
                {row.r1 && (
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-[#1B5E3F]">
                      {isAdultoODirigente
                        ? `Contacto de emergencia (${row.r1.rol || 'Contacto'})`
                        : `Responsable 1 · ${row.r1.rol}`}
                    </div>
                    <div className="text-[#18201B] font-medium">{row.r1.nombres}</div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#55635A]">
                      {row.r1.dni && (
                        <span className="font-mono tabular-nums">DNI {row.r1.dni}</span>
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
                      Responsable 2 · {row.r2.rol}
                    </div>
                    <div className="text-[#18201B] font-medium">{row.r2.nombres}</div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#55635A]">
                      {row.r2.dni && (
                        <span className="font-mono tabular-nums">DNI {row.r2.dni}</span>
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
    [lists]
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
          {t('familias.titulo')}
        </h1>
        <p className="text-sm text-[#55635A]">{t('familias.subtitulo')}</p>
      </div>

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
        onRetry={() => void fetchFamilias()}
        searchPlaceholder="Buscar por nombre, DNI o responsable..."
        emptyTitle="No hay datos familiares para mostrar"
        emptyDescription="Probá ajustando la búsqueda o los filtros aplicados."
        renderMobileCard={renderMobileCard}
      />

      {modals}
    </div>
  );
};
