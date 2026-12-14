import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Contact,
  Download,
  Eye,
  Home,
  Layers,
  LogOut,
  Receipt,
  RefreshCw,
  Settings,
  Shield,
  Users,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { GOOGLE_CLIENT_ID } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useOutbox } from '../hooks/useOutbox';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { renderGoogleSignInButton } from '../services/googleAuth';
import {
  OFFLINE_FORCE_LOGOUT_MESSAGE,
  OFFLINE_LOGOUT_DISABLED_TOOLTIP,
  REAUTH_SYNC_NOTICE,
} from '../services/networkStatus';
import { clearSyncAlerts, syncOutbox } from '../services/offlineSync';
import type { PageId } from '../types';
import { OutboxReviewModal } from './OutboxReviewModal';
import { Modal } from './ui/Modal';

interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

interface LayoutProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  currentPage,
  onNavigate,
  children,
}) => {
  const {
    session,
    logout,
    confirmAndExecuteLogout,
    isOfflineSession,
    silentReauthPending,
    reauthModalOpen,
    openReauthModal,
    closeReauthModal,
    loginWithToken,
    loading: authLoading,
    previewActive,
    setPreviewActive,
    t,
  } = useAuth();
  const { canInstall, promptInstall } = usePWAInstall();
  const { isOffline } = useOnlineStatus();
  const outbox = useOutbox();

  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [logoutWarningOpen, setLogoutWarningOpen] = useState(false);
  const [offlineForceLogoutOpen, setOfflineForceLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const reauthGsiRef = useRef<HTMLDivElement | null>(null);
  const [reauthGsiReady, setReauthGsiReady] = useState(false);

  useEffect(() => {
    if (!reauthModalOpen || isOffline) {
      setReauthGsiReady(false);
      return;
    }

    let cancelled = false;
    const mountButton = async () => {
      const el = reauthGsiRef.current;
      if (!el) return;
      const ok = await renderGoogleSignInButton(
        el,
        GOOGLE_CLIENT_ID,
        (credential) => {
          void loginWithToken(credential);
        }
      );
      if (!cancelled) {
        setReauthGsiReady(ok);
      }
    };
    void mountButton();

    return () => {
      cancelled = true;
    };
  }, [reauthModalOpen, isOffline, loginWithToken]);

  if (!session) return null;

  const canVerFinanzas = Boolean(session.permisos.finanzas?.ver);

  const allNavItems: NavItem[] = [
    { id: 'inicio', label: t('nav.inicio'), icon: Home, visible: true },
    {
      id: 'socios',
      label: t('nav.socios'),
      icon: Users,
      visible: session.permisos.socios.ver,
    },
    {
      id: 'familias',
      label: t('nav.familias'),
      icon: Contact,
      visible: session.permisos.familias.ver,
    },
    {
      id: 'datosRamas',
      label: t('nav.datosRamas'),
      icon: Layers,
      visible: session.permisos.datosUnidad.ver || session.permisos.especialidades.ver,
    },
    {
      id: 'asistencias',
      label: t('nav.asistencias'),
      icon: CalendarCheck,
      visible: session.permisos.asistencias.ver,
    },
    {
      id: 'cuotas',
      label: 'Cuotas',
      icon: Receipt,
      visible: canVerFinanzas,
    },
    {
      id: 'fondos',
      label: 'Fondos',
      icon: Wallet,
      visible: canVerFinanzas,
    },
    { id: 'usuarios', label: t('nav.usuarios'), icon: Shield, visible: true },
    {
      id: 'configuracion',
      label: t('nav.configuracion'),
      icon: Settings,
      visible: session.permisos.configuracion.ver,
    },
  ];
  const navItems = allNavItems.filter((item) => item.visible);

  const handleLogoutClick = () => {
    if (isOffline) {
      setOfflineForceLogoutOpen(true);
      return;
    }
    if (outbox.totalCount > 0) {
      setLogoutWarningOpen(true);
      return;
    }
    logout();
  };

  const handleSyncBeforeLogout = async () => {
    if (isOfflineSession || outbox.syncNeedsReauth) {
      setLogoutWarningOpen(false);
      openReauthModal();
      return;
    }
    const snap = await syncOutbox();
    if (snap.totalCount === 0) {
      setLogoutWarningOpen(false);
    }
  };

  const handleDiscardAndLogout = async () => {
    if (isOffline) {
      setLogoutWarningOpen(false);
      setOfflineForceLogoutOpen(true);
      return;
    }
    setLoggingOut(true);
    try {
      await confirmAndExecuteLogout();
      setLogoutWarningOpen(false);
    } finally {
      setLoggingOut(false);
    }
  };

  const handleConfirmOfflineForceLogout = async () => {
    setLoggingOut(true);
    try {
      await confirmAndExecuteLogout();
      setOfflineForceLogoutOpen(false);
    } finally {
      setLoggingOut(false);
    }
  };

  const syncableCount = outbox.pendingCount + outbox.errorCount;
  const needsReauth = isOfflineSession || outbox.syncNeedsReauth;

  const showStatusBar =
    isOffline ||
    outbox.totalCount > 0 ||
    outbox.syncing ||
    isOfflineSession ||
    Boolean(outbox.lastSyncSummary);

  const statusIsWarning =
    isOffline ||
    outbox.conflictCount > 0 ||
    outbox.errorCount > 0 ||
    (needsReauth && !isOffline);

  let statusHeadline = '';
  if (isOffline) {
    if (outbox.totalCount > 0) {
      statusHeadline =
        outbox.conflictCount > 0
          ? `Sin conexión · ${outbox.totalCount} planilla(s) de asistencia pendiente(s) de sincronizar · ${outbox.conflictCount} requieren revisión`
          : `Sin conexión · ${outbox.totalCount} planilla(s) de asistencia pendiente(s) de sincronizar`;
    } else {
      statusHeadline = 'Sin conexión · solo visualización (asistencias nuevas habilitadas)';
    }
  } else if (outbox.syncing) {
    statusHeadline = 'Sincronizando asistencias pendientes...';
  } else if (needsReauth) {
    if (silentReauthPending) {
      statusHeadline = 'Conexión recuperada · verificando acceso con Google...';
    } else if (outbox.totalCount > 0) {
      statusHeadline = `${REAUTH_SYNC_NOTICE} · ${outbox.totalCount} planilla(s) pendiente(s)`;
    } else {
      statusHeadline = REAUTH_SYNC_NOTICE;
    }
  } else if (outbox.conflictCount > 0) {
    statusHeadline = `${syncableCount} pendiente(s) · ${outbox.conflictCount} requieren revisión`;
  } else if (outbox.totalCount > 0) {
    statusHeadline = `${outbox.totalCount} planilla(s) de asistencia pendiente(s) de sincronizar`;
  } else if (outbox.lastSyncSummary) {
    statusHeadline = outbox.lastSyncSummary;
  }

  return (
    <div className="min-h-screen bg-[#F6F7F5] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 lg:w-64 md:fixed md:inset-y-0 bg-white border-r border-[#DCE2DC] z-20">
        <div className="px-5 py-4 border-b border-[#E6EAE6]">
          <div className="flex items-center gap-3">
            <img
              src="logo-grupo.png"
              alt={t('app.logoAlt')}
              className="h-11 w-auto object-contain shrink-0"
            />
            <span className="text-base font-bold tracking-tight text-[#18201B] leading-snug">
              {t('app.titulo')}
            </span>
          </div>
          <p className="text-xs text-[#5B6860] mt-1.5 truncate">
            {session.nickname || session.nombres} · {session.rolNombre}
          </p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label={t('nav.ariaPrincipal')}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1B5E3F] text-white'
                    : 'text-[#334038] hover:bg-[#EFF3EF] hover:text-[#18201B]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E6EAE6] space-y-1">
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium text-[#1B5E3F] hover:bg-[#EFF5F1] transition-colors flex items-center gap-3 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Instalar App</span>
            </button>
          )}
          <button
            type="button"
            disabled={isOffline}
            title={isOffline ? OFFLINE_LOGOUT_DISABLED_TOOLTIP : undefined}
            onClick={handleLogoutClick}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium text-[#47544C] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#47544C] transition-colors flex items-center gap-3 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{t('nav.cerrarSesion')}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-20 bg-white border-b border-[#DCE2DC] px-4 py-1.5 min-h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="logo-grupo.png"
            alt={t('app.logoAlt')}
            className="h-11 w-auto object-contain shrink-0"
          />
          <span className="text-sm font-bold text-[#18201B] leading-tight">
            {t('app.titulo')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="min-h-[36px] px-2.5 text-xs font-medium text-[#1B5E3F] bg-[#F1F5F2] border border-[#C6DFCF] hover:bg-[#E4EFE8] rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Instalar App</span>
            </button>
          )}
          <button
            type="button"
            disabled={isOffline}
            title={isOffline ? OFFLINE_LOGOUT_DISABLED_TOOLTIP : undefined}
            onClick={handleLogoutClick}
            className="min-h-[40px] px-2.5 text-xs font-medium text-[#47544C] hover:text-[#B91C1C] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:text-[#47544C] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t('nav.cerrarSesion')}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-60 lg:pl-64 pb-24 md:pb-12">
        {showStatusBar && (
          <div
            role="status"
            className={`border-b px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm ${
              statusIsWarning
                ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                : outbox.totalCount === 0 && outbox.lastSyncSummary
                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                  : 'bg-[#EFF5F1] border-[#C6DFCF] text-[#1B5E3F]'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              {isOffline ? (
                <WifiOff className="w-4 h-4 shrink-0 text-[#D97706]" />
              ) : outbox.syncing || silentReauthPending ? (
                <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
              ) : outbox.conflictCount > 0 || outbox.errorCount > 0 || needsReauth ? (
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706]" />
              ) : outbox.totalCount === 0 && outbox.lastSyncSummary ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
              ) : (
                <RefreshCw className="w-4 h-4 shrink-0" />
              )}
              <span>{statusHeadline}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {outbox.totalCount > 0 && (
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(true)}
                  className="px-2.5 py-1 text-xs font-semibold bg-white border border-current/25 rounded hover:bg-black/5 transition-colors cursor-pointer"
                >
                  Revisar ({outbox.totalCount})
                </button>
              )}

              {!isOffline && needsReauth && !silentReauthPending && (
                <button
                  type="button"
                  onClick={openReauthModal}
                  className="px-2.5 py-1 text-xs font-semibold bg-[#1B5E3F] text-white rounded hover:bg-[#14472F] transition-colors cursor-pointer"
                >
                  Iniciar sesión
                </button>
              )}

              {!isOffline && !needsReauth && syncableCount > 0 && (
                <button
                  type="button"
                  disabled={outbox.syncing}
                  onClick={() => void syncOutbox()}
                  className="px-2.5 py-1 text-xs font-semibold bg-[#1B5E3F] text-white rounded hover:bg-[#14472F] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {outbox.syncing ? 'Sincronizando...' : 'Sincronizar ahora'}
                </button>
              )}

              {!isOffline &&
                !needsReauth &&
                outbox.totalCount === 0 &&
                outbox.lastSyncSummary && (
                  <button
                    type="button"
                    onClick={clearSyncAlerts}
                    className="px-2.5 py-1 text-xs font-medium bg-white border border-[#BBF7D0] text-[#166534] rounded hover:bg-[#DCFCE7] transition-colors cursor-pointer"
                  >
                    Cerrar
                  </button>
                )}
            </div>
          </div>
        )}

        {previewActive && session.permisos.configuracion.ver && (
          <div
            role="status"
            className="sticky top-14 md:top-0 z-20 bg-[#FFFBEB] border-b border-[#FCD34D] text-[#92400E] px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
          >
            <div className="flex items-center gap-2 font-medium">
              <Eye className="w-4 h-4 shrink-0 text-[#D97706]" />
              <span>Vista previa: los cambios todavía no están guardados</span>
            </div>
            <div className="flex items-center gap-2">
              {currentPage !== 'configuracion' && (
                <button
                  type="button"
                  onClick={() => onNavigate('configuracion')}
                  className="px-2.5 py-1 text-xs font-semibold bg-white border border-[#F59E0B]/50 text-[#92400E] hover:bg-[#FEF3C7] rounded transition-colors cursor-pointer"
                >
                  Volver a Configuración
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewActive(false)}
                className="px-2.5 py-1 text-xs font-medium bg-white border border-[#F59E0B]/50 text-[#92400E] hover:bg-[#FEF3C7] rounded transition-colors cursor-pointer"
              >
                Desactivar vista previa
              </button>
            </div>
          </div>
        )}

        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label={t('nav.ariaMovil')}
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-[#DCE2DC] h-14 flex items-center justify-around px-1 overflow-x-auto"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = currentPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex-1 min-w-[48px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                active ? 'text-[#1B5E3F]' : 'text-[#5B6860]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OutboxReviewModal
        open={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        onNavigateAsistencias={() => onNavigate('asistencias')}
      />

      {/* In-Place Re-Auth Modal (preserves read-only viewing & pending outbox until login completes) */}
      <Modal
        open={reauthModalOpen}
        onClose={() => !authLoading && closeReauthModal()}
        title={REAUTH_SYNC_NOTICE}
        size="md"
        footer={
          <button
            type="button"
            disabled={authLoading}
            onClick={closeReauthModal}
            className="min-h-[40px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
          >
            Seguir en modo visualización
          </button>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[#2A352E] leading-relaxed">
            Renová tu acceso con Google para sincronizar las planillas pendientes y habilitar la edición. Mientras tanto, tus datos guardados siguen disponibles para consulta.
          </p>
          <div
            ref={reauthGsiRef}
            className={`flex justify-center min-h-[44px] ${
              authLoading ? 'opacity-60 pointer-events-none' : ''
            }`}
          />
          {authLoading ? (
            <p className="text-xs text-center text-[#5B6860]">
              {t('login.verificando')}
            </p>
          ) : (
            !reauthGsiReady && (
              <p className="text-xs text-center text-[#5B6860]">
                {t('login.cargandoGoogle')}
              </p>
            )
          )}
        </div>
      </Modal>

      {/* Online Logout Guard when pending outbox exists */}
      <Modal
        open={logoutWarningOpen}
        onClose={() => !loggingOut && setLogoutWarningOpen(false)}
        title="Asistencias pendientes de sincronizar"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => setLogoutWarningOpen(false)}
              className="min-h-[40px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            {!isOffline && syncableCount > 0 && (
              <button
                type="button"
                disabled={loggingOut || outbox.syncing}
                onClick={() => void handleSyncBeforeLogout()}
                className="min-h-[40px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-md cursor-pointer"
              >
                {needsReauth
                  ? 'Iniciar sesión para sincronizar'
                  : outbox.syncing
                    ? 'Sincronizando...'
                    : 'Sincronizar ahora'}
              </button>
            )}
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleDiscardAndLogout()}
              className="min-h-[40px] px-4 py-2 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-md cursor-pointer"
            >
              {loggingOut ? 'Cerrando...' : 'Cerrar sesión y descartar'}
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3 text-sm text-[#18201B]">
          <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Hay {outbox.totalCount} planilla(s) sin sincronizar. Si cerrás sesión se perderán. ¿Sincronizar ahora?
          </p>
        </div>
      </Modal>

      {/* Explicit Offline Force Logout Confirmation */}
      <Modal
        open={offlineForceLogoutOpen}
        onClose={() => !loggingOut && setOfflineForceLogoutOpen(false)}
        title="Cerrar sesión sin conexión"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => setOfflineForceLogoutOpen(false)}
              className="min-h-[40px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleConfirmOfflineForceLogout()}
              className="min-h-[40px] px-4 py-2 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-md cursor-pointer"
            >
              {loggingOut ? 'Cerrando...' : 'Cerrar sesión de todos modos'}
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3 text-sm text-[#18201B]">
          <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
          <p className="leading-relaxed">{OFFLINE_FORCE_LOGOUT_MESSAGE}</p>
        </div>
      </Modal>
    </div>
  );
};
