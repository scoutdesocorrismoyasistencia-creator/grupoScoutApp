import React from 'react';
import { useAuth } from '../context/AuthContext';
import type { ResponsableRecord, SocioRecord } from '../types';
import { calculateAge, formatDateDisplay, resolveOptionName } from '../utils/format';

interface SocioConsultaViewProps {
  socio: SocioRecord;
  responsables: ResponsableRecord[];
}

export const SocioConsultaView: React.FC<SocioConsultaViewProps> = ({
  socio,
  responsables,
}) => {
  const { lists } = useAuth();
  const unidadNombre = resolveOptionName(lists?.unidades, socio.unidad);
  const edad = socio.edad ?? calculateAge(socio.fechaNacimiento);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-[#18201B] border-b border-[#E5EAE5] pb-2">
          Datos del socio
        </h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3 text-sm">
          <div>
            <dt className="text-xs text-[#5B6860]">Nombres y Apellidos</dt>
            <dd className="font-medium text-[#18201B] mt-0.5">{socio.nombres || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">DNI</dt>
            <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">{socio.dni || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">Fecha de nacimiento</dt>
            <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
              {formatDateDisplay(socio.fechaNacimiento)} ({edad} años)
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">Posición</dt>
            <dd className="text-[#18201B] mt-0.5">{socio.posicion || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">Rama</dt>
            <dd className="text-[#18201B] mt-0.5">{socio.rama || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">Unidad</dt>
            <dd className="text-[#18201B] mt-0.5">{unidadNombre}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">Estado</dt>
            <dd className="text-[#18201B] mt-0.5">
              {socio.activo === 'Sí' ? 'Activo' : 'Inactivo'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6860]">Seguro</dt>
            <dd className="text-[#18201B] mt-0.5">{socio.seguro || '—'}</dd>
          </div>
          {socio.seguro === 'Sí' && (
            <div>
              <dt className="text-xs text-[#5B6860]">Número de seguro</dt>
              <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
                {socio.numeroSeguro || '—'}
              </dd>
            </div>
          )}
        </dl>
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold text-[#18201B] border-b border-[#E5EAE5] pb-2">
          Responsables y contacto de emergencia
        </h3>

        {responsables.length === 0 ? (
          <p className="text-sm text-[#5B6860]">No hay responsables registrados.</p>
        ) : (
          <div className="space-y-4 divide-y divide-[#EEF1EE]">
            {responsables.map((resp, idx) => (
              <div key={idx} className={idx > 0 ? 'pt-4' : ''}>
                <p className="text-xs font-semibold text-[#1B5E3F] mb-2.5">
                  Responsable {idx + 1} · {resp.rol || 'Contacto'}
                </p>
                <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-[#5B6860]">Nombres y Apellidos</dt>
                    <dd className="font-medium text-[#18201B] mt-0.5">{resp.nombres || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">DNI</dt>
                    <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
                      {resp.dni || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">Teléfono</dt>
                    <dd className="font-mono tabular-nums text-[#18201B] mt-0.5">
                      {resp.telefono || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">Dirección</dt>
                    <dd className="text-[#18201B] mt-0.5">{resp.direccion || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">Localidad</dt>
                    <dd className="text-[#18201B] mt-0.5">{resp.localidad || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5B6860]">Responsable Único / Separados</dt>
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
