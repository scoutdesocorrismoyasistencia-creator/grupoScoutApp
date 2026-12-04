import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { call } from '../../services/api';
import { ApiError, type HistoricoModulo, type HistoricoResponse } from '../../types';
import { formatDateDisplay } from '../../utils/format';
import { DataTable, type TableColumn } from './DataTable';
import { Modal } from './Modal';

interface HistoricoModalProps {
  open: boolean;
  onClose: () => void;
  modulo: HistoricoModulo;
  titulo: string;
  rama?: string;
  unidad?: string;
}

export const HistoricoModal: React.FC<HistoricoModalProps> = ({
  open,
  onClose,
  modulo,
  titulo,
  rama = '',
  unidad = '',
}) => {
  const [data, setData] = useState<HistoricoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistorico = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoading(true);
      setError(null);
      try {
        const filtros: Record<string, string> = {};
        if (rama) filtros.rama = rama;
        if (unidad) filtros.unidad = unidad;

        const res = await call<HistoricoResponse>('getHistorico', {
          modulo,
          filtros,
        });
        if (!isCancelled?.()) {
          setData(res);
        }
      } catch (err) {
        if (!isCancelled?.()) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'No se pudo cargar el historial de cambios.'
          );
        }
      } finally {
        if (!isCancelled?.()) {
          setLoading(false);
        }
      }
    },
    [modulo, rama, unidad]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void loadHistorico(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [open, loadHistorico]);

  const columns = useMemo<TableColumn<Record<string, string | number | null>>[]>(() => {
    if (!data?.columnas) return [];
    return data.columnas.map((colName) => {
      const lower = colName.toLowerCase();
      const isDateCol = lower.includes('fecha');
      return {
        key: colName,
        header: colName,
        tabular: isDateCol || lower.includes('dni') || lower.includes('presentes'),
        accessor: (row) => {
          const val = row[colName];
          if (val === null || val === undefined || val === '') return '—';
          if (isDateCol && typeof val === 'string') {
            return formatDateDisplay(val);
          }
          return val;
        },
      };
    });
  }, [data]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Histórico — ${titulo}`}
      subtitle="Registro de versiones anteriores en modo solo lectura."
      size="xl"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] rounded-md hover:bg-[#F3F5F3] transition-colors cursor-pointer"
        >
          Cerrar
        </button>
      }
    >
      <DataTable
        data={data?.filas ?? []}
        columns={columns}
        getRowKey={(_, idx) => `hist-${idx}`}
        loading={loading}
        error={error}
        onRetry={() => void loadHistorico()}
        searchPlaceholder="Buscar en el histórico..."
        emptyTitle="Sin versiones registradas"
        emptyDescription="No existen modificaciones históricas para los filtros actuales."
      />
    </Modal>
  );
};
