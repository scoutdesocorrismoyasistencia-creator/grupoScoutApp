import React from 'react';

export interface StatItem {
  label: string;
  value: string | number;
  emphasis?: boolean;
}

interface StatCardsProps {
  items: StatItem[];
  columns?: 2 | 3 | 4 | 5;
}

export const StatCards: React.FC<StatCardsProps> = ({ items, columns }) => {
  const colClass =
    columns === 2
      ? 'grid-cols-2'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : columns === 5
          ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
          : 'grid-cols-2 lg:grid-cols-4';

  return (
    <div className={`grid ${colClass} gap-3`}>
      {items.map((item) => (
        <div
          key={item.label}
          className="bg-white border border-[#DCE2DC] rounded-lg px-4 py-3.5 flex flex-col justify-between gap-1"
        >
          <span className="text-xs font-medium text-[#55635A] leading-tight">
            {item.label}
          </span>
          <span
            className={`text-xl font-semibold tracking-tight tabular-nums truncate ${
              item.emphasis ? 'text-[#1B5E3F]' : 'text-[#18201B]'
            }`}
            title={String(item.value)}
          >
            {item.value}
          </span>
        </div>
      ))}
    </div>
  );
};
