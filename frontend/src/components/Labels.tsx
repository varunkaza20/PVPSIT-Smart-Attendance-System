import React from 'react';
import { Tag } from 'lucide-react';

export const LabelBadges: React.FC<{ labels: string[] }> = ({ labels }) => (
  <>
    {labels.map((label) => (
      <span
        key={label}
        className="ml-1.5 inline-block align-middle px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold"
      >
        {label}
      </span>
    ))}
  </>
);

// Keeps the cursor in the barcode scan box when a filter button is clicked
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

export const LabelChips: React.FC<{
  options: { name: string; count: number }[];
  selected: string[];
  onToggle: (label: string) => void;
}> = ({ options, selected, onToggle }) => (
  <>
    {options.map((o) => (
      <button
        key={o.name}
        type="button"
        aria-pressed={selected.includes(o.name)}
        onMouseDown={keepFocus}
        onClick={() => onToggle(o.name)}
        className={`px-2.5 py-1 rounded-full border text-[11px] font-bold transition-colors ${
          selected.includes(o.name)
            ? 'bg-pvpsit-blue border-pvpsit-blue text-white'
            : 'bg-white border-pvpsit-border text-slate-600 hover:border-pvpsit-blue'
        }`}
      >
        {o.name} ({o.count})
      </button>
    ))}
  </>
);

/** Filter strip shown above a session's student list. Hidden when nobody in it has a label. */
export const LabelFilterBar: React.FC<{
  options: { name: string; count: number }[];
  selected: string[];
  onToggle: (label: string) => void;
  onClear: () => void;
  counts: { total: number; present: number; absent: number; away: number };
  rosterSize: number;
}> = ({ options, selected, onToggle, onClear, counts, rosterSize }) => {
  if (!options.length) return null;
  return (
    <div className="px-4 py-2.5 border-b border-pvpsit-border bg-slate-50 flex flex-wrap items-center gap-2">
      <span className="flex items-center text-[10px] font-bold text-slate-500 uppercase">
        <Tag className="w-3.5 h-3.5 mr-1" />
        Labels
      </span>
      <LabelChips options={options} selected={selected} onToggle={onToggle} />
      {selected.length > 0 && (
        <>
          <button type="button" onMouseDown={keepFocus} onClick={onClear} className="text-[11px] font-bold text-pvpsit-blue underline">
            Clear
          </button>
          <span className="ml-auto text-[11px] font-semibold text-slate-600" data-testid="label-summary">
            Showing {counts.total} of {rosterSize}: {counts.present} present, {counts.away} away, {counts.absent} absent
          </span>
        </>
      )}
    </div>
  );
};
