import React, { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import type { ResponsableRecord, SocioRecord } from '../types';
import { calculateAge, formatDateDisplay, resolveOptionName } from '../utils/format';
import { ExtraReadOnlySection, getCamposForTabla } from './ExtraFields';

interface SocioConsultaViewProps {
  socio: SocioRecord;
  responsables: ResponsableRecord[];
  extras?: Record<string, string>;
}

export const SocioConsultaView: React.FC<SocioConsultaViewProps> = ({
  socio,
  responsables,
  extras,
}) => {
  const { lists, configCampos, t } = useAuth();
  const unidadNombre = resolveOptionName(lists?.unidades, socio.unidad);
  const edad = socio.edad ?? calculateAge(socio.fechaNacimiento);
  const sociosCampos = useMemo(
    () => getCamposForTabla(configCampos, 'socios'),
    [configCampos]
  );

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[#18201B] border-b border-[#E5EAE5] pb-2">
          {t('socios.detalle.seccionSocio')}
        </h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3 text-sm">
          <div>
            <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoNombres')}</dt>
            <dd className="font-medium text-[#18201B] mt-0.5">{socio.nombres || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoDni')}</dt>
            <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">{socio.dni || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoFechaNac')}</dt>
            <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
              {formatDateDisplay(socio.fechaNacimiento)}{' '}
              {t('socios.detalle.edadAnios', { edad })}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoPosicion')}</dt>
            <dd className="text-[#18201B] mt-0.5">{socio.posicion || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoRama')}</dt>
            <dd className="text-[#18201B] mt-0.5">{socio.rama || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoUnidad')}</dt>
            <dd className="text-[#18201B] mt-0.5">{unidadNombre}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoEstado')}</dt>
            <dd className="text-[#18201B] mt-0.5">
              {socio.activo === 'Sí'
                ? t('socios.detalle.estadoActivo')
                : t('socios.detalle.estadoInactivo')}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoSeguro')}</dt>
            <dd className="text-[#18201B] mt-0.5">{socio.seguro || '—'}</dd>
          </div>
          {socio.seguro === 'Sí' && (
            <div>
              <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoNumSeguro')}</dt>
              <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
                {socio.numeroSeguro || '—'}
              </dd>
            </div>
          )}
        </dl>
        {extras !== undefined && sociosCampos.length > 0 && (
          <div className="pt-2 border-t border-[#F1F4F1]">
            <ExtraReadOnlySection campos={sociosCampos} extras={extras} />
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-[#18201B] border-b border-[#E5EAE5] pb-2">
          {t('socios.detalle.seccionResp')}
        </h3>

        {responsables.length === 0 ? (
          <p className="text-sm text-[#5B6860]">{t('socios.detalle.sinResp')}</p>
        ) : (
          <div className="space-y-4 divide-y divide-[#EEF1EE]">
            {responsables.map((resp, idx) => (
              <div key={idx} className={idx > 0 ? 'pt-4' : ''}>
                <p className="text-xs font-semibold text-[#1B5E3F] mb-2.5">
                  {t('socios.detalle.respTitulo', {
                    numero: idx + 1,
                    rol: resp.rol || t('socios.detalle.respContactoFallback'),
                  })}
                </p>
                <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-[#5B6860]">
                      {t('socios.detalle.campoNombres')}
                    </dt>
                    <dd className="font-medium text-[#18201B] mt-0.5">
                      {resp.nombres || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoDni')}</dt>
                    <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
                      {resp.dni || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoTel')}</dt>
                    <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
                      {resp.telefono || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoDir')}</dt>
                    <dd className="text-[#18201B] mt-0.5">{resp.direccion || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">{t('socios.detalle.campoLoc')}</dt>
                    <dd className="text-[#18201B] mt-0.5">{resp.localidad || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">
                      {t('socios.detalle.campoRespUnicoSep')}
                    </dt>
                    <dd className="text-[#18201B] mt-0.5">
                      {resp.responsableUnico || '—'} / {resp.responsablesSeparados || '—'}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
