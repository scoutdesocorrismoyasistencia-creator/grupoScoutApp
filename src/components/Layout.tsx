import React from 'react';
import {
  CalendarCheck,
  Compass,
  Contact,
  Home,
  Layers,
  LogOut,
  Shield,
  Users,
} from 'lucide-react';
import { USE_MOCK } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import type { PageId } from '../types';
import { MockPersonaSwitcher } from './MockPersonaSwitcher';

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
  const { session, logout, t } = useAuth();
  if (!session) return null;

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
    { id: 'usuarios', label: t('nav.usuarios'), icon: Shield, visible: true },
  ];
  const navItems = allNavItems.filter((item) => item.visible);

  return (
    <div className="min-h-screen bg-[#F6F7F5] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 lg:w-64 md:fixed md:inset-y-0 bg-white border-r border-[#DCE2DC] z-20">
        <div className="px-5 py-5 border-b border-[#E6EAE6]">
          <div className="flex items-center gap-2.5 text-[#1B5E3F]">
            <Compass className="w-5 h-5 shrink-0" />
            <span className="text-base font-bold tracking-tight text-[#18201B] whitespace-nowrap">
              {t('app.titulo')}
            </span>
          </div>
          <p className="text-xs text-[#5B6860] mt-1 truncate">
            {session.nickname || session.nombres} · {session.rolNombre}
          </p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Navegación principal">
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

        <div className="p-3 border-t border-[#E6EAE6] space-y-3">
          {USE_MOCK && (
            <div className="px-1">
              <MockPersonaSwitcher />
            </div>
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
      <header className="md:hidden sticky top-0 z-20 bg-white border-b border-[#DCE2DC] px-4 h-12 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-[#1B5E3F] min-w-0">
          <Compass className="w-4 h-4 shrink-0" />
          <span className="text-sm font-bold text-[#18201B] truncate">
            {t('app.titulo')}
          </span>
        </div>

        <button
          type="button"
          onClick={logout}
          className="min-h-[40px] px-2.5 text-xs font-medium text-[#47544C] hover:text-[#B91C1C] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t('nav.cerrarSesion')}</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-60 lg:pl-64 pb-20 md:pb-8">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
          {USE_MOCK && (
            <div className="md:hidden mb-4 pb-3 border-b border-[#E5EAE5]">
              <MockPersonaSwitcher compact />
            </div>
          )}
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-[#DCE2DC] h-14 flex items-center justify-around px-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = currentPage === item.id;
          return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex-1 min-w-0 min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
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
