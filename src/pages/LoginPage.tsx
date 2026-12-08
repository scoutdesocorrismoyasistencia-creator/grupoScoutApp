import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { GOOGLE_CLIENT_ID } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { ErrorBanner } from '../components/ui/FormControls';

export const LoginPage: React.FC = () => {
  const { loginWithToken, loading, authError, t } = useAuth();
  const gsiBtnRef = useRef<HTMLDivElement | null>(null);
  const [gsiReady, setGsiReady] = useState(false);

  useEffect(() => {
    const tryInit = () => {
      const gId = window.google?.accounts?.id;
      if (!gId || !gsiBtnRef.current) return false;
      gId.initialize({
        client_id: GOOGLE_CLIENT_ID,
        auto_select: false,
        callback: (resp) => {
          if (resp.credential) {
            void loginWithToken(resp.credential);
          }
        },
      });
      gsiBtnRef.current.innerHTML = '';
      gId.renderButton(gsiBtnRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        locale: 'es_419',
        width: 320,
      });
      setGsiReady(true);
      return true;
    };

    if (tryInit()) return;
    const timer = window.setInterval(() => {
      if (tryInit()) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [loginWithToken]);

  return (
    <main className="min-h-screen bg-[#F6F7F5] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-[#DCE2DC] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-4">
          <div className="flex flex-col items-center text-center gap-2.5">
            <img
              src="logo-grupo.png"
              alt={'Escudo del Grupo Scout N°\u00A015'}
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

        {authError && <ErrorBanner message={authError} />}

        <div className="space-y-3 pt-1">
          <div
            ref={gsiBtnRef}
            className={`flex justify-center min-h-[44px] ${
              loading ? 'opacity-60 pointer-events-none' : ''
            }`}
          />
          {loading ? (
            <p className="text-xs text-center text-[#5B6860]">
              Verificando acceso...
            </p>
          ) : (
            !gsiReady && (
              <p className="text-xs text-center text-[#5B6860]">
                Cargando acceso con Google...
              </p>
            )
          )}
        </div>

        <div className="pt-4 border-t border-[#E6EAE6] flex items-start gap-2.5 text-xs text-[#5B6860] leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[#1B5E3F] shrink-0 mt-0.5" />
          <span>
            La sesión se mantiene únicamente en memoria y no guarda datos personales en el navegador.
          </span>
        </div>
      </div>
    </main>
  );
};
