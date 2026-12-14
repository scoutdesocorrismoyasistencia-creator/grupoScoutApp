export type EstadoUsuario = 'activo' | 'pendiente' | 'inactivo';

export type SiNo = 'Sí' | 'No';
export type SiNoNoAplica = 'Sí' | 'No' | 'No aplica';

export type ApiErrorCode =
  | 'NO_AUTH'
  | 'PENDING'
  | 'INACTIVE'
  | 'FORBIDDEN'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'SERVER';

export interface ApiErrorPayload {
  code: ApiErrorCode;
  message: string;
  fields?: Record<string, string>;
  isNetworkError?: boolean;
}

export class ApiError extends Error {
  code: ApiErrorCode;
  fields?: Record<string, string>;
  isNetworkError: boolean;

  constructor(payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiError';
    this.code = payload.code;
    this.fields = payload.fields;
    this.isNetworkError = Boolean(payload.isNetworkError);
  }
}

export interface SessionPermisos {
  socios: { ver: boolean; crear: boolean; editar: boolean };
  familias: { ver: boolean; editar: boolean; cualquierRama: boolean };
  datosUnidad: { ver: boolean };
  especialidades: { ver: boolean; otorgar: boolean };
  asistencias: { ver: boolean; tomar: boolean; corregir: boolean; cualquierRama: boolean };
  usuarios: { verTodos: boolean; cambiarRol: boolean; aceptar: boolean; eliminar: boolean };
  historico: { socios: boolean };
  configuracion: { ver: boolean; editar: boolean };
  finanzas?: { ver: boolean; editar: boolean };
}

export interface Session {
  mail: string;
  nickname: string;
  nombres: string;
  idSocio: string | null;
  rol: string;
  rolNombre: string;
  estado: EstadoUsuario;
  alcance: {
    rama: string;
    unidad: string;
    todasRamas: boolean;
    unidadTodas?: boolean;
  };
  permisos: SessionPermisos;
}

export type ConfigCampoTabla = 'socios' | 'datosUnidad' | 'especialidades';

export type ConfigCampoTipo =
  | 'texto'
  | 'textoLargo'
  | 'numero'
  | 'fecha'
  | 'siNo'
  | 'lista';

export interface ConfigCampo {
  id: string;
  tabla: ConfigCampoTabla;
  etiqueta: string;
  tipo: ConfigCampoTipo;
  obligatorio: boolean;
  longitudMax?: number | null;
  ayuda?: string;
  visibleTabla: boolean;
  visibleForm: boolean;
  orden: number;
  opciones?: string[];
  columna?: string;
  roles?: string[];
  activo?: boolean;
}

export interface ConfigCampoTablaMeta {
  clave: ConfigCampoTabla;
  nombre: string;
  hoja: string;
  columnasLibres: string[];
}

export type ConfigCampoTipoMeta =
  | ConfigCampoTipo
  | {
      clave?: ConfigCampoTipo;
      id?: ConfigCampoTipo;
      valor?: ConfigCampoTipo;
      nombre?: string;
      etiqueta?: string;
      label?: string;
    };

export interface GetConfigCamposResponse {
  campos: ConfigCampo[];
  tablas: ConfigCampoTablaMeta[];
  roles: RolOption[];
  tipos: ConfigCampoTipoMeta[];
  maximoPorTabla?: number;
}

export interface SaveConfigCampoResponse {
  id: string;
}

export interface ConfigResponse {
  textos: Record<string, string>;
  campos?: ConfigCampo[];
}

export interface BootstrapResponse {
  session: Session;
  config?: ConfigResponse;
  lists?: ListsData;
  inicio?: InicioData;
}

export interface UnidadOption {
  id: string;
  nombre: string;
  rama: string;
  activa: boolean;
}

export interface PatrullaOption {
  id: string;
  nombre: string;
  rama: string;
  unidad: string;
}

export interface JerarquiaOption {
  id: string;
  nombre: string;
  rama: string;
  posicion: string;
}

export interface ProgresionOption {
  id: string;
  nombre: string;
  rama: string;
  posicion: string;
}

export interface RolOption {
  id: string;
  nombre: string;
}

export interface ListsData {
  ramas: string[];
  posiciones: string[];
  rolesFamilia: string[];
  rolesRama: string[];
  areas: string[];
  respUnico: string[];
  asistencia: string[];
  tiposActividad: string[];
  estados: string[];
  becas?: string[];
  categoriasFondos?: string[];
  unidades: UnidadOption[];
  patrullas: PatrullaOption[];
  jerarquias: JerarquiaOption[];
  progresiones: ProgresionOption[];
  roles: RolOption[];
}

export interface InicioTotales {
  socios: number;
  beneficiarios: number;
  dirigentes: number;
  ayudantes: number;
  altasRecientes: number;
}

export interface AltaRecienteItem {
  idSocio: string;
  nombres: string;
  posicion: string;
  rama: string;
  fechaAlta: string;
}

export interface RegistroSinCompletarItem {
  idSocio: string;
  nombres: string;
  motivo: string;
}

export interface InicioData {
  totales: InicioTotales;
  altasRecientes: AltaRecienteItem[];
  sinCompletar: RegistroSinCompletarItem[];
}

export interface SocioSummary {
  id: string;
  activo: SiNo;
  nombres: string;
  dni: string;
  rama: string;
  unidad: string;
  edad: number;
  posicion: string;
  seguro: SiNo;
  extras?: Record<string, string>;
}

export interface ListSociosResponse {
  totales: {
    socios: number;
    asegurados: number;
  };
  items: SocioSummary[];
}

export interface SocioRecord {
  id: string;
  activo: SiNo;
  seguro: SiNo;
  numeroSeguro: string;
  nombres: string;
  posicion: string;
  rama: string;
  unidad: string;
  dni: string;
  fechaNacimiento: string;
  edad?: number;
}

export interface ResponsableRecord {
  id?: string;
  nombres: string;
  dni: string;
  telefono: string;
  rol: string;
  direccion: string;
  localidad: string;
  responsableUnico: SiNoNoAplica;
  responsablesSeparados: SiNoNoAplica;
}

export interface SocioDetailResponse {
  socio: SocioRecord;
  responsables: ResponsableRecord[];
  extras?: Record<string, string>;
  editable?: boolean;
}

export interface FamiliaResponsableSummary {
  rol: string;
  nombres: string;
  dni: string;
  telefono: string;
  direccion: string;
  localidad: string;
}

export interface FamiliaItem {
  idSocio: string;
  nombres: string;
  activo: SiNo;
  rama: string;
  unidad: string;
  posicion: string;
  responsableUnico: SiNoNoAplica;
  responsablesSeparados: SiNoNoAplica;
  r1: FamiliaResponsableSummary | null;
  r2: FamiliaResponsableSummary | null;
  editable: boolean;
}

export interface ListFamiliasResponse {
  items: FamiliaItem[];
}

export interface DatosRamaItem {
  id: string;
  idSocio: string;
  nombres: string;
  unidad: string;
  fechaIngreso: string;
  numeroPertenencia: string;
  rol: string;
  jerarquia: string;
  patrulla: string;
  promesa: string;
  progresion: string;
  lealtad: string;
  investidura: string;
  legajo: string;
  especialidades?: number | null;
  asistencias: number | null;
  sabados: number | null;
  presentesSabados?: number | null;
  porcentaje: number | null;
  editable: boolean;
  extras?: Record<string, string>;
}

export interface ListDatosRamaResponse {
  carteles: {
    rama: string;
    unidad: string;
    beneficiarios: number;
    dirigentes: number;
  };
  items: DatosRamaItem[];
}

export interface DatosRamaEditFields {
  fechaIngreso: string;
  numeroPertenencia: string;
  jerarquia: string;
  patrulla: string;
  promesa: string;
  progresion: string;
  lealtad: string;
  investidura: string;
  legajo: string;
}

export interface DatosRamaDetailResponse {
  registro: DatosRamaItem & { rama: string; activo: SiNo };
  socio: SocioRecord;
  responsables: ResponsableRecord[];
  editable?: boolean;
}

export interface EspecialidadItem {
  id: string;
  idSocio: string;
  nombres: string;
  rama: string;
  area: string;
  especialidad: string;
  fechaEntrega: string;
  observaciones: string;
  editable: boolean;
  extras?: Record<string, string>;
}

export interface ListEspecialidadesResponse {
  carteles: {
    rama: string;
    unidad: string;
    beneficiarios: number;
    dirigentes: number;
  };
  items: EspecialidadItem[];
}

export interface SocioParaSelect {
  idSocio: string;
  nombres: string;
  posicion?: string;
  rama?: string;
}

export interface AsistenciaResumenItem {
  idSocio: string;
  nombres: string;
  rol: string;
  patrulla: string;
  asistencias: number;
  sabados: number;
  presentesSabados?: number | null;
  porcentaje: number | null;
}

export interface ListAsistenciasResponse {
  carteles: {
    rama: string;
    unidad: string;
    socios: number;
  };
  items: AsistenciaResumenItem[];
}

export interface PlanillaSocioItem {
  idSocio: string;
  nombres: string;
  rol: string;
  patrulla: string;
}

export interface ActividadSummary {
  idActividad: string;
  fecha: string;
  tipo: string;
  estado: string;
  detalle?: string;
  unidad?: string;
}

export interface ActividadAsistenciaRow {
  idSocio: string;
  nombres: string;
  rol?: string;
  presente: boolean;
  justificado: boolean;
  registrado?: boolean;
}

export interface ActividadDetailResponse {
  idActividad: string;
  rama?: string;
  unidad?: string;
  tipo: string;
  fecha: string;
  detalle: string;
  estado: string;
  items: ActividadAsistenciaRow[];
}

export interface AsistenciaSocioActividadItem {
  idActividad: string;
  fecha: string;
  tipo: string;
  detalle: string;
  unidad: string;
  estado: string;
}

export interface AsistenciasSocioResponse {
  socio: {
    idSocio: string;
    nombres: string;
    rama: string;
    unidad: string;
  };
  desde: string;
  hasta: string;
  resumen: {
    presentes: number;
    justificados: number;
    ausentes: number;
    sinRegistro: number;
    total: number;
  };
  items: AsistenciaSocioActividadItem[];
}

export interface UsuarioItem {
  id: string;
  mail: string;
  idSocio: string | null;
  nombres: string;
  nickname: string;
  rol: string;
  rolNombre?: string;
  estado: EstadoUsuario;
  tesorero?: SiNo;
}

export interface FinanzasConfig {
  cuota: number;
  inscripcion: number;
  ultimaModificacion?: string;
}

export interface CuotaCobroItem {
  id: string;
  fechaPago: string;
  ramaMomento: string;
  concepto: string;
  mesCuota: number | null;
  montoBase: number;
  becaAplicada: string;
  montoCobrado: number;
  estadoRegistro: string;
  modificadoPor: string;
}

export interface CuotaAnualSocioItem {
  idSocio: string;
  nombres: string;
  dni: string;
  rama: string;
  posicion: string;
  becaVigente: string;
  estadoInscripcion: string;
  mesesAdeudados: number[];
  alertaMorosidad: boolean;
  cobros: CuotaCobroItem[];
}

export interface ListCuotasAnualResponse {
  anio: number;
  valoresVigentes: {
    cuota: number;
    inscripcion: number;
  };
  items: CuotaAnualSocioItem[];
}

export interface FondoMovimientoItem {
  id: string;
  fecha: string;
  tipo: 'Ingreso' | 'Egreso';
  rama: string;
  categoria: string;
  descripcion: string;
  monto: number;
  estadoRegistro: string;
  esCalculado: boolean;
  editable: boolean;
  modificadoPor: string;
}

export interface ListFondosResponse {
  totales: {
    ingresos: number;
    egresos: number;
    saldo: number;
  };
  movimientos: FondoMovimientoItem[];
}

export type HistoricoModulo = 'socios' | 'datosUnidad' | 'especialidades' | 'asistencias';

export type HistoricoColumn = string | { clave: string; titulo: string };

export interface HistoricoResponse {
  columnas: HistoricoColumn[];
  filas: Record<string, string | number | null>[];
  truncado?: boolean;
}

export type PageId =
  | 'inicio'
  | 'socios'
  | 'familias'
  | 'datosRamas'
  | 'asistencias'
  | 'cuotas'
  | 'fondos'
  | 'usuarios'
  | 'configuracion';

export type TextCatalogPagina =
  | 'Menú'
  | 'Inicio'
  | 'Socios'
  | 'Datos Familiares'
  | 'Datos Ramas'
  | 'Asistencias'
  | 'Usuarios'
  | 'Histórico'
  | 'Mensajes generales';

export interface TextCatalogEntry {
  clave: string;
  textoOriginal: string;
  pagina: TextCatalogPagina;
  descripcion: string;
  variables: readonly string[];
  editable: boolean;
}

export interface SaveConfigTextosCambio {
  clave: string;
  texto: string;
}

export interface SaveConfigTextosResponse {
  guardados: number;
}

export interface ConfigRegistroFila {
  fecha: string;
  usuario: string;
  que: string;
  anterior: string;
  nuevo: string;
}

export interface ListConfigRegistroResponse {
  filas: ConfigRegistroFila[];
  total: number;
}

export type MockPersonaKey =
  | 'jefe_grupo'
  | 'subjefe_grupo'
  | 'jefe_unidad'
  | 'dirigente'
  | 'admin_sistema'
  | 'pendiente'
  | 'inactivo';
