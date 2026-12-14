import { useSyncExternalStore } from 'react';
import {
  isAppOnline,
  isOfflineSessionMode,
  subscribeNetworkStatus,
} from '../services/networkStatus';

export function useOnlineStatus(): {
  isOnline: boolean;
  isOffline: boolean;
  isReadOnly: boolean;
} {
  const isOnline = useSyncExternalStore(
    subscribeNetworkStatus,
    isAppOnline,
    () => true
  );
  const offlineSession = useSyncExternalStore(
    subscribeNetworkStatus,
    isOfflineSessionMode,
    () => false
  );
  const isOffline = !isOnline;
  return {
    isOnline,
    isOffline,
    isReadOnly: isOffline || offlineSession,
  };
}
