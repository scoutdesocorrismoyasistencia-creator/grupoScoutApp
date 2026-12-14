import React from 'react';
import { Lock, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { formatOfflineSavedAt } from '../../services/networkStatus';

interface OfflineDataBannerProps {
  savedAt?: number | null;
  className?: string;
}

export const OfflineDataBanner: React.FC<OfflineDataBannerProps> = ({
  savedAt,
  className = '',
}) => {
  const { isOffline, isReadOnly } = useOnlineStatus();

  if (!isReadOnly) return null;

  return (
    <div
      role="status"
      className={`bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] rounded-lg px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm ${className}`}
    >
      {isOffline ? (
        <WifiOff className="w-4 h-4 shrink-0 text-[#D97706]" />
      ) : (
        <Lock className="w-4 h-4 shrink-0 text-[#D97706]" />
      )}
      <span className="font-medium">
        {isOffline
          ? savedAt
            ? `Sin conexión · datos del ${formatOfflineSavedAt(savedAt)}`
            : 'Sin conexión · modo solo lectura'
          : savedAt
            ? `Modo solo lectura · datos del ${formatOfflineSavedAt(savedAt)} · iniciá sesión para editar o actualizar`
            : 'Modo solo lectura · iniciá sesión para editar o actualizar'}
      </span>
    </div>
  );
};
