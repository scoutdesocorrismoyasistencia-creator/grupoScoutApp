import React from 'react';
import { Clock, LogOut, ShieldOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const StatusGatePage: React.FC<{ estado: 'pendiente' | 'inactivo' }> = ({
  estado,
}) => {
  const { session, logout, t } = useAuth();
  const isPendiente = estado === 'pendiente';

  return (
    <main className="min-h-screen bg-[#F6F7F5] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-[#DCE2DC] rounded-xl p-6 sm:p-8 space-y-5">
        <div className="w-11 h-11 rounded-lg bg-[#F1F5F2] border border-[#DCE2DC] flex items-center justify-center text-[#1B5E3F]">
          {isPendiente ? (
            <Clock className="w-5 h-5" />
          ) : (
            <ShieldOff className="w-5 h-5 text-[#B91C1C]" />
          )}
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-[#18201B]">
            {isPendiente
              ? t('estado.pendiente.titulo')
              : t('estado.inactivo.titulo')}
          </h1>
          <p className="text-sm text-[#55635A] leading-relaxed">
            {isPendiente
              ? t('estado.pendiente.descripcion')
              : t('estado.inactivo.descripcion')}
          </p>
          {isPendiente && session?.mail && (
            <p className="text-xs text-[#2A352E] bg-[#F6F7F5] border border-[#DCE2DC] rounded-md px-3 py-2">
              {t('estado.pendiente.cuenta')}{' '}
              <span className="font-medium">{session.mail}</span>
            </p>
          )}
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-lg transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('nav.cerrarSesion')}</span>
          </button>
        </div>
      </div>
    </main>
  );
};
