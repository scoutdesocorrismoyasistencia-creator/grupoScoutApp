import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, History, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCacheInvalidation } from '../hooks/useCacheInvalidation';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useQuerySavedAt } from '../hooks/useQuerySavedAt';
import { call, getCached, invalidateCachePrefixes } from '../services/api';
import {
  OFFLINE_DISABLED_TOOLTIP,
  REAUTH_DISABLED_TOOLTIP,
} from '../services/networkStatus';
import {
  ApiError,
  type DatosRamaDetailResponse,
  type DatosRamaEditFields,
  type DatosRamaItem,
  type EspecialidadItem,
  type ListDatosRamaResponse,
  type ListEspecialidadesResponse,
  type SocioParaSelect,
} from '../types';
import {
  digitsOnly,
  formatDateDisplay,
  formatPercentage,
  getConcreteUnidadesForRama,
  getJerarquiasForRamaAndRol,
  getPatrullasForUnidad,
  getProgresionesForRamaAndRol,
  isLobatosOrRover,
  isUnidadTodas,
  isValidUrl,
  resolveOptionName,
  resolveUnidadFilterName,
  todayISO,
} from '../utils/format';
import { DataTable, type RowAction, type TableColumn } from '../components/ui/DataTable';
import {
  ErrorBanner,
  FormField,
  SelectInput,
  SuccessBanner,
  SwitchToggle,
  TextAreaInput,
  TextInput,
} from '../components/ui/FormControls';
import { HistoricoModal } from '../components/ui/HistoricoModal';
import { Modal } from '../components/ui/Modal';
import { OfflineDataBanner } from '../components/ui/OfflineDataBanner';
import { StatCards, type StatItem } from '../components/ui/StatCards';
import { SocioConsultaView } from '../components/SocioConsultaView';
import {
  buildExtraTableColumns,
  buildExtrasInitialState,
  buildExtrasPayload,
  ExtraFormFields,
  ExtraReadOnlySection,
  getCamposForTabla,
  validateExtrasClient,
} from '../components/ExtraFields';

export const DatosRamasPage: React.FC = () => {
  const { session, lists, configCampos, t } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const disabledTooltip = isOffline
    ? OFFLINE_DISABLED_TOOLTIP
    : isReadOnly
      ? REAUTH_DISABLED_TOOLTIP
      : undefined;
  const datosUnidadCampos = useMemo(
    () => getCamposForTabla(configCampos, 'datosUnidad'),
    [configCampos]
  );
  const espCampos = useMemo(
    () => getCamposForTabla(configCampos, 'especialidades'),
    [configCampos]
  );

  const canDatosUnidad = Boolean(session?.permisos.datosUnidad.ver);
  const canEspecialidades = Boolean(session?.permisos.especialidades.ver);
  const todasRamas = Boolean(session?.alcance.todasRamas);
  const unidadTodas = Boolean(session?.alcance.unidadTodas);
  const canSelectUnidad = todasRamas || unidadTodas;

  const initialTab: 'datosUnidad' | 'especialidades' = canDatosUnidad
    ? 'datosUnidad'
    : 'especialidades';
  const [activeTab, setActiveTab] = useState<'datosUnidad' | 'especialidades'>(
    initialTab
  );

  // Common controls
  const initialRama = session?.alcance.rama || lists?.ramas[0] || '';
  const initialUnidad = canSelectUnidad
    ? !session?.alcance.unidad || isUnidadTodas(session?.alcance.unidad, lists)
      ? ''
      : session?.alcance.unidad
    : session?.alcance.unidad || '';

  const [rama, setRama] = useState<string>(initialRama);
  const [unidad, setUnidad] = useState<string>(initialUnidad);
  const [activos, setActivos] = useState<boolean>(true);
  const [desde, setDesde] = useState<string>('');
  const [hasta, setHasta] = useState<string>('');
  const [filterErrors, setFilterErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const activeQueryParams = useMemo(() => {
    const p: Record<string, unknown> = { rama, unidad, activo: activos };
    if (desde) p.desde = desde;
    if (hasta) p.hasta = hasta;
    return p;
  }, [rama, unidad, activos, desde, hasta]);

  const activeTabSavedAt = useQuerySavedAt(
    activeTab === 'datosUnidad' ? 'listDatosRama' : 'listEspecialidades',
    activeQueryParams
  );

  // Datos Unidad state
  const [unidadData, setUnidadData] = useState<ListDatosRamaResponse | null>(
    () =>
      getCached<ListDatosRamaResponse>('listDatosRama', {
        rama: initialRama,
        unidad: initialUnidad,
        activo: true,
      }) ?? null
  );
  const [unidadLoading, setUnidadLoading] = useState<boolean>(
    () =>
      initialTab === 'datosUnidad' &&
      canDatosUnidad &&
      getCached<ListDatosRamaResponse>('listDatosRama', {
        rama: initialRama,
        unidad: initialUnidad,
        activo: true,
      }) === undefined
  );
  const [unidadError, setUnidadError] = useState<string | null>(null);

  // Especialidades state
  const [espData, setEspData] = useState<ListEspecialidadesResponse | null>(
    () =>
      getCached<ListEspecialidadesResponse>('listEspecialidades', {
        rama: initialRama,
        unidad: initialUnidad,
        activo: true,
      }) ?? null
  );
  const [espLoading, setEspLoading] = useState<boolean>(
    () =>
      initialTab === 'especialidades' &&
      canEspecialidades &&
      getCached<ListEspecialidadesResponse>('listEspecialidades', {
        rama: initialRama,
        unidad: initialUnidad,
        activo: true,
      }) === undefined
  );
  const [espError, setEspError] = useState<string | null>(null);

  // Datos Unidad 2-tab Modal
  const [drModalOpen, setDrModalOpen] = useState(false);
  const [drModalTab, setDrModalTab] = useState<'edicion' | 'consulta'>('edicion');
  const [drDetail, setDrDetail] = useState<DatosRamaDetailResponse | null>(null);
  const [drLoading, setDrLoading] = useState(false);
  const [drError, setDrError] = useState<string | null>(null);
  const [drForm, setDrForm] = useState<DatosRamaEditFields>({
    fechaIngreso: '',
    numeroPertenencia: '',
    jerarquia: '',
    patrulla: '',
    promesa: 'No',
    progresion: '',
    lealtad: 'No',
    investidura: 'No',
    legajo: '',
  });
  const [drExtras, setDrExtras] = useState<Record<string, string>>({});
  const [drFieldErrors, setDrFieldErrors] = useState<Record<string, string>>({});
  const [drSaveError, setDrSaveError] = useState<string | null>(null);
  const [drSaving, setDrSaving] = useState(false);

  // Especialidad Modal
  const [espModalOpen, setEspModalOpen] = useState(false);
  const [espEditingId, setEspEditingId] = useState<string | null>(null);
  const [espReadOnly, setEspReadOnly] = useState(false);
  const [espDetailSocioNombre, setEspDetailSocioNombre] = useState<string>('');
  const [espDetailExtras, setEspDetailExtras] = useState<Record<string, string> | undefined>(
    undefined
  );
  const [espSocios, setEspSocios] = useState<SocioParaSelect[]>([]);
  const [espSociosLoading, setEspSociosLoading] = useState(false);
  const [espForm, setEspForm] = useState({
    idSocio: '',
    area: '',
    especialidad: '',
    fechaEntrega: todayISO(),
    observaciones: '',
  });
  const [espExtras, setEspExtras] = useState<Record<string, string>>({});
  const [espFieldErrors, setEspFieldErrors] = useState<Record<string, string>>({});
  const [espSaveError, setEspSaveError] = useState<string | null>(null);
  const [espSaving, setEspSaving] = useState(false);

  // Historico Modal
  const [historicoOpen, setHistoricoOpen] = useState(false);

  const concreteUnidades = useMemo(() => {
    if (!lists) return [];
    return getConcreteUnidadesForRama(lists, rama);
  }, [lists, rama]);

  const handleRamaChange = (newRama: string) => {
    setRama(newRama);
    setUnidad('');
    setFilterErrors({});
  };

  const fetchTabData = useCallback(
    async (forceRefresh = false, invalidateOwn = false) => {
      const params: Record<string, unknown> = {
        rama,
        unidad,
        activo: activos,
      };
      if (desde) params.desde = desde;
      if (hasta) params.hasta = hasta;

      setFilterErrors({});

      if (activeTab === 'datosUnidad' && canDatosUnidad) {
        if (!forceRefresh) {
          const cached = getCached<ListDatosRamaResponse>('listDatosRama', params);
          if (cached !== undefined) {
            setUnidadData(cached);
            setUnidadLoading(false);
            setUnidadError(null);
            return;
          }
        }
        if (invalidateOwn) {
          invalidateCachePrefixes(['listDatosRama', 'getDatosRama']);
        }
        if (forceRefresh) {
          setRefreshing(true);
        } else {
          setUnidadLoading(true);
        }
        setUnidadError(null);
        try {
          const res = await call<ListDatosRamaResponse>('listDatosRama', params, {
            forceRefresh,
          });
          setUnidadData(res);
        } catch (err) {
          if (err instanceof ApiError) {
            if (err.code === 'VALIDATION' && err.fields) setFilterErrors(err.fields);
            setUnidadError(err.message);
          } else {
            setUnidadError('No se pudieron cargar los datos de unidad.');
          }
        } finally {
          setUnidadLoading(false);
          setRefreshing(false);
        }
      } else if (activeTab === 'especialidades' && canEspecialidades) {
        if (!forceRefresh) {
          const cached = getCached<ListEspecialidadesResponse>(
            'listEspecialidades',
            params
          );
          if (cached !== undefined) {
            setEspData(cached);
            setEspLoading(false);
            setEspError(null);
            return;
          }
        }
        if (invalidateOwn) {
          invalidateCachePrefixes(['listEspecialidades']);
        }
        if (forceRefresh) {
          setRefreshing(true);
        } else {
          setEspLoading(true);
        }
        setEspError(null);
        try {
          const res = await call<ListEspecialidadesResponse>(
            'listEspecialidades',
            params,
            { forceRefresh }
          );
          setEspData(res);
        } catch (err) {
          if (err instanceof ApiError) {
            if (err.code === 'VALIDATION' && err.fields) setFilterErrors(err.fields);
            setEspError(err.message);
          } else {
            setEspError('No se pudieron cargar las especialidades.');
          }
        } finally {
          setEspLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeTab, rama, unidad, activos, desde, hasta, canDatosUnidad, canEspecialidades]
  );

  useEffect(() => {
    void fetchTabData();
  }, [fetchTabData]);

  useCacheInvalidation(
    [activeTab === 'datosUnidad' ? 'listDatosRama' : 'listEspecialidades'],
    () => {
      void fetchTabData(true, false);
    }
  );

  // Open Datos Unidad 2-tab modal
  const openDatosUnidadModal = useCallback(
    async (row: DatosRamaItem, initialModalTab: 'edicion' | 'consulta' = 'edicion') => {
      if (!row.id) return;
      setDrModalOpen(true);
      setDrLoading(true);
      setDrError(null);
      setDrSaveError(null);
      setDrFieldErrors({});
      setDrDetail(null);
      setDrModalTab(isReadOnly ? 'consulta' : initialModalTab);

      try {
        const res = await call<DatosRamaDetailResponse>('getDatosRama', { id: row.id });
        setDrDetail(res);
        const reg = res.registro;
        setDrForm({
          fechaIngreso: reg.fechaIngreso || '',
          numeroPertenencia: reg.numeroPertenencia || '',
          jerarquia: reg.jerarquia || '',
          patrulla: reg.patrulla || '',
          promesa: reg.promesa || 'No',
          progresion: reg.progresion || '',
          lealtad: reg.lealtad || 'No',
          investidura: reg.investidura || 'No',
          legajo: reg.legajo || '',
        });
        setDrExtras(buildExtrasInitialState(datosUnidadCampos, reg.extras));
      } catch (err) {
        setDrError(
          err instanceof ApiError ? err.message : 'No se pudo cargar el detalle del registro.'
        );
      } finally {
        setDrLoading(false);
      }
    },
    [datosUnidadCampos, isReadOnly]
  );

  const canEditModal = Boolean(
    !isReadOnly && drDetail && (drDetail.editable ?? drDetail.registro.editable)
  );

  const handleSaveDatosRama = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drDetail || !canEditModal) return;
    setDrSaveError(null);
    const errs: Record<string, string> = {};
    if (drForm.numeroPertenencia && !/^\d{1,4}$/.test(drForm.numeroPertenencia)) {
      errs.numeroPertenencia = 'Hasta 4 dígitos numéricos.';
    }
    if (drForm.legajo && !isValidUrl(drForm.legajo)) {
      errs.legajo = 'Ingresá una URL válida (https://...).';
    }
    Object.assign(errs, validateExtrasClient(datosUnidadCampos, drExtras));
    if (Object.keys(errs).length > 0) {
      setDrFieldErrors(errs);
      return;
    }

    setDrSaving(true);
    try {
      await call('saveDatosRama', {
        id: drDetail.registro.id,
        registro: {
          fechaIngreso: drForm.fechaIngreso,
          numeroPertenencia: drForm.numeroPertenencia.trim(),
          jerarquia: drForm.jerarquia,
          patrulla: drForm.patrulla,
          promesa: drForm.promesa,
          progresion: drForm.progresion,
          lealtad: drForm.lealtad,
          investidura: drForm.investidura,
          legajo: drForm.legajo.trim(),
          extras: buildExtrasPayload(datosUnidadCampos, drExtras),
        },
      });
      setDrModalOpen(false);
      setSuccessMessage(t('datosRamas.unidad.exitoGuardado'));
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setDrFieldErrors(err.fields);
        setDrSaveError(err.message);
      } else {
        setDrSaveError('No se pudo guardar el registro.');
      }
    } finally {
      setDrSaving(false);
    }
  };

  // Open Especialidad Modal (create or edit/view)
  const openEspecialidadModal = useCallback(
    async (existing?: EspecialidadItem) => {
      setEspModalOpen(true);
      setEspSaveError(null);
      setEspFieldErrors({});

      const espModalReadOnly = isReadOnly || Boolean(existing && !existing.editable);

      if (existing) {
        setEspEditingId(existing.id);
        setEspReadOnly(espModalReadOnly);
        setEspDetailSocioNombre(existing.nombres);
        setEspDetailExtras(existing.extras);
        setEspForm({
          idSocio: existing.idSocio,
          area: existing.area,
          especialidad: existing.especialidad,
          fechaEntrega: existing.fechaEntrega,
          observaciones: existing.observaciones,
        });
        setEspExtras(buildExtrasInitialState(espCampos, existing.extras));
        setEspSocios([{ idSocio: existing.idSocio, nombres: existing.nombres }]);
      } else {
        setEspEditingId(null);
        setEspReadOnly(false);
        setEspDetailSocioNombre('');
        setEspDetailExtras(undefined);
        setEspSocios([]);
        setEspForm({
          idSocio: '',
          area: lists?.areas[0] ?? '',
          especialidad: '',
          fechaEntrega: todayISO(),
          observaciones: '',
        });
        setEspExtras(buildExtrasInitialState(espCampos, undefined));
      }

      if (!espModalReadOnly) {
        setEspSociosLoading(true);
        try {
          const list = await call<SocioParaSelect[]>('getSociosParaEspecialidad', {
            rama,
            unidad,
          });
          if (existing && !list.some((s) => s.idSocio === existing.idSocio)) {
            setEspSocios([{ idSocio: existing.idSocio, nombres: existing.nombres }, ...list]);
          } else {
            setEspSocios(list);
            if (!existing && list.length > 0) {
              setEspForm((prev) => ({ ...prev, idSocio: list[0].idSocio }));
            }
          }
        } catch (err) {
          if (!existing) {
            setEspSaveError(
              err instanceof ApiError
                ? err.message
                : 'No se pudo cargar la lista de socios.'
            );
          }
        } finally {
          setEspSociosLoading(false);
        }
      }
    },
    [lists, rama, unidad, espCampos, isReadOnly]
  );

  const handleSaveEspecialidad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (espReadOnly) return;
    setEspSaveError(null);
    const errs: Record<string, string> = {};
    if (!espForm.idSocio) errs.idSocio = 'Seleccioná un socio.';
    if (!espForm.area) errs.area = 'Seleccioná un área.';
    if (!espForm.especialidad.trim()) errs.especialidad = 'Ingresá la especialidad.';
    if (!espForm.fechaEntrega) errs.fechaEntrega = 'Seleccioná la fecha de entrega.';
    if (espForm.observaciones.length > 250) errs.observaciones = 'Máximo 250 caracteres.';
    Object.assign(errs, validateExtrasClient(espCampos, espExtras));
    if (Object.keys(errs).length > 0) {
      setEspFieldErrors(errs);
      return;
    }

    setEspSaving(true);
    try {
      await call('saveEspecialidad', {
        id: espEditingId,
        idSocio: espForm.idSocio,
        area: espForm.area,
        especialidad: espForm.especialidad.trim(),
        fechaEntrega: espForm.fechaEntrega,
        observaciones: espForm.observaciones.trim(),
        extras: buildExtrasPayload(espCampos, espExtras),
      });
      setEspModalOpen(false);
      setSuccessMessage(
        espEditingId
          ? t('datosRamas.esp.exitoActualizada')
          : t('datosRamas.esp.exitoOtorgada')
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setEspFieldErrors(err.fields);
        setEspSaveError(err.message);
      } else {
        setEspSaveError('No se pudo guardar la especialidad.');
      }
    } finally {
      setEspSaving(false);
    }
  };

  const activeCarteles =
    activeTab === 'datosUnidad' ? unidadData?.carteles : espData?.carteles;

  const statItems: StatItem[] = useMemo(
    () => [
      {
        label: t('mensajesGenerales.filtro.rama'),
        value: activeCarteles?.rama || rama || '—',
        emphasis: true,
      },
      {
        label: t('mensajesGenerales.filtro.unidad'),
        value: resolveUnidadFilterName(lists, activeCarteles?.unidad ?? unidad),
      },
      {
        label: t('datosRamas.cartel.beneficiarios'),
        value: activeCarteles?.beneficiarios ?? '—',
      },
      {
        label: t('datosRamas.cartel.dirigentes'),
        value: activeCarteles?.dirigentes ?? '—',
      },
    ],
    [activeCarteles, rama, unidad, lists, t]
  );

  const hideLealtadInvestidura = isLobatosOrRover(rama);

  const datosUnidadColumns: TableColumn<DatosRamaItem>[] = useMemo(() => {
    const cols: TableColumn<DatosRamaItem>[] = [
      {
        key: 'nombres',
        header: t('datosRamas.unidad.colNombres'),
        accessor: (r) => r.nombres,
      },
      {
        key: 'unidad',
        header: t('datosRamas.unidad.colUnidad'),
        accessor: (r) => resolveOptionName(lists?.unidades, r.unidad),
      },
      {
        key: 'fechaIngreso',
        header: t('datosRamas.unidad.colFechaIngreso'),
        accessor: (r) => formatDateDisplay(r.fechaIngreso),
        tabular: true,
      },
      {
        key: 'numeroPertenencia',
        header: t('datosRamas.unidad.colNumPert'),
        accessor: (r) => r.numeroPertenencia || '—',
        tabular: true,
      },
      { key: 'rol', header: t('datosRamas.unidad.colRol'), accessor: (r) => r.rol || '—' },
      {
        key: 'jerarquia',
        header: t('datosRamas.unidad.colJerarquia'),
        accessor: (r) => resolveOptionName(lists?.jerarquias, r.jerarquia),
      },
      {
        key: 'patrulla',
        header: t('datosRamas.unidad.colPatrulla'),
        accessor: (r) => resolveOptionName(lists?.patrullas, r.patrulla),
      },
      {
        key: 'promesa',
        header: t('datosRamas.unidad.colPromesa'),
        accessor: (r) => r.promesa || '—',
      },
      {
        key: 'progresion',
        header: t('datosRamas.unidad.colProgresion'),
        accessor: (r) => resolveOptionName(lists?.progresiones, r.progresion),
      },
    ];

    if (!hideLealtadInvestidura) {
      cols.push(
        {
          key: 'lealtad',
          header: t('datosRamas.unidad.colLealtad'),
          accessor: (r) => (r.rol === 'Dirigente' ? '—' : r.lealtad || '—'),
        },
        {
          key: 'investidura',
          header: t('datosRamas.unidad.colInvestidura'),
          accessor: (r) => (r.rol === 'Dirigente' ? '—' : r.investidura || '—'),
        }
      );
    }

    cols.push(
      {
        key: 'legajo',
        header: t('datosRamas.unidad.colLegajo'),
        accessor: (r) => (r.legajo ? t('datosRamas.unidad.legajoDisponible') : '—'),
        render: (r) =>
          r.legajo && isValidUrl(r.legajo) ? (
            <a
              href={r.legajo}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#1B5E3F] hover:underline font-medium"
            >
              <span>{t('datosRamas.unidad.legajoAbrir')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <span className="text-[#78857C]">—</span>
          ),
      },
      {
        key: 'especialidades',
        header: t('datosRamas.unidad.colEspecialidades'),
        accessor: (r) => (r.rol === 'Dirigente' ? '—' : (r.especialidades ?? 0)),
        align: 'right',
        tabular: true,
      },
      {
        key: 'sabados',
        header: t('datosRamas.unidad.colSabados'),
        accessor: (r) => r.sabados ?? '—',
        align: 'right',
        tabular: true,
      },
      {
        key: 'presentesSabados',
        header: t('datosRamas.unidad.colPresentesSabados'),
        accessor: (r) => r.presentesSabados ?? '—',
        align: 'right',
        tabular: true,
      },
      {
        key: 'porcentaje',
        header: t('datosRamas.unidad.colPorcentaje'),
        accessor: (r) => formatPercentage(r.porcentaje),
        align: 'right',
        tabular: true,
      },
      ...buildExtraTableColumns<DatosRamaItem>(datosUnidadCampos, (r) => r.extras)
    );

    return cols;
  }, [lists, hideLealtadInvestidura, datosUnidadCampos, t]);

  const datosUnidadActions: RowAction<DatosRamaItem>[] = useMemo(
    () => [
      {
        label: t('datosRamas.unidad.accionEditar'),
        visible: (r) => Boolean(r.id) && r.editable,
        disabled: () => isReadOnly,
        disabledTitle: disabledTooltip,
        onClick: (r) => void openDatosUnidadModal(r, 'edicion'),
      },
      {
        label: t('datosRamas.unidad.accionConsultar'),
        visible: (r) => Boolean(r.id) && (!r.editable || isReadOnly),
        onClick: (r) => void openDatosUnidadModal(r, 'consulta'),
      },
    ],
    [disabledTooltip, isReadOnly, openDatosUnidadModal, t]
  );

  const espColumns: TableColumn<EspecialidadItem>[] = useMemo(
    () => [
      {
        key: 'nombres',
        header: t('datosRamas.esp.colNombres'),
        accessor: (r) => r.nombres,
      },
      { key: 'area', header: t('datosRamas.esp.colArea'), accessor: (r) => r.area },
      {
        key: 'especialidad',
        header: t('datosRamas.esp.colEspecialidad'),
        accessor: (r) => r.especialidad,
      },
      {
        key: 'fechaEntrega',
        header: t('datosRamas.esp.colFechaEntrega'),
        accessor: (r) => formatDateDisplay(r.fechaEntrega),
        tabular: true,
      },
      {
        key: 'observaciones',
        header: t('datosRamas.esp.colObservaciones'),
        accessor: (r) => r.observaciones || '—',
      },
      ...buildExtraTableColumns<EspecialidadItem>(espCampos, (r) => r.extras),
    ],
    [espCampos, t]
  );

  const espActions: RowAction<EspecialidadItem>[] = useMemo(
    () => [
      {
        label: t('datosRamas.esp.accionEditar'),
        visible: (r) => r.editable,
        disabled: () => isReadOnly,
        disabledTitle: disabledTooltip,
        onClick: (r) => void openEspecialidadModal(r),
      },
      {
        label: t('datosRamas.esp.accionDetalle'),
        visible: (r) => !r.editable || isReadOnly,
        onClick: (r) => void openEspecialidadModal(r),
      },
    ],
    [disabledTooltip, isReadOnly, openEspecialidadModal, t]
  );

  // Modal dependent dropdowns for Datos Unidad edit
  const modalRama = drDetail?.registro.rama ?? rama;
  const modalUnidad = drDetail?.registro.unidad || drDetail?.socio.unidad || unidad;
  const modalRol = drDetail?.registro.rol ?? 'Beneficiario';
  const isModalDirigente = modalRol === 'Dirigente';
  const hideModalLealtadInv = isModalDirigente || isLobatosOrRover(modalRama);

  const modalJerarquias = useMemo(() => {
    if (!lists) return [];
    return getJerarquiasForRamaAndRol(lists, modalRama, modalRol);
  }, [lists, modalRama, modalRol]);

  const modalProgresiones = useMemo(() => {
    if (!lists) return [];
    return getProgresionesForRamaAndRol(lists, modalRama, modalRol);
  }, [lists, modalRama, modalRol]);

  const modalPatrullas = useMemo(() => {
    if (!lists) return [];
    return getPatrullasForUnidad(lists, modalRama, modalUnidad);
  }, [lists, modalRama, modalUnidad]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            {t('datosRamas.titulo')}
          </h1>
          <p className="text-sm text-[#55635A]">{t('datosRamas.subtitulo')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={
              isReadOnly ||
              refreshing ||
              (activeTab === 'datosUnidad' ? unidadLoading : espLoading)
            }
            title={disabledTooltip}
            onClick={() => void fetchTabData(true, true)}
            className="min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#55635A] ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>{refreshing ? 'Actualizando...' : 'Actualizar'}</span>
          </button>

          <button
            type="button"
            onClick={() => setHistoricoOpen(true)}
            className="min-h-[42px] px-3.5 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <History className="w-4 h-4 text-[#55635A]" />
            <span>{t('historico.boton.ver')}</span>
          </button>

          {activeTab === 'especialidades' && session?.permisos.especialidades.otorgar && (
            <button
              type="button"
              disabled={isReadOnly}
              title={disabledTooltip}
              onClick={() => void openEspecialidadModal()}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-55 disabled:cursor-not-allowed text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('datosRamas.boton.otorgarEsp')}</span>
            </button>
          )}
        </div>
      </div>

      <OfflineDataBanner savedAt={activeTabSavedAt} />

      {/* Tabs */}
      <div
        role="tablist"
        aria-label={t('datosRamas.tab.ariaSecciones')}
        className="inline-flex p-1 bg-[#EAEFEA] rounded-lg border border-[#DCE2DC]"
      >
        {canDatosUnidad && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'datosUnidad'}
            onClick={() => setActiveTab('datosUnidad')}
            className={`min-h-[38px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'datosUnidad'
                ? 'bg-white text-[#18201B] shadow-xs'
                : 'text-[#55635A] hover:text-[#18201B]'
            }`}
          >
            {t('datosRamas.tab.datosUnidad')}
          </button>
        )}
        {canEspecialidades && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'especialidades'}
            onClick={() => setActiveTab('especialidades')}
            className={`min-h-[38px] px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'especialidades'
                ? 'bg-white text-[#18201B] shadow-xs'
                : 'text-[#55635A] hover:text-[#18201B]'
            }`}
          >
            {t('datosRamas.tab.especialidades')}
          </button>
        )}
      </div>

      {successMessage && (
        <SuccessBanner
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      {/* Common Filter Bar */}
      <div className="bg-white border border-[#DCE2DC] rounded-lg p-4 space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
          <FormField
            label={t('mensajesGenerales.filtro.rama')}
            htmlFor="dr-rama"
            error={filterErrors.rama}
          >
            <SelectInput
              id="dr-rama"
              value={rama}
              disabled={!todasRamas}
              hasError={Boolean(filterErrors.rama)}
              onChange={(e) => handleRamaChange(e.target.value)}
            >
              {(lists?.ramas ?? [rama]).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField
            label={t('mensajesGenerales.filtro.unidad')}
            htmlFor="dr-unidad"
            error={filterErrors.unidad}
          >
            <SelectInput
              id="dr-unidad"
              value={unidad}
              disabled={!canSelectUnidad}
              hasError={Boolean(filterErrors.unidad)}
              onChange={(e) => {
                setUnidad(e.target.value);
                setFilterErrors({});
              }}
            >
              {canSelectUnidad ? (
                <>
                  <option value="">{t('mensajesGenerales.filtro.todas')}</option>
                  {concreteUnidades.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                </>
              ) : (
                <option value={unidad}>
                  {resolveUnidadFilterName(lists, unidad)}
                </option>
              )}
            </SelectInput>
          </FormField>

          <FormField label={t('mensajesGenerales.filtro.desde')} htmlFor="dr-desde">
            <TextInput
              id="dr-desde"
              type="date"
              value={desde}
              hasError={Boolean(filterErrors.periodo)}
              onChange={(e) => {
                setDesde(e.target.value);
                setFilterErrors({});
              }}
            />
          </FormField>

          <FormField label={t('mensajesGenerales.filtro.hasta')} htmlFor="dr-hasta">
            <TextInput
              id="dr-hasta"
              type="date"
              value={hasta}
              hasError={Boolean(filterErrors.periodo)}
              onChange={(e) => {
                setHasta(e.target.value);
                setFilterErrors({});
              }}
            />
          </FormField>

          <div className="flex items-center justify-between gap-2 sm:pt-7">
            <SwitchToggle
              id="dr-activos"
              checked={activos}
              onChange={setActivos}
              label={t('mensajesGenerales.filtro.activos')}
            />
            {(desde || hasta) && (
              <button
                type="button"
                onClick={() => {
                  setDesde('');
                  setHasta('');
                  setFilterErrors({});
                }}
                className="text-xs font-medium text-[#1B5E3F] hover:underline whitespace-nowrap cursor-pointer"
              >
                {t('datosRamas.filtro.estadoActual')}
              </button>
            )}
          </div>
        </div>
        {filterErrors.periodo && (
          <p role="alert" className="text-xs text-[#B91C1C]">
            {filterErrors.periodo}
          </p>
        )}
      </div>

      <StatCards items={statItems} columns={4} />

      {activeTab === 'datosUnidad' ? (
        <DataTable
          data={unidadData?.items ?? []}
          columns={datosUnidadColumns}
          getRowKey={(r, idx) => r.id || `${r.idSocio}-${idx}`}
          actions={datosUnidadActions}
          loading={unidadLoading}
          error={unidadError}
          onRetry={() => void fetchTabData(true, true)}
          searchPlaceholder={t('datosRamas.unidad.buscar')}
          emptyTitle={t('datosRamas.unidad.vacioTitulo')}
          emptyDescription={t('datosRamas.unidad.vacioDesc')}
          renderBeforeControls={() => (
            <p className="text-xs text-[#55635A] leading-relaxed">
              {t('datosRamas.unidad.ayudaTabla')}
            </p>
          )}
        />
      ) : (
        <DataTable
          data={espData?.items ?? []}
          columns={espColumns}
          getRowKey={(r, idx) => r.id || `${r.idSocio}-${idx}`}
          actions={espActions}
          loading={espLoading}
          error={espError}
          onRetry={() => void fetchTabData(true, true)}
          searchPlaceholder={t('datosRamas.esp.buscar')}
          emptyTitle={t('datosRamas.esp.vacioTitulo')}
          emptyDescription={t('datosRamas.esp.vacioDesc')}
        />
      )}

      {/* 2-tab Modal for Datos Unidad */}
      <Modal
        open={drModalOpen}
        onClose={() => !drSaving && setDrModalOpen(false)}
        title={drDetail?.registro.nombres || t('datosRamas.unidad.modalTituloDefecto')}
        subtitle={
          drDetail
            ? `${drDetail.registro.rama} · ${drDetail.registro.rol}`
            : undefined
        }
        size="xl"
        footer={
          <>
            <button
              type="button"
              disabled={drSaving}
              onClick={() => setDrModalOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              {t('mensajesGenerales.boton.cerrar')}
            </button>
            {drModalTab === 'edicion' && canEditModal && (
              <button
                type="submit"
                form="datos-rama-form"
                disabled={drSaving || isReadOnly}
                title={disabledTooltip}
                className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
              >
                {drSaving
                  ? t('mensajesGenerales.boton.guardando')
                  : t('mensajesGenerales.boton.guardarCambios')}
              </button>
            )}
          </>
        }
      >
        {drLoading ? (
          <div className="py-8 text-sm text-[#5B6860] text-center">
            {t('mensajesGenerales.estado.cargandoInfo')}
          </div>
        ) : drError ? (
          <ErrorBanner message={drError} />
        ) : drDetail ? (
          <div className="space-y-5">
            <div
              role="tablist"
              className="inline-flex p-1 bg-[#EAEFEA] rounded-lg border border-[#DCE2DC]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={drModalTab === 'edicion'}
                onClick={() => setDrModalTab('edicion')}
                className={`min-h-[36px] px-4 py-1 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  drModalTab === 'edicion'
                    ? 'bg-white text-[#18201B] shadow-xs'
                    : 'text-[#55635A] hover:text-[#18201B]'
                }`}
              >
                {t('datosRamas.unidad.tabEdicion')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drModalTab === 'consulta'}
                onClick={() => setDrModalTab('consulta')}
                className={`min-h-[36px] px-4 py-1 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  drModalTab === 'consulta'
                    ? 'bg-white text-[#18201B] shadow-xs'
                    : 'text-[#55635A] hover:text-[#18201B]'
                }`}
              >
                {t('datosRamas.unidad.tabConsulta')}
              </button>
            </div>

            {drModalTab === 'edicion' ? (
              <form
                id="datos-rama-form"
                onSubmit={handleSaveDatosRama}
                className="space-y-5"
              >
                {drSaveError && <ErrorBanner message={drSaveError} />}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#FAFBF9] border border-[#E5EAE5] rounded-lg p-3.5 text-sm">
                  <div>
                    <span className="text-xs text-[#5B6860] block">
                      {t('mensajesGenerales.filtro.rama')}
                    </span>
                    <span className="font-medium text-[#18201B]">{drDetail.registro.rama}</span>
                  </div>
                  <div>
                    <span className="text-xs text-[#5B6860] block">
                      {t('datosRamas.unidad.colNombres')}
                    </span>
                    <span className="font-medium text-[#18201B]">{drDetail.registro.nombres}</span>
                  </div>
                  <div>
                    <span className="text-xs text-[#5B6860] block">
                      {t('datosRamas.unidad.colRol')}
                    </span>
                    <span className="font-medium text-[#18201B]">{drDetail.registro.rol}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <FormField
                    label={t('datosRamas.unidad.colFechaIngreso')}
                    htmlFor="dr-f-ingreso"
                    error={drFieldErrors.fechaIngreso}
                  >
                    <TextInput
                      id="dr-f-ingreso"
                      type="date"
                      value={drForm.fechaIngreso}
                      onChange={(e) =>
                        setDrForm((p) => ({ ...p, fechaIngreso: e.target.value }))
                      }
                      hasError={Boolean(drFieldErrors.fechaIngreso)}
                      disabled={!canEditModal || drSaving}
                    />
                  </FormField>

                  <FormField
                    label={t('datosRamas.unidad.labelNumPert')}
                    htmlFor="dr-f-pert"
                    error={drFieldErrors.numeroPertenencia}
                    helpText={t('datosRamas.unidad.ayudaNumPert')}
                  >
                    <TextInput
                      id="dr-f-pert"
                      inputMode="numeric"
                      value={drForm.numeroPertenencia}
                      onChange={(e) =>
                        setDrForm((p) => ({
                          ...p,
                          numeroPertenencia: digitsOnly(e.target.value, 4),
                        }))
                      }
                      hasError={Boolean(drFieldErrors.numeroPertenencia)}
                      disabled={!canEditModal || drSaving}
                    />
                  </FormField>

                  <FormField
                    label={t('datosRamas.unidad.colJerarquia')}
                    htmlFor="dr-f-jer"
                    error={drFieldErrors.jerarquia}
                  >
                    <SelectInput
                      id="dr-f-jer"
                      value={drForm.jerarquia}
                      onChange={(e) =>
                        setDrForm((p) => ({ ...p, jerarquia: e.target.value }))
                      }
                      hasError={Boolean(drFieldErrors.jerarquia)}
                      disabled={!canEditModal || drSaving}
                    >
                      <option value="">{t('mensajesGenerales.select.sinAsignar')}</option>
                      {modalJerarquias.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.nombre}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  {!isModalDirigente && (
                    <FormField
                      label={t('datosRamas.unidad.colPatrulla')}
                      htmlFor="dr-f-pat"
                      error={drFieldErrors.patrulla}
                    >
                      <SelectInput
                        id="dr-f-pat"
                        value={drForm.patrulla}
                        onChange={(e) =>
                          setDrForm((p) => ({ ...p, patrulla: e.target.value }))
                        }
                        hasError={Boolean(drFieldErrors.patrulla)}
                        disabled={!canEditModal || drSaving}
                      >
                        <option value="">{t('mensajesGenerales.select.sinAsignar')}</option>
                        {modalPatrullas.map((pt) => (
                          <option key={pt.id} value={pt.id}>
                            {pt.nombre}
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>
                  )}

                  <FormField
                    label={t('datosRamas.unidad.colPromesa')}
                    htmlFor="dr-f-prom"
                    error={drFieldErrors.promesa}
                  >
                    <SelectInput
                      id="dr-f-prom"
                      value={drForm.promesa}
                      onChange={(e) =>
                        setDrForm((p) => ({ ...p, promesa: e.target.value }))
                      }
                      hasError={Boolean(drFieldErrors.promesa)}
                      disabled={!canEditModal || drSaving}
                    >
                      <option value="Sí">Sí</option>
                      <option value="No">No</option>
                    </SelectInput>
                  </FormField>

                  <FormField
                    label={t('datosRamas.unidad.colProgresion')}
                    htmlFor="dr-f-prog"
                    error={drFieldErrors.progresion}
                  >
                    <SelectInput
                      id="dr-f-prog"
                      value={drForm.progresion}
                      onChange={(e) =>
                        setDrForm((p) => ({ ...p, progresion: e.target.value }))
                      }
                      hasError={Boolean(drFieldErrors.progresion)}
                      disabled={!canEditModal || drSaving}
                    >
                      <option value="">{t('mensajesGenerales.select.sinAsignar')}</option>
                      {modalProgresiones.map((pg) => (
                        <option key={pg.id} value={pg.id}>
                          {pg.nombre}
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  {!hideModalLealtadInv && (
                    <>
                      <FormField
                        label={t('datosRamas.unidad.colLealtad')}
                        htmlFor="dr-f-leal"
                        error={drFieldErrors.lealtad}
                      >
                        <SelectInput
                          id="dr-f-leal"
                          value={drForm.lealtad}
                          onChange={(e) =>
                            setDrForm((p) => ({ ...p, lealtad: e.target.value }))
                          }
                          hasError={Boolean(drFieldErrors.lealtad)}
                          disabled={!canEditModal || drSaving}
                        >
                          <option value="Sí">Sí</option>
                          <option value="No">No</option>
                        </SelectInput>
                      </FormField>

                      <FormField
                        label={t('datosRamas.unidad.colInvestidura')}
                        htmlFor="dr-f-inv"
                        error={drFieldErrors.investidura}
                      >
                        <SelectInput
                          id="dr-f-inv"
                          value={drForm.investidura}
                          onChange={(e) =>
                            setDrForm((p) => ({ ...p, investidura: e.target.value }))
                          }
                          hasError={Boolean(drFieldErrors.investidura)}
                          disabled={!canEditModal || drSaving}
                        >
                          <option value="Sí">Sí</option>
                          <option value="No">No</option>
                        </SelectInput>
                      </FormField>
                    </>
                  )}

                  <FormField
                    label={t('datosRamas.unidad.labelLegajoUrl')}
                    htmlFor="dr-f-legajo"
                    error={drFieldErrors.legajo}
                    className="sm:col-span-2"
                  >
                    <div className="flex gap-2">
                      <TextInput
                        id="dr-f-legajo"
                        type="url"
                        placeholder={t('datosRamas.unidad.placeholderLegajo')}
                        value={drForm.legajo}
                        onChange={(e) =>
                          setDrForm((p) => ({ ...p, legajo: e.target.value }))
                        }
                        hasError={Boolean(drFieldErrors.legajo)}
                        disabled={!canEditModal || drSaving}
                      />
                      {drForm.legajo && isValidUrl(drForm.legajo) && (
                        <a
                          href={drForm.legajo}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[42px] px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-white border border-[#CBD3CC] text-[#1B5E3F] rounded-md hover:bg-[#F3F5F3] whitespace-nowrap shrink-0"
                        >
                          <span>{t('datosRamas.unidad.legajoAbrir')}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </FormField>
                </div>

                <ExtraFormFields
                  campos={datosUnidadCampos}
                  values={drExtras}
                  onChange={(campoId, val) =>
                    setDrExtras((prev) => ({ ...prev, [campoId]: val }))
                  }
                  fieldErrors={drFieldErrors}
                  disabled={!canEditModal || drSaving}
                  idPrefix="dr"
                  emptyOptionLabel={t('mensajesGenerales.select.seleccionar')}
                />
              </form>
            ) : (
              <div className="space-y-6">
                <SocioConsultaView
                  socio={drDetail.socio}
                  responsables={drDetail.responsables}
                />
                {datosUnidadCampos.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold text-[#18201B] border-b border-[#E5EAE5] pb-2">
                      {t('datosRamas.tab.datosUnidad')}
                    </h3>
                    <ExtraReadOnlySection
                      campos={datosUnidadCampos}
                      extras={drDetail.registro.extras}
                    />
                  </section>
                )}
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Especialidad Form Modal */}
      <Modal
        open={espModalOpen}
        onClose={() => !espSaving && setEspModalOpen(false)}
        title={
          espReadOnly
            ? t('datosRamas.esp.modalDetalle')
            : espEditingId
              ? t('datosRamas.esp.modalEditar')
              : t('datosRamas.esp.modalOtorgar')
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={espSaving}
              onClick={() => setEspModalOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              {espReadOnly
                ? t('mensajesGenerales.boton.cerrar')
                : t('mensajesGenerales.boton.cancelar')}
            </button>
            {!espReadOnly && (
              <button
                type="submit"
                form="especialidad-form"
                disabled={espSaving || espSociosLoading || isReadOnly}
                title={disabledTooltip}
                className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
              >
                {espSaving
                  ? t('mensajesGenerales.boton.guardando')
                  : t('mensajesGenerales.boton.guardar')}
              </button>
            )}
          </>
        }
      >
        {espReadOnly ? (
          <div className="space-y-4">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-[#5B6860]">{t('datosRamas.esp.labelSocio')}</dt>
                <dd className="font-medium text-[#18201B] mt-0.5">
                  {espDetailSocioNombre || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B6860]">{t('datosRamas.esp.colArea')}</dt>
                <dd className="text-[#18201B] mt-0.5">{espForm.area || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B6860]">
                  {t('datosRamas.esp.colEspecialidad')}
                </dt>
                <dd className="text-[#18201B] mt-0.5">{espForm.especialidad || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B6860]">
                  {t('datosRamas.esp.colFechaEntrega')}
                </dt>
                <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
                  {formatDateDisplay(espForm.fechaEntrega)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B6860]">
                  {t('datosRamas.esp.labelObservaciones')}
                </dt>
                <dd className="text-[#18201B] mt-0.5 whitespace-pre-wrap">
                  {espForm.observaciones || '—'}
                </dd>
              </div>
            </dl>
            {espCampos.length > 0 && (
              <div className="pt-3 border-t border-[#E5EAE5]">
                <ExtraReadOnlySection
                  campos={espCampos}
                  extras={espDetailExtras}
                  layout="stack"
                />
              </div>
            )}
          </div>
        ) : (
          <form id="especialidad-form" onSubmit={handleSaveEspecialidad} className="space-y-4">
            {espSaveError && <ErrorBanner message={espSaveError} />}

            <FormField
              label={t('datosRamas.esp.labelSocio')}
              htmlFor="esp-socio"
              required
              error={espFieldErrors.idSocio}
            >
              <SelectInput
                id="esp-socio"
                value={espForm.idSocio}
                onChange={(e) => setEspForm((p) => ({ ...p, idSocio: e.target.value }))}
                hasError={Boolean(espFieldErrors.idSocio)}
                disabled={espSaving || espSociosLoading}
              >
                <option value="">
                  {espSociosLoading
                    ? t('datosRamas.esp.cargandoSocios')
                    : t('datosRamas.esp.seleccionarSocio')}
                </option>
                {espSocios.map((s) => (
                  <option key={s.idSocio} value={s.idSocio}>
                    {s.nombres}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField
              label={t('datosRamas.esp.colArea')}
              htmlFor="esp-area"
              required
              error={espFieldErrors.area}
            >
              <SelectInput
                id="esp-area"
                value={espForm.area}
                onChange={(e) => setEspForm((p) => ({ ...p, area: e.target.value }))}
                hasError={Boolean(espFieldErrors.area)}
                disabled={espSaving}
              >
                <option value="">{t('datosRamas.esp.seleccionarArea')}</option>
                {(lists?.areas ?? []).map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </SelectInput>
            </FormField>

            <FormField
              label={t('datosRamas.esp.colEspecialidad')}
              htmlFor="esp-nombre"
              required
              error={espFieldErrors.especialidad}
            >
              <TextInput
                id="esp-nombre"
                value={espForm.especialidad}
                onChange={(e) =>
                  setEspForm((p) => ({ ...p, especialidad: e.target.value }))
                }
                hasError={Boolean(espFieldErrors.especialidad)}
                disabled={espSaving}
              />
            </FormField>

            <FormField
              label={t('datosRamas.esp.colFechaEntrega')}
              htmlFor="esp-fecha"
              required
              error={espFieldErrors.fechaEntrega}
            >
              <TextInput
                id="esp-fecha"
                type="date"
                value={espForm.fechaEntrega}
                onChange={(e) =>
                  setEspForm((p) => ({ ...p, fechaEntrega: e.target.value }))
                }
                hasError={Boolean(espFieldErrors.fechaEntrega)}
                disabled={espSaving}
              />
            </FormField>

            <FormField
              label={t('datosRamas.esp.labelObservaciones')}
              htmlFor="esp-obs"
              error={espFieldErrors.observaciones}
              helpText={t('datosRamas.esp.contadorObs', {
                cantidad: espForm.observaciones.length,
              })}
            >
              <TextAreaInput
                id="esp-obs"
                rows={3}
                maxLength={250}
                value={espForm.observaciones}
                onChange={(e) =>
                  setEspForm((p) => ({ ...p, observaciones: e.target.value }))
                }
                hasError={Boolean(espFieldErrors.observaciones)}
                disabled={espSaving}
              />
            </FormField>

            <ExtraFormFields
              campos={espCampos}
              values={espExtras}
              onChange={(campoId, val) =>
                setEspExtras((prev) => ({ ...prev, [campoId]: val }))
              }
              fieldErrors={espFieldErrors}
              disabled={espSaving}
              idPrefix="esp"
              emptyOptionLabel={t('mensajesGenerales.select.seleccionar')}
              layout="stack"
            />
          </form>
        )}
      </Modal>

      <HistoricoModal
        open={historicoOpen}
        onClose={() => setHistoricoOpen(false)}
        modulo={activeTab === 'datosUnidad' ? 'datosUnidad' : 'especialidades'}
        titulo={
          activeTab === 'datosUnidad'
            ? t('datosRamas.tab.datosUnidad')
            : t('datosRamas.tab.especialidades')
        }
        rama={todasRamas ? rama : undefined}
        unidad={canSelectUnidad ? unidad : undefined}
      />
    </div>
  );
};
