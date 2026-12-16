import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';

export interface SearchOption {
  value: string;
  label: string;
  /** Extra words that also match, like a subject code */
  keywords?: string;
  /** Shown small on the right */
  hint?: string;
}

interface Props {
  options: SearchOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  testId?: string;
}

/** A box you can type in to find an option, instead of scrolling a long list. */
export const SearchSelect: React.FC<Props> = ({ options, value, onChange, placeholder = 'Type to search...', disabled, id, testId }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.keywords || ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [options, query]);

  useEffect(() => setCursor(0), [query, open]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [cursor, open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const pick = (o: SearchOption) => { onChange(o.value); setOpen(false); setQuery(''); };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setCursor((c) => Math.min(c + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    else if (e.key === 'Enter') { if (open) { e.preventDefault(); if (shown[cursor]) pick(shown[cursor]); } }
    else if (e.key === 'Escape') { if (open) { e.stopPropagation(); setOpen(false); setQuery(''); } }
  };

  return (
    <div ref={box} className="relative">
      <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
      <input
        id={id}
        data-testid={testId}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        autoComplete="off"
        disabled={disabled}
        className="w-full pl-8 pr-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none disabled:bg-slate-100"
        placeholder={selected ? selected.label : placeholder}
        value={open ? query : selected?.label || ''}
        onFocus={() => { setOpen(true); setQuery(''); }}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onKeyDown={onKey}
      />
      {open && !disabled && (
        <ul ref={list} role="listbox" className="absolute z-20 mt-1 w-full max-h-52 overflow-auto bg-white border border-pvpsit-border rounded-lg shadow-lg text-xs">
          {shown.length === 0 && <li className="px-3 py-2 text-slate-400">Nothing matches "{query}".</li>}
          {shown.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              data-active={i === cursor}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }}
              onMouseEnter={() => setCursor(i)}
              className={`px-3 py-2 cursor-pointer flex items-center justify-between gap-2 ${i === cursor ? 'bg-blue-50' : ''} ${o.value === value ? 'font-bold text-pvpsit-blue' : ''}`}
            >
              <span className="truncate">{o.label}</span>
              {o.hint && <span className="shrink-0 text-[10px] text-slate-400">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
