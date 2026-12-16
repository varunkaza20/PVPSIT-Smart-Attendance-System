import React from 'react';

export type StatusFilter = 'PRESENT' | 'ABSENT' | 'AWAY' | null;

interface Props {
  stats: { total: number; present: number; absent: number; away: number };
  /** Total = everyone. `active` is the status currently shown, or null for everyone. */
  active: StatusFilter;
  onChange: (next: StatusFilter) => void;
  totalLabel?: string;
}

// Keeps the cursor in the scan box when a button is clicked
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

const TONES = {
  ALL: { text: 'text-pvpsit-dark', idle: 'border-pvpsit-border bg-pvpsit-card hover:bg-slate-50', on: 'border-slate-500 bg-slate-100 ring-1 ring-slate-400' },
  PRESENT: { text: 'text-pvpsit-success', idle: 'border-green-200 bg-pvpsit-card hover:bg-green-50', on: 'border-green-500 bg-green-50 ring-1 ring-green-400' },
  ABSENT: { text: 'text-pvpsit-danger', idle: 'border-red-200 bg-pvpsit-card hover:bg-red-50', on: 'border-red-500 bg-red-50 ring-1 ring-red-400' },
  AWAY: { text: 'text-pvpsit-warning', idle: 'border-amber-200 bg-pvpsit-card hover:bg-amber-50', on: 'border-amber-500 bg-amber-50 ring-1 ring-amber-400' }
} as const;

/** Small count buttons above the live list. Pressing one shows only those students; pressing it again shows everyone. */
export const StatusCounts: React.FC<Props> = ({ stats, active, onChange, totalLabel = 'Total' }) => {
  const items: { key: keyof typeof TONES; label: string; value: number; filter: StatusFilter }[] = [
    { key: 'ALL', label: totalLabel, value: stats.total, filter: null },
    { key: 'PRESENT', label: 'Present', value: stats.present, filter: 'PRESENT' },
    { key: 'ABSENT', label: 'Absent', value: stats.absent, filter: 'ABSENT' },
    { key: 'AWAY', label: 'Away', value: stats.away, filter: 'AWAY' }
  ];
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter students by status" data-testid="status-counts">
      {items.map((i) => {
        const on = active === i.filter;
        const tone = TONES[i.key];
        return (
          <button
            key={i.key}
            type="button"
            data-testid={`count-${i.key.toLowerCase()}`}
            aria-pressed={on}
            onMouseDown={keepFocus}
            onClick={() => onChange(i.filter === active ? null : i.filter)}
            className={`flex items-baseline gap-1.5 rounded-lg border px-3.5 py-1.5 transition-colors ${on ? tone.on : tone.idle}`}
          >
            <span className={`text-lg font-bold leading-none ${tone.text}`}>{i.value}</span>
            <span className={`text-xs font-bold uppercase ${tone.text}`}>{i.label}</span>
          </button>
        );
      })}
    </div>
  );
};
