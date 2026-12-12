import { useEffect, useRef } from 'react';
import { subscribeCacheInvalidation } from '../services/api';

/**
 * Subscribes a mounted (active) view to internal cache-invalidation events.
 * Only invokes `onInvalidated` if `clearAll` is true or at least one of
 * `watchedActions` is present in the invalidated prefix list.
 * Unmounted views are automatically unsubscribed and make zero network requests.
 */
export function useCacheInvalidation(
  watchedActions: readonly string[],
  onInvalidated: () => void
): void {
  const actionsRef = useRef(watchedActions);
  const callbackRef = useRef(onInvalidated);

  actionsRef.current = watchedActions;
  callbackRef.current = onInvalidated;

  useEffect(() => {
    return subscribeCacheInvalidation((event) => {
      if (
        event.clearAll ||
        actionsRef.current.some((action) => event.prefixes.includes(action))
      ) {
        callbackRef.current();
      }
    });
  }, []);
}
