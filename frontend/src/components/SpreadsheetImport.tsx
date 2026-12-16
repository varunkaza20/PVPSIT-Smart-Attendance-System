import React from 'react';
import { Upload } from 'lucide-react';

interface Props {
  /** Called with the chosen file. */
  onFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** Column names shown in the format example. */
  columns: string[];
  /** Two example rows, in the same order as `columns`. */
  rows: string[][];
  /** Text inside the box. Replaced by the file name when `fileName` is given. */
  prompt?: string;
  fileName?: string | null;
  disabled?: boolean;
  /** A smaller box, for small panels and pop-ups. */
  compact?: boolean;
  /** One short line under the format, such as which columns are needed. */
  note?: string;
  ariaLabel?: string;
  tableTestId?: string;
}

/** The one look for every Excel import: the upload box first, the expected format below it. */
export const SpreadsheetImport: React.FC<Props> = ({
  onFile, columns, rows, prompt = 'Select or drop an Excel file (.xlsx / .xls)', fileName, disabled, compact, note, ariaLabel = 'Spreadsheet', tableTestId,
}) => (
  <div className="space-y-4">
    <div className={`border-2 border-dashed border-slate-200 ${disabled ? 'opacity-60' : 'hover:border-pvpsit-blue/50 cursor-pointer'} rounded-xl ${compact ? 'p-5' : 'p-8'} text-center relative bg-slate-50 transition-colors`}>
      <input
        type="file"
        accept=".xlsx, .xls"
        aria-label={ariaLabel}
        disabled={disabled}
        onChange={onFile}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
      />
      <Upload className={`${compact ? 'w-8 h-8 mb-2' : 'w-10 h-10 mb-3'} text-slate-400 mx-auto`} />
      <span className="text-xs font-semibold text-slate-600 block">{fileName || prompt}</span>
    </div>

    <div className="space-y-2">
      <p className="text-xs text-slate-600 font-medium">Use this format:</p>
      <table className="w-full text-[11px] border border-pvpsit-border rounded overflow-hidden" data-testid={tableTestId}>
        <thead className="bg-slate-100 text-slate-600">
          <tr>{columns.map((c) => <th key={c} className="px-3 py-1.5 text-left font-semibold">{c}</th>)}</tr>
        </thead>
        <tbody className="text-slate-500 font-mono">
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-pvpsit-border">{r.map((v, j) => <td key={j} className="px-3 py-1">{v}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {note && <p className="text-[11px] text-slate-400">{note}</p>}
    </div>
  </div>
);
