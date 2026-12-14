import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Clock,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useOutbox } from '../hooks/useOutbox';
import {
  OFFLINE_CONFLICT_MESSAGE,
  OFFLINE_DISABLED_TOOLTIP,
  REAUTH_DISABLED_TOOLTIP,
} from '../services/networkStatus';
import { discardOutboxItem, syncOutbox } from '../services/offlineSync';
import { formatDateDisplay, resolveOptionName } from '../utils/format';
import { Modal } from './ui/Modal';

interface OutboxReviewModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateAsistencias: () => void;
}

export const OutboxReviewModal: React.FC<OutboxReviewModalProps> = ({
  open,
  onClose,
  onNavigateAsistencias,
}) => {
  const { lists, isOfflineSession, openReauthModal, requestReauth } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const outbox = useOutbox();
  const [confirmDiscardId, setConfirmDiscardId] = useState<string | null>(null);
  const [discardingId, setDiscardingId] = useState<string | null>(null);

  const handleDiscard = async (id: string) => {
    setDiscardingId(id);
    try {
      await discardOutboxItem(id);
      setConfirmDiscardId(null);
    } finally {
      setDiscardingId(null);
    }
  };

  const canSyncItems = outbox.pendingCount + outbox.errorCount > 0;
  const needsReauth = isOfflineSession || outbox.syncNeedsReauth;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Planillas de asistencia pendientes"
      subtitle={
        outbox.totalCount > 0
          ? `${outbox.totalCount} planilla(s) guardada(s) en este dispositivo`
          : 'No hay planillas pendientes de sincronizar'
      }
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
          >
            Cerrar
          </button>
          {canSyncItems && needsReauth && !isOffline && (
            <button
              type="button"
              onClick={() => {
                onClose();
                if (isOfflineSession) {
                  openReauthModal();
                } else {
                  requestReauth();
                }
              }}
              className="min-h-[40px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-md cursor-pointer"
            >
              Iniciar sesión para sincronizar
            </button>
          )}
          {canSyncItems && !needsReauth && (
            <button
              type="button"
              disabled={isReadOnly || outbox.syncing}
              title={
                isReadOnly
                  ? isOffline
                    ? OFFLINE_DISABLED_TOOLTIP
                    : REAUTH_DISABLED_TOOLTIP
                  : undefined
              }
              onClick={() => void syncOutbox()}
              className="min-h-[40px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-55 text-white rounded-md inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${outbox.syncing ? 'animate-spin' : ''}`}
              />
              <span>
                {outbox.syncing ? 'Sincronizando...' : 'Sincronizar ahora'}
              </span>
            </button>
          )}
        </>
      }
    >
      {outbox.items.length === 0 ? (
        <div className="py-6 text-center text-sm text-[#55635A]">
          Todas las planillas de asistencia ya fueron sincronizadas o descartadas.
        </div>
      ) : (
        <div className="space-y-3">
          {outbox.items.map((item) => {
            const unidadNombre = resolveOptionName(
              lists?.unidades,
              item.payload.unidad
            );
            const presentesCount = item.payload.items.filter(
              (s) => s.presente
            ).length;
            const isConflict = item.status === 'conflict';
            const isError = item.status === 'error';
            const confirmingDiscard = confirmDiscardId === item.id;

            return (
              <div
                key={item.id}
                className={`rounded-lg border p-4 space-y-3 ${
                  isConflict
                    ? 'border-[#F59E0B] bg-[#FFFBEB]'
                    : isError
                      ? 'border-[#FECACA] bg-[#FEF2F2]'
                      : 'border-[#DCE2DC] bg-[#FAFBF9]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-[#18201B]">
                      {formatDateDisplay(item.payload.fecha)} · {item.payload.tipo}
                    </div>
                    <div className="text-xs text-[#55635A]">
                      {item.payload.rama} · {unidadNombre}
                      {item.payload.suspendida
                        ? ' · Actividad suspendida'
                        : ` · ${presentesCount}/${item.payload.items.length} presentes`}
                    </div>
                    {item.payload.detalle && (
                      <div className="text-xs text-[#5B6860]">
                        {item.payload.detalle}
                      </div>
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${
                      isConflict
                        ? 'bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/40'
                        : isError
                          ? 'bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5]'
                          : 'bg-[#E9EFEA] text-[#1B5E3F] border border-[#C6DFCF]'
                    }`}
                  >
                    {isConflict ? (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Requiere revisión</span>
                      </>
                    ) : isError ? (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Error al sincronizar</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        <span>Pendiente</span>
                      </>
                    )}
                  </span>
                </div>

                {isConflict && (
                  <p className="text-xs text-[#92400E] leading-relaxed">
                    {item.errorMessage || OFFLINE_CONFLICT_MESSAGE}
                  </p>
                )}

                {isError && item.errorMessage && (
                  <p className="text-xs text-[#991B1B] leading-relaxed">
                    {item.errorMessage}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateAsistencias();
                    }}
                    className="min-h-[34px] px-3 py-1 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CalendarCheck className="w-3.5 h-3.5 text-[#1B5E3F]" />
                    <span>Ver asistencias</span>
                  </button>

                  {confirmingDiscard ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={discardingId === item.id}
                        onClick={() => void handleDiscard(item.id)}
                        className="min-h-[34px] px-3 py-1 text-xs font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-md cursor-pointer"
                      >
                        Confirmar descarte
                      </button>
                      <button
                        type="button"
                        disabled={discardingId === item.id}
                        onClick={() => setConfirmDiscardId(null)}
                        className="min-h-[34px] px-2.5 py-1 text-xs font-medium bg-white border border-[#CBD3CC] text-[#47544C] rounded-md cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDiscardId(item.id)}
                      className="min-h-[34px] px-3 py-1 text-xs font-medium bg-white border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Descartar pendiente</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
};
