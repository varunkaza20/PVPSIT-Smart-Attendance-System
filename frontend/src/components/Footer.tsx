import React from 'react';

const DEVELOPERS = [
  { name: 'Varun Kaza', roll: '23501A0569' },
  { name: 'Koka Bharadwaj', roll: '23501A0577' }
];

const GUIDES = ['Dr. B. Vishnu Vardhan', 'Mr. D. Lokesh Sai Kumar'];

const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="sm:whitespace-nowrap sm:border-r border-pvpsit-border sm:pr-4 text-[10px] font-bold uppercase tracking-wide text-slate-500">
    {children}
  </p>
);

/** Credits bar: pinned to the bottom on wide screens, at the end of the page on small ones. */
export const Footer: React.FC = () => (
  <footer className="shrink-0 border-t border-pvpsit-border bg-pvpsit-card px-4 sm:px-6 py-1.5 text-center sm:text-left print:hidden">
    <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-8 gap-y-1">
      {/* Developers */}
      <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-4">
        <Label>Developed By</Label>
        <div className="flex flex-wrap justify-center items-start gap-x-6 gap-y-1">
          {DEVELOPERS.map(d => (
            <div key={d.roll} className="leading-tight">
              <p className="text-xs font-bold text-pvpsit-blue">{d.name}</p>
              <p className="text-[10px] text-slate-500">{d.roll}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Guides */}
      <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-4 border-l border-pvpsit-border pl-8 max-lg:border-l-0 max-lg:pl-0">
        <Label>Under the Guidance of</Label>
        <div className="flex flex-wrap justify-center items-center gap-x-6 gap-y-0.5">
          {GUIDES.map(g => (
            <p key={g} className="text-xs font-bold text-pvpsit-blue">{g}</p>
          ))}
        </div>
      </div>
    </div>
  </footer>
);
