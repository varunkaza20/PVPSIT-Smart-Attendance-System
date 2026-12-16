import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { ExportRequest } from '../../types/reports';
import { reportService } from '../../services/reportService';
import { captureCharts, readExportError, saveBlob } from '../../utils/chartExport';

/**
 * One "Export" button offering Excel or PDF. For PDF, every chart inside `chartsRootRef`
 * (marked data-report-chart) is captured as an image in the browser and sent with the table.
 */
/** Where the Reports page asks for the Export button to be shown. */
export const EXPORT_SLOT_ID = 'report-export-slot';

export const ExportButtons: React.FC<{
  build: () => Omit<ExportRequest, 'charts'> | null;
  chartsRootRef: React.RefObject<HTMLElement | null>;
}> = ({ build, chartsRootRef }) => {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // The Reports page keeps this button in its heading row (id below). Without that row, it stays where it is rendered.
  const [slot, setSlot] = useState<HTMLElement | null>(() => document.getElementById(EXPORT_SLOT_ID));
  useLayoutEffect(() => { setSlot(document.getElementById(EXPORT_SLOT_ID)); }, []);
  const payload = build();
  const hasRows = !!payload && payload.tables.some(t => t.rows.length > 0);
  const disabled = !hasRows || busy;

  // A click elsewhere or Escape closes the menu
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = async (kind: 'excel' | 'pdf') => {
    setOpen(false);
    const base = build();
    if (!base || !base.tables.some(t => t.rows.length > 0)) {
      toast.error('There is no data to export.');
      return;
    }
    setBusy(true);
    try {
      const charts = kind === 'pdf' ? await captureCharts(chartsRootRef.current) : undefined;
      const { blob, filename } = await reportService.export(kind, { ...base, charts });
      saveBlob(blob, filename);
      toast.success(kind === 'pdf' ? 'PDF exported.' : 'Excel exported.');
    } catch (err) {
      toast.error(await readExportError(err));
    } finally {
      setBusy(false);
    }
  };

  const item = 'w-full flex items-center px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 text-left';
  const button = (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open && !disabled}
        className="flex items-center px-4 py-2 border border-slate-200 text-xs font-semibold rounded-lg text-slate-700 bg-white hover:bg-slate-100 disabled:opacity-50"
      >
        <Download className="w-4 h-4 mr-1.5" />
        {busy ? 'Exporting...' : 'Export'}
        <ChevronDown className="w-3.5 h-3.5 ml-1.5" />
      </button>
      {open && !disabled && (
        <div role="menu" className="absolute right-0 mt-1 w-48 bg-white border border-pvpsit-border rounded-lg shadow-md py-1 z-30">
          <button type="button" role="menuitem" onClick={() => run('excel')} className={item}>
            <FileSpreadsheet className="w-4 h-4 mr-2 text-pvpsit-success" />
            Excel spreadsheet
          </button>
          <button type="button" role="menuitem" onClick={() => run('pdf')} className={item}>
            <FileText className="w-4 h-4 mr-2 text-pvpsit-danger" />
            PDF document
          </button>
        </div>
      )}
    </div>
  );
  return slot ? createPortal(button, slot) : <div className="flex justify-end">{button}</div>;
};
