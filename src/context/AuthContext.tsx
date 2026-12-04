import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { GOOGLE_CLIENT_ID, USE_MOCK } from '../config/constants';
import { call, registerReauthHandler, setAuthToken } from '../services/api';
import { getMockPersonaKey, setMockPersonaKey } from '../services/mockDb';
import {
  ApiError,
  type ConfigResponse,
  type ListsData,
  type MockPersonaKey,
  type Session,
} from '../types';
import { resolveText } from '../utils/texts';

interface AuthContextValue {
  session: Session | null;
  lists: ListsData | null;
  configTextos: Record<string, string>;
  loading: boolean;
  authError: string | null;
  mockPersona: MockPersonaKey;
  loginWithToken: (idToken: string) => Promise<void>;
  loginMock: (persona: MockPersonaKey) => Promise<void>;
  switchMockPersona: (persona: MockPersonaKey) => Promise<void>;
  logout: () => void;
  refreshSession: () => Promise<void>;
  t: (key: string, fallback?: string) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: Record<string, unknown>
          ) => void;
          prompt: (
            cb?: (notification: {
              isNotDisplayed: () => boolean;
              isSkippedMoment: () => boolean;
            }) => void
          ) => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [lists, setLists] = useState<ListsData | null>(null);
  const [configTextos, setConfigTextos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [mockPersona, setMockPersona] = useState<MockPersonaKey>(() => getMockPersonaKey());

  const loadPostAuth = useCallback(async () => {
    const sess = await call<Session>('getSession', {});
    setSession(sess);

    if (sess.estado === 'activo') {
      const [cfg, lst] = await Promise.all([
        call<ConfigResponse>('getConfig', {}),
        call<ListsData>('getLists', {}),
      ]);
      setConfigTextos(cfg?.textos ?? {});
      setLists(lst);
    } else {
      setConfigTextos({});
      setLists(null);
    }
  }, []);

  const loginWithToken = useCallback(
    async (idToken: string) => {
      setLoading(true);
      setAuthError(null);
      setAuthToken(idToken);
      try {
        await loadPostAuth();
      } catch (err) {
        setAuthToken(null);
        setSession(null);
        setLists(null);
        if (err instanceof ApiError) {
          if (err.code === 'PENDING') {
            setSession({
              mail: '',
              nickname: '',
              nombres: '',
              idSocio: null,
              rol: '',
              rolNombre: '',
              estado: 'pendiente',
              alcance: { rama: '', unidad: '', todasRamas: false },
              permisos: {
                socios: { ver: false, crear: false, editar: false },
                familias: { ver: false, editar: false, cualquierRama: false },
                datosUnidad: { ver: false },
                especialidades: { ver: false, otorgar: false },
                asistencias: { ver: false, tomar: false, corregir: false, cualquierRama: false },
                usuarios: { verTodos: false, cambiarRol: false, aceptar: false, eliminar: false },
                historico: { socios: false },
              },
            });
            return;
          }
          if (err.code === 'INACTIVE') {
            setSession({
              mail: '',
              nickname: '',
              nombres: '',
              idSocio: null,
              rol: '',
              rolNombre: '',
              estado: 'inactivo',
              alcance: { rama: '', unidad: '', todasRamas: false },
              permisos: {
                socios: { ver: false, crear: false, editar: false },
                familias: { ver: false, editar: false, cualquierRama: false },
                datosUnidad: { ver: false },
                especialidades: { ver: false, otorgar: false },
                asistencias: { ver: false, tomar: false, corregir: false, cualquierRama: false },
                usuarios: { verTodos: false, cambiarRol: false, aceptar: false, eliminar: false },
                historico: { socios: false },
              },
            });
            return;
          }
          setAuthError(err.message);
        } else {
          setAuthError('No se pudo verificar tu cuenta de Google. Intentá nuevamente.');
        }
      } finally {
        setLoading(false);
      }
    },
    [loadPostAuth]
  );

  const loginMock = useCallback(
    async (persona: MockPersonaKey) => {
      setLoading(true);
      setAuthError(null);
      setMockPersonaKey(persona);
      setMockPersona(persona);
      setAuthToken(`mock-token-${persona}`);
      try {
        await loadPostAuth();
      } catch (err) {
        setAuthToken(null);
        setSession(null);
        setAuthError(
          err instanceof ApiError ? err.message : 'Error al iniciar sesión en modo prueba.'
        );
      } finally {
        setLoading(false);
      }
    },
    [loadPostAuth]
  );

  const switchMockPersona = useCallback(
    async (persona: MockPersonaKey) => {
      if (!USE_MOCK) return;
      await loginMock(persona);
    },
    [loginMock]
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setSession(null);
    setLists(null);
    setConfigTextos({});
    setAuthError(null);
    if (!USE_MOCK && window.google?.accounts?.id) {
      window.google.accounts.id.disableAutoSelect();
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const sess = await call<Session>('getSession', {});
    setSession(sess);
  }, []);

  useEffect(() => {
    if (USE_MOCK) {
      registerReauthHandler(null);
      return;
    }

    registerReauthHandler(
      () =>
        new Promise<string | null>((resolve) => {
          const gId = window.google?.accounts?.id;
          if (!gId) {
            resolve(null);
            return;
          }
          let settled = false;
          gId.initialize({
            client_id: GOOGLE_CLIENT_ID,
            callback: (resp) => {
              if (!settled) {
                settled = true;
                resolve(resp.credential ?? null);
              }
            },
          });
          gId.prompt((notification) => {
            if (!settled && (notification.isNotDisplayed() || notification.isSkippedMoment())) {
              settled = true;
              logout();
              setAuthError('Tu sesión venció. Volvé a iniciar sesión con Google.');
              resolve(null);
            }
          });
        })
    );

    return () => registerReauthHandler(null);
  }, [logout]);

  const t = useCallback(
    (key: string, fallback?: string) => resolveText(configTextos, key, fallback),
    [configTextos]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        lists,
        configTextos,
        loading,
        authError,
        mockPersona,
        loginWithToken,
        loginMock,
        switchMockPersona,
        logout,
        refreshSession,
        t,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
