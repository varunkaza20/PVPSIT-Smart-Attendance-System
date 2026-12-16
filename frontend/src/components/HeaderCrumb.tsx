import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';

export const HEADER_CRUMB_ID = 'header-crumb';

/** Adds one more step to the trail in the top bar, for example "Students > Blocked students". Nothing is shown while `label` is empty. */
export const SubCrumb: React.FC<{ label?: string | null }> = ({ label }) => {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => { setTarget(document.getElementById(HEADER_CRUMB_ID)); }, []);
  if (!target || !label) return null;
  return createPortal(
    <>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
      <span className="truncate text-pvpsit-blue">{label}</span>
    </>,
    target
  );
};
