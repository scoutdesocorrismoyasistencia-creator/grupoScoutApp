export const DEFAULT_TEXTS: Record<string, string> = {
  'app.titulo': 'Grupo Scout N°\u00A015',
  'app.subtitulo': 'Gestión de Grupo',
  'login.titulo': 'Ingreso al sistema del Grupo Scout N°\u00A015',
  'login.descripcion': 'Accedé con tu cuenta de Google autorizada para consultar y gestionar información del grupo.',
  'login.boton': 'Ingresar con Google',
  'estado.pendiente.titulo': 'Tu acceso está pendiente de aprobación',
  'estado.pendiente.descripcion': 'Un administrador del grupo debe asignar tu rol y confirmar tu cuenta antes de que puedas ingresar.',
  'estado.inactivo.titulo': 'Tu usuario está inactivo',
  'estado.inactivo.descripcion': 'Tu acceso se encuentra deshabilitado. Comunicate con la Jefatura de Grupo si creés que es un error.',
  'nav.inicio': 'Inicio',
  'nav.socios': 'Socios',
  'nav.familias': 'Datos Familiares',
  'nav.datosRamas': 'Datos Ramas',
  'nav.asistencias': 'Asistencias',
  'nav.usuarios': 'Usuarios',
  'nav.cerrarSesion': 'Cerrar sesión',
  'inicio.bienvenida': 'Bienvenido,',
  'inicio.subtitulo': 'Resumen general del grupo y seguimiento de registros recientes.',
  'socios.titulo': 'Padrón de Socios',
  'socios.subtitulo': 'Administración de datos personales, cobertura de seguro y contactos responsables.',
  'socios.ayudaResponsables': "Si el inscripto es mayor de edad, colocá 'No aplica' en Responsable Único y Responsables Separados. Los datos del responsable corresponden a un contacto de emergencia.",
  'familias.titulo': 'Datos Familiares',
  'familias.subtitulo': 'Consulta rápida de responsables, vínculos familiares y contactos de emergencia.',
  'datosRamas.titulo': 'Datos de Ramas',
  'datosRamas.subtitulo': 'Seguimiento de progresión, jerarquías, patrullas y especialidades por unidad.',
  'asistencias.titulo': 'Asistencias',
  'asistencias.subtitulo': 'Control de presentismo, registro de actividades y corrección de planillas.',
  'usuarios.titulo': 'Usuarios y Permisos',
  'usuarios.subtitulo': 'Gestión de accesos, roles asignados y aprobación de cuentas nuevas.',
};

export function resolveText(
  configTextos: Record<string, string> | undefined,
  key: string,
  fallback?: string
): string {
  if (configTextos && configTextos[key]) {
    const val = configTextos[key];
    if (key === 'app.titulo' && val.trim() === 'Grupo Scout') {
      return 'Grupo Scout N°\u00A015';
    }
    if (key === 'login.titulo' && val.trim() === 'Ingreso al sistema del Grupo Scout') {
      return 'Ingreso al sistema del Grupo Scout N°\u00A015';
    }
    return val;
  }
  if (DEFAULT_TEXTS[key]) {
    return DEFAULT_TEXTS[key];
  }
  return fallback ?? key;
}
