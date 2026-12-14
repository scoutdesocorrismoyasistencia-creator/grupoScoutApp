import React, { useCallback, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import type { PageId } from './types';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { StatusGatePage } from './pages/StatusGatePage';
import { InicioPage } from './pages/InicioPage';
import { SociosPage } from './pages/SociosPage';
import { DatosFamiliasPage } from './pages/DatosFamiliasPage';
import { DatosRamasPage } from './pages/DatosRamasPage';
import { AsistenciasPage } from './pages/AsistenciasPage';
import { CuotasPage } from './pages/CuotasPage';
import { FondosPage } from './pages/FondosPage';
import { UsuariosPage } from './pages/UsuariosPage';
import { ConfiguracionPage } from './pages/ConfiguracionPage';

const AppContent: React.FC = () => {
  const { session, lists, initializingOffline, t } = useAuth();
  const [currentPage, setCurrentPage] = useState<PageId>('inicio');
  const [pendingSocioId, setPendingSocioId] = useState<string | null>(null);

  const handleConsumeInitialSocio = useCallback(() => {
    setPendingSocioId(null);
  }, []);

  const handleNavigateToSocio = useCallback(
    (idSocio: string) => {
      if (!session?.permisos.socios.ver) return;
      setPendingSocioId(idSocio);
      setCurrentPage('socios');
    },
    [session?.permisos.socios.ver]
  );

  if (initializingOffline) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center px-4">
        <div className="text-sm font-medium text-[#55635A]">{t('app.cargando')}</div>
      </div>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  if (session.estado === 'pendiente' || session.estado === 'inactivo') {
    return <StatusGatePage estado={session.estado} />;
  }

  if (!lists) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center px-4">
        <div className="text-sm font-medium text-[#55635A]">{t('app.cargando')}</div>
      </div>
    );
  }

  const canVerFinanzas = Boolean(session.permisos.finanzas?.ver);

  const safePage: PageId =
    currentPage === 'socios' && !session.permisos.socios.ver
      ? 'inicio'
      : currentPage === 'familias' && !session.permisos.familias.ver
        ? 'inicio'
        : currentPage === 'datosRamas' &&
            !session.permisos.datosUnidad.ver &&
            !session.permisos.especialidades.ver
          ? 'inicio'
          : currentPage === 'asistencias' && !session.permisos.asistencias.ver
            ? 'inicio'
            : (currentPage === 'cuotas' || currentPage === 'fondos') && !canVerFinanzas
              ? 'inicio'
              : currentPage === 'configuracion' && !session.permisos.configuracion.ver
                ? 'inicio'
                : currentPage;

  const sessionKey = `${session.rol}-${session.estado}-${session.mail}`;

  return (
    <Layout key={sessionKey} currentPage={safePage} onNavigate={setCurrentPage}>
      {safePage === 'inicio' && (
        <InicioPage
          onNavigate={setCurrentPage}
          onNavigateToSocio={handleNavigateToSocio}
        />
      )}
      {safePage === 'socios' && (
        <SociosPage
          initialSocioId={pendingSocioId}
          onConsumeInitialSocio={handleConsumeInitialSocio}
        />
      )}
      {safePage === 'familias' && <DatosFamiliasPage />}
      {safePage === 'datosRamas' && <DatosRamasPage />}
      {safePage === 'asistencias' && <AsistenciasPage />}
      {safePage === 'cuotas' && canVerFinanzas && <CuotasPage />}
      {safePage === 'fondos' && canVerFinanzas && <FondosPage />}
      {safePage === 'usuarios' && <UsuariosPage />}
      {safePage === 'configuracion' && <ConfiguracionPage />}
    </Layout>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
