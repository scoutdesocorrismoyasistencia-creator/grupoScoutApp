import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { GOOGLE_CLIENT_ID } from '../config/constants';
import {
  bindCacheMap,
  buildCacheKey,
  call,
  clearApiCache,
  clearQuerySavedAtMap,
  getAuthToken,
  registerNoAuthHandler,
  setAuthToken,
  setCached,
} from '../services/api';
import { recordQuerySavedAt } from '../services/apiCore';
import {
  attemptSilentGoogleLogin,
  checkRealConnectivity,
} from '../services/googleAuth';
import { syncMockContext } from '../services/mockDb';
import {
  isAppOnline,
  isNavigatorOnline,
  markNetworkOffline,
  setOfflineSessionMode,
  subscribeNetworkStatus,
} from '../services/networkStatus';
import {
  clearAllOfflineDb,
  clearQueriesStore,
  computeAccountDigest,
  getOfflineAuthSnapshot,
  getQueryRecord,
  isOfflineAuthSnapshotValid,
  saveOfflineAuthSnapshot,
} from '../services/offlineDb';
import {
  refreshOutboxSnapshot,
  resetOutboxMemoryState,
  syncOutbox,
} from '../services/offlineSync';
import {
  ApiError,
  type BootstrapResponse,
  type ConfigCampo,
  type ConfigResponse,
  type InicioData,
  type ListsData,
  type Session,
} from '../types';
import {
  getSavedEffectiveText,
  resolveText,
  TEXT_CATALOG_MAP,
} from '../utils/texts';

interface AuthContextValue {
  session: Session | null;
  lists: ListsData | null;
  configTextos: Record<string, string>;
  configCampos: ConfigCampo[];
  draftEdits: Record<string, string>;
  previewActive: boolean;
  loading: boolean;
  initializingOffline: boolean;
  isOfflineSession: boolean;
  silentReauthPending: boolean;
  needsUserReauthAction: boolean;
  reauthModalOpen: boolean;
  offlineSnapshotAt: number | null;
  authError: string | null;
  loginWithToken: (idToken: string) => Promise<void>;
  enterOfflineSession: () => Promise<boolean>;
  openReauthModal: () => void;
  closeReauthModal: () => void;
  requestReauth: () => void;
  logout: () => void;
  confirmAndExecuteLogout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  refreshConfig: () => Promise<void>;
  consumeBootstrapInicio: () => InicioData | null;
  setPreviewActive: (active: boolean) => void;
  updateDraftText: (clave: string, value: string) => void;
  restoreDraftText: (clave: string) => void;
  discardDraft: () => void;
  clearSavedDraftKeys: (keys: string[]) => void;
  t: (key: string, variables?: Record<string, string | number>) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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
      configuracion: { ver: false, editar: false },
      finanzas: { ver: false, editar: false },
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
      configuracion: raw.permisos?.configuracion ?? { ver: false, editar: false },
      finanzas: {
        ver: Boolean(raw.permisos?.finanzas?.ver),
        editar: Boolean(raw.permisos?.finanzas?.editar),
      },
    },
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const cacheMapRef = useRef<Map<string, unknown> | null>(null);
  if (cacheMapRef.current === null) {
    cacheMapRef.current = new Map<string, unknown>();
  }
  bindCacheMap(cacheMapRef.current);

  const bootstrapInicioRef = useRef<InicioData | null>(null);
  const silentReauthInFlightRef = useRef(false);

  const [session, setSession] = useState<Session | null>(null);
  const [lists, setLists] = useState<ListsData | null>(null);
  const [configTextos, setConfigTextos] = useState<Record<string, string>>({});
  const [configCampos, setConfigCampos] = useState<ConfigCampo[]>([]);
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [previewActive, setPreviewActiveState] = useState(false);
  const [loading, setLoading] = useState(false);
  const [initializingOffline, setInitializingOffline] = useState(true);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [silentReauthPending, setSilentReauthPending] = useState(false);
  const [needsUserReauthAction, setNeedsUserReauthAction] = useState(false);
  const [reauthModalOpen, setReauthModalOpen] = useState(false);
  const [offlineSnapshotAt, setOfflineSnapshotAt] = useState<number | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const isOfflineSessionRef = useRef(false);
  isOfflineSessionRef.current = isOfflineSession;

  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  const clearSessionState = useCallback((errorMessage: string | null = null) => {
    clearApiCache();
    bootstrapInicioRef.current = null;
    setAuthToken(null);
    setOfflineSessionMode(false);
    syncMockContext(null, null);
    setSession(null);
    setLists(null);
    setConfigTextos({});
    setConfigCampos([]);
    setDraftEdits({});
    setPreviewActiveState(false);
    setIsOfflineSession(false);
    setSilentReauthPending(false);
    setNeedsUserReauthAction(false);
    setReauthModalOpen(false);
    setAuthError(errorMessage);
  }, []);

  const hydrateFromOfflineSnapshot = useCallback(async (): Promise<'ok' | 'expired' | 'missing'> => {
    const snap = await getOfflineAuthSnapshot();
    if (!snap) return 'missing';
    if (!isOfflineAuthSnapshotValid(snap)) return 'expired';

    const sess = normalizeSession({
      mail: '',
      nickname: snap.session.nickname ?? '',
      nombres: snap.session.nombres ?? '',
      idSocio: null,
      rol: snap.session.rol ?? '',
      rolNombre: snap.session.rolNombre ?? '',
      estado: 'activo',
      alcance: snap.session.alcance,
      permisos: snap.session.permisos,
    });
    const lst = snap.lists ?? null;
    const cfg = snap.config ?? { textos: {}, campos: [] };

    syncMockContext(sess, lst);
    setAuthToken(null);
    setOfflineSessionMode(true);

    const inicioKey = buildCacheKey('getInicio', {});
    const cachedInicio = await getQueryRecord<InicioData>(inicioKey);
    if (cachedInicio?.response) {
      setCached('getInicio', {}, cachedInicio.response, false);
      recordQuerySavedAt(inicioKey, cachedInicio.savedAt);
      bootstrapInicioRef.current = cachedInicio.response;
    } else {
      bootstrapInicioRef.current = null;
    }

    setConfigTextos(cfg.textos ?? {});
    setConfigCampos(Array.isArray(cfg.campos) ? cfg.campos : []);
    setDraftEdits({});
    setPreviewActiveState(false);
    setLists(lst);
    setOfflineSnapshotAt(snap.lastOnlineAuthAt);
    setIsOfflineSession(true);
    setSilentReauthPending(false);
    setNeedsUserReauthAction(false);
    setReauthModalOpen(false);
    setAuthError(null);
    setSession(sess);
    void refreshOutboxSnapshot();
    return 'ok';
  }, []);

  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      await refreshOutboxSnapshot();
      const snap = await getOfflineAuthSnapshot();
      const hasValidSnap = isOfflineAuthSnapshotValid(snap);

      if (!isNavigatorOnline() || !isAppOnline()) {
        if (hasValidSnap) {
          await hydrateFromOfflineSnapshot();
        }
        if (active) {
          setInitializingOffline(false);
        }
        return;
      }

      if (hasValidSnap) {
        const reachable = await checkRealConnectivity(2500);
        if (!reachable && active) {
          await hydrateFromOfflineSnapshot();
        }
      }

      if (active) {
        setInitializingOffline(false);
      }
    };
    void initAuth();
    return () => {
      active = false;
    };
  }, [hydrateFromOfflineSnapshot]);

  // If app opens on LoginPage and a startup network failure occurs, enter offline session if valid
  useEffect(() => {
    return subscribeNetworkStatus(() => {
      if (!isAppOnline() && !sessionRef.current && !initializingOffline) {
        void hydrateFromOfflineSnapshot();
      }
    });
  }, [hydrateFromOfflineSnapshot, initializingOffline]);

  const loadPostAuth = useCallback(async () => {
    const boot = await call<BootstrapResponse>('getBootstrap', {});
    const sess = normalizeSession(boot.session);

    if (sess.estado === 'activo') {
      const cfg = boot.config ?? { textos: {}, campos: [] };
      const lst = boot.lists ?? null;
      const now = Date.now();
      const digest = await computeAccountDigest(sess.mail);

      const prevSnap = await getOfflineAuthSnapshot();
      if (
        prevSnap?.accountDigest &&
        digest &&
        prevSnap.accountDigest !== digest
      ) {
        await clearQueriesStore();
        clearQuerySavedAtMap();
      }

      await saveOfflineAuthSnapshot({
        session: sess,
        lists: lst,
        config: cfg,
        lastOnlineAuthAt: now,
        accountDigest: digest,
      });

      setOfflineSessionMode(false);
      syncMockContext(sess, lst);
      if (boot.inicio) {
        setCached('getInicio', {}, boot.inicio, true);
        bootstrapInicioRef.current = boot.inicio;
      } else {
        bootstrapInicioRef.current = null;
      }
      setConfigTextos(cfg?.textos ?? {});
      setConfigCampos(Array.isArray(cfg?.campos) ? cfg.campos : []);
      setDraftEdits({});
      setPreviewActiveState(false);
      setLists(lst);
      setOfflineSnapshotAt(now);
      setIsOfflineSession(false);
      setSilentReauthPending(false);
      setNeedsUserReauthAction(false);
      setReauthModalOpen(false);
      setAuthError(null);
      setSession(sess);

      const snap = await refreshOutboxSnapshot();
      if (snap.pendingCount + snap.errorCount > 0) {
        void syncOutbox();
      }
    } else {
      setOfflineSessionMode(false);
      bootstrapInicioRef.current = null;
      syncMockContext(null, null);
      setConfigTextos({});
      setConfigCampos([]);
      setDraftEdits({});
      setPreviewActiveState(false);
      setLists(null);
      setIsOfflineSession(false);
      setSilentReauthPending(false);
      setNeedsUserReauthAction(false);
      setReauthModalOpen(false);
      setSession(sess);
    }
  }, []);

  const loginWithToken = useCallback(
    async (idToken: string) => {
      const hadActiveOfflineView =
        isOfflineSessionRef.current && sessionRef.current?.estado === 'activo';
      setLoading(true);
      setAuthError(null);
      if (!hadActiveOfflineView) {
        clearApiCache();
        bootstrapInicioRef.current = null;
      }
      setAuthToken(idToken);
      try {
        await loadPostAuth();
      } catch (err) {
        const emailFromToken = decodeJwtEmail(idToken);
        setAuthToken(null);

        if (err instanceof ApiError && err.isNetworkError) {
          markNetworkOffline();
          if (hadActiveOfflineView) {
            setOfflineSessionMode(true);
            setIsOfflineSession(true);
            setSilentReauthPending(false);
            return;
          }
          const fallbackResult = await hydrateFromOfflineSnapshot();
          if (fallbackResult === 'ok') {
            return;
          }
        }

        if (hadActiveOfflineView) {
          if (err instanceof ApiError && err.code === 'PENDING') {
            clearApiCache();
            setOfflineSessionMode(false);
            setIsOfflineSession(false);
            setSession(emptyRestrictedSession('pendiente', emailFromToken));
            return;
          }
          if (err instanceof ApiError && err.code === 'INACTIVE') {
            clearApiCache();
            setOfflineSessionMode(false);
            setIsOfflineSession(false);
            setSession(emptyRestrictedSession('inactivo', emailFromToken));
            return;
          }
          setOfflineSessionMode(true);
          setIsOfflineSession(true);
          setSilentReauthPending(false);
          setNeedsUserReauthAction(true);
          return;
        }

        clearApiCache();
        bootstrapInicioRef.current = null;
        setOfflineSessionMode(false);
        syncMockContext(null, null);
        setConfigTextos({});
        setConfigCampos([]);
        setDraftEdits({});
        setPreviewActiveState(false);
        setLists(null);
        setIsOfflineSession(false);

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
    [hydrateFromOfflineSnapshot, loadPostAuth]
  );

  const enterOfflineSession = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    try {
      const result = await hydrateFromOfflineSnapshot();
      return result === 'ok';
    } finally {
      setLoading(false);
    }
  }, [hydrateFromOfflineSnapshot]);

  const openReauthModal = useCallback(() => {
    setReauthModalOpen(true);
  }, []);

  const closeReauthModal = useCallback(() => {
    setReauthModalOpen(false);
  }, []);

  const requestReauth = useCallback(() => {
    if (isOfflineSessionRef.current && sessionRef.current?.estado === 'activo') {
      setReauthModalOpen(true);
      return;
    }
    clearSessionState(null);
    window.google?.accounts?.id?.disableAutoSelect?.();
  }, [clearSessionState]);

  const confirmAndExecuteLogout = useCallback(async () => {
    clearSessionState(null);
    setOfflineSnapshotAt(null);
    clearQuerySavedAtMap();
    resetOutboxMemoryState();
    await clearAllOfflineDb();
    window.google?.accounts?.id?.disableAutoSelect?.();
  }, [clearSessionState]);

  const logout = useCallback(() => {
    void confirmAndExecuteLogout();
  }, [confirmAndExecuteLogout]);

  const refreshSession = useCallback(async () => {
    const rawSess = await call<Session>('getSession', {});
    const sess = normalizeSession(rawSess);
    if (sess.estado === 'activo') {
      syncMockContext(sess, lists);
    } else {
      bootstrapInicioRef.current = null;
      syncMockContext(null, null);
      setConfigTextos({});
      setConfigCampos([]);
      setDraftEdits({});
      setPreviewActiveState(false);
    }
    setSession(sess);
  }, [lists]);

  const refreshConfig = useCallback(async () => {
    const cfg = await call<ConfigResponse>('getConfig', {});
    setConfigTextos(cfg?.textos ?? {});
    setConfigCampos(Array.isArray(cfg?.campos) ? cfg.campos : []);
    const existing = await getOfflineAuthSnapshot();
    if (existing) {
      await saveOfflineAuthSnapshot({
        session: existing.session,
        lists: existing.lists,
        config: cfg,
        lastOnlineAuthAt: existing.lastOnlineAuthAt,
        accountDigest: existing.accountDigest,
      });
    }
  }, []);

  const consumeBootstrapInicio = useCallback((): InicioData | null => {
    const val = bootstrapInicioRef.current;
    bootstrapInicioRef.current = null;
    return val;
  }, []);

  const setPreviewActive = useCallback((active: boolean) => {
    setPreviewActiveState(active);
  }, []);

  const updateDraftText = useCallback(
    (clave: string, value: string) => {
      const entry = TEXT_CATALOG_MAP[clave];
      if (!entry || !entry.editable) return;
      const savedEffective = getSavedEffectiveText(configTextos, entry);
      setDraftEdits((prev) => {
        if (value === savedEffective) {
          if (!Object.prototype.hasOwnProperty.call(prev, clave)) return prev;
          const next = { ...prev };
          delete next[clave];
          return next;
        }
        return { ...prev, [clave]: value };
      });
    },
    [configTextos]
  );

  const restoreDraftText = useCallback(
    (clave: string) => {
      const entry = TEXT_CATALOG_MAP[clave];
      if (!entry || !entry.editable) return;
      const savedEffective = getSavedEffectiveText(configTextos, entry);
      setDraftEdits((prev) => {
        if (savedEffective === entry.textoOriginal) {
          if (!Object.prototype.hasOwnProperty.call(prev, clave)) return prev;
          const next = { ...prev };
          delete next[clave];
          return next;
        }
        return { ...prev, [clave]: entry.textoOriginal };
      });
    },
    [configTextos]
  );

  const discardDraft = useCallback(() => {
    setDraftEdits({});
    setPreviewActiveState(false);
  }, []);

  const clearSavedDraftKeys = useCallback((keys: string[]) => {
    if (keys.length === 0) return;
    setDraftEdits((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(next, k)) {
          delete next[k];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  useEffect(() => {
    registerNoAuthHandler(() => {
      setAuthToken(null);
      if (isOfflineSessionRef.current && sessionRef.current?.estado === 'activo') {
        setOfflineSessionMode(true);
        setSilentReauthPending(false);
        setNeedsUserReauthAction(true);
        return;
      }
      clearSessionState('Tu sesión venció, volvé a iniciar sesión');
    });
    return () => registerNoAuthHandler(null);
  }, [clearSessionState]);

  const trySilentRenew = useCallback(async () => {
    if (
      silentReauthInFlightRef.current ||
      !isAppOnline() ||
      !isOfflineSessionRef.current ||
      sessionRef.current?.estado !== 'activo'
    ) {
      return;
    }

    silentReauthInFlightRef.current = true;
    setSilentReauthPending(true);
    try {
      const token = await attemptSilentGoogleLogin(GOOGLE_CLIENT_ID);
      if (token) {
        await loginWithToken(token);
      } else if (isOfflineSessionRef.current && isAppOnline()) {
        setNeedsUserReauthAction(true);
      }
    } finally {
      silentReauthInFlightRef.current = false;
      setSilentReauthPending(false);
    }
  }, [loginWithToken]);

  useEffect(() => {
    const handleOnline = () => {
      if (sessionRef.current?.estado !== 'activo') return;
      if (isOfflineSessionRef.current || !getAuthToken()) {
        void trySilentRenew();
      } else {
        void syncOutbox();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [trySilentRenew]);

  const effectiveTextos = useMemo(() => {
    if (!previewActive || !session?.permisos.configuracion.ver) {
      return configTextos;
    }
    const merged: Record<string, string> = { ...configTextos };
    for (const [clave, val] of Object.entries(draftEdits)) {
      const entry = TEXT_CATALOG_MAP[clave];
      if (!entry || !entry.editable) continue;
      if (val === '' || val === entry.textoOriginal) {
        delete merged[clave];
      } else {
        merged[clave] = val;
      }
    }
    return merged;
  }, [configTextos, draftEdits, previewActive, session?.permisos.configuracion.ver]);

  const t = useCallback(
    (key: string, variables?: Record<string, string | number>) =>
      resolveText(effectiveTextos, key, variables),
    [effectiveTextos]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        lists,
        configTextos,
        configCampos,
        draftEdits,
        previewActive,
        loading,
        initializingOffline,
        isOfflineSession,
        silentReauthPending,
        needsUserReauthAction,
        reauthModalOpen,
        offlineSnapshotAt,
        authError,
        loginWithToken,
        enterOfflineSession,
        openReauthModal,
        closeReauthModal,
        requestReauth,
        logout,
        confirmAndExecuteLogout,
        refreshSession,
        refreshConfig,
        consumeBootstrapInicio,
        setPreviewActive,
        updateDraftText,
        restoreDraftText,
        discardDraft,
        clearSavedDraftKeys,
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
