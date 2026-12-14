import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, WifiOff } from 'lucide-react';
import { GOOGLE_CLIENT_ID } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  checkRealConnectivity,
  renderGoogleSignInButton,
} from '../services/googleAuth';
import {
  markNetworkOffline,
  OFFLINE_LOGIN_REQUIRED_MESSAGE,
} from '../services/networkStatus';
import {
  getOfflineAuthSnapshot,
  isOfflineAuthSnapshotValid,
} from '../services/offlineDb';
import { ErrorBanner } from '../components/ui/FormControls';

export const LoginPage: React.FC = () => {
  const { loginWithToken, enterOfflineSession, loading, authError, t } = useAuth();
  const { isOffline } = useOnlineStatus();
  const gsiBtnRef = useRef<HTMLDivElement | null>(null);
  const [gsiReady, setGsiReady] = useState(false);

  useEffect(() => {
    if (!isOffline) return;
    let active = true;
    void getOfflineAuthSnapshot().then((snap) => {
      if (!active) return;
      if (isOfflineAuthSnapshotValid(snap)) {
        void enterOfflineSession();
      }
    });
    return () => {
      active = false;
    };
  }, [enterOfflineSession, isOffline]);

  useEffect(() => {
    if (isOffline) {
      setGsiReady(false);
      return;
    }

    let cancelled = false;

    const initButton = async () => {
      const el = gsiBtnRef.current;
      if (!el) return;

      const rendered = await renderGoogleSignInButton(
        el,
        GOOGLE_CLIENT_ID,
        (credential) => {
          void loginWithToken(credential);
        }
      );

      if (cancelled) return;

      if (rendered) {
        setGsiReady(true);
        return;
      }

      const reachable = await checkRealConnectivity(2500);
      if (cancelled) return;
      if (!reachable) {
        markNetworkOffline();
      }
    };

    void initButton();

    return () => {
      cancelled = true;
    };
  }, [isOffline, loginWithToken]);

  return (
    <main className="min-h-screen bg-[#F6F7F5] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-[#DCE2DC] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-4">
          <div className="flex flex-col items-center text-center gap-2.5">
            <img
              src="logo-grupo.png"
              alt={t('app.logoAlt')}
              className="h-28 w-auto object-contain"
            />
            <span className="text-sm font-semibold tracking-tight text-[#1B5E3F]">
              {t('app.titulo')}
            </span>
          </div>
          <div className="space-y-2 text-center sm:text-left">
            <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
              {t('login.titulo')}
            </h1>
            <p className="text-sm text-[#55635A] leading-relaxed">
              {t('login.descripcion')}
            </p>
          </div>
        </div>

        {!isOffline && authError && <ErrorBanner message={authError} />}

        {isOffline ? (
          <div className="rounded-lg border border-[#F59E0B]/40 bg-[#FFFBEB] px-3.5 py-3 text-sm text-[#92400E] flex items-start gap-2.5">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
            <span>{OFFLINE_LOGIN_REQUIRED_MESSAGE}</span>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div
              ref={gsiBtnRef}
              className={`flex justify-center min-h-[44px] ${
                loading ? 'opacity-60 pointer-events-none' : ''
              }`}
            />
            {loading ? (
              <p className="text-xs text-center text-[#5B6860]">
                {t('login.verificando')}
              </p>
            ) : (
              !gsiReady && (
                <p className="text-xs text-center text-[#5B6860]">
                  {t('login.cargandoGoogle')}
                </p>
              )
            )}
          </div>
        )}

        <div className="pt-4 border-t border-[#E6EAE6] flex items-start gap-2.5 text-xs text-[#5B6860] leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[#1B5E3F] shrink-0 mt-0.5" />
          <span>{t('login.avisoSeguridad')}</span>
        </div>
      </div>
    </main>
  );
};
