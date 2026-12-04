import React, { useEffect, useRef, useState } from 'react';
import { Compass, ShieldCheck } from 'lucide-react';
import { GOOGLE_CLIENT_ID, USE_MOCK } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import type { MockPersonaKey } from '../types';
import { MOCK_PERSONA_OPTIONS } from '../components/MockPersonaSwitcher';
import { ErrorBanner, FormField, SelectInput } from '../components/ui/FormControls';

export const LoginPage: React.FC = () => {
  const { loginMock, loginWithToken, loading, authError, t } = useAuth();
  const [mockPersona, setMockPersona] = useState<MockPersonaKey>('jefe_grupo');
  const gsiBtnRef = useRef<HTMLDivElement | null>(null);
  const [gsiReady, setGsiReady] = useState(false);

  useEffect(() => {
    if (USE_MOCK) return;

    const tryInit = () => {
      const gId = window.google?.accounts?.id;
      if (!gId || !gsiBtnRef.current) return false;
      gId.initialize({
        client_id: GOOGLE_CLIENT_ID,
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
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-[#1B5E3F]">
            <Compass className="w-5 h-5" />
            <span className="text-sm font-semibold tracking-tight">
              {t('app.titulo')}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            {t('login.titulo')}
          </h1>
          <p className="text-sm text-[#55635A] leading-relaxed">
            {t('login.descripcion')}
          </p>
        </div>

        {authError && <ErrorBanner message={authError} />}

        {USE_MOCK ? (
          <div className="space-y-4 pt-1">
            <FormField
              label="Probar como:"
              htmlFor="mock-persona-select"
              helpText="Podés cambiar de perfil en cualquier momento durante el modo prueba."
            >
              <SelectInput
                id="mock-persona-select"
                value={mockPersona}
                onChange={(e) => setMockPersona(e.target.value as MockPersonaKey)}
                disabled={loading}
              >
                {MOCK_PERSONA_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loginMock(mockPersona)}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{loading ? 'Ingresando...' : t('login.boton')}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div ref={gsiBtnRef} className="flex justify-center min-h-[44px]" />
            {!gsiReady && (
              <p className="text-xs text-center text-[#5B6860]">
                Cargando acceso con Google...
              </p>
            )}
          </div>
        )}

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
