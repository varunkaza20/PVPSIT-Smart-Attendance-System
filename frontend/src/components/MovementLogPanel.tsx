import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ScanMethodIcon } from './ScanMethodIcon';
import { formatTime } from '../utils/time';

interface LogEntry {
  timestamp: string | Date;
  rollNumber: string;
  studentName: string;
  logMessage: string;
  /** How the scan was made; missing for refused scans */
  method?: 'CARD' | 'PHONE' | 'MANUAL';
}


/**
 * The live scan log beside the class list. Starts closed (a narrow strip) to give the list the full width.
 * The toggle never takes the cursor, so a card scanned right after clicking it still reaches the scan box.
 */
export const MovementLogPanel: React.FC<{ entries: LogEntry[] }> = ({ entries }) => {
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((value) => !value);
  const keepCursor = (e: React.MouseEvent) => e.preventDefault();

  if (!open) {
    return (
      <button
        type="button"
        onClick={toggle}
        onMouseDown={keepCursor}
        aria-expanded={false}
        title="Show the real-time movements log"
        className="w-full lg:w-12 shrink-0 bg-pvpsit-card hover:bg-slate-50 rounded-xl border border-pvpsit-border flex lg:flex-col items-center justify-center lg:justify-start py-3 lg:py-4 gap-3 text-pvpsit-blue"
      >
        <ChevronLeft className="w-4 h-4 -rotate-90 lg:rotate-0" />
        <span className="text-xs font-bold whitespace-nowrap lg:[writing-mode:vertical-rl]">Real-time Movements Log</span>
        {entries.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-pvpsit-blue text-white text-[10px] font-bold">{entries.length}</span>
        )}
      </button>
    );
  }

  return (
    <div className="w-full lg:w-1/3 max-h-80 lg:max-h-none shrink-0 bg-pvpsit-card rounded-xl border border-pvpsit-border flex flex-col overflow-hidden">
      <button
        type="button"
        onClick={toggle}
        onMouseDown={keepCursor}
        aria-expanded={true}
        title="Hide the log"
        className="p-4 border-b border-pvpsit-border bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-left"
      >
        <h3 className="font-bold text-pvpsit-blue text-sm">Real-time Movements Log</h3>
        <ChevronRight className="w-4 h-4 text-pvpsit-blue rotate-90 lg:rotate-0" />
      </button>
      <div className="flex-1 overflow-auto p-4 space-y-3">
        {entries.length === 0 ? (
          <div className="text-center text-xs text-slate-400 mt-12">No barcodes scanned yet.</div>
        ) : (
          entries.map((log, idx) => (
            <div key={idx} className="text-[11px] border-b border-slate-100 pb-2.5 space-y-1">
              <div className="flex justify-between font-bold text-slate-400">
                <span>{formatTime(log.timestamp)}</span>
                <span className="text-pvpsit-blue">{log.rollNumber}</span>
              </div>
              <div className="font-medium text-pvpsit-dark truncate">{log.studentName}</div>
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-600">
                <span>{log.logMessage}</span>
                {log.method && <ScanMethodIcon method={log.method} />}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
