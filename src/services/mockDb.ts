import { UNIDAD_TODAS_ID } from '../config/constants';
import {
  ApiError,
  type ActividadDetailResponse,
  type ActividadSummary,
  type ConfigResponse,
  type DatosRamaItem,
  type EspecialidadItem,
  type FamiliaItem,
  type HistoricoModulo,
  type HistoricoResponse,
  type InicioData,
  type ListsData,
  type ResponsableRecord,
  type Session,
  type SiNoNoAplica,
  type SocioRecord,
  type UsuarioItem,
} from '../types';
import {
  calculateAge,
  getUnidadTodasId,
  isUnidadTodas,
  isUnidadTodasOption,
  isValidDni,
  isValidTelefono,
  isValidUrl,
} from '../utils/format';

let runtimeSession: Session | null = null;
let runtimeLists: ListsData | null = null;

function isTodasUnit(unidadId?: string | null): boolean {
  return isUnidadTodas(unidadId, runtimeLists);
}

function getTodasId(): string {
  return getUnidadTodasId(runtimeLists);
}

export function syncMockContext(session: Session | null, lists: ListsData | null) {
  runtimeSession = session ? structuredClone(session) : null;
  runtimeLists = lists ? structuredClone(lists) : null;

  if (!runtimeSession || !runtimeLists) return;

  const validRamas = runtimeLists.ramas ?? [];
  const activeUnits = (runtimeLists.unidades ?? []).filter((u) => u.activa);
  const todasId = getTodasId();

  const findUnitForRama = (rama: string, preferredUnit?: string): string => {
    if (
      preferredUnit &&
      activeUnits.some((u) => u.id === preferredUnit && !isUnidadTodasOption(u) && u.rama === rama)
    ) {
      return preferredUnit;
    }
    const first = activeUnits.find((u) => !isUnidadTodasOption(u) && u.rama === rama);
    if (first) return first.id;
    const anyNonTodas = activeUnits.find((u) => !isUnidadTodasOption(u));
    return anyNonTodas?.id ?? todasId;
  };

  // Align mockSocios with real ramas & unit IDs
  mockSocios.forEach((entry, idx) => {
    if (validRamas.length > 0 && !validRamas.includes(entry.socio.rama)) {
      entry.socio.rama =
        runtimeSession?.alcance.rama && validRamas.includes(runtimeSession.alcance.rama)
          ? runtimeSession.alcance.rama
          : validRamas[idx % validRamas.length];
    }

    if (isTodasUnit(entry.socio.unidad)) {
      entry.socio.unidad = todasId;
    } else {
      const unitValid = activeUnits.some(
        (u) => u.id === entry.socio.unidad && u.rama === entry.socio.rama
      );
      if (!unitValid) {
        const preferred =
          runtimeSession?.alcance.rama === entry.socio.rama &&
          runtimeSession.alcance.unidad &&
          !isTodasUnit(runtimeSession.alcance.unidad)
            ? runtimeSession.alcance.unidad
            : undefined;
        entry.socio.unidad = findUnitForRama(entry.socio.rama, preferred);
      }
    }
  });

  // Align mockDatosRama IDs with real patrullas, jerarquias, progresiones
  const patrullas = runtimeLists.patrullas ?? [];
  const jerarquias = runtimeLists.jerarquias ?? [];
  const progresiones = runtimeLists.progresiones ?? [];

  mockDatosRama.forEach((dr) => {
    const socioEntry = mockSocios.find((s) => s.socio.id === dr.idSocio);
    if (!socioEntry) return;
    const { rama, unidad } = socioEntry.socio;
    const isDirigente = dr.rol === 'Dirigente';

    if (dr.patrulla) {
      const validPatrulla = patrullas.some((p) => p.id === dr.patrulla && p.rama === rama);
      if (!validPatrulla) {
        const match =
          patrullas.find((p) => p.rama === rama && p.unidad === unidad) ??
          patrullas.find((p) => p.rama === rama);
        dr.patrulla = match?.id ?? '';
      }
    }

    if (dr.jerarquia) {
      const validJrq = jerarquias.some((j) => j.id === dr.jerarquia);
      if (!validJrq) {
        const match = isDirigente
          ? jerarquias.find((j) => j.posicion === 'Dirigente' && (!j.rama || j.rama === ''))
          : jerarquias.find((j) => j.posicion === 'Beneficiario' && j.rama === rama);
        dr.jerarquia = match?.id ?? '';
      }
    }

    if (dr.progresion) {
      const validPgn = progresiones.some((p) => p.id === dr.progresion);
      if (!validPgn) {
        const match = isDirigente
          ? progresiones.find((p) => p.posicion === 'Dirigente' && (!p.rama || p.rama === ''))
          : progresiones.find((p) => p.posicion === 'Beneficiario' && p.rama === rama);
        dr.progresion = match?.id ?? '';
      }
    }
  });

  // Align mockEspecialidades with real ramas & areas
  const areas = runtimeLists.areas ?? [];
  mockEspecialidades.forEach((esp) => {
    const socioEntry = mockSocios.find((s) => s.socio.id === esp.idSocio);
    if (socioEntry) {
      esp.rama = socioEntry.socio.rama;
    } else if (validRamas.length > 0 && !validRamas.includes(esp.rama)) {
      esp.rama = validRamas[0];
    }
    if (areas.length > 0 && !areas.includes(esp.area)) {
      esp.area = areas[0];
    }
  });

  // Align mockActividades with real ramas, unit IDs, and tiposActividad
  const tiposActividad = runtimeLists.tiposActividad ?? [];
  mockActividades.forEach((act) => {
    if (validRamas.length > 0 && !validRamas.includes(act.rama)) {
      act.rama =
        runtimeSession?.alcance.rama && validRamas.includes(runtimeSession.alcance.rama)
          ? runtimeSession.alcance.rama
          : validRamas[0];
    }
    const unitValid = activeUnits.some(
      (u) => u.id === act.unidad && u.rama === act.rama && !isUnidadTodasOption(u)
    );
    if (!unitValid) {
      const preferred =
        runtimeSession?.alcance.rama === act.rama &&
        runtimeSession.alcance.unidad &&
        !isTodasUnit(runtimeSession.alcance.unidad)
          ? runtimeSession.alcance.unidad
          : undefined;
      act.unidad = findUnitForRama(act.rama, preferred);
    }
    if (tiposActividad.length > 0 && !tiposActividad.includes(act.tipo)) {
      act.tipo = tiposActividad[0];
    }
  });

  // Align mockUsuarios roles with real roles and ensure current session user is present
  const roles = runtimeLists.roles ?? [];
  mockUsuarios.forEach((u) => {
    if (u.rol && roles.length > 0 && !roles.some((r) => r.id === u.rol)) {
      u.rol = roles[0].id;
    }
  });

  if (runtimeSession.mail) {
    const existingSelf = mockUsuarios.find(
      (u) => u.mail.toLowerCase() === runtimeSession!.mail.toLowerCase()
    );
    if (existingSelf) {
      existingSelf.rol = runtimeSession.rol || existingSelf.rol;
      existingSelf.idSocio = runtimeSession.idSocio ?? existingSelf.idSocio;
      existingSelf.nombres = runtimeSession.nombres || existingSelf.nombres;
      existingSelf.nickname = runtimeSession.nickname || existingSelf.nickname;
      existingSelf.estado = runtimeSession.estado;
    } else {
      mockUsuarios.unshift({
        id: 'USR-SELF',
        mail: runtimeSession.mail,
        idSocio: runtimeSession.idSocio,
        nombres: runtimeSession.nombres || runtimeSession.nickname || runtimeSession.mail,
        nickname: runtimeSession.nickname || runtimeSession.nombres || 'Usuario',
        rol: runtimeSession.rol,
        estado: runtimeSession.estado,
      });
    }
  }
}

const LISTS: ListsData = {
  ramas: ['Lobatos', 'Scout', 'Raider', 'Rover'],
  posiciones: ['Beneficiario', 'Dirigente', 'Adulto', 'Ayudante'],
  rolesFamilia: ['Madre', 'Padre', 'Tutor/a', 'Abuelo/a', 'Hermano/a Mayor', 'Contacto de Emergencia'],
  rolesRama: ['Beneficiario', 'Dirigente'],
  areas: ['Vida en la Naturaleza', 'Servicio y Comunidad', 'Arte y Expresión', 'Ciencia y Tecnología', 'Deportes y Salud'],
  respUnico: ['Sí', 'No', 'No aplica'],
  asistencia: ['Presente', 'Ausente', 'Justificado'],
  tiposActividad: ['Reunión de Sábado', 'Campamento', 'Salida / Excursión', 'Servicio Comunitario', 'Acantonamiento'],
  estados: ['activo', 'pendiente', 'inactivo'],
  becas: ['0%', '25%', '50%', '75%', '100%'],
  categoriasFondos: [
    'Materiales de Unidad',
    'Campamentos y Salidas',
    'Equipamiento de Grupo',
    'Servicios y Mantenimiento',
    'Eventos y Beneficios',
    'Otros',
  ],
  unidades: [
    { id: 'UNT-001', nombre: 'Manada Waingunga', rama: 'Lobatos', activa: true },
    { id: 'UNT-002', nombre: 'Manada Seeonee', rama: 'Lobatos', activa: true },
    { id: 'UNT-003', nombre: 'Jacques Sevin', rama: 'Scout', activa: true },
    { id: 'UNT-004', nombre: 'Comunidad Cruz del Sur', rama: 'Raider', activa: true },
    { id: 'UNT-005', nombre: 'Clan Baden Powell', rama: 'Rover', activa: true },
    { id: 'UNT-006', nombre: 'Manada Antigua', rama: 'Lobatos', activa: false },
    { id: UNIDAD_TODAS_ID, nombre: 'Todas', rama: '', activa: true },
  ],
  patrullas: [
    { id: 'PTR-001', nombre: 'Seisena Blanca', rama: 'Lobatos', unidad: 'UNT-001' },
    { id: 'PTR-002', nombre: 'Seisena Gris', rama: 'Lobatos', unidad: 'UNT-002' },
    { id: 'PTR-003', nombre: 'Patrulla Águilas', rama: 'Scout', unidad: 'UNT-003' },
    { id: 'PTR-004', nombre: 'Patrulla Pumas', rama: 'Scout', unidad: 'UNT-003' },
    { id: 'PTR-005', nombre: 'Patrulla Halcones', rama: 'Scout', unidad: '' },
    { id: 'PTR-006', nombre: 'Equipo Sur', rama: 'Raider', unidad: 'UNT-004' },
    { id: 'PTR-007', nombre: 'Equipo Norte', rama: 'Raider', unidad: 'UNT-004' },
    { id: 'PTR-008', nombre: 'Equipo Cumbre', rama: 'Rover', unidad: 'UNT-005' },
  ],
  jerarquias: [
    { id: 'JRQ-001', nombre: 'Seisenero', rama: 'Lobatos', posicion: 'Beneficiario' },
    { id: 'JRQ-002', nombre: 'Subseisenero', rama: 'Lobatos', posicion: 'Beneficiario' },
    { id: 'JRQ-003', nombre: 'Guía de Patrulla', rama: 'Scout', posicion: 'Beneficiario' },
    { id: 'JRQ-004', nombre: 'Subguía de Patrulla', rama: 'Scout', posicion: 'Beneficiario' },
    { id: 'JRQ-005', nombre: 'Jefe de Equipo', rama: 'Raider', posicion: 'Beneficiario' },
    { id: 'JRQ-006', nombre: 'Coordinador de Clan', rama: 'Rover', posicion: 'Beneficiario' },
    { id: 'JRQ-007', nombre: 'Jefe de Rama', rama: '', posicion: 'Dirigente' },
    { id: 'JRQ-008', nombre: 'Subjefe de Rama', rama: '', posicion: 'Dirigente' },
    { id: 'JRQ-009', nombre: 'Ayudante de Rama', rama: '', posicion: 'Dirigente' },
  ],
  progresiones: [
    { id: 'PGN-001', nombre: 'Pata Tierna', rama: 'Lobatos', posicion: 'Beneficiario' },
    { id: 'PGN-002', nombre: 'Saltador', rama: 'Lobatos', posicion: 'Beneficiario' },
    { id: 'PGN-003', nombre: 'Rastreador', rama: 'Scout', posicion: 'Beneficiario' },
    { id: 'PGN-004', nombre: 'Explorador', rama: 'Scout', posicion: 'Beneficiario' },
    { id: 'PGN-005', nombre: 'Pista', rama: 'Raider', posicion: 'Beneficiario' },
    { id: 'PGN-006', nombre: 'Senda', rama: 'Raider', posicion: 'Beneficiario' },
    { id: 'PGN-007', nombre: 'Desafío', rama: 'Rover', posicion: 'Beneficiario' },
    { id: 'PGN-008', nombre: 'Insignia de Madera', rama: '', posicion: 'Dirigente' },
    { id: 'PGN-009', nombre: 'Formación Básica', rama: '', posicion: 'Dirigente' },
  ],
  roles: [
    { id: 'DGT-001', nombre: 'Jefe de Grupo' },
    { id: 'DGT-002', nombre: 'Subjefe de Grupo' },
    { id: 'DGT-003', nombre: 'Jefe de Unidad' },
    { id: 'DGT-004', nombre: 'Dirigente' },
    { id: 'DGT-005', nombre: 'Administrador de Sistema' },
  ],
};

interface MockSocioEntry {
  socio: SocioRecord;
  responsables: ResponsableRecord[];
  fechaAlta: string;
}

const mockSocios: MockSocioEntry[] = [
  {
    socio: {
      id: 'SOC-001',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44501234',
      nombres: 'Martín Alejandro Gómez',
      posicion: 'Dirigente',
      rama: 'Scout',
      unidad: UNIDAD_TODAS_ID,
      dni: '31458920',
      fechaNacimiento: '1985-04-12',
    },
    responsables: [
      {
        nombres: 'Lucía Fernanda Díaz',
        dni: '32789412',
        telefono: '1154829103',
        rol: 'Contacto de Emergencia',
        direccion: 'Av. Rivadavia 4520',
        localidad: 'CABA',
        responsableUnico: 'No aplica',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2018-03-10',
  },
  {
    socio: {
      id: 'SOC-002',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44501235',
      nombres: 'Laura Beatriz Fernández',
      posicion: 'Dirigente',
      rama: 'Lobatos',
      unidad: 'UNT-001',
      dni: '34812095',
      fechaNacimiento: '1990-08-21',
    },
    responsables: [
      {
        nombres: 'Carlos Alberto Fernández',
        dni: '16420391',
        telefono: '1162348811',
        rol: 'Contacto de Emergencia',
        direccion: 'Calle Mitre 842',
        localidad: 'Vicente López',
        responsableUnico: 'No aplica',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2020-04-05',
  },
  {
    socio: {
      id: 'SOC-003',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44501236',
      nombres: 'Esteban Nicolás Sosa',
      posicion: 'Dirigente',
      rama: 'Raider',
      unidad: 'UNT-004',
      dni: '36920144',
      fechaNacimiento: '1993-11-03',
    },
    responsables: [
      {
        nombres: 'Marta Elena Sosa',
        dni: '17903422',
        telefono: '1148992310',
        rol: 'Contacto de Emergencia',
        direccion: 'Belgrano 1245',
        localidad: 'San Isidro',
        responsableUnico: 'No aplica',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2022-05-14',
  },
  {
    socio: {
      id: 'SOC-004',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44502001',
      nombres: 'Mateo Benjamín Ruiz',
      posicion: 'Beneficiario',
      rama: 'Lobatos',
      unidad: 'UNT-001',
      dni: '51842310',
      fechaNacimiento: '2016-06-15',
    },
    responsables: [
      {
        nombres: 'Andrea Paola Ruiz',
        dni: '29510342',
        telefono: '1158302941',
        rol: 'Madre',
        direccion: 'Sarmiento 674',
        localidad: 'Olivos',
        responsableUnico: 'Sí',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2024-03-16',
  },
  {
    socio: {
      id: 'SOC-005',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44502002',
      nombres: 'Sofía Valentina Morales',
      posicion: 'Beneficiario',
      rama: 'Lobatos',
      unidad: 'UNT-002',
      dni: '52410983',
      fechaNacimiento: '2017-02-28',
    },
    responsables: [
      {
        nombres: 'Mariela Morales',
        dni: '30842190',
        telefono: '1164129900',
        rol: 'Madre',
        direccion: 'Lavalle 210',
        localidad: 'Florida',
        responsableUnico: 'No',
        responsablesSeparados: 'No',
      },
      {
        nombres: 'Hernán Morales',
        dni: '30129481',
        telefono: '1164129901',
        rol: 'Padre',
        direccion: 'Lavalle 210',
        localidad: 'Florida',
        responsableUnico: 'No',
        responsablesSeparados: 'No',
      },
    ],
    fechaAlta: '2026-07-04',
  },
  {
    socio: {
      id: 'SOC-006',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44503011',
      nombres: 'Lucas Agustín Pereyra',
      posicion: 'Beneficiario',
      rama: 'Scout',
      unidad: 'UNT-003',
      dni: '48291034',
      fechaNacimiento: '2013-09-10',
    },
    responsables: [
      {
        nombres: 'Silvina Pereyra',
        dni: '27481920',
        telefono: '1152940012',
        rol: 'Madre',
        direccion: 'Urquiza 1430',
        localidad: 'Vicente López',
        responsableUnico: 'Sí',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2023-04-08',
  },
  {
    socio: {
      id: 'SOC-007',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44503012',
      nombres: 'Camila Rocío Navarro',
      posicion: 'Beneficiario',
      rama: 'Scout',
      unidad: 'UNT-003',
      dni: '49102348',
      fechaNacimiento: '2014-01-19',
    },
    responsables: [
      {
        nombres: 'Pablo Navarro',
        dni: '26912834',
        telefono: '1149023318',
        rol: 'Padre',
        direccion: 'San Martín 2210',
        localidad: 'Olivos',
        responsableUnico: 'No',
        responsablesSeparados: 'Sí',
      },
      {
        nombres: 'Verónica Ledesma',
        dni: '28102934',
        telefono: '1149023319',
        rol: 'Madre',
        direccion: 'Arenales 980',
        localidad: 'Martínez',
        responsableUnico: 'No',
        responsablesSeparados: 'Sí',
      },
    ],
    fechaAlta: '2023-05-20',
  },
  {
    socio: {
      id: 'SOC-008',
      activo: 'Sí',
      seguro: 'No',
      numeroSeguro: '',
      nombres: 'Joaquín Tomás Acosta',
      posicion: 'Beneficiario',
      rama: 'Scout',
      unidad: 'UNT-003',
      dni: '49882104',
      fechaNacimiento: '2014-12-02',
    },
    responsables: [
      {
        nombres: 'Gabriel Acosta',
        dni: '25849102',
        telefono: '1167201145',
        rol: 'Padre',
        direccion: 'Maipú 3120',
        localidad: 'Olivos',
        responsableUnico: 'Sí',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2025-03-22',
  },
  {
    socio: {
      id: 'SOC-009',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44504008',
      nombres: 'Valentina Lucía Castro',
      posicion: 'Beneficiario',
      rama: 'Raider',
      unidad: 'UNT-004',
      dni: '46123980',
      fechaNacimiento: '2010-07-08',
    },
    responsables: [
      {
        nombres: 'Patricia Castro',
        dni: '24812039',
        telefono: '1150983321',
        rol: 'Madre',
        direccion: 'Libertador 1840',
        localidad: 'San Isidro',
        responsableUnico: 'Sí',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2021-04-10',
  },
  {
    socio: {
      id: 'SOC-010',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44504009',
      nombres: 'Santiago Ezequiel Méndez',
      posicion: 'Beneficiario',
      rama: 'Raider',
      unidad: 'UNT-004',
      dni: '46881204',
      fechaNacimiento: '2011-03-25',
    },
    responsables: [
      {
        nombres: 'Gustavo Méndez',
        dni: '23109482',
        telefono: '1169902134',
        rol: 'Padre',
        direccion: 'Chacabuco 512',
        localidad: 'San Isidro',
        responsableUnico: 'Sí',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2026-07-11',
  },
  {
    socio: {
      id: 'SOC-011',
      activo: 'Sí',
      seguro: 'Sí',
      numeroSeguro: '44505001',
      nombres: 'Julieta Milagros Romero',
      posicion: 'Beneficiario',
      rama: 'Rover',
      unidad: 'UNT-005',
      dni: '44120938',
      fechaNacimiento: '2006-10-14',
    },
    responsables: [
      {
        nombres: 'Claudia Romero',
        dni: '21948102',
        telefono: '1157118204',
        rol: 'Contacto de Emergencia',
        direccion: 'Alvear 720',
        localidad: 'Martínez',
        responsableUnico: 'No aplica',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2022-03-19',
  },
  {
    socio: {
      id: 'SOC-012',
      activo: 'No',
      seguro: 'No',
      numeroSeguro: '',
      nombres: 'Bautista Ignacio Torres',
      posicion: 'Beneficiario',
      rama: 'Rover',
      unidad: 'UNT-005',
      dni: '43910284',
      fechaNacimiento: '2005-05-30',
    },
    responsables: [
      {
        nombres: 'Diego Torres',
        dni: '20194812',
        telefono: '1144128890',
        rol: 'Contacto de Emergencia',
        direccion: 'Corrientes 890',
        localidad: 'Olivos',
        responsableUnico: 'No aplica',
        responsablesSeparados: 'No aplica',
      },
    ],
    fechaAlta: '2021-03-20',
  },
];

interface MockDatosRamaEntry {
  id: string;
  idSocio: string;
  fechaIngreso: string;
  numeroPertenencia: string;
  rol: 'Beneficiario' | 'Dirigente';
  jerarquia: string;
  patrulla: string;
  promesa: string;
  progresion: string;
  lealtad: string;
  investidura: string;
  legajo: string;
}

const mockDatosRama: MockDatosRamaEntry[] = [
  {
    id: 'DRM-001',
    idSocio: 'SOC-001',
    fechaIngreso: '2018-03-10',
    numeroPertenencia: '1042',
    rol: 'Dirigente',
    jerarquia: 'JRQ-007',
    patrulla: '',
    promesa: 'Sí',
    progresion: 'PGN-008',
    lealtad: '',
    investidura: '',
    legajo: 'https://drive.google.com/file/d/legajo-001',
  },
  {
    id: 'DRM-002',
    idSocio: 'SOC-002',
    fechaIngreso: '2020-04-05',
    numeroPertenencia: '1108',
    rol: 'Dirigente',
    jerarquia: 'JRQ-007',
    patrulla: '',
    promesa: 'Sí',
    progresion: 'PGN-008',
    lealtad: '',
    investidura: '',
    legajo: 'https://drive.google.com/file/d/legajo-002',
  },
  {
    id: 'DRM-003',
    idSocio: 'SOC-003',
    fechaIngreso: '2022-05-14',
    numeroPertenencia: '1290',
    rol: 'Dirigente',
    jerarquia: 'JRQ-008',
    patrulla: '',
    promesa: 'Sí',
    progresion: 'PGN-009',
    lealtad: '',
    investidura: '',
    legajo: 'https://drive.google.com/file/d/legajo-003',
  },
  {
    id: 'DRM-004',
    idSocio: 'SOC-004',
    fechaIngreso: '2024-03-16',
    numeroPertenencia: '2014',
    rol: 'Beneficiario',
    jerarquia: 'JRQ-001',
    patrulla: 'PTR-001',
    promesa: 'Sí',
    progresion: 'PGN-002',
    lealtad: '',
    investidura: '',
    legajo: 'https://drive.google.com/file/d/legajo-004',
  },
  {
    id: 'DRM-005',
    idSocio: 'SOC-005',
    fechaIngreso: '2026-07-04',
    numeroPertenencia: '2199',
    rol: 'Beneficiario',
    jerarquia: 'JRQ-002',
    patrulla: 'PTR-002',
    promesa: 'No',
    progresion: 'PGN-001',
    lealtad: '',
    investidura: '',
    legajo: '',
  },
  {
    id: 'DRM-006',
    idSocio: 'SOC-006',
    fechaIngreso: '2023-04-08',
    numeroPertenencia: '3021',
    rol: 'Beneficiario',
    jerarquia: 'JRQ-003',
    patrulla: 'PTR-003',
    promesa: 'Sí',
    progresion: 'PGN-004',
    lealtad: 'Sí',
    investidura: 'Sí',
    legajo: 'https://drive.google.com/file/d/legajo-006',
  },
  {
    id: 'DRM-007',
    idSocio: 'SOC-007',
    fechaIngreso: '2023-05-20',
    numeroPertenencia: '3022',
    rol: 'Beneficiario',
    jerarquia: 'JRQ-004',
    patrulla: 'PTR-004',
    promesa: 'Sí',
    progresion: 'PGN-003',
    lealtad: 'Sí',
    investidura: 'No',
    legajo: 'https://drive.google.com/file/d/legajo-007',
  },
  {
    id: 'DRM-008',
    idSocio: 'SOC-008',
    fechaIngreso: '2025-03-22',
    numeroPertenencia: '3115',
    rol: 'Beneficiario',
    jerarquia: '',
    patrulla: 'PTR-003',
    promesa: 'No',
    progresion: 'PGN-003',
    lealtad: 'No',
    investidura: 'No',
    legajo: '',
  },
  {
    id: 'DRM-009',
    idSocio: 'SOC-009',
    fechaIngreso: '2021-04-10',
    numeroPertenencia: '4005',
    rol: 'Beneficiario',
    jerarquia: 'JRQ-005',
    patrulla: 'PTR-006',
    promesa: 'Sí',
    progresion: 'PGN-006',
    lealtad: 'Sí',
    investidura: 'Sí',
    legajo: 'https://drive.google.com/file/d/legajo-009',
  },
  {
    id: 'DRM-010',
    idSocio: 'SOC-010',
    fechaIngreso: '2026-07-11',
    numeroPertenencia: '4102',
    rol: 'Beneficiario',
    jerarquia: '',
    patrulla: 'PTR-007',
    promesa: 'No',
    progresion: 'PGN-005',
    lealtad: 'No',
    investidura: 'No',
    legajo: '',
  },
  {
    id: 'DRM-011',
    idSocio: 'SOC-011',
    fechaIngreso: '2022-03-19',
    numeroPertenencia: '5010',
    rol: 'Beneficiario',
    jerarquia: 'JRQ-006',
    patrulla: 'PTR-008',
    promesa: 'Sí',
    progresion: 'PGN-007',
    lealtad: '',
    investidura: '',
    legajo: 'https://drive.google.com/file/d/legajo-011',
  },
  {
    id: 'DRM-012',
    idSocio: 'SOC-012',
    fechaIngreso: '2021-03-20',
    numeroPertenencia: '5004',
    rol: 'Beneficiario',
    jerarquia: '',
    patrulla: 'PTR-008',
    promesa: 'Sí',
    progresion: 'PGN-007',
    lealtad: '',
    investidura: '',
    legajo: '',
  },
];

const mockEspecialidades: EspecialidadItem[] = [
  {
    id: 'ESP-001',
    idSocio: 'SOC-006',
    nombres: 'Lucas Agustín Pereyra',
    rama: 'Scout',
    area: 'Vida en la Naturaleza',
    especialidad: 'Pionerismo y Nudos',
    fechaEntrega: '2026-07-11',
    observaciones: 'Construyó torre de observación en el campo escuela.',
    editable: true,
  },
  {
    id: 'ESP-002',
    idSocio: 'SOC-007',
    nombres: 'Camila Rocío Navarro',
    rama: 'Scout',
    area: 'Deportes y Salud',
    especialidad: 'Primeros Auxilios',
    fechaEntrega: '2026-07-18',
    observaciones: 'Aprobó práctica de vendajes y botiquín de patrulla.',
    editable: true,
  },
  {
    id: 'ESP-003',
    idSocio: 'SOC-004',
    nombres: 'Mateo Benjamín Ruiz',
    rama: 'Lobatos',
    area: 'Arte y Expresión',
    especialidad: 'Teatro y Fogón',
    fechaEntrega: '2026-07-04',
    observaciones: 'Participó en la animación del fogón invernal.',
    editable: true,
  },
  {
    id: 'ESP-004',
    idSocio: 'SOC-009',
    nombres: 'Valentina Lucía Castro',
    rama: 'Raider',
    area: 'Servicio y Comunidad',
    especialidad: 'Gestión Solidaria',
    fechaEntrega: '2026-07-25',
    observaciones: 'Coordinó colecta de abrigos en el barrio.',
    editable: true,
  },
  {
    id: 'ESP-005',
    idSocio: 'SOC-011',
    nombres: 'Julieta Milagros Romero',
    rama: 'Rover',
    area: 'Ciencia y Tecnología',
    especialidad: 'Orientación y Cartografía',
    fechaEntrega: '2026-06-20',
    observaciones: 'Trazó ruta de caminata nocturna con brújula.',
    editable: true,
  },
];

interface MockActividadRecord {
  idActividad: string;
  rama: string;
  unidad: string;
  fecha: string;
  tipo: string;
  detalle: string;
  estado: 'Tomada' | 'Suspendida';
  items: { idSocio: string; presente: boolean; justificado: boolean }[];
}

const mockActividades: MockActividadRecord[] = [
  {
    idActividad: 'ACT-001',
    rama: 'Scout',
    unidad: 'UNT-003',
    fecha: '2026-07-04',
    tipo: 'Reunión de Sábado',
    detalle: 'Armado de carpas y técnicas de cabuyería',
    estado: 'Tomada',
    items: [
      { idSocio: 'SOC-001', presente: true, justificado: false },
      { idSocio: 'SOC-006', presente: true, justificado: false },
      { idSocio: 'SOC-007', presente: true, justificado: false },
      { idSocio: 'SOC-008', presente: false, justificado: true },
    ],
  },
  {
    idActividad: 'ACT-002',
    rama: 'Scout',
    unidad: 'UNT-003',
    fecha: '2026-07-11',
    tipo: 'Reunión de Sábado',
    detalle: 'Preparación para campamento de invierno',
    estado: 'Tomada',
    items: [
      { idSocio: 'SOC-001', presente: true, justificado: false },
      { idSocio: 'SOC-006', presente: true, justificado: false },
      { idSocio: 'SOC-007', presente: false, justificado: false },
      { idSocio: 'SOC-008', presente: true, justificado: false },
    ],
  },
  {
    idActividad: 'ACT-003',
    rama: 'Scout',
    unidad: 'UNT-003',
    fecha: '2026-07-18',
    tipo: 'Campamento',
    detalle: 'Campamento de Invierno en Tandil - Día 1',
    estado: 'Tomada',
    items: [
      { idSocio: 'SOC-001', presente: true, justificado: false },
      { idSocio: 'SOC-006', presente: true, justificado: false },
      { idSocio: 'SOC-007', presente: true, justificado: false },
      { idSocio: 'SOC-008', presente: true, justificado: false },
    ],
  },
  {
    idActividad: 'ACT-004',
    rama: 'Scout',
    unidad: 'UNT-003',
    fecha: '2026-07-25',
    tipo: 'Reunión de Sábado',
    detalle: 'Suspendida por alerta meteorológica',
    estado: 'Suspendida',
    items: [],
  },
  {
    idActividad: 'ACT-005',
    rama: 'Lobatos',
    unidad: 'UNT-001',
    fecha: '2026-07-04',
    tipo: 'Reunión de Sábado',
    detalle: 'Juegos en el bosque',
    estado: 'Tomada',
    items: [
      { idSocio: 'SOC-002', presente: true, justificado: false },
      { idSocio: 'SOC-004', presente: true, justificado: false },
    ],
  },
  {
    idActividad: 'ACT-006',
    rama: 'Lobatos',
    unidad: 'UNT-002',
    fecha: '2026-07-11',
    tipo: 'Reunión de Sábado',
    detalle: 'Gran Clamor y danza de Bagheera',
    estado: 'Tomada',
    items: [
      { idSocio: 'SOC-005', presente: true, justificado: false },
    ],
  },
  {
    idActividad: 'ACT-007',
    rama: 'Raider',
    unidad: 'UNT-004',
    fecha: '2026-07-11',
    tipo: 'Servicio Comunitario',
    detalle: 'Jornada de mantenimiento en plaza vecinal',
    estado: 'Tomada',
    items: [
      { idSocio: 'SOC-003', presente: true, justificado: false },
      { idSocio: 'SOC-009', presente: true, justificado: false },
      { idSocio: 'SOC-010', presente: true, justificado: false },
    ],
  },
  {
    idActividad: 'ACT-008',
    rama: 'Rover',
    unidad: 'UNT-005',
    fecha: '2026-07-18',
    tipo: 'Salida / Excursión',
    detalle: 'Caminata de reflexión a la reserva ecológica',
    estado: 'Tomada',
    items: [
      { idSocio: 'SOC-011', presente: true, justificado: false },
    ],
  },
];

const mockUsuarios: UsuarioItem[] = [
  {
    id: 'USR-001',
    mail: 'martin.gomez@gruposcout.org.ar',
    idSocio: 'SOC-001',
    nombres: 'Martín Alejandro Gómez',
    nickname: 'Águila Serena',
    rol: 'DGT-001',
    estado: 'activo',
    tesorero: 'Sí',
  },
  {
    id: 'USR-002',
    mail: 'laura.fernandez@gruposcout.org.ar',
    idSocio: 'SOC-002',
    nombres: 'Laura Beatriz Fernández',
    nickname: 'Loba Fiel',
    rol: 'DGT-003',
    estado: 'activo',
    tesorero: 'No',
  },
  {
    id: 'USR-003',
    mail: 'esteban.sosa@gruposcout.org.ar',
    idSocio: 'SOC-003',
    nombres: 'Esteban Nicolás Sosa',
    nickname: 'Búho Atento',
    rol: 'DGT-004',
    estado: 'activo',
    tesorero: 'No',
  },
  {
    id: 'USR-004',
    mail: 'carolina.mendez@gruposcout.org.ar',
    idSocio: null,
    nombres: '',
    nickname: 'Carolina',
    rol: '',
    estado: 'pendiente',
    tesorero: 'No',
  },
  {
    id: 'USR-005',
    mail: 'rodrigo.paz@gruposcout.org.ar',
    idSocio: null,
    nombres: '',
    nickname: 'Rodrigo',
    rol: 'DGT-004',
    estado: 'inactivo',
    tesorero: 'No',
  },
];

function computeAttendanceStats(
  idSocio: string,
  rama: string,
  unidad: string,
  desde?: string,
  hasta?: string
): { asistencias: number; sabados: number; porcentaje: number | null } {
  const relevant = mockActividades.filter((act) => {
    if (act.estado === 'Suspendida') return false;
    if (rama && act.rama !== rama) return false;
    if (unidad && !isTodasUnit(unidad) && act.unidad !== unidad) return false;
    if (desde && act.fecha < desde) return false;
    if (hasta && act.fecha > hasta) return false;
    return act.items.some((i) => i.idSocio === idSocio);
  });

  if (relevant.length === 0) {
    return { asistencias: 0, sabados: 0, porcentaje: null };
  }

  let presentes = 0;
  for (const act of relevant) {
    const row = act.items.find((i) => i.idSocio === idSocio);
    if (row && (row.presente || row.justificado)) {
      presentes += 1;
    }
  }
  const porcentaje = Math.round((presentes / relevant.length) * 100);
  return { asistencias: presentes, sabados: relevant.length, porcentaje };
}

function getActiveSession(): Session {
  if (!runtimeSession) {
    throw new ApiError({
      code: 'NO_AUTH',
      message: 'Tu sesión venció, volvé a iniciar sesión',
    });
  }
  return structuredClone(runtimeSession);
}

const MOCK_HISTORICO: Record<HistoricoModulo, HistoricoResponse> = {
  socios: {
    columnas: ['Fecha modificación', 'Modificado por', 'Nombres y Apellidos', 'DNI', 'Rama', 'Unidad', 'Posición', 'Seguro', 'Activo'],
    filas: [
      {
        'Fecha modificación': '2026-07-18T14:22:00',
        'Modificado por': 'Martín Alejandro Gómez',
        'Nombres y Apellidos': 'Joaquín Tomás Acosta',
        DNI: '49882104',
        Rama: 'Scout',
        Unidad: 'Jacques Sevin',
        Posición: 'Beneficiario',
        Seguro: 'No',
        Activo: 'Sí',
      },
      {
        'Fecha modificación': '2026-07-11T10:05:00',
        'Modificado por': 'Martín Alejandro Gómez',
        'Nombres y Apellidos': 'Santiago Ezequiel Méndez',
        DNI: '46881204',
        Rama: 'Raider',
        Unidad: 'Comunidad Cruz del Sur',
        Posición: 'Beneficiario',
        Seguro: 'Sí',
        Activo: 'Sí',
      },
      {
        'Fecha modificación': '2026-07-04T09:30:00',
        'Modificado por': 'Laura Beatriz Fernández',
        'Nombres y Apellidos': 'Sofía Valentina Morales',
        DNI: '52410983',
        Rama: 'Lobatos',
        Unidad: 'Manada Seeonee',
        Posición: 'Beneficiario',
        Seguro: 'Sí',
        Activo: 'Sí',
      },
    ],
  },
  datosUnidad: {
    columnas: ['Fecha modificación', 'Modificado por', 'Nombres y Apellidos', 'Rama', 'Jerarquía', 'Patrulla', 'Promesa', 'Progresión'],
    filas: [
      {
        'Fecha modificación': '2026-07-19T16:10:00',
        'Modificado por': 'Martín Alejandro Gómez',
        'Nombres y Apellidos': 'Lucas Agustín Pereyra',
        Rama: 'Scout',
        Jerarquía: 'Guía de Patrulla',
        Patrulla: 'Patrulla Águilas',
        Promesa: 'Sí',
        Progresión: 'Explorador',
      },
      {
        'Fecha modificación': '2026-07-12T11:45:00',
        'Modificado por': 'Martín Alejandro Gómez',
        'Nombres y Apellidos': 'Camila Rocío Navarro',
        Rama: 'Scout',
        Jerarquía: 'Subguía de Patrulla',
        Patrulla: 'Patrulla Pumas',
        Promesa: 'Sí',
        Progresión: 'Rastreador',
      },
    ],
  },
  especialidades: {
    columnas: ['Fecha modificación', 'Modificado por', 'Nombres y Apellidos', 'Área', 'Especialidad', 'Fecha de Entrega'],
    filas: [
      {
        'Fecha modificación': '2026-07-25T18:05:00',
        'Modificado por': 'Esteban Nicolás Sosa',
        'Nombres y Apellidos': 'Valentina Lucía Castro',
        Área: 'Servicio y Comunidad',
        Especialidad: 'Gestión Solidaria',
        'Fecha de Entrega': '2026-07-25',
      },
      {
        'Fecha modificación': '2026-07-18T17:40:00',
        'Modificado por': 'Martín Alejandro Gómez',
        'Nombres y Apellidos': 'Camila Rocío Navarro',
        Área: 'Deportes y Salud',
        Especialidad: 'Primeros Auxilios',
        'Fecha de Entrega': '2026-07-18',
      },
    ],
  },
  asistencias: {
    columnas: ['Fecha modificación', 'Modificado por', 'Fecha Actividad', 'Rama', 'Tipo de Actividad', 'Estado', 'Presentes'],
    filas: [
      {
        'Fecha modificación': '2026-07-25T13:15:00',
        'Modificado por': 'Martín Alejandro Gómez',
        'Fecha Actividad': '2026-07-25',
        Rama: 'Scout',
        'Tipo de Actividad': 'Reunión de Sábado',
        Estado: 'Suspendida',
        Presentes: 0,
      },
      {
        'Fecha modificación': '2026-07-18T20:00:00',
        'Modificado por': 'Martín Alejandro Gómez',
        'Fecha Actividad': '2026-07-18',
        Rama: 'Scout',
        'Tipo de Actividad': 'Campamento',
        Estado: 'Tomada',
        Presentes: 4,
      },
      {
        'Fecha modificación': '2026-07-11T17:50:00',
        'Modificado por': 'Martín Alejandro Gómez',
        'Fecha Actividad': '2026-07-11',
        Rama: 'Scout',
        'Tipo de Actividad': 'Reunión de Sábado',
        Estado: 'Tomada',
        Presentes: 3,
      },
    ],
  },
};

function canEditRow(session: Session, rama: string, unidad: string): boolean {
  if (session.estado !== 'activo') return false;
  const isDirigenteSoloLectura =
    session.rol === 'DGT-004' ||
    session.rolNombre?.trim().toLowerCase() === 'dirigente';
  if (isDirigenteSoloLectura) return false;
  if (session.alcance.todasRamas) return true;
  if (session.alcance.rama !== rama) return false;
  if (!session.alcance.unidad || isTodasUnit(session.alcance.unidad)) return true;
  return session.alcance.unidad === unidad || isTodasUnit(unidad);
}

export async function mockCall(action: string, params: Record<string, unknown> = {}): Promise<unknown> {
  // Simulate realistic network latency
  await new Promise((r) => setTimeout(r, 220));

  const session = getActiveSession();

  if (session.estado === 'pendiente') {
    throw new ApiError({ code: 'PENDING', message: 'Tu acceso está pendiente de aprobación.' });
  }
  if (session.estado === 'inactivo') {
    throw new ApiError({ code: 'INACTIVE', message: 'Tu usuario está inactivo.' });
  }

  switch (action) {
    case 'getConfig': {
      const cfg: ConfigResponse = {
        textos: {
          'app.titulo': 'Grupo Scout N°\u00A015',
          'app.subtitulo': 'Gestión de Grupo',
        },
        campos: [],
      };
      return cfg;
    }

    case 'getLists': {
      return structuredClone(runtimeLists ?? LISTS);
    }

    case 'getInicio': {
      const activos = mockSocios.filter((s) => s.socio.activo === 'Sí');
      const altas = mockSocios
        .filter((s) => s.fechaAlta >= '2026-06-20')
        .map((s) => ({
          idSocio: s.socio.id,
          nombres: s.socio.nombres,
          posicion: s.socio.posicion,
          rama: s.socio.rama,
          fechaAlta: s.fechaAlta,
        }));

      const sinCompletar = mockSocios
        .filter((s) => s.socio.activo === 'Sí')
        .flatMap((s) => {
          const issues: string[] = [];
          if (s.socio.seguro === 'No') issues.push('Sin cobertura de seguro');
          else if (!s.socio.numeroSeguro) issues.push('Falta número de seguro');
          const dr = mockDatosRama.find((d) => d.idSocio === s.socio.id);
          if (dr && !dr.legajo) issues.push('Falta enlace de legajo');
          if (issues.length === 0) return [];
          return [{ idSocio: s.socio.id, nombres: s.socio.nombres, motivo: issues.join(' · ') }];
        });

      const inicio: InicioData = {
        totales: {
          socios: activos.length,
          beneficiarios: activos.filter((s) => s.socio.posicion === 'Beneficiario').length,
          dirigentes: activos.filter((s) => s.socio.posicion === 'Dirigente').length,
          ayudantes: activos.filter((s) => s.socio.posicion === 'Ayudante').length,
          altasRecientes: altas.length,
        },
        altasRecientes: altas,
        sinCompletar,
      };
      return inicio;
    }

    case 'listSocios': {
      if (!session.permisos.socios.ver) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para ver el padrón de socios.' });
      }
      const activos = mockSocios.filter((s) => s.socio.activo === 'Sí');
      return {
        totales: {
          socios: activos.length,
          asegurados: activos.filter((s) => s.socio.seguro === 'Sí').length,
        },
        items: mockSocios.map((entry) => ({
          id: entry.socio.id,
          activo: entry.socio.activo,
          nombres: entry.socio.nombres,
          dni: entry.socio.dni,
          rama: entry.socio.rama,
          unidad: entry.socio.unidad,
          edad: calculateAge(entry.socio.fechaNacimiento),
          posicion: entry.socio.posicion,
          seguro: entry.socio.seguro,
        })),
      };
    }

    case 'listFamilias': {
      if (!session.permisos.familias.ver) {
        throw new ApiError({
          code: 'FORBIDDEN',
          message: 'No tenés permisos para consultar los datos familiares.',
        });
      }
      const verTodos = session.permisos.familias.cualquierRama || session.alcance.todasRamas;
      const filtered = mockSocios.filter((entry) => {
        if (verTodos) return true;
        if (entry.socio.rama !== session.alcance.rama) return false;
        if (!session.alcance.unidad || isTodasUnit(session.alcance.unidad)) return true;
        return entry.socio.unidad === session.alcance.unidad;
      });

      const items: FamiliaItem[] = filtered.map((entry) => {
        const isAdultoODirigente =
          entry.socio.posicion === 'Adulto' || entry.socio.posicion === 'Dirigente';
        const resp1 = entry.responsables[0] ?? null;
        const resp2 = entry.responsables[1] ?? null;

        const responsableUnico: SiNoNoAplica = isAdultoODirigente
          ? 'No aplica'
          : (resp1?.responsableUnico ?? 'No aplica');
        const responsablesSeparados: SiNoNoAplica = isAdultoODirigente
          ? 'No aplica'
          : (resp1?.responsablesSeparados ?? 'No aplica');

        return {
          idSocio: entry.socio.id,
          nombres: entry.socio.nombres,
          activo: entry.socio.activo,
          rama: entry.socio.rama,
          unidad: entry.socio.unidad,
          posicion: entry.socio.posicion,
          responsableUnico,
          responsablesSeparados,
          r1: resp1
            ? {
                rol: resp1.rol,
                nombres: resp1.nombres,
                dni: resp1.dni,
                telefono: resp1.telefono,
                direccion: resp1.direccion,
                localidad: resp1.localidad,
              }
            : null,
          r2: resp2
            ? {
                rol: resp2.rol,
                nombres: resp2.nombres,
                dni: resp2.dni,
                telefono: resp2.telefono,
                direccion: resp2.direccion,
                localidad: resp2.localidad,
              }
            : null,
          editable: Boolean(session.permisos.familias.editar),
        };
      });

      return { items };
    }

    case 'getSocio': {
      if (!session.permisos.socios.ver && !session.permisos.familias.ver) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para consultar socios.' });
      }
      const id = String(params.id ?? '');
      const found = mockSocios.find((s) => s.socio.id === id);
      if (!found) {
        throw new ApiError({ code: 'NOT_FOUND', message: 'No se encontró el socio solicitado.' });
      }
      const canSeeAny =
        session.permisos.socios.ver ||
        session.permisos.familias.cualquierRama ||
        session.alcance.todasRamas;
      if (!canSeeAny) {
        const sameRama = found.socio.rama === session.alcance.rama;
        const sameUnidad =
          !session.alcance.unidad ||
          isTodasUnit(session.alcance.unidad) ||
          found.socio.unidad === session.alcance.unidad;
        if (!sameRama || !sameUnidad) {
          throw new ApiError({
            code: 'FORBIDDEN',
            message: 'No tenés permisos para consultar socios fuera de tu unidad.',
          });
        }
      }
      return {
        socio: {
          ...structuredClone(found.socio),
          edad: calculateAge(found.socio.fechaNacimiento),
        },
        responsables: structuredClone(found.responsables),
        editable: Boolean(session.permisos.socios.editar || session.permisos.familias.editar),
      };
    }

    case 'saveSocio': {
      const id = params.id ? String(params.id) : null;
      if (id && !session.permisos.socios.editar && !session.permisos.familias.editar) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para editar socios.' });
      }
      if (!id && !session.permisos.socios.crear) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para dar de alta socios.' });
      }

      const socioInput = params.socio as SocioRecord;
      const respInput = (params.responsables as ResponsableRecord[]) ?? [];
      const fields: Record<string, string> = {};

      if (!socioInput?.nombres?.trim()) fields['socio.nombres'] = 'Ingresá nombres y apellidos.';
      if (!socioInput?.dni || !isValidDni(socioInput.dni)) fields['socio.dni'] = 'El DNI debe tener entre 7 y 8 dígitos numéricos.';
      if (!socioInput?.fechaNacimiento) fields['socio.fechaNacimiento'] = 'Seleccioná la fecha de nacimiento.';
      if (!socioInput?.posicion) fields['socio.posicion'] = 'Seleccioná una posición.';
      if (!socioInput?.rama) fields['socio.rama'] = 'Seleccioná una rama.';
      if (!socioInput?.unidad) fields['socio.unidad'] = 'Seleccioná una unidad.';
      if (socioInput?.seguro === 'Sí' && socioInput.numeroSeguro && !/^\d+$/.test(socioInput.numeroSeguro)) {
        fields['socio.numeroSeguro'] = 'El número de seguro debe contener solo dígitos.';
      }

      if (respInput.length === 0) {
        fields['responsables'] = 'Ingresá al menos un contacto responsable.';
      } else {
        respInput.forEach((r, idx) => {
          if (!r.rol) fields[`responsables.${idx}.rol`] = 'Seleccioná un rol.';
          if (!r.nombres?.trim()) fields[`responsables.${idx}.nombres`] = 'Ingresá nombres y apellidos.';
          if (!r.dni || !isValidDni(r.dni)) fields[`responsables.${idx}.dni`] = 'DNI inválido (7 u 8 dígitos).';
          if (!r.telefono || !isValidTelefono(r.telefono)) {
            fields[`responsables.${idx}.telefono`] = 'Ingresá exactamente 10 dígitos sin 0 ni 15.';
          }
          if (!r.direccion?.trim()) fields[`responsables.${idx}.direccion`] = 'Ingresá la dirección.';
          if (!r.localidad?.trim()) fields[`responsables.${idx}.localidad`] = 'Ingresá la localidad.';
        });
      }

      if (Object.keys(fields).length > 0) {
        throw new ApiError({
          code: 'VALIDATION',
          message: 'Revisá los campos marcados antes de guardar.',
          fields,
        });
      }

      // Check duplicate DNI
      const dupDni = mockSocios.find((s) => s.socio.dni === socioInput.dni && s.socio.id !== id);
      if (dupDni) {
        throw new ApiError({
          code: 'CONFLICT',
          message: 'Ya existe un socio registrado con ese DNI.',
          fields: { 'socio.dni': 'DNI ya registrado.' },
        });
      }

      if (id) {
        const idx = mockSocios.findIndex((s) => s.socio.id === id);
        if (idx === -1) throw new ApiError({ code: 'NOT_FOUND', message: 'Socio no encontrado.' });
        mockSocios[idx].socio = { ...structuredClone(socioInput), id };
        mockSocios[idx].responsables = structuredClone(respInput);
        // Sync datos rama rol/unidad if needed
        const dr = mockDatosRama.find((d) => d.idSocio === id);
        if (dr) {
          dr.rol = socioInput.posicion === 'Dirigente' ? 'Dirigente' : 'Beneficiario';
        }
        return { id };
      } else {
        const newNum = mockSocios.length + 1;
        const newId = `SOC-${String(newNum).padStart(3, '0')}`;
        mockSocios.unshift({
          socio: { ...structuredClone(socioInput), id: newId },
          responsables: structuredClone(respInput),
          fechaAlta: new Date().toISOString().slice(0, 10),
        });
        mockDatosRama.unshift({
          id: `DRM-${String(mockDatosRama.length + 1).padStart(3, '0')}`,
          idSocio: newId,
          fechaIngreso: new Date().toISOString().slice(0, 10),
          numeroPertenencia: '',
          rol: socioInput.posicion === 'Dirigente' ? 'Dirigente' : 'Beneficiario',
          jerarquia: '',
          patrulla: '',
          promesa: 'No',
          progresion: '',
          lealtad: 'No',
          investidura: 'No',
          legajo: '',
        });
        return { id: newId };
      }
    }

    case 'listDatosRama': {
      const rama = session.alcance.todasRamas
        ? String(params.rama ?? session.alcance.rama)
        : session.alcance.rama;
      const requestedUnidad = String(params.unidad ?? session.alcance.unidad);
      const unidad =
        session.alcance.todasRamas || isTodasUnit(session.alcance.unidad) || !session.alcance.unidad
          ? requestedUnidad
          : session.alcance.unidad;
      const activo = params.activo === undefined ? true : Boolean(params.activo);
      const desde = params.desde ? String(params.desde) : undefined;
      const hasta = params.hasta ? String(params.hasta) : undefined;

      const filteredSocios = mockSocios.filter((entry) => {
        const isActivo = entry.socio.activo === 'Sí';
        if (isActivo !== activo) return false;
        if (rama && entry.socio.rama !== rama) return false;
        if (unidad && !isTodasUnit(unidad) && entry.socio.unidad !== unidad) return false;
        return true;
      });

      const items: DatosRamaItem[] = filteredSocios.map((entry) => {
        const dr = mockDatosRama.find((d) => d.idSocio === entry.socio.id) ?? {
          id: `DRM-${entry.socio.id}`,
          idSocio: entry.socio.id,
          fechaIngreso: entry.fechaAlta,
          numeroPertenencia: '',
          rol: entry.socio.posicion === 'Dirigente' ? 'Dirigente' : 'Beneficiario',
          jerarquia: '',
          patrulla: '',
          promesa: 'No',
          progresion: '',
          lealtad: '',
          investidura: '',
          legajo: '',
        };
        const stats = computeAttendanceStats(entry.socio.id, entry.socio.rama, entry.socio.unidad, desde, hasta);
        return {
          id: dr.id,
          idSocio: entry.socio.id,
          nombres: entry.socio.nombres,
          unidad: entry.socio.unidad,
          fechaIngreso: dr.fechaIngreso,
          numeroPertenencia: dr.numeroPertenencia,
          rol: dr.rol,
          jerarquia: dr.jerarquia,
          patrulla: dr.patrulla,
          promesa: dr.promesa,
          progresion: dr.progresion,
          lealtad: dr.lealtad,
          investidura: dr.investidura,
          legajo: dr.legajo,
          asistencias: stats.sabados > 0 ? stats.asistencias : null,
          sabados: stats.sabados > 0 ? stats.sabados : null,
          porcentaje: stats.porcentaje,
          editable: canEditRow(session, entry.socio.rama, entry.socio.unidad) && entry.socio.activo === 'Sí',
        };
      });

      return {
        carteles: {
          rama: rama || 'Todas',
          unidad: unidad || getTodasId(),
          beneficiarios: items.filter((i) => i.rol === 'Beneficiario').length,
          dirigentes: items.filter((i) => i.rol === 'Dirigente').length,
        },
        items,
      };
    }

    case 'getDatosRama': {
      const id = String(params.id ?? '');
      const dr = mockDatosRama.find((d) => d.id === id);
      if (!dr) throw new ApiError({ code: 'NOT_FOUND', message: 'Registro de unidad no encontrado.' });
      const entry = mockSocios.find((s) => s.socio.id === dr.idSocio);
      if (!entry) throw new ApiError({ code: 'NOT_FOUND', message: 'Socio asociado no encontrado.' });
      const stats = computeAttendanceStats(entry.socio.id, entry.socio.rama, entry.socio.unidad);
      return {
        registro: {
          ...structuredClone(dr),
          nombres: entry.socio.nombres,
          unidad: entry.socio.unidad,
          rama: entry.socio.rama,
          activo: entry.socio.activo,
          asistencias: stats.sabados > 0 ? stats.asistencias : null,
          sabados: stats.sabados > 0 ? stats.sabados : null,
          porcentaje: stats.porcentaje,
          editable: canEditRow(session, entry.socio.rama, entry.socio.unidad) && entry.socio.activo === 'Sí',
        },
        socio: { ...structuredClone(entry.socio), edad: calculateAge(entry.socio.fechaNacimiento) },
        responsables: structuredClone(entry.responsables),
      };
    }

    case 'saveDatosRama': {
      const id = String(params.id ?? '');
      const dr = mockDatosRama.find((d) => d.id === id);
      if (!dr) throw new ApiError({ code: 'NOT_FOUND', message: 'Registro no encontrado.' });
      const entry = mockSocios.find((s) => s.socio.id === dr.idSocio);
      if (!entry) throw new ApiError({ code: 'NOT_FOUND', message: 'Socio no encontrado.' });
      if (!canEditRow(session, entry.socio.rama, entry.socio.unidad)) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para editar registros de esta rama/unidad.' });
      }
      const reg = params.registro as Record<string, string>;
      const fields: Record<string, string> = {};
      if (reg.numeroPertenencia && !/^\d{1,4}$/.test(reg.numeroPertenencia)) {
        fields['numeroPertenencia'] = 'Máximo 4 dígitos numéricos.';
      }
      if (reg.legajo && !isValidUrl(reg.legajo)) {
        fields['legajo'] = 'Ingresá una URL válida (http:// o https://).';
      }
      if (Object.keys(fields).length > 0) {
        throw new ApiError({ code: 'VALIDATION', message: 'Revisá los campos inválidos.', fields });
      }
      dr.fechaIngreso = reg.fechaIngreso ?? dr.fechaIngreso;
      dr.numeroPertenencia = reg.numeroPertenencia ?? '';
      dr.jerarquia = reg.jerarquia ?? '';
      dr.patrulla = reg.patrulla ?? '';
      dr.promesa = reg.promesa ?? '';
      dr.progresion = reg.progresion ?? '';
      dr.lealtad = reg.lealtad ?? '';
      dr.investidura = reg.investidura ?? '';
      dr.legajo = reg.legajo ?? '';
      return { id: dr.id };
    }

    case 'listEspecialidades': {
      const rama = session.alcance.todasRamas
        ? String(params.rama ?? session.alcance.rama)
        : session.alcance.rama;
      const requestedUnidad = String(params.unidad ?? session.alcance.unidad);
      const unidad =
        session.alcance.todasRamas || isTodasUnit(session.alcance.unidad) || !session.alcance.unidad
          ? requestedUnidad
          : session.alcance.unidad;
      const activo = params.activo === undefined ? true : Boolean(params.activo);
      const desde = params.desde ? String(params.desde) : undefined;
      const hasta = params.hasta ? String(params.hasta) : undefined;

      const unitMembers = mockSocios.filter((entry) => {
        const isActivo = entry.socio.activo === 'Sí';
        if (isActivo !== activo) return false;
        if (rama && entry.socio.rama !== rama) return false;
        if (unidad && !isTodasUnit(unidad) && entry.socio.unidad !== unidad) return false;
        return true;
      });
      const memberIds = new Set(unitMembers.map((m) => m.socio.id));

      const items = mockEspecialidades
        .filter((esp) => {
          if (!memberIds.has(esp.idSocio)) return false;
          if (desde && esp.fechaEntrega < desde) return false;
          if (hasta && esp.fechaEntrega > hasta) return false;
          return true;
        })
        .map((esp) => {
          const socioEntry = mockSocios.find((s) => s.socio.id === esp.idSocio);
          return {
            ...structuredClone(esp),
            editable: socioEntry
              ? canEditRow(session, socioEntry.socio.rama, socioEntry.socio.unidad) && session.permisos.especialidades.otorgar
              : false,
          };
        });

      return {
        carteles: {
          rama: rama || 'Todas',
          unidad: unidad || getTodasId(),
          beneficiarios: unitMembers.filter((m) => m.socio.posicion === 'Beneficiario').length,
          dirigentes: unitMembers.filter((m) => m.socio.posicion === 'Dirigente').length,
        },
        items,
      };
    }

    case 'getSociosParaEspecialidad': {
      const rama = session.alcance.todasRamas
        ? String(params.rama ?? session.alcance.rama)
        : session.alcance.rama;
      const requestedUnidad = String(params.unidad ?? session.alcance.unidad);
      const unidad =
        session.alcance.todasRamas || isTodasUnit(session.alcance.unidad) || !session.alcance.unidad
          ? requestedUnidad
          : session.alcance.unidad;
      return mockSocios
        .filter((s) => {
          if (s.socio.activo !== 'Sí') return false;
          if (s.socio.posicion !== 'Beneficiario') return false;
          if (rama && s.socio.rama !== rama) return false;
          if (unidad && !isTodasUnit(unidad) && s.socio.unidad !== unidad) return false;
          return true;
        })
        .map((s) => ({ idSocio: s.socio.id, nombres: s.socio.nombres }));
    }

    case 'saveEspecialidad': {
      if (!session.permisos.especialidades.otorgar) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para otorgar o editar especialidades.' });
      }
      const id = params.id ? String(params.id) : null;
      const idSocio = String(params.idSocio ?? '');
      const area = String(params.area ?? '');
      const especialidad = String(params.especialidad ?? '').trim();
      const fechaEntrega = String(params.fechaEntrega ?? '');
      const observaciones = String(params.observaciones ?? '').trim();

      const fields: Record<string, string> = {};
      if (!idSocio) fields.idSocio = 'Seleccioná un beneficiario.';
      if (!area) fields.area = 'Seleccioná un área.';
      if (!especialidad) fields.especialidad = 'Ingresá el nombre de la especialidad.';
      if (!fechaEntrega) fields.fechaEntrega = 'Seleccioná la fecha de entrega.';
      if (observaciones.length > 250) fields.observaciones = 'Máximo 250 caracteres.';
      if (Object.keys(fields).length > 0) {
        throw new ApiError({ code: 'VALIDATION', message: 'Completá los campos obligatorios.', fields });
      }

      const socioEntry = mockSocios.find((s) => s.socio.id === idSocio);
      if (!socioEntry) throw new ApiError({ code: 'NOT_FOUND', message: 'Socio no encontrado.' });

      if (id) {
        const idx = mockEspecialidades.findIndex((e) => e.id === id);
        if (idx === -1) throw new ApiError({ code: 'NOT_FOUND', message: 'Especialidad no encontrada.' });
        mockEspecialidades[idx] = {
          ...mockEspecialidades[idx],
          idSocio,
          nombres: socioEntry.socio.nombres,
          rama: socioEntry.socio.rama,
          area,
          especialidad,
          fechaEntrega,
          observaciones,
        };
        return { id };
      } else {
        const newId = `ESP-${String(mockEspecialidades.length + 1).padStart(3, '0')}`;
        mockEspecialidades.unshift({
          id: newId,
          idSocio,
          nombres: socioEntry.socio.nombres,
          rama: socioEntry.socio.rama,
          area,
          especialidad,
          fechaEntrega,
          observaciones,
          editable: true,
        });
        return { id: newId };
      }
    }

    case 'listAsistencias': {
      const canAnyRama = session.permisos.asistencias.cualquierRama || session.alcance.todasRamas;
      const rama = canAnyRama ? String(params.rama ?? session.alcance.rama) : session.alcance.rama;
      const requestedUnidad = String(params.unidad ?? session.alcance.unidad);
      const unidad =
        canAnyRama || isTodasUnit(session.alcance.unidad) || !session.alcance.unidad
          ? requestedUnidad
          : session.alcance.unidad;
      const activo = params.activo === undefined ? true : Boolean(params.activo);
      const desde = params.desde ? String(params.desde) : undefined;
      const hasta = params.hasta ? String(params.hasta) : undefined;

      const filtered = mockSocios.filter((entry) => {
        const isActivo = entry.socio.activo === 'Sí';
        if (isActivo !== activo) return false;
        if (rama && entry.socio.rama !== rama) return false;
        if (unidad && !isTodasUnit(unidad) && entry.socio.unidad !== unidad) return false;
        return true;
      });

      const items = filtered.map((entry) => {
        const dr = mockDatosRama.find((d) => d.idSocio === entry.socio.id);
        const stats = computeAttendanceStats(entry.socio.id, entry.socio.rama, entry.socio.unidad, desde, hasta);
        return {
          idSocio: entry.socio.id,
          nombres: entry.socio.nombres,
          rol: dr?.rol ?? (entry.socio.posicion === 'Dirigente' ? 'Dirigente' : 'Beneficiario'),
          patrulla: dr?.patrulla ?? '',
          asistencias: stats.asistencias,
          sabados: stats.sabados,
          porcentaje: stats.porcentaje,
        };
      });

      return {
        carteles: {
          rama: rama || 'Todas',
          unidad: unidad || getTodasId(),
          socios: items.length,
        },
        items,
      };
    }

    case 'getPlanilla': {
      const canAnyRama = session.permisos.asistencias.cualquierRama || session.alcance.todasRamas;
      const rama = canAnyRama ? String(params.rama ?? session.alcance.rama) : session.alcance.rama;
      const requestedUnidad = String(params.unidad ?? session.alcance.unidad);
      const unidad =
        canAnyRama || isTodasUnit(session.alcance.unidad) || !session.alcance.unidad
          ? requestedUnidad
          : session.alcance.unidad;
      return mockSocios
        .filter((entry) => {
          if (entry.socio.activo !== 'Sí') return false;
          if (rama && entry.socio.rama !== rama) return false;
          if (unidad && !isTodasUnit(unidad) && entry.socio.unidad !== unidad) return false;
          return true;
        })
        .map((entry) => {
          const dr = mockDatosRama.find((d) => d.idSocio === entry.socio.id);
          return {
            idSocio: entry.socio.id,
            nombres: entry.socio.nombres,
            rol: dr?.rol ?? (entry.socio.posicion === 'Dirigente' ? 'Dirigente' : 'Beneficiario'),
            patrulla: dr?.patrulla ?? '',
          };
        });
    }

    case 'listActividades': {
      const canAnyRama = session.permisos.asistencias.cualquierRama || session.alcance.todasRamas;
      const rama = canAnyRama ? String(params.rama ?? session.alcance.rama) : session.alcance.rama;
      const requestedUnidad = String(params.unidad ?? session.alcance.unidad);
      const unidad =
        canAnyRama || isTodasUnit(session.alcance.unidad) || !session.alcance.unidad
          ? requestedUnidad
          : session.alcance.unidad;
      const list: ActividadSummary[] = mockActividades
        .filter((act) => {
          if (rama && act.rama !== rama) return false;
          if (unidad && !isTodasUnit(unidad) && act.unidad !== unidad) return false;
          return true;
        })
        .sort((a, b) => b.fecha.localeCompare(a.fecha))
        .map((a) => ({
          idActividad: a.idActividad,
          fecha: a.fecha,
          tipo: a.tipo,
          estado: a.estado,
        }));
      return list;
    }

    case 'getActividad': {
      const idActividad = String(params.idActividad ?? '');
      const act = mockActividades.find((a) => a.idActividad === idActividad);
      if (!act) throw new ApiError({ code: 'NOT_FOUND', message: 'Actividad no encontrada.' });

      // Ensure all active members in the unit are represented in items when correcting
      const unitMembers = mockSocios.filter(
        (s) =>
          s.socio.activo === 'Sí' &&
          s.socio.rama === act.rama &&
          (isTodasUnit(act.unidad) || s.socio.unidad === act.unidad || isTodasUnit(s.socio.unidad))
      );

      const items = unitMembers.map((m) => {
        const existing = act.items.find((i) => i.idSocio === m.socio.id);
        return {
          idSocio: m.socio.id,
          nombres: m.socio.nombres,
          presente: existing ? existing.presente : false,
          justificado: existing ? existing.justificado : false,
        };
      });

      const resp: ActividadDetailResponse = {
        idActividad: act.idActividad,
        tipo: act.tipo,
        fecha: act.fecha,
        detalle: act.detalle,
        estado: act.estado,
        items,
      };
      return resp;
    }

    case 'saveAsistencia': {
      const modo = params.modo === 'corregir' ? 'corregir' : 'nuevo';
      if (modo === 'nuevo' && !session.permisos.asistencias.tomar) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para tomar asistencia.' });
      }
      if (modo === 'corregir' && !session.permisos.asistencias.corregir) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para corregir asistencias.' });
      }

      const canAnyRama = session.permisos.asistencias.cualquierRama || session.alcance.todasRamas;
      const rama = canAnyRama ? String(params.rama ?? session.alcance.rama) : session.alcance.rama;
      const requestedUnidad = String(params.unidad ?? session.alcance.unidad);
      const unidad =
        canAnyRama || isTodasUnit(session.alcance.unidad) || !session.alcance.unidad
          ? requestedUnidad
          : session.alcance.unidad;
      const fecha = String(params.fecha ?? '');
      const tipo = String(params.tipo ?? '');
      const detalle = String(params.detalle ?? '').trim();
      const suspendida = Boolean(params.suspendida);
      const idActividad = params.idActividad ? String(params.idActividad) : null;
      const items = (params.items as { idSocio: string; presente: boolean; justificado: boolean }[]) ?? [];

      const fields: Record<string, string> = {};
      if (!fecha) fields.fecha = 'Seleccioná una fecha.';
      const today = new Date().toISOString().slice(0, 10);
      if (fecha && fecha > today) fields.fecha = 'No podés registrar fechas futuras.';
      if (!tipo) fields.tipo = 'Seleccioná el tipo de actividad.';
      if (tipo === 'Campamento' && !detalle) {
        fields.detalle = 'El detalle es obligatorio para campamentos.';
      }
      if (Object.keys(fields).length > 0) {
        throw new ApiError({ code: 'VALIDATION', message: 'Revisá los datos de la actividad.', fields });
      }

      const duplicate = mockActividades.find(
        (a) =>
          a.rama === rama &&
          a.unidad === unidad &&
          a.fecha === fecha &&
          a.tipo === tipo &&
          a.idActividad !== idActividad
      );
      if (duplicate) {
        throw new ApiError({
          code: 'CONFLICT',
          message: `Ya existe una asistencia registrada para el ${fecha.split('-').reverse().join('/')} (${tipo}).`,
        });
      }

      const cleanItems = suspendida
        ? []
        : items.map((i) => ({
            idSocio: i.idSocio,
            presente: Boolean(i.presente),
            justificado: Boolean(i.presente) ? false : Boolean(i.justificado),
          }));

      if (modo === 'corregir' && idActividad) {
        const idx = mockActividades.findIndex((a) => a.idActividad === idActividad);
        if (idx === -1) throw new ApiError({ code: 'NOT_FOUND', message: 'Actividad no encontrada.' });
        mockActividades[idx] = {
          ...mockActividades[idx],
          fecha,
          tipo,
          detalle,
          estado: suspendida ? 'Suspendida' : 'Tomada',
          items: cleanItems,
        };
        return { idActividad };
      } else {
        const newId = `ACT-${String(mockActividades.length + 1).padStart(3, '0')}`;
        mockActividades.unshift({
          idActividad: newId,
          rama,
          unidad,
          fecha,
          tipo,
          detalle,
          estado: suspendida ? 'Suspendida' : 'Tomada',
          items: cleanItems,
        });
        return { idActividad: newId };
      }
    }

    case 'listUsuarios': {
      if (session.permisos.usuarios.verTodos) {
        return structuredClone(mockUsuarios);
      }
      return structuredClone(mockUsuarios.filter((u) => u.mail === session.mail));
    }

    case 'getSociosParaUsuario': {
      return mockSocios
        .filter((s) => s.socio.activo === 'Sí')
        .map((s) => ({ idSocio: s.socio.id, nombres: s.socio.nombres }));
    }

    case 'saveUsuario': {
      const id = String(params.id ?? '');
      const idx = mockUsuarios.findIndex((u) => u.id === id);
      if (idx === -1) throw new ApiError({ code: 'NOT_FOUND', message: 'Usuario no encontrado.' });
      const target = mockUsuarios[idx];
      const isOwn = target.mail === session.mail;

      if (!isOwn && !session.permisos.usuarios.cambiarRol && !session.permisos.usuarios.aceptar) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para modificar este usuario.' });
      }

      const nickname = params.nickname !== undefined ? String(params.nickname).trim() : target.nickname;
      if (!nickname) {
        throw new ApiError({
          code: 'VALIDATION',
          message: 'El nickname es obligatorio.',
          fields: { nickname: 'Ingresá un nickname.' },
        });
      }

      target.nickname = nickname;
      if (isOwn && runtimeSession) {
        runtimeSession.nickname = nickname;
      }

      if (session.permisos.usuarios.cambiarRol || session.permisos.usuarios.aceptar) {
        const newRol = params.rol !== undefined ? String(params.rol) : target.rol;
        const newIdSocio = params.idSocio !== undefined ? (params.idSocio ? String(params.idSocio) : null) : target.idSocio;

        if (target.estado === 'pendiente' && session.permisos.usuarios.aceptar) {
          if (!newRol || !newIdSocio) {
            throw new ApiError({
              code: 'VALIDATION',
              message: 'Para aprobar el acceso asigná un Rol y un Socio.',
              fields: {
                ...(newRol ? {} : { rol: 'Seleccioná un rol.' }),
                ...(newIdSocio ? {} : { idSocio: 'Asigná un socio.' }),
              },
            });
          }
          target.estado = 'activo';
        }
        target.rol = newRol;
        target.idSocio = newIdSocio;
        if (params.tesorero !== undefined) {
          target.tesorero = params.tesorero === 'Sí' ? 'Sí' : 'No';
        }
        const soc = mockSocios.find((s) => s.socio.id === newIdSocio);
        target.nombres = soc ? soc.socio.nombres : '';
      }

      return { id: target.id };
    }

    case 'deleteUsuario': {
      if (!session.permisos.usuarios.eliminar) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para eliminar usuarios.' });
      }
      const id = String(params.id ?? '');
      const idx = mockUsuarios.findIndex((u) => u.id === id);
      if (idx === -1) throw new ApiError({ code: 'NOT_FOUND', message: 'Usuario no encontrado.' });
      if (mockUsuarios[idx].mail === session.mail) {
        throw new ApiError({ code: 'CONFLICT', message: 'No podés eliminar tu propio usuario.' });
      }
      mockUsuarios.splice(idx, 1);
      return {};
    }

    case 'getHistorico': {
      const modulo = String(params.modulo ?? 'socios') as HistoricoModulo;
      return MOCK_HISTORICO[modulo] ?? MOCK_HISTORICO.socios;
    }

    case 'saveConfigTextos': {
      if (!session.permisos.configuracion.editar) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para editar la configuración.' });
      }
      const cambios = Array.isArray(params.cambios)
        ? (params.cambios as { clave: string; texto: string }[])
        : [];
      return { guardados: cambios.length };
    }

    case 'listConfigRegistro': {
      if (!session.permisos.configuracion.ver) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para ver el registro de cambios.' });
      }
      return { filas: [], total: 0 };
    }

    case 'getConfigCampos': {
      if (!session.permisos.configuracion.ver) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para ver la configuración de campos.' });
      }
      return {
        campos: [],
        tablas: [
          { clave: 'socios', nombre: 'Socios', hoja: 'Base de Socios', columnasLibres: [] },
          { clave: 'datosUnidad', nombre: 'Datos Unidad', hoja: 'Datos Unidad', columnasLibres: [] },
          { clave: 'especialidades', nombre: 'Especialidades', hoja: 'Especialidades', columnasLibres: [] },
        ],
        roles: (runtimeLists ?? LISTS).roles.filter((r) => r.id !== 'DGT-005'),
        tipos: ['texto', 'textoLargo', 'numero', 'fecha', 'siNo', 'lista'],
        maximoPorTabla: 15,
      };
    }

    case 'saveConfigCampo': {
      if (!session.permisos.configuracion.editar) {
        throw new ApiError({ code: 'FORBIDDEN', message: 'No tenés permisos para editar campos adicionales.' });
      }
      return { id: String(params.id || 'CMP-001') };
    }

    default:
      throw new ApiError({ code: 'SERVER', message: `Acción desconocida: ${action}` });
  }
}
