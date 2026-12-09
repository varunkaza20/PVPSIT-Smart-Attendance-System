import React from 'react';

export interface SessionTableRow {
  id: string;
  date: string;
  name: string;
  /** Section for a regular class, venue for a custom session */
  where: string;
  faculty: string;
  present: number;
  total: number;
  percentage: number;
  /** Set only for a session that has not finished */
  status?: string;
}

/** Past sessions, one line each. Clicking a line (or its name, from the keyboard) opens the session. */
export const SessionTable: React.FC<{
  rows: SessionTableRow[];
  nameHeading: string;
  whereHeading: string;
  showFaculty: boolean;
  onOpen: (id: string) => void;
}> = ({ rows, nameHeading, whereHeading, showFaculty, onOpen }) => (
  <div className="bg-white rounded-xl border border-pvpsit-border overflow-x-auto shadow-sm">
    <table className="w-full text-left text-xs border-collapse">
      <thead className="bg-slate-50 text-slate-500 border-b border-pvpsit-border font-semibold">
        <tr>
          <th className="py-2.5 px-2 sm:px-4">Date</th>
          <th className="py-2.5 px-2 sm:px-4">{nameHeading}</th>
          <th className="py-2.5 px-2 sm:px-4 hidden sm:table-cell">{whereHeading}</th>
          {showFaculty && <th className="py-2.5 px-2 sm:px-4 hidden md:table-cell">Faculty</th>}
          <th className="py-2.5 px-2 sm:px-4 text-right">Present</th>
          <th className="py-2.5 px-2 sm:px-4 text-right"><span className="sm:hidden">%</span><span className="hidden sm:inline">Attendance</span></th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((row) => (
          <tr key={row.id} onClick={() => onOpen(row.id)} className="hover:bg-blue-50/60 cursor-pointer">
            <td className="py-2.5 px-2 sm:px-4 sm:whitespace-nowrap text-slate-600 font-semibold">{row.date}</td>
            <td className="py-2.5 px-2 sm:px-4">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onOpen(row.id); }}
                className="font-bold text-pvpsit-dark text-left hover:text-pvpsit-blue"
              >
                {row.name}
              </button>
              <span className="block sm:hidden text-[10px] text-slate-400 font-semibold" aria-hidden="true">{whereHeading} {row.where}</span>
              {row.status && (
                <span className="ml-2 text-[9px] font-bold px-2 py-0.5 rounded uppercase bg-blue-100 text-blue-700">{row.status}</span>
              )}
            </td>
            <td className="py-2.5 px-2 sm:px-4 text-slate-600 hidden sm:table-cell">{row.where}</td>
            {showFaculty && <td className="py-2.5 px-2 sm:px-4 text-slate-600 hidden md:table-cell">{row.faculty}</td>}
            <td className="py-2.5 px-2 sm:px-4 text-right text-slate-600 font-semibold">{row.present}/{row.total}</td>
            <td className={`py-2.5 px-2 sm:px-4 text-right font-black ${
              row.percentage >= 75 ? 'text-pvpsit-success' : row.percentage >= 50 ? 'text-pvpsit-warning' : 'text-pvpsit-danger'
            }`}>{row.percentage}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
