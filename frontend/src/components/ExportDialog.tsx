import React, { useState } from 'react';
import { LabelChips } from './Labels';

/** Asks whether a report covers everyone or only students with chosen labels. */
export const ExportDialog: React.FC<{
  kind: 'excel' | 'pdf';
  options: { name: string; count: number }[];
  initial: string[];
  rosterSize: number;
  countFor: (labels: string[]) => number;
  onExport: (labels: string[]) => void;
  onCancel: () => void;
}> = ({ kind, options, initial, rosterSize, countFor, onExport, onCancel }) => {
  const [onlyLabelled, setOnlyLabelled] = useState(initial.length > 0);
  const [labels, setLabels] = useState<string[]>(initial);
  const count = onlyLabelled ? countFor(labels) : rosterSize;
  const blocked = onlyLabelled && labels.length === 0;

  return (
    <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div role="dialog" aria-label="Export report" className="w-full max-w-md bg-white rounded-xl border border-pvpsit-border shadow-md overflow-hidden">
        <div className="px-6 py-4 border-b border-pvpsit-border">
          <h3 className="font-bold text-pvpsit-blue text-sm">Export {kind === 'excel' ? 'Excel spreadsheet' : 'PDF document'}</h3>
        </div>
        <div className="p-6 space-y-3 text-xs font-semibold text-slate-700">
          <label className="flex items-center gap-2">
            <input type="radio" checked={!onlyLabelled} onChange={() => setOnlyLabelled(false)} />
            All students ({rosterSize})
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={onlyLabelled} onChange={() => setOnlyLabelled(true)} />
            Only students with these labels
          </label>
          {onlyLabelled && (
            <div className="flex flex-wrap gap-2 pl-5">
              <LabelChips
                options={options}
                selected={labels}
                onToggle={(l) => setLabels((prev) => (prev.includes(l) ? prev.filter((x) => x !== l) : [...prev, l]))}
              />
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t border-pvpsit-border bg-slate-50 flex justify-end space-x-3">
          <button type="button" onClick={onCancel} className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700">
            Cancel
          </button>
          <button
            type="button"
            disabled={blocked}
            onClick={() => onExport(onlyLabelled ? labels : [])}
            className="px-4 py-2 text-xs font-bold bg-pvpsit-blue text-white rounded-lg disabled:bg-blue-300"
          >
            {blocked ? 'Choose a label' : `Export ${count} student${count === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  );
};
