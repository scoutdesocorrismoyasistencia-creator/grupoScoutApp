import { isAppOnline, markNetworkOffline, markNetworkOnline } from './networkStatus';

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let loadingPromise: Promise<boolean> | null = null;

export interface GsiPromptMomentNotification {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
  getDismissedReason?: () => string;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            auto_select?: boolean;
            callback: (resp: { credential?: string }) => void;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: Record<string, unknown>
          ) => void;
          prompt: (
            momentListener?: (notification: GsiPromptMomentNotification) => void
          ) => void;
          disableAutoSelect: () => void;
          cancel?: () => void;
        };
      };
    };
  }
}

export async function checkRealConnectivity(timeoutMs = 3000): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    markNetworkOffline();
    return false;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? window.setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const base = import.meta.env.BASE_URL || './';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    await fetch(`${normalizedBase}sw.js?_=${Date.now()}`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller?.signal,
    });
    markNetworkOnline();
    return true;
  } catch {
    markNetworkOffline();
    return false;
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}

export function loadGoogleGsiScript(timeoutMs = 5000): Promise<boolean> {
  if (window.google?.accounts?.id) {
    return Promise.resolve(true);
  }
  if (!isAppOnline()) {
    return Promise.resolve(false);
  }
  if (loadingPromise) {
    return loadingPromise;
  }

  loadingPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GSI_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.remove();
    }

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.clearInterval(poll);
      loadingPromise = null;
      resolve(ok);
    };

    const script = document.createElement('script');
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;

    script.onload = () => {
      if (window.google?.accounts?.id) {
        finish(true);
      }
    };

    script.onerror = () => {
      script.remove();
      finish(false);
    };

    const poll = window.setInterval(() => {
      if (window.google?.accounts?.id) {
        finish(true);
      }
    }, 100);

    const timer = window.setTimeout(() => {
      if (!window.google?.accounts?.id) {
        script.remove();
        finish(false);
      }
    }, timeoutMs);

    document.head.appendChild(script);
  });

  return loadingPromise;
}

export async function renderGoogleSignInButton(
  container: HTMLElement,
  clientId: string,
  onCredential: (credential: string) => void
): Promise<boolean> {
  const ready = await loadGoogleGsiScript();
  const gId = window.google?.accounts?.id;
  if (!ready || !gId) {
    return false;
  }

  gId.initialize({
    client_id: clientId,
    auto_select: false,
    callback: (resp) => {
      if (resp.credential) {
        onCredential(resp.credential);
      }
    },
  });

  container.innerHTML = '';
  gId.renderButton(container, {
    theme: 'outline',
    size: 'large',
    text: 'signin_with',
    shape: 'rectangular',
    locale: 'es_419',
    width: 320,
  });

  return true;
}

export async function attemptSilentGoogleLogin(
  clientId: string,
  timeoutMs = 4500
): Promise<string | null> {
  if (!isAppOnline()) return null;

  const ready = await loadGoogleGsiScript();
  const gId = window.google?.accounts?.id;
  if (!ready || !gId) {
    return null;
  }

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(token);
    };

    const timer = window.setTimeout(() => {
      try {
        gId.cancel?.();
      } catch {
        // ignore cancel errors
      }
      finish(null);
    }, timeoutMs);

    try {
      gId.initialize({
        client_id: clientId,
        auto_select: true,
        use_fedcm_for_prompt: true,
        callback: (resp) => {
          finish(resp.credential || null);
        },
      });

      gId.prompt((notification) => {
        if (settled) return;
        const notDisplayed = notification.isNotDisplayed?.() ?? false;
        const skipped = notification.isSkippedMoment?.() ?? false;
        const dismissed = notification.isDismissedMoment?.() ?? false;
        const reason = notification.getDismissedReason?.() ?? '';
        if (notDisplayed || skipped || (dismissed && reason !== 'credential_returned')) {
          finish(null);
        }
      });
    } catch {
      finish(null);
    }
  });
}
