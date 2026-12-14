import { useSyncExternalStore } from 'react';
import { isAppOnline, subscribeNetworkStatus } from '../services/networkStatus';

export function useOnlineStatus(): { isOnline: boolean; isOffline: boolean } {
  const isOnline = useSyncExternalStore(
    subscribeNetworkStatus,
    isAppOnline,
    () => true
  );
  return { isOnline, isOffline: !isOnline };
}
