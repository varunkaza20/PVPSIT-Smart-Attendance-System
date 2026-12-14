import React, { useState } from 'react';
import { X } from 'lucide-react';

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

// Closing the credits hides them for the rest of this visit. Opening the site again brings them back.
let closedThisVisit = false;

/** Credits bar: at the bottom by default (end of the page on small screens), with a cross to close it. */
export const Footer: React.FC = () => {
  const [closed, setClosed] = useState(closedThisVisit);
  if (closed) return null;
  return (
  <footer className="relative shrink-0 border-t border-pvpsit-border bg-pvpsit-card px-4 sm:px-6 py-1.5 text-center sm:text-left print:hidden">
    <button
      type="button"
      aria-label="Close credits"
      title="Close"
      onClick={() => {
        closedThisVisit = true;
        setClosed(true);
      }}
      className="absolute right-1.5 top-1.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
    >
      <X className="h-3.5 w-3.5" />
    </button>
    <div className="mx-auto flex max-w-5xl px-6 flex-wrap items-center justify-center gap-x-8 gap-y-1">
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
};
