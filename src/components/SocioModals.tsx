import React, { useCallback, useMemo, useState } from 'react';
import { Plus, Trash2, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCacheInvalidation } from '../hooks/useCacheInvalidation';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useQuerySavedAt } from '../hooks/useQuerySavedAt';
import { call, getCached } from '../services/api';
import {
  OFFLINE_DISABLED_TOOLTIP,
  REAUTH_DISABLED_TOOLTIP,
} from '../services/networkStatus';
import {
  ApiError,
  type ResponsableRecord,
  type SiNo,
  type SiNoNoAplica,
  type SocioDetailResponse,
  type SocioRecord,
} from '../types';
import {
  digitsOnly,
  getUnidadesForSocioForm,
  isValidDni,
  isValidTelefono,
} from '../utils/format';
import { ErrorBanner, FormField, SelectInput, TextInput } from './ui/FormControls';
import { Modal } from './ui/Modal';
import { OfflineDataBanner } from './ui/OfflineDataBanner';
import {
  buildExtrasInitialState,
  buildExtrasPayload,
  ExtraFormFields,
  getCamposForTabla,
  validateExtrasClient,
} from './ExtraFields';
import { SocioConsultaView } from './SocioConsultaView';

const emptySocio = (defaultRama = 'Lobatos', defaultUnidad = ''): SocioRecord => ({
  id: '',
  activo: 'Sí',
  seguro: 'Sí',
  numeroSeguro: '',
  nombres: '',
  posicion: 'Beneficiario',
  rama: defaultRama,
  unidad: defaultUnidad,
  dni: '',
  fechaNacimiento: '',
});

const emptyResponsable = (
  unico: SiNoNoAplica = 'Sí',
  separados: SiNoNoAplica = 'No aplica',
  defaultRol = 'Madre'
): ResponsableRecord => ({
  nombres: '',
  dni: '',
  telefono: '',
  rol: defaultRol,
  direccion: '',
  localidad: '',
  responsableUnico: unico,
  responsablesSeparados: separados,
});

function isAdultoODirigentePos(posicion: string): boolean {
  return posicion === 'Adulto' || posicion === 'Dirigente';
}

export interface UseSocioModalsOptions {
  source?: 'socios' | 'familias';
  onSaved?: () => void | Promise<void>;
  readOnly?: boolean;
}

export function useSocioModals({
  source,
  onSaved,
  readOnly = false,
}: UseSocioModalsOptions = {}) {
  const { session, lists, configCampos, t } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const disabledTooltip = isOffline
    ? OFFLINE_DISABLED_TOOLTIP
    : isReadOnly
      ? REAUTH_DISABLED_TOOLTIP
      : undefined;
  const sociosCampos = useMemo(
    () => getCamposForTabla(configCampos, 'socios'),
    [configCampos]
  );

  // Detail modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTargetId, setDetailTargetId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<SocioDetailResponse | null>(null);
  const detailSavedAt = useQuerySavedAt(
    'getSocio',
    detailTargetId ? { id: detailTargetId } : {}
  );

  // Form modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [socioForm, setSocioForm] = useState<SocioRecord>(() => emptySocio());
  const [respList, setRespList] = useState<ResponsableRecord[]>([emptyResponsable()]);
  const [extrasForm, setExtrasForm] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const dismissSuccess = useCallback(() => {
    setSuccessMessage(null);
  }, []);

  const errFor = useCallback(
    (field: string): string | undefined => fieldErrors[field] ?? fieldErrors[`socio.${field}`],
    [fieldErrors]
  );

  const openDetail = useCallback(
    async (id: string, forceRefresh = false) => {
      setDetailOpen(true);
      setDetailTargetId(id);
      setDetailError(null);

      if (!forceRefresh) {
        const cached = getCached<SocioDetailResponse>('getSocio', { id });
        if (cached !== undefined) {
          setDetailData(cached);
          setDetailLoading(false);
          return;
        }
      }

      setDetailLoading(true);
      setDetailData(null);
      try {
        const res = await call<SocioDetailResponse>(
          'getSocio',
          { id },
          { forceRefresh }
        );
        setDetailData(res);
      } catch (err) {
        setDetailError(
          err instanceof ApiError
            ? err.message
            : 'No se pudo cargar la ficha del socio.'
        );
      } finally {
        setDetailLoading(false);
      }
    },
    []
  );

  useCacheInvalidation(['getSocio'], () => {
    if (detailOpen && detailTargetId) {
      void openDetail(detailTargetId, true);
    }
  });

  const openNewForm = useCallback(() => {
    if (isReadOnly) return;
    const defaultRama = lists?.ramas[0] ?? 'Lobatos';
    const defaultUnidades = lists
      ? getUnidadesForSocioForm(lists, defaultRama, 'Beneficiario')
      : [];
    const defaultRol = lists?.rolesFamilia[0] ?? 'Madre';
    setEditingId(null);
    setSocioForm(emptySocio(defaultRama, defaultUnidades[0]?.id ?? ''));
    setRespList([emptyResponsable('Sí', 'No aplica', defaultRol)]);
    setExtrasForm(buildExtrasInitialState(sociosCampos, undefined));
    setFieldErrors({});
    setFormError(null);
    setFormOpen(true);
  }, [isReadOnly, lists, sociosCampos]);

  const openEditFromDetail = useCallback(() => {
    if (!detailData || readOnly || detailData.editable !== true || isReadOnly) return;
    const pos = detailData.socio.posicion;
    const isAdultOrDir = isAdultoODirigentePos(pos);
    const isBenef = pos === 'Beneficiario';
    const defaultRol = lists?.rolesFamilia[0] ?? 'Madre';

    setEditingId(detailData.socio.id);
    setSocioForm({
      ...detailData.socio,
      numeroSeguro: detailData.socio.numeroSeguro ?? '',
    });

    let resps: ResponsableRecord[];
    if (detailData.responsables.length > 0) {
      const mapped = detailData.responsables.map((r) => ({
        ...r,
        responsableUnico: isAdultOrDir
          ? ('No aplica' as SiNoNoAplica)
          : isBenef && r.responsableUnico === 'No aplica'
            ? ('Sí' as SiNoNoAplica)
            : r.responsableUnico,
        responsablesSeparados: isAdultOrDir
          ? ('No aplica' as SiNoNoAplica)
          : r.responsablesSeparados,
      }));
      resps = isAdultOrDir ? mapped.slice(0, 1) : mapped;
    } else {
      resps = isBenef ? [emptyResponsable('Sí', 'No aplica', defaultRol)] : [];
    }

    setRespList(resps);
    setExtrasForm(buildExtrasInitialState(sociosCampos, detailData.extras));
    setFieldErrors({});
    setFormError(null);
    setDetailOpen(false);
    setFormOpen(true);
  }, [detailData, isReadOnly, lists, readOnly, sociosCampos]);

  const availableUnidades = useMemo(() => {
    if (!lists) return [];
    return getUnidadesForSocioForm(lists, socioForm.rama, socioForm.posicion);
  }, [lists, socioForm.rama, socioForm.posicion]);

  const handleRamaOrPosicionChange = (nextRama: string, nextPos: string) => {
    if (!lists) {
      setSocioForm((prev) => ({ ...prev, rama: nextRama, posicion: nextPos }));
    } else {
      const validUnits = getUnidadesForSocioForm(lists, nextRama, nextPos);
      const stillValid = validUnits.some((u) => u.id === socioForm.unidad);
      setSocioForm((prev) => ({
        ...prev,
        rama: nextRama,
        posicion: nextPos,
        unidad: stillValid ? prev.unidad : (validUnits[0]?.id ?? ''),
      }));
    }

    if (nextPos !== socioForm.posicion) {
      const defaultRol =
        lists?.rolesFamilia.includes('Emergencia')
          ? 'Emergencia'
          : (lists?.rolesFamilia[0] ?? 'Madre');

      if (isAdultoODirigentePos(nextPos)) {
        setRespList((prev) =>
          prev.length > 0
            ? [
                {
                  ...prev[0],
                  responsableUnico: 'No aplica',
                  responsablesSeparados: 'No aplica',
                },
              ]
            : []
        );
      } else if (nextPos === 'Beneficiario') {
        setRespList((prev) => {
          if (prev.length === 0) {
            return [emptyResponsable('Sí', 'No aplica', lists?.rolesFamilia[0] ?? 'Madre')];
          }
          if (prev[0].responsableUnico === 'No aplica') {
            return [
              {
                ...prev[0],
                responsableUnico: 'Sí',
                responsablesSeparados: 'No aplica',
              },
            ];
          }
          return prev;
        });
      } else {
        setRespList((prev) =>
          prev.length > 0
            ? [
                {
                  ...prev[0],
                  rol: prev[0].rol || defaultRol,
                },
              ]
            : []
        );
      }
    }
  };

  const handleAddContact = () => {
    const defaultRol =
      lists?.rolesFamilia.includes('Emergencia')
        ? 'Emergencia'
        : (lists?.rolesFamilia[0] ?? '');
    setRespList([emptyResponsable('No aplica', 'No aplica', defaultRol)]);
  };

  const handleRemoveContact = () => {
    setRespList([]);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.responsables;
      Object.keys(next).forEach((k) => {
        if (k.startsWith('responsables.')) delete next[k];
      });
      return next;
    });
  };

  const handlePrimaryRespUnicoChange = (value: SiNoNoAplica) => {
    const defaultRol = lists?.rolesFamilia[0] ?? 'Madre';
    setRespList((prev) => {
      const baseFirst = prev[0] ?? emptyResponsable(value, 'No aplica', defaultRol);
      const first = { ...baseFirst, responsableUnico: value };
      if (value === 'Sí' || value === 'No aplica') {
        first.responsablesSeparados = 'No aplica';
        return [first];
      }
      const sep: SiNoNoAplica =
        first.responsablesSeparados === 'Sí' || first.responsablesSeparados === 'No'
          ? first.responsablesSeparados
          : 'No';
      first.responsablesSeparados = sep;
      const second = prev[1]
        ? { ...prev[1], responsableUnico: value, responsablesSeparados: sep }
        : emptyResponsable(value, sep, defaultRol);
      return [first, second];
    });
  };

  const handlePrimaryRespSeparadosChange = (value: SiNoNoAplica) => {
    setRespList((prev) => {
      if (prev.length === 0) return prev;
      const first = { ...prev[0], responsablesSeparados: value };
      if (prev[1]) {
        const second = { ...prev[1], responsablesSeparados: value };
        return [first, second];
      }
      return [first];
    });
  };

  const updateRespField = (idx: number, field: keyof ResponsableRecord, value: string) => {
    setRespList((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const validateClient = (): boolean => {
    const errs: Record<string, string> = {};
    if (!socioForm.nombres.trim()) errs.nombres = 'Ingresá nombres y apellidos.';
    if (!isValidDni(socioForm.dni)) errs.dni = 'El DNI debe tener entre 6 y 8 dígitos.';
    if (!socioForm.fechaNacimiento)
      errs.fechaNacimiento = 'Seleccioná la fecha de nacimiento.';
    if (!socioForm.posicion) errs.posicion = 'Seleccioná la posición.';
    if (!socioForm.rama) errs.rama = 'Seleccioná la rama.';
    if (socioForm.posicion === 'Beneficiario' && !socioForm.unidad) {
      errs.unidad = 'Seleccioná la unidad.';
    }
    if (
      socioForm.seguro === 'Sí' &&
      socioForm.numeroSeguro &&
      !/^\d+$/.test(socioForm.numeroSeguro)
    ) {
      errs.numeroSeguro = 'Solo dígitos numéricos.';
    }

    if (socioForm.posicion === 'Beneficiario') {
      if (respList.length === 0) {
        errs.responsables = 'Un beneficiario debe tener 1 o 2 responsables.';
      } else if (respList[0]?.responsableUnico === 'Sí' && respList.length !== 1) {
        errs.responsables = 'Con Responsable Único = Sí debe cargarse 1 responsable.';
      } else if (respList[0]?.responsableUnico === 'No' && respList.length !== 2) {
        errs.responsables = 'Con Responsable Único = No deben cargarse 2 responsables.';
      }
    } else if (isAdultoODirigentePos(socioForm.posicion) && respList.length > 1) {
      errs.responsables = 'Adulto y Dirigente admiten 0 o 1 contacto de emergencia.';
    }

    respList.forEach((r, idx) => {
      if (!r.rol) errs[`responsables.${idx}.rol`] = 'Seleccioná un rol.';
      if (!r.nombres.trim()) errs[`responsables.${idx}.nombres`] = 'Ingresá nombres y apellidos.';
      if (!isValidDni(r.dni)) errs[`responsables.${idx}.dni`] = 'DNI inválido (6 a 8 dígitos).';
      if (!isValidTelefono(r.telefono)) {
        errs[`responsables.${idx}.telefono`] = 'Exactamente 10 dígitos numéricos.';
      }
      if (!r.direccion.trim()) errs[`responsables.${idx}.direccion`] = 'Ingresá la dirección.';
      if (!r.localidad.trim()) errs[`responsables.${idx}.localidad`] = 'Ingresá la localidad.';
    });

    const extraErrs = validateExtrasClient(sociosCampos, extrasForm);
    Object.assign(errs, extraErrs);

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSaveSocio = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!validateClient()) {
      setFormError('Revisá los campos marcados antes de guardar.');
      return;
    }

    setSaving(true);
    try {
      const isAdultOrDir = isAdultoODirigentePos(socioForm.posicion);
      const isBenef = socioForm.posicion === 'Beneficiario';

      const socioPayload: Record<string, unknown> = {
        activo: socioForm.activo,
        seguro: socioForm.seguro,
        nombres: socioForm.nombres.trim(),
        posicion: socioForm.posicion,
        rama: socioForm.rama,
        unidad: socioForm.unidad,
        dni: socioForm.dni.trim(),
        fechaNacimiento: socioForm.fechaNacimiento,
      };
      if (socioForm.seguro === 'Sí' && socioForm.numeroSeguro.trim()) {
        socioPayload.numeroSeguro = socioForm.numeroSeguro.trim();
      }

      const responsablesPayload = respList.map((r) => {
        const respUnico: SiNoNoAplica = isAdultOrDir
          ? 'No aplica'
          : isBenef && r.responsableUnico === 'No aplica'
            ? 'Sí'
            : r.responsableUnico;
        const respSep: SiNoNoAplica = isAdultOrDir
          ? 'No aplica'
          : respList[0]?.responsableUnico === 'No'
            ? r.responsablesSeparados
            : 'No aplica';

        return {
          nombres: r.nombres.trim(),
          dni: r.dni.trim(),
          telefono: r.telefono.trim(),
          rol: r.rol,
          direccion: r.direccion.trim(),
          localidad: r.localidad.trim(),
          responsableUnico: respUnico,
          responsablesSeparados: respSep,
        };
      });

      const saved = await call<{ id: string }>('saveSocio', {
        id: editingId,
        socio: socioPayload,
        responsables: responsablesPayload,
        extras: buildExtrasPayload(sociosCampos, extrasForm),
      });

      const isCreate = editingId === null;
      const assignedId = saved?.id || editingId || '—';
      setFormOpen(false);
      setSuccessMessage(
        isCreate
          ? t('socios.exito.creado', { id: assignedId })
          : t('socios.exito.actualizado', { id: assignedId })
      );

      if (onSaved) {
        await onSaved();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setFieldErrors(err.fields);
        setFormError(err.message);
      } else {
        setFormError('No se pudo guardar el socio.');
      }
    } finally {
      setSaving(false);
    }
  };

  const canEditDetail = !readOnly && detailData?.editable === true;
  const isBeneficiario = socioForm.posicion === 'Beneficiario';
  const isAdultOrDir = isAdultoODirigentePos(socioForm.posicion);
  const respUnicoOptions = useMemo(() => {
    const base = lists?.respUnico ?? ['Sí', 'No', 'No aplica'];
    if (isBeneficiario) {
      return base.filter((opt) => opt !== 'No aplica');
    }
    return base;
  }, [isBeneficiario, lists?.respUnico]);

  const modals = (
    <>
      {/* Detail Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailData?.socio.nombres || t('socios.detalle.tituloDefecto')}
        subtitle={
          detailData ? `${detailData.socio.posicion} · ${detailData.socio.rama}` : undefined
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDetailOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              {t('mensajesGenerales.boton.cerrar')}
            </button>
            {canEditDetail && (
              <button
                type="button"
                disabled={isReadOnly}
                title={disabledTooltip}
                onClick={openEditFromDetail}
                className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-55 disabled:cursor-not-allowed text-white rounded-md inline-flex items-center gap-2 cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                <span>{t('socios.detalle.botonEditar')}</span>
              </button>
            )}
          </>
        }
      >
        {detailData && <OfflineDataBanner savedAt={detailSavedAt} />}
        {detailLoading ? (
          <div className="py-8 text-sm text-[#5B6860] text-center">
            {t('socios.detalle.cargando')}
          </div>
        ) : detailError ? (
          <ErrorBanner
            message={detailError}
            onRetry={() => detailTargetId && void openDetail(detailTargetId, true)}
          />
        ) : detailData ? (
          <SocioConsultaView
            socio={detailData.socio}
            responsables={detailData.responsables}
            extras={detailData.extras ?? {}}
          />
        ) : null}
      </Modal>

      {/* Create / Edit Form Modal */}
      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editingId ? t('socios.form.tituloEditar') : t('socios.form.tituloNuevo')}
        subtitle={t('socios.form.subtitulo')}
        size="xl"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setFormOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-50 rounded-md cursor-pointer"
            >
              {t('mensajesGenerales.boton.cancelar')}
            </button>
            <button
              type="submit"
              form="socio-form"
              disabled={saving || isReadOnly}
              title={disabledTooltip}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {saving ? t('mensajesGenerales.boton.guardando') : t('socios.form.botonGuardar')}
            </button>
          </>
        }
      >
        <form id="socio-form" onSubmit={handleSaveSocio} className="space-y-6">
          {formError && <ErrorBanner message={formError} />}

          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-[#18201B] border-b border-[#E5EAE5] pb-2">
              {t('socios.form.seccionSocio')}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <FormField
                label={t('socios.form.labelNombres')}
                htmlFor="socio-nombres"
                required
                error={errFor('nombres')}
                className="sm:col-span-2"
              >
                <TextInput
                  id="socio-nombres"
                  value={socioForm.nombres}
                  onChange={(e) => setSocioForm((p) => ({ ...p, nombres: e.target.value }))}
                  hasError={Boolean(errFor('nombres'))}
                  disabled={saving}
                />
              </FormField>

              <FormField
                label={t('socios.form.labelDni')}
                htmlFor="socio-dni"
                required
                error={errFor('dni')}
                helpText={t('socios.form.ayudaDni')}
              >
                <TextInput
                  id="socio-dni"
                  inputMode="numeric"
                  value={socioForm.dni}
                  onChange={(e) =>
                    setSocioForm((p) => ({
                      ...p,
                      dni: digitsOnly(e.target.value, 8),
                    }))
                  }
                  hasError={Boolean(errFor('dni'))}
                  disabled={saving}
                />
              </FormField>

              <FormField
                label={t('socios.form.labelFechaNac')}
                htmlFor="socio-fnac"
                required
                error={errFor('fechaNacimiento')}
              >
                <TextInput
                  id="socio-fnac"
                  type="date"
                  value={socioForm.fechaNacimiento}
                  onChange={(e) =>
                    setSocioForm((p) => ({ ...p, fechaNacimiento: e.target.value }))
                  }
                  hasError={Boolean(errFor('fechaNacimiento'))}
                  disabled={saving}
                />
              </FormField>

              <FormField
                label={t('socios.form.labelPosicion')}
                htmlFor="socio-posicion"
                required
                error={errFor('posicion')}
              >
                <SelectInput
                  id="socio-posicion"
                  value={socioForm.posicion}
                  onChange={(e) => handleRamaOrPosicionChange(socioForm.rama, e.target.value)}
                  hasError={Boolean(errFor('posicion'))}
                  disabled={saving}
                >
                  <option value="">{t('mensajesGenerales.select.seleccionar')}</option>
                  {(lists?.posiciones ?? []).map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                </SelectInput>
              </FormField>

              <FormField
                label={t('socios.form.labelRama')}
                htmlFor="socio-rama"
                required
                error={errFor('rama')}
              >
                <SelectInput
                  id="socio-rama"
                  value={socioForm.rama}
                  onChange={(e) => handleRamaOrPosicionChange(e.target.value, socioForm.posicion)}
                  hasError={Boolean(errFor('rama'))}
                  disabled={saving}
                >
                  <option value="">{t('mensajesGenerales.select.seleccionar')}</option>
                  {(lists?.ramas ?? []).map((rama) => (
                    <option key={rama} value={rama}>
                      {rama}
                    </option>
                  ))}
                </SelectInput>
              </FormField>

              <FormField
                label={t('socios.form.labelUnidad')}
                htmlFor="socio-unidad"
                required={isBeneficiario}
                error={errFor('unidad')}
              >
                <SelectInput
                  id="socio-unidad"
                  value={socioForm.unidad}
                  onChange={(e) => setSocioForm((p) => ({ ...p, unidad: e.target.value }))}
                  hasError={Boolean(errFor('unidad'))}
                  disabled={saving}
                >
                  <option value="">{t('mensajesGenerales.select.seleccionar')}</option>
                  {availableUnidades.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                </SelectInput>
              </FormField>

              <FormField
                label={t('socios.form.labelActivo')}
                htmlFor="socio-activo"
                required
                error={errFor('activo')}
              >
                <SelectInput
                  id="socio-activo"
                  value={socioForm.activo}
                  onChange={(e) =>
                    setSocioForm((p) => ({ ...p, activo: e.target.value as SiNo }))
                  }
                  hasError={Boolean(errFor('activo'))}
                  disabled={saving}
                >
                  <option value="Sí">Sí</option>
                  <option value="No">No</option>
                </SelectInput>
              </FormField>

              <FormField
                label={t('socios.form.labelSeguro')}
                htmlFor="socio-seguro"
                required
                error={errFor('seguro')}
              >
                <SelectInput
                  id="socio-seguro"
                  value={socioForm.seguro}
                  onChange={(e) =>
                    setSocioForm((p) => ({
                      ...p,
                      seguro: e.target.value as SiNo,
                      numeroSeguro: e.target.value === 'Sí' ? p.numeroSeguro : '',
                    }))
                  }
                  hasError={Boolean(errFor('seguro'))}
                  disabled={saving}
                >
                  <option value="Sí">Sí</option>
                  <option value="No">No</option>
                </SelectInput>
              </FormField>

              {socioForm.seguro === 'Sí' && (
                <FormField
                  label={t('socios.form.labelNumSeguro')}
                  htmlFor="socio-numseg"
                  error={errFor('numeroSeguro')}
                  helpText={t('socios.form.ayudaNumSeguro')}
                >
                  <TextInput
                    id="socio-numseg"
                    inputMode="numeric"
                    value={socioForm.numeroSeguro}
                    onChange={(e) =>
                      setSocioForm((p) => ({
                        ...p,
                        numeroSeguro: digitsOnly(e.target.value),
                      }))
                    }
                    hasError={Boolean(errFor('numeroSeguro'))}
                    disabled={saving}
                  />
                </FormField>
              )}
            </div>

            <ExtraFormFields
              campos={sociosCampos}
              values={extrasForm}
              onChange={(campoId, val) =>
                setExtrasForm((prev) => ({ ...prev, [campoId]: val }))
              }
              fieldErrors={fieldErrors}
              disabled={saving}
              idPrefix="socio"
              emptyOptionLabel={t('mensajesGenerales.select.seleccionar')}
            />
          </section>

          <section className="space-y-4">
            <div className="border-b border-[#E5EAE5] pb-2 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#18201B]">
                  {isAdultOrDir
                    ? t('socios.form.seccionContacto')
                    : t('socios.form.seccionResp')}
                </h3>
                <p className="text-xs text-[#55635A] leading-relaxed">
                  {t('socios.ayudaResponsables')}
                </p>
              </div>
              {!isBeneficiario && respList.length === 0 && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleAddContact}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-white border border-[#CBD3CC] text-[#1B5E3F] hover:bg-[#F3F5F3] rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('socios.form.botonAgregarContacto')}</span>
                </button>
              )}
            </div>

            {fieldErrors.responsables && <ErrorBanner message={fieldErrors.responsables} />}

            {respList.length === 0 ? (
              <div className="bg-[#FAFBF9] border border-dashed border-[#CBD3CC] rounded-lg px-4 py-5 text-xs text-[#55635A] flex flex-wrap items-center justify-between gap-3">
                <span>
                  {t('socios.form.sinContacto', {
                    posicion: socioForm.posicion || 'adultos',
                  })}
                </span>
              </div>
            ) : (
              respList.map((resp, idx) => {
                const isFirst = idx === 0;
                const showSeparados =
                  !isAdultOrDir &&
                  (respList[0]?.responsableUnico === 'No' ||
                    Boolean(fieldErrors[`responsables.${idx}.responsablesSeparados`]));

                return (
                  <div
                    key={idx}
                    className="bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg p-4 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-[#1B5E3F]">
                        {isAdultOrDir
                          ? t('socios.form.seccionContacto')
                          : t('socios.form.respNumero', { numero: idx + 1 })}
                      </div>
                      {!isBeneficiario && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleRemoveContact}
                          className="text-xs font-medium text-[#B91C1C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t('socios.form.botonQuitarContacto')}</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <FormField
                        label={t('socios.form.labelRol')}
                        htmlFor={`resp-${idx}-rol`}
                        required
                        error={fieldErrors[`responsables.${idx}.rol`]}
                      >
                        <SelectInput
                          id={`resp-${idx}-rol`}
                          value={resp.rol}
                          onChange={(e) => updateRespField(idx, 'rol', e.target.value)}
                          hasError={Boolean(fieldErrors[`responsables.${idx}.rol`])}
                          disabled={saving}
                        >
                          <option value="">{t('mensajesGenerales.select.seleccionar')}</option>
                          {(lists?.rolesFamilia ?? []).map((rol) => (
                            <option key={rol} value={rol}>
                              {rol}
                            </option>
                          ))}
                        </SelectInput>
                      </FormField>

                      <FormField
                        label={t('socios.form.labelNombres')}
                        htmlFor={`resp-${idx}-nombres`}
                        required
                        error={fieldErrors[`responsables.${idx}.nombres`]}
                        className="sm:col-span-2"
                      >
                        <TextInput
                          id={`resp-${idx}-nombres`}
                          value={resp.nombres}
                          onChange={(e) => updateRespField(idx, 'nombres', e.target.value)}
                          hasError={Boolean(fieldErrors[`responsables.${idx}.nombres`])}
                          disabled={saving}
                        />
                      </FormField>

                      <FormField
                        label={t('socios.form.labelDni')}
                        htmlFor={`resp-${idx}-dni`}
                        required
                        error={fieldErrors[`responsables.${idx}.dni`]}
                        helpText={t('socios.form.ayudaDni')}
                      >
                        <TextInput
                          id={`resp-${idx}-dni`}
                          inputMode="numeric"
                          value={resp.dni}
                          onChange={(e) =>
                            updateRespField(idx, 'dni', digitsOnly(e.target.value, 8))
                          }
                          hasError={Boolean(fieldErrors[`responsables.${idx}.dni`])}
                          disabled={saving}
                        />
                      </FormField>

                      <FormField
                        label={t('socios.form.labelTel')}
                        htmlFor={`resp-${idx}-tel`}
                        required
                        error={fieldErrors[`responsables.${idx}.telefono`]}
                        helpText={t('socios.form.ayudaTelefono')}
                      >
                        <TextInput
                          id={`resp-${idx}-tel`}
                          inputMode="numeric"
                          value={resp.telefono}
                          onChange={(e) =>
                            updateRespField(idx, 'telefono', digitsOnly(e.target.value, 10))
                          }
                          hasError={Boolean(fieldErrors[`responsables.${idx}.telefono`])}
                          disabled={saving}
                        />
                      </FormField>

                      <FormField
                        label={t('socios.form.labelDir')}
                        htmlFor={`resp-${idx}-dir`}
                        required
                        error={fieldErrors[`responsables.${idx}.direccion`]}
                      >
                        <TextInput
                          id={`resp-${idx}-dir`}
                          value={resp.direccion}
                          onChange={(e) => updateRespField(idx, 'direccion', e.target.value)}
                          hasError={Boolean(fieldErrors[`responsables.${idx}.direccion`])}
                          disabled={saving}
                        />
                      </FormField>

                      <FormField
                        label={t('socios.form.labelLoc')}
                        htmlFor={`resp-${idx}-loc`}
                        required
                        error={fieldErrors[`responsables.${idx}.localidad`]}
                      >
                        <TextInput
                          id={`resp-${idx}-loc`}
                          value={resp.localidad}
                          onChange={(e) => updateRespField(idx, 'localidad', e.target.value)}
                          hasError={Boolean(fieldErrors[`responsables.${idx}.localidad`])}
                          disabled={saving}
                        />
                      </FormField>

                      <FormField
                        label={t('socios.form.labelRespUnico')}
                        htmlFor={`resp-${idx}-unico`}
                        required
                        error={fieldErrors[`responsables.${idx}.responsableUnico`]}
                      >
                        <SelectInput
                          id={`resp-${idx}-unico`}
                          value={isAdultOrDir ? 'No aplica' : resp.responsableUnico}
                          onChange={(e) =>
                            handlePrimaryRespUnicoChange(e.target.value as SiNoNoAplica)
                          }
                          hasError={Boolean(
                            fieldErrors[`responsables.${idx}.responsableUnico`]
                          )}
                          disabled={saving || !isFirst || isAdultOrDir}
                        >
                          {isAdultOrDir ? (
                            <option value="No aplica">No aplica</option>
                          ) : (
                            respUnicoOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))
                          )}
                        </SelectInput>
                      </FormField>

                      {(showSeparados || isAdultOrDir) && (
                        <FormField
                          label={t('socios.form.labelRespSep')}
                          htmlFor={`resp-${idx}-sep`}
                          required
                          error={fieldErrors[`responsables.${idx}.responsablesSeparados`]}
                        >
                          <SelectInput
                            id={`resp-${idx}-sep`}
                            value={isAdultOrDir ? 'No aplica' : resp.responsablesSeparados}
                            onChange={(e) =>
                              handlePrimaryRespSeparadosChange(e.target.value as SiNoNoAplica)
                            }
                            hasError={Boolean(
                              fieldErrors[`responsables.${idx}.responsablesSeparados`]
                            )}
                            disabled={saving || !isFirst || isAdultOrDir}
                          >
                            {isAdultOrDir ? (
                              <option value="No aplica">No aplica</option>
                            ) : (
                              <>
                                <option value="Sí">Sí</option>
                                <option value="No">No</option>
                                <option value="No aplica">No aplica</option>
                              </>
                            )}
                          </SelectInput>
                        </FormField>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </form>
      </Modal>
    </>
  );

  return {
    openDetail,
    openNewForm,
    successMessage,
    dismissSuccess,
    modals,
  };
}
