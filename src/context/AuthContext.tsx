import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { call, registerNoAuthHandler, setAuthToken } from '../services/api';
import { syncMockContext } from '../services/mockDb';
import {
  ApiError,
  type ConfigResponse,
  type ListsData,
  type Session,
} from '../types';
import { resolveText } from '../utils/texts';

interface AuthContextValue {
  session: Session | null;
  lists: ListsData | null;
  configTextos: Record<string, string>;
  loading: boolean;
  authError: string | null;
  loginWithToken: (idToken: string) => Promise<void>;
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
            auto_select?: boolean;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: Record<string, unknown>
          ) => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

function decodeJwtEmail(token: string): string {
  try {
    const part = token.split('.')[1];
    if (!part) return '';
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json) as { email?: unknown };
    return typeof payload.email === 'string' ? payload.email : '';
  } catch {
    return '';
  }
}

function emptyRestrictedSession(estado: 'pendiente' | 'inactivo', mail: string): Session {
  return {
    mail,
    nickname: '',
    nombres: '',
    idSocio: null,
    rol: '',
    rolNombre: '',
    estado,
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
  };
}

function normalizeSession(raw: Session): Session {
  return {
    ...raw,
    alcance: {
      rama: raw.alcance?.rama ?? '',
      unidad: raw.alcance?.unidad ?? '',
      todasRamas: Boolean(raw.alcance?.todasRamas),
      unidadTodas: Boolean(raw.alcance?.unidadTodas),
    },
    permisos: {
      socios: raw.permisos?.socios ?? { ver: false, crear: false, editar: false },
      familias: raw.permisos?.familias ?? { ver: false, editar: false, cualquierRama: false },
      datosUnidad: raw.permisos?.datosUnidad ?? { ver: false },
      especialidades: raw.permisos?.especialidades ?? { ver: false, otorgar: false },
      asistencias: raw.permisos?.asistencias ?? {
        ver: false,
        tomar: false,
        corregir: false,
        cualquierRama: false,
      },
      usuarios: raw.permisos?.usuarios ?? {
        verTodos: false,
        cambiarRol: false,
        aceptar: false,
        eliminar: false,
      },
      historico: raw.permisos?.historico ?? { socios: false },
    },
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [lists, setLists] = useState<ListsData | null>(null);
  const [configTextos, setConfigTextos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearSessionState = useCallback((errorMessage: string | null = null) => {
    setAuthToken(null);
    syncMockContext(null, null);
    setSession(null);
    setLists(null);
    setConfigTextos({});
    setAuthError(errorMessage);
  }, []);

  const loadPostAuth = useCallback(async () => {
    const rawSess = await call<Session>('getSession', {});
    const sess = normalizeSession(rawSess);

    if (sess.estado === 'activo') {
      const [cfg, lst] = await Promise.all([
        call<ConfigResponse>('getConfig', {}),
        call<ListsData>('getLists', {}),
      ]);
      syncMockContext(sess, lst);
      setConfigTextos(cfg?.textos ?? {});
      setLists(lst);
      setSession(sess);
    } else {
      syncMockContext(null, null);
      setConfigTextos({});
      setLists(null);
      setSession(sess);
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
        const emailFromToken = decodeJwtEmail(idToken);
        setAuthToken(null);
        syncMockContext(null, null);
        setConfigTextos({});
        setLists(null);

        if (err instanceof ApiError) {
          if (err.code === 'NO_AUTH') {
            setSession(null);
            setAuthError('Tu sesión venció, volvé a iniciar sesión');
            return;
          }
          if (err.code === 'PENDING') {
            setSession(emptyRestrictedSession('pendiente', emailFromToken));
            return;
          }
          if (err.code === 'INACTIVE') {
            setSession(emptyRestrictedSession('inactivo', emailFromToken));
            return;
          }
          setSession(null);
          setAuthError(err.message);
        } else {
          setSession(null);
          setAuthError('No se pudo verificar tu cuenta de Google. Intentá nuevamente.');
        }
      } finally {
        setLoading(false);
      }
    },
    [loadPostAuth]
  );

  const logout = useCallback(() => {
    clearSessionState(null);
    window.google?.accounts?.id?.disableAutoSelect?.();
  }, [clearSessionState]);

  const refreshSession = useCallback(async () => {
    const rawSess = await call<Session>('getSession', {});
    const sess = normalizeSession(rawSess);
    if (sess.estado === 'activo') {
      syncMockContext(sess, lists);
    } else {
      syncMockContext(null, null);
    }
    setSession(sess);
  }, [lists]);

  useEffect(() => {
    registerNoAuthHandler(() => {
      clearSessionState('Tu sesión venció, volvé a iniciar sesión');
    });
    return () => registerNoAuthHandler(null);
  }, [clearSessionState]);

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
        loginWithToken,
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
