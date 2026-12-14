import React, { useEffect } from 'react';
import { UserCheck } from 'lucide-react';

export interface ManualEntryInfo {
  rollNumber: string;
  studentName?: string;
}

/**
 * A phone-only session got an ID card. The faculty can still mark that student by hand
 * (the student is looking at them), which is saved as a manual entry.
 */
export const ManualEntryDialog: React.FC<{ info: ManualEntryInfo | null; onConfirm: () => void; onClose: () => void }> = ({ info, onConfirm, onClose }) => {
  useEffect(() => {
    if (!info) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [info, onClose]);
  if (!info) return null;
  return (
    <div className="modal-overlay fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="alertdialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl border-2 border-amber-400 bg-white p-8 text-center shadow-2xl">
        <UserCheck className="mx-auto h-12 w-12 text-amber-500" />
        <h2 className="mt-4 text-lg font-extrabold text-pvpsit-dark">This class uses phones</h2>
        <p className="mt-2 text-sm font-semibold text-slate-600">
          {[info.studentName, info.rollNumber].filter(Boolean).join(' - ')}
        </p>
        <p className="mt-3 text-sm text-slate-500">An ID card does not count here. Mark this student by hand only if you can see them in the room.</p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-pvpsit-border px-6 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="rounded-lg bg-pvpsit-blue px-6 py-2.5 text-sm font-bold text-white hover:bg-blue-700">
            Mark present by hand
          </button>
        </div>
      </div>
    </div>
  );
};
