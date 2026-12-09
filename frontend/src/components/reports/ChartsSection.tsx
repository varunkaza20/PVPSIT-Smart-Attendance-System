import React, { useState } from 'react';
import { BarChart3 } from 'lucide-react';

/**
 * Charts stay out of the way until asked for. While hidden they are still drawn off screen,
 * because a PDF export takes its chart pictures from here.
 */
export const ChartsSection: React.FC<{
  chartsRef: React.RefObject<HTMLDivElement | null>;
  className: string;
  children: React.ReactNode;
}> = ({ chartsRef, className, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex items-center px-3 py-1.5 text-xs font-semibold border border-pvpsit-border rounded-lg bg-white text-pvpsit-blue hover:bg-slate-50"
      >
        <BarChart3 className="w-3.5 h-3.5 mr-1.5" />
        {open ? 'Hide charts' : 'Show charts'}
      </button>
      <div
        ref={chartsRef}
        data-testid="charts"
        aria-hidden={!open}
        className={open ? className : `${className} fixed top-0 -left-[10000px] w-[1000px] pointer-events-none`}
      >
        {children}
      </div>
    </div>
  );
};
