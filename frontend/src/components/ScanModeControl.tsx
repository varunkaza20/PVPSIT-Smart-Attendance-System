import React from 'react';
import { CreditCard, Smartphone, Layers } from 'lucide-react';

export type ScanMode = 'BOTH' | 'CARD' | 'PHONE';

export const SCAN_MODE_LABEL: Record<ScanMode, string> = {
  CARD: 'ID card',
  BOTH: 'Card or phone',
  PHONE: 'Phone only'
};

const OPTIONS: { mode: ScanMode; icon: React.ReactNode }[] = [
  { mode: 'CARD', icon: <CreditCard className="h-3.5 w-3.5" /> },
  { mode: 'BOTH', icon: <Layers className="h-3.5 w-3.5" /> },
  { mode: 'PHONE', icon: <Smartphone className="h-3.5 w-3.5" /> }
];

interface Props {
  value: ScanMode;
  onChange: (mode: ScanMode) => void;
  /** The admin has fixed the mode for everyone */
  locked?: boolean;
  disabled?: boolean;
  label?: string;
}

/** Chooses which scans a session accepts: ID cards, student phones, or both. */
export const ScanModeControl: React.FC<Props> = ({ value, onChange, locked = false, disabled = false, label = 'Students scan with' }) => (
  <div data-testid="scan-mode">
    <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
    <div role="radiogroup" aria-label={label} className="inline-flex overflow-hidden rounded-lg border border-pvpsit-border bg-white">
      {OPTIONS.map(({ mode, icon }) => {
        const on = value === mode;
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled || locked}
            onClick={() => !on && onChange(mode)}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
              on ? 'bg-pvpsit-blue text-white' : 'text-slate-600 hover:bg-slate-50 disabled:text-slate-400'
            }`}
          >
            {icon}
            {SCAN_MODE_LABEL[mode]}
          </button>
        );
      })}
    </div>
    {locked && <p className="mt-1 text-[10px] font-semibold text-slate-400">Set by the administrator</p>}
  </div>
);
