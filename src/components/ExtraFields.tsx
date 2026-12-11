import React from 'react';
import type { ConfigCampo, ConfigCampoTabla } from '../types';
import { formatDateDisplay } from '../utils/format';
import type { TableColumn } from './ui/DataTable';
import {
  FormField,
  SelectInput,
  TextAreaInput,
  TextInput,
} from './ui/FormControls';

export function getCamposForTabla(
  configCampos: ConfigCampo[],
  tabla: ConfigCampoTabla
): ConfigCampo[] {
  return configCampos.filter((c) => c.tabla === tabla);
}

export function buildExtrasInitialState(
  campos: ConfigCampo[],
  sourceExtras?: Record<string, string> | null
): Record<string, string> {
  const initial: Record<string, string> = {};
  for (const campo of campos) {
    if (!campo.visibleForm) continue;
    const raw = sourceExtras?.[campo.id];
    initial[campo.id] = raw === undefined || raw === null ? '' : String(raw);
  }
  return initial;
}

export function buildExtrasPayload(
  campos: ConfigCampo[],
  values: Record<string, string>
): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const campo of campos) {
    if (!campo.visibleForm) continue;
    const raw = values[campo.id] ?? '';
    payload[campo.id] =
      campo.tipo === 'fecha' || campo.tipo === 'siNo' || campo.tipo === 'lista'
        ? raw
        : raw.trim();
  }
  return payload;
}

export function validateExtrasClient(
  campos: ConfigCampo[],
  values: Record<string, string>
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const campo of campos) {
    if (!campo.visibleForm) continue;
    const raw = values[campo.id] ?? '';
    const trimmed = raw.trim();
    const key = `extras.${campo.id}`;

    if (campo.obligatorio && !trimmed) {
      errors[key] = 'Este campo es obligatorio.';
      continue;
    }
    if (
      trimmed &&
      (campo.tipo === 'texto' || campo.tipo === 'textoLargo') &&
      campo.longitudMax &&
      campo.longitudMax > 0 &&
      raw.length > campo.longitudMax
    ) {
      errors[key] = `Máximo ${campo.longitudMax} caracteres.`;
      continue;
    }
    if (trimmed && campo.tipo === 'numero' && !/^-?\d+(?:[.,]\d+)?$/.test(trimmed)) {
      errors[key] = 'Ingresá un número válido.';
    }
  }
  return errors;
}

export function formatExtraValue(
  campo: ConfigCampo,
  rawValue?: string | null
): string {
  if (rawValue === undefined || rawValue === null) return '—';
  const str = String(rawValue);
  if (!str.trim()) return '—';
  if (campo.tipo === 'fecha') {
    return formatDateDisplay(str);
  }
  return str;
}

export function buildExtraTableColumns<T>(
  campos: ConfigCampo[],
  getExtras: (row: T) => Record<string, string> | undefined
): TableColumn<T>[] {
  return campos
    .filter((c) => c.visibleTabla)
    .map((campo): TableColumn<T> => {
      if (campo.tipo === 'fecha') {
        return {
          key: `extra:${campo.id}`,
          header: campo.etiqueta,
          accessor: (row) => formatExtraValue(campo, getExtras(row)?.[campo.id]),
          sortAccessor: (row) => getExtras(row)?.[campo.id] || '',
          tabular: true,
        };
      }

      if (campo.tipo === 'numero') {
        return {
          key: `extra:${campo.id}`,
          header: campo.etiqueta,
          accessor: (row) => formatExtraValue(campo, getExtras(row)?.[campo.id]),
          sortAccessor: (row) => {
            const raw = getExtras(row)?.[campo.id];
            if (raw === undefined || raw === null || String(raw).trim() === '') {
              return '';
            }
            const parsed = Number(String(raw).trim().replace(',', '.'));
            return Number.isNaN(parsed) ? String(raw) : parsed;
          },
          align: 'right',
          tabular: true,
        };
      }

      if (campo.tipo === 'textoLargo') {
        return {
          key: `extra:${campo.id}`,
          header: campo.etiqueta,
          accessor: (row) => formatExtraValue(campo, getExtras(row)?.[campo.id]),
          render: (row) => (
            <span className="line-clamp-2 max-w-[260px] block">
              {formatExtraValue(campo, getExtras(row)?.[campo.id])}
            </span>
          ),
        };
      }

      return {
        key: `extra:${campo.id}`,
        header: campo.etiqueta,
        accessor: (row) => formatExtraValue(campo, getExtras(row)?.[campo.id]),
      };
    });
}

interface ExtraFormFieldsProps {
  campos: ConfigCampo[];
  values: Record<string, string>;
  onChange: (campoId: string, value: string) => void;
  fieldErrors: Record<string, string>;
  disabled?: boolean;
  idPrefix: string;
  emptyOptionLabel?: string;
  layout?: 'grid' | 'stack';
}

export const ExtraFormFields: React.FC<ExtraFormFieldsProps> = ({
  campos,
  values,
  onChange,
  fieldErrors,
  disabled = false,
  idPrefix,
  emptyOptionLabel = 'Seleccionar...',
  layout = 'grid',
}) => {
  const visibleCampos = campos.filter((c) => c.visibleForm);
  if (visibleCampos.length === 0) return null;

  const containerClass =
    layout === 'grid'
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
      : 'space-y-4';

  return (
    <div className={containerClass}>
      {visibleCampos.map((campo) => {
        const inputId = `${idPrefix}-extra-${campo.id}`;
        const value = values[campo.id] ?? '';
        const err = fieldErrors[`extras.${campo.id}`];
        const maxLength =
          campo.longitudMax && campo.longitudMax > 0 ? campo.longitudMax : undefined;
        const fieldClassName =
          layout === 'grid' && campo.tipo === 'textoLargo'
            ? 'sm:col-span-2 lg:col-span-3'
            : '';

        return (
          <FormField
            key={campo.id}
            label={campo.etiqueta}
            htmlFor={inputId}
            required={campo.obligatorio}
            helpText={campo.ayuda || undefined}
            error={err}
            className={fieldClassName}
          >
            {campo.tipo === 'textoLargo' ? (
              <TextAreaInput
                id={inputId}
                rows={3}
                maxLength={maxLength}
                value={value}
                onChange={(e) => onChange(campo.id, e.target.value)}
                hasError={Boolean(err)}
                disabled={disabled}
              />
            ) : campo.tipo === 'numero' ? (
              <TextInput
                id={inputId}
                type="text"
                inputMode="decimal"
                value={value}
                onChange={(e) => onChange(campo.id, e.target.value)}
                hasError={Boolean(err)}
                disabled={disabled}
              />
            ) : campo.tipo === 'fecha' ? (
              <TextInput
                id={inputId}
                type="date"
                value={value}
                onChange={(e) => onChange(campo.id, e.target.value)}
                hasError={Boolean(err)}
                disabled={disabled}
              />
            ) : campo.tipo === 'siNo' ? (
              <SelectInput
                id={inputId}
                value={value}
                onChange={(e) => onChange(campo.id, e.target.value)}
                hasError={Boolean(err)}
                disabled={disabled}
              >
                {(!campo.obligatorio || value === '') && (
                  <option value="">{emptyOptionLabel}</option>
                )}
                <option value="Sí">Sí</option>
                <option value="No">No</option>
              </SelectInput>
            ) : campo.tipo === 'lista' ? (
              <SelectInput
                id={inputId}
                value={value}
                onChange={(e) => onChange(campo.id, e.target.value)}
                hasError={Boolean(err)}
                disabled={disabled}
              >
                {(!campo.obligatorio || value === '') && (
                  <option value="">{emptyOptionLabel}</option>
                )}
                {(campo.opciones ?? []).map((opcion) => (
                  <option key={opcion} value={opcion}>
                    {opcion}
                  </option>
                ))}
              </SelectInput>
            ) : (
              <TextInput
                id={inputId}
                type="text"
                maxLength={maxLength}
                value={value}
                onChange={(e) => onChange(campo.id, e.target.value)}
                hasError={Boolean(err)}
                disabled={disabled}
              />
            )}
          </FormField>
        );
      })}
    </div>
  );
};

interface ExtraReadOnlySectionProps {
  campos: ConfigCampo[];
  extras?: Record<string, string> | null;
  layout?: 'grid' | 'stack';
}

export const ExtraReadOnlySection: React.FC<ExtraReadOnlySectionProps> = ({
  campos,
  extras,
  layout = 'grid',
}) => {
  if (campos.length === 0) return null;

  const listClass =
    layout === 'grid'
      ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3 text-sm'
      : 'space-y-3 text-sm';

  return (
    <dl className={listClass}>
      {campos.map((campo) => {
        const displayValue = formatExtraValue(campo, extras?.[campo.id]);
        const isTabular = campo.tipo === 'fecha' || campo.tipo === 'numero';
        const isLong = campo.tipo === 'textoLargo';

        return (
          <div
            key={campo.id}
            className={layout === 'grid' && isLong ? 'sm:col-span-2 md:col-span-3' : ''}
          >
            <dt className="text-xs text-[#5B6860]">{campo.etiqueta}</dt>
            <dd
              className={`text-[#18201B] mt-0.5 ${
                isTabular ? 'font-mono tabular-nums' : ''
              } ${isLong ? 'whitespace-pre-wrap' : ''}`}
            >
              {displayValue}
            </dd>
          </div>
        );
      })}
    </dl>
  );
};
