import React from 'react';
import { USE_MOCK } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import type { MockPersonaKey } from '../types';

export const MOCK_PERSONA_OPTIONS: { value: MockPersonaKey; label: string }[] = [
  { value: 'jefe_grupo', label: 'Jefe de Grupo' },
  { value: 'subjefe_grupo', label: 'Subjefe de Grupo' },
  { value: 'jefe_unidad', label: 'Jefe de Unidad' },
  { value: 'dirigente', label: 'Dirigente' },
  { value: 'admin_sistema', label: 'Administrador de Sistema' },
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'inactivo', label: 'Inactivo' },
];

export const MockPersonaSwitcher: React.FC<{ compact?: boolean }> = ({
  compact = false,
}) => {
  const { mockPersona, switchMockPersona, loading } = useAuth();

  if (!USE_MOCK) return null;

  return (
    <div className={compact ? 'flex items-center gap-2' : 'space-y-1.5'}>
      <label
        htmlFor={compact ? 'mock-switcher-mobile' : 'mock-switcher-desktop'}
        className="text-xs font-medium text-[#5B6860] whitespace-nowrap"
      >
        Probar como:
      </label>
      <select
        id={compact ? 'mock-switcher-mobile' : 'mock-switcher-desktop'}
        value={mockPersona}
        disabled={loading}
        onChange={(e) => void switchMockPersona(e.target.value as MockPersonaKey)}
        className={`${
          compact ? 'min-h-[36px] text-xs max-w-[175px]' : 'w-full min-h-[38px] text-xs'
        } px-2.5 py-1.5 bg-[#FAFBF9] border border-[#D4DCD5] rounded-md text-[#18201B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E3F] disabled:opacity-50`}
      >
        {MOCK_PERSONA_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
};
