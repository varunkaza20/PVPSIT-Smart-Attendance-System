import React from 'react';
import { SlidersHorizontal, ChevronDown, ChevronUp } from 'lucide-react';

/** Shows or hides the less used filters. `active` counts hidden-away filters that are narrowing the results. */
export const MoreFiltersButton: React.FC<{ open: boolean; active: number; onClick: () => void }> = ({ open, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-expanded={open}
    className="flex items-center justify-center px-3 py-2 text-xs font-semibold border border-pvpsit-border rounded-lg bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap"
  >
    <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
    More filters
    {active > 0 && <span className="ml-1.5 px-1.5 rounded-full bg-pvpsit-blue text-white text-[10px] font-bold">{active}</span>}
    {open ? <ChevronUp className="w-3.5 h-3.5 ml-1.5" /> : <ChevronDown className="w-3.5 h-3.5 ml-1.5" />}
  </button>
);
