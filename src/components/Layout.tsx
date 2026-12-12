import React from 'react';
import {
  CalendarCheck,
  Contact,
  Download,
  Eye,
  Home,
  Layers,
  LogOut,
  Receipt,
  Settings,
  Shield,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { PageId } from '../types';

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
  const { session, logout, previewActive, setPreviewActive, t } = useAuth();
  const { canInstall, promptInstall } = usePWAInstall();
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
            onClick={logout}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium text-[#47544C] hover:bg-[#FEF2F2] hover:text-[#B91C1C] transition-colors flex items-center gap-3 cursor-pointer whitespace-nowrap"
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
            onClick={logout}
            className="min-h-[40px] px-2.5 text-xs font-medium text-[#47544C] hover:text-[#B91C1C] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t('nav.cerrarSesion')}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-60 lg:pl-64 pb-24 md:pb-12">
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
    </div>
  );
};
