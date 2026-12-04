import React, { useCallback, useMemo, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { call } from '../services/api';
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
  separados: SiNoNoAplica = 'No aplica'
): ResponsableRecord => ({
  nombres: '',
  dni: '',
  telefono: '',
  rol: 'Madre',
  direccion: '',
  localidad: '',
  responsableUnico: unico,
  responsablesSeparados: separados,
});

export interface UseSocioModalsOptions {
  onSaved?: () => void | Promise<void>;
  readOnly?: boolean;
}

export function useSocioModals({ onSaved, readOnly = false }: UseSocioModalsOptions = {}) {
  const { lists, t } = useAuth();

  // Detail modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTargetId, setDetailTargetId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<SocioDetailResponse | null>(null);

  // Form modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [socioForm, setSocioForm] = useState<SocioRecord>(() => emptySocio());
  const [respList, setRespList] = useState<ResponsableRecord[]>([emptyResponsable()]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openDetail = useCallback(async (id: string) => {
    setDetailOpen(true);
    setDetailTargetId(id);
    setDetailLoading(true);
    setDetailError(null);
    setDetailData(null);
    try {
      const res = await call<SocioDetailResponse>('getSocio', { id });
      setDetailData(res);
    } catch (err) {
      setDetailError(
        err instanceof ApiError ? err.message : 'No se pudo cargar la ficha del socio.'
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openNewForm = useCallback(() => {
    const defaultRama = lists?.ramas[0] ?? 'Lobatos';
    const defaultUnidades = lists
      ? getUnidadesForSocioForm(lists, defaultRama, 'Beneficiario')
      : [];
    setEditingId(null);
    setSocioForm(emptySocio(defaultRama, defaultUnidades[0]?.id ?? ''));
    setRespList([emptyResponsable('Sí', 'No aplica')]);
    setFieldErrors({});
    setFormError(null);
    setFormOpen(true);
  }, [lists]);

  const openEditFromDetail = useCallback(() => {
    if (!detailData || readOnly || !detailData.editable) return;
    setEditingId(detailData.socio.id);
    setSocioForm({ ...detailData.socio });
    const resps =
      detailData.responsables.length > 0
        ? detailData.responsables.map((r) => ({ ...r }))
        : [emptyResponsable('Sí', 'No aplica')];
    setRespList(resps);
    setFieldErrors({});
    setFormError(null);
    setDetailOpen(false);
    setFormOpen(true);
  }, [detailData, readOnly]);

  const availableUnidades = useMemo(() => {
    if (!lists) return [];
    return getUnidadesForSocioForm(lists, socioForm.rama, socioForm.posicion);
  }, [lists, socioForm.rama, socioForm.posicion]);

  const handleRamaOrPosicionChange = (nextRama: string, nextPos: string) => {
    if (!lists) {
      setSocioForm((prev) => ({ ...prev, rama: nextRama, posicion: nextPos }));
      return;
    }
    const validUnits = getUnidadesForSocioForm(lists, nextRama, nextPos);
    const stillValid = validUnits.some((u) => u.id === socioForm.unidad);
    setSocioForm((prev) => ({
      ...prev,
      rama: nextRama,
      posicion: nextPos,
      unidad: stillValid ? prev.unidad : (validUnits[0]?.id ?? ''),
    }));
  };

  const handlePrimaryRespUnicoChange = (value: SiNoNoAplica) => {
    setRespList((prev) => {
      const first = { ...prev[0], responsableUnico: value };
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
        : emptyResponsable(value, sep);
      return [first, second];
    });
  };

  const handlePrimaryRespSeparadosChange = (value: SiNoNoAplica) => {
    setRespList((prev) => {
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
    if (!socioForm.nombres.trim()) errs['socio.nombres'] = 'Ingresá nombres y apellidos.';
    if (!isValidDni(socioForm.dni)) errs['socio.dni'] = 'El DNI debe tener entre 7 y 8 dígitos.';
    if (!socioForm.fechaNacimiento)
      errs['socio.fechaNacimiento'] = 'Seleccioná la fecha de nacimiento.';
    if (!socioForm.posicion) errs['socio.posicion'] = 'Seleccioná la posición.';
    if (!socioForm.rama) errs['socio.rama'] = 'Seleccioná la rama.';
    if (!socioForm.unidad) errs['socio.unidad'] = 'Seleccioná la unidad.';
    if (
      socioForm.seguro === 'Sí' &&
      socioForm.numeroSeguro &&
      !/^\d+$/.test(socioForm.numeroSeguro)
    ) {
      errs['socio.numeroSeguro'] = 'Solo dígitos numéricos.';
    }

    respList.forEach((r, idx) => {
      if (!r.rol) errs[`responsables.${idx}.rol`] = 'Seleccioná un rol.';
      if (!r.nombres.trim()) errs[`responsables.${idx}.nombres`] = 'Ingresá nombres y apellidos.';
      if (!isValidDni(r.dni)) errs[`responsables.${idx}.dni`] = 'DNI inválido (7 u 8 dígitos).';
      if (!isValidTelefono(r.telefono)) {
        errs[`responsables.${idx}.telefono`] = 'Exactamente 10 dígitos sin 0 ni 15.';
      }
      if (!r.direccion.trim()) errs[`responsables.${idx}.direccion`] = 'Ingresá la dirección.';
      if (!r.localidad.trim()) errs[`responsables.${idx}.localidad`] = 'Ingresá la localidad.';
    });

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
      const normalizedResps = respList.map((r) => ({
        ...r,
        responsablesSeparados:
          respList[0].responsableUnico === 'Sí'
            ? ('No aplica' as SiNoNoAplica)
            : respList[0].responsablesSeparados,
      }));

      await call('saveSocio', {
        id: editingId,
        socio: {
          ...socioForm,
          numeroSeguro: socioForm.seguro === 'Sí' ? socioForm.numeroSeguro : '',
        },
        responsables: normalizedResps,
      });
      setFormOpen(false);
      await onSaved?.();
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

  const modals = (
    <>
      {/* Detail Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailData?.socio.nombres || 'Ficha del Socio'}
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
              Cerrar
            </button>
            {canEditDetail && (
              <button
                type="button"
                onClick={openEditFromDetail}
                className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-md inline-flex items-center gap-2 cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                <span>Editar Socio</span>
              </button>
            )}
          </>
        }
      >
        {detailLoading ? (
          <div className="py-8 text-sm text-[#5B6860] text-center">Cargando ficha...</div>
        ) : detailError ? (
          <ErrorBanner
            message={detailError}
            onRetry={() => detailTargetId && void openDetail(detailTargetId)}
          />
        ) : detailData ? (
          <SocioConsultaView
            socio={detailData.socio}
            responsables={detailData.responsables}
          />
        ) : null}
      </Modal>

      {/* Create / Edit Form Modal */}
      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editingId ? 'Editar Socio' : 'Nuevo Socio'}
        subtitle="Completá los datos personales del socio y sus responsables."
        size="xl"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setFormOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-50 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="socio-form"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar Socio'}
            </button>
          </>
        }
      >
        <form id="socio-form" onSubmit={handleSaveSocio} className="space-y-6">
          {formError && <ErrorBanner message={formError} />}

          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-[#18201B] border-b border-[#E5EAE5] pb-2">
              Datos del socio
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <FormField
                label="Nombres y Apellidos"
                htmlFor="socio-nombres"
                required
                error={fieldErrors['socio.nombres']}
                className="sm:col-span-2"
              >
                <TextInput
                  id="socio-nombres"
                  value={socioForm.nombres}
                  onChange={(e) => setSocioForm((p) => ({ ...p, nombres: e.target.value }))}
                  hasError={Boolean(fieldErrors['socio.nombres'])}
                  disabled={saving}
                />
              </FormField>

              <FormField
                label="DNI"
                htmlFor="socio-dni"
                required
                error={fieldErrors['socio.dni']}
                helpText="Solo dígitos, máximo 8."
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
                  hasError={Boolean(fieldErrors['socio.dni'])}
                  disabled={saving}
                />
              </FormField>

              <FormField
                label="Fecha de nacimiento"
                htmlFor="socio-fnac"
                required
                error={fieldErrors['socio.fechaNacimiento']}
              >
                <TextInput
                  id="socio-fnac"
                  type="date"
                  value={socioForm.fechaNacimiento}
                  onChange={(e) =>
                    setSocioForm((p) => ({ ...p, fechaNacimiento: e.target.value }))
                  }
                  hasError={Boolean(fieldErrors['socio.fechaNacimiento'])}
                  disabled={saving}
                />
              </FormField>

              <FormField
                label="Posición"
                htmlFor="socio-posicion"
                required
                error={fieldErrors['socio.posicion']}
              >
                <SelectInput
                  id="socio-posicion"
                  value={socioForm.posicion}
                  onChange={(e) => handleRamaOrPosicionChange(socioForm.rama, e.target.value)}
                  hasError={Boolean(fieldErrors['socio.posicion'])}
                  disabled={saving}
                >
                  <option value="">Seleccionar...</option>
                  {(lists?.posiciones ?? []).map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                </SelectInput>
              </FormField>

              <FormField
                label="Rama"
                htmlFor="socio-rama"
                required
                error={fieldErrors['socio.rama']}
              >
                <SelectInput
                  id="socio-rama"
                  value={socioForm.rama}
                  onChange={(e) => handleRamaOrPosicionChange(e.target.value, socioForm.posicion)}
                  hasError={Boolean(fieldErrors['socio.rama'])}
                  disabled={saving}
                >
                  <option value="">Seleccionar...</option>
                  {(lists?.ramas ?? []).map((rama) => (
                    <option key={rama} value={rama}>
                      {rama}
                    </option>
                  ))}
                </SelectInput>
              </FormField>

              <FormField
                label="Unidad"
                htmlFor="socio-unidad"
                required
                error={fieldErrors['socio.unidad']}
              >
                <SelectInput
                  id="socio-unidad"
                  value={socioForm.unidad}
                  onChange={(e) => setSocioForm((p) => ({ ...p, unidad: e.target.value }))}
                  hasError={Boolean(fieldErrors['socio.unidad'])}
                  disabled={saving}
                >
                  <option value="">Seleccionar...</option>
                  {availableUnidades.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                </SelectInput>
              </FormField>

              <FormField label="Activo" htmlFor="socio-activo" required>
                <SelectInput
                  id="socio-activo"
                  value={socioForm.activo}
                  onChange={(e) =>
                    setSocioForm((p) => ({ ...p, activo: e.target.value as SiNo }))
                  }
                  disabled={saving}
                >
                  <option value="Sí">Sí</option>
                  <option value="No">No</option>
                </SelectInput>
              </FormField>

              <FormField label="Seguro" htmlFor="socio-seguro" required>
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
                  disabled={saving}
                >
                  <option value="Sí">Sí</option>
                  <option value="No">No</option>
                </SelectInput>
              </FormField>

              {socioForm.seguro === 'Sí' && (
                <FormField
                  label="Número Seguro"
                  htmlFor="socio-numseg"
                  error={fieldErrors['socio.numeroSeguro']}
                  helpText="Opcional, solo dígitos."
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
                    hasError={Boolean(fieldErrors['socio.numeroSeguro'])}
                    disabled={saving}
                  />
                </FormField>
              )}
            </div>
          </section>

          <section className="space-y-4">
            <div className="border-b border-[#E5EAE5] pb-2 space-y-1">
              <h3 className="text-sm font-semibold text-[#18201B]">Responsables</h3>
              <p className="text-xs text-[#55635A] leading-relaxed">
                {t('socios.ayudaResponsables')}
              </p>
            </div>

            {respList.map((resp, idx) => {
              const isFirst = idx === 0;
              const showSeparados = respList[0].responsableUnico === 'No';

              return (
                <div
                  key={idx}
                  className="bg-[#FAFBF9] border border-[#DCE2DC] rounded-lg p-4 space-y-4"
                >
                  <div className="text-xs font-semibold text-[#1B5E3F]">
                    Responsable {idx + 1}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <FormField
                      label="Rol"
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
                        <option value="">Seleccionar...</option>
                        {(lists?.rolesFamilia ?? []).map((rol) => (
                          <option key={rol} value={rol}>
                            {rol}
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>

                    <FormField
                      label="Nombres y Apellidos"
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
                      label="DNI"
                      htmlFor={`resp-${idx}-dni`}
                      required
                      error={fieldErrors[`responsables.${idx}.dni`]}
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
                      label="Teléfono"
                      htmlFor={`resp-${idx}-tel`}
                      required
                      error={fieldErrors[`responsables.${idx}.telefono`]}
                      helpText="10 dígitos sin 0 ni 15 (ej: 1154829103)."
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
                      label="Dirección"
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
                      label="Localidad"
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
                      label="Responsable Único"
                      htmlFor={`resp-${idx}-unico`}
                      required
                    >
                      <SelectInput
                        id={`resp-${idx}-unico`}
                        value={resp.responsableUnico}
                        onChange={(e) =>
                          handlePrimaryRespUnicoChange(e.target.value as SiNoNoAplica)
                        }
                        disabled={saving || !isFirst}
                      >
                        {(lists?.respUnico ?? ['Sí', 'No', 'No aplica']).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>

                    {showSeparados && (
                      <FormField
                        label="Responsables Separados"
                        htmlFor={`resp-${idx}-sep`}
                        required
                      >
                        <SelectInput
                          id={`resp-${idx}-sep`}
                          value={resp.responsablesSeparados}
                          onChange={(e) =>
                            handlePrimaryRespSeparadosChange(e.target.value as SiNoNoAplica)
                          }
                          disabled={saving || !isFirst}
                        >
                          <option value="Sí">Sí</option>
                          <option value="No">No</option>
                          <option value="No aplica">No aplica</option>
                        </SelectInput>
                      </FormField>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        </form>
      </Modal>
    </>
  );

  return {
    openDetail,
    openNewForm,
    modals,
  };
}
