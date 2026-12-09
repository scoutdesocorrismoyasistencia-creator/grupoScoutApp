import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  helpText?: string;
  children: React.ReactNode;
  className?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  htmlFor,
  required,
  error,
  helpText,
  children,
  className = '',
}) => (
  <div className={`flex flex-col gap-1.5 ${className}`}>
    <label
      htmlFor={htmlFor}
      className="text-sm font-medium text-[#2A352E] flex items-center gap-1"
    >
      <span>{label}</span>
      {required && <span className="text-[#B91C1C]" aria-hidden="true">*</span>}
    </label>
    {children}
    {helpText && !error && (
      <p className="text-xs text-[#5B6860] leading-relaxed">{helpText}</p>
    )}
    {error && (
      <p role="alert" className="text-xs text-[#B91C1C] flex items-center gap-1 mt-0.5">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{error}</span>
      </p>
    )}
  </div>
);

const baseInputClass =
  'w-full min-h-[42px] px-3 py-2 text-sm bg-white text-[#18201B] border rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F] focus-visible:border-[#1B5E3F] disabled:bg-[#F1F3F1] disabled:text-[#66736A] disabled:cursor-not-allowed';

export const TextInput: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }
> = ({ hasError, className = '', ...props }) => (
  <input
    {...props}
    className={`${baseInputClass} ${
      hasError ? 'border-[#DC2626]' : 'border-[#CBD3CC]'
    } ${className}`}
  />
);

export const SelectInput: React.FC<
  React.SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }
> = ({ hasError, className = '', children, ...props }) => (
  <select
    {...props}
    className={`${baseInputClass} ${
      hasError ? 'border-[#DC2626]' : 'border-[#CBD3CC]'
    } ${className}`}
  >
    {children}
  </select>
);

export const TextAreaInput: React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }
> = ({ hasError, className = '', ...props }) => (
  <textarea
    {...props}
    className={`w-full px-3 py-2 text-sm bg-white text-[#18201B] border rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F] focus-visible:border-[#1B5E3F] disabled:bg-[#F1F3F1] disabled:text-[#66736A] ${
      hasError ? 'border-[#DC2626]' : 'border-[#CBD3CC]'
    } ${className}`}
  />
);

interface SwitchToggleProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

export const SwitchToggle: React.FC<SwitchToggleProps> = ({
  id,
  checked,
  onChange,
  label,
  disabled = false,
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="inline-flex items-center gap-2.5 min-h-[42px] px-2 py-1 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F] disabled:opacity-50 cursor-pointer"
  >
    <span
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
        checked ? 'bg-[#1B5E3F] border-[#1B5E3F]' : 'bg-[#D6DDD7] border-[#C2CBC3]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </span>
    <span className="text-sm font-medium text-[#2A352E] whitespace-nowrap">{label}</span>
  </button>
);

export const ErrorBanner: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => {
  const { t } = useAuth();
  return (
    <div
      role="alert"
      className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <div className="flex items-center gap-2.5">
        <AlertCircle className="w-4 h-4 shrink-0 text-[#DC2626]" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium bg-white border border-[#FCA5A5] text-[#991B1B] rounded-md hover:bg-[#FEE2E2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t('mensajesGenerales.boton.reintentar')}
        </button>
      )}
    </div>
  );
};

export const SuccessBanner: React.FC<{
  message: string;
  onDismiss?: () => void;
}> = ({ message, onDismiss }) => {
  const { t } = useAuth();
  return (
    <div
      role="status"
      className="bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-block w-2 h-2 rounded-full bg-[#16A34A] shrink-0" aria-hidden="true" />
        <span className="font-medium">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="px-2.5 py-1 text-xs font-medium bg-white border border-[#BBF7D0] text-[#166534] rounded-md hover:bg-[#DCFCE7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t('mensajesGenerales.boton.cerrar')}
        </button>
      )}
    </div>
  );
};
