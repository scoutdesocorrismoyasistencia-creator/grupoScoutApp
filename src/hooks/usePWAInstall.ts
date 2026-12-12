import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let appInstalled = false;
let listenersInitialized = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  for (const listener of Array.from(subscribers)) {
    listener();
  }
}

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function ensureGlobalListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    appInstalled = true;
    deferredInstallPrompt = null;
    notifySubscribers();
  });
}

ensureGlobalListeners();

export function usePWAInstall() {
  const [, setTick] = useState(0);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => checkStandalone());

  useEffect(() => {
    ensureGlobalListeners();

    const sync = () => {
      setIsStandalone(checkStandalone());
      setTick((n) => n + 1);
    };

    subscribers.add(sync);

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const onMediaChange = () => sync();
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onMediaChange);
    }

    return () => {
      subscribers.delete(sync);
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', onMediaChange);
      }
    };
  }, []);

  const canInstall =
    Boolean(deferredInstallPrompt) && !appInstalled && !isStandalone;

  const promptInstall = useCallback(async () => {
    const event = deferredInstallPrompt;
    if (!event) return;

    deferredInstallPrompt = null;
    notifySubscribers();

    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      // Ignorar si el navegador cancela el diálogo nativo
    }
  }, []);

  return {
    canInstall,
    promptInstall,
  };
}
