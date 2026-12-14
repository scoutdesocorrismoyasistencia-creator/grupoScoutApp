import { useSyncExternalStore } from 'react';
import {
  getOutboxSnapshot,
  subscribeOutbox,
  type OutboxSnapshot,
} from '../services/offlineSync';

export function useOutbox(): OutboxSnapshot {
  return useSyncExternalStore(
    subscribeOutbox,
    getOutboxSnapshot,
    getOutboxSnapshot
  );
}
