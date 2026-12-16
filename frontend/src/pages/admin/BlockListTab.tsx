import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Ban, Trash, Plus } from 'lucide-react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { SpreadsheetImport } from '../../components/SpreadsheetImport';

interface IBlocked {
  id: string;
  rollNumber: string;
  studentName: string;
  section: string;
  year: number | null;
  reason: string;
  createdAt: string;
}

interface AddResult { added: number; alreadyBlocked: number; invalid: string[] }

/** Splits pasted text on new lines, commas, semicolons, tabs and spaces. */
const parseRolls = (text: string): string[] =>
  Array.from(new Set(text.split(/[\s,;]+/).map(s => s.trim().toUpperCase()).filter(Boolean)));

export const BlockListTab: React.FC = () => {
  const [items, setItems] = useState<IBlocked[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [toRemove, setToRemove] = useState<IBlocked | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/admin/blocklist');
      setItems(res.data.data || []);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load the block list.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const report = (r: AddResult) => {
    const parts = [`${r.added} added`];
    if (r.alreadyBlocked) parts.push(`${r.alreadyBlocked} already blocked`);
    if (r.invalid.length) parts.push(`${r.invalid.length} invalid (${r.invalid.slice(0, 3).join(', ')}${r.invalid.length > 3 ? '...' : ''})`);
    (r.added ? toast.success : toast.error)(parts.join(' • '), { duration: 6000 });
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const rollNumbers = parseRolls(text);
    if (!rollNumbers.length) { toast.error('Enter at least one roll number.'); return; }
    setBusy(true);
    try {
      const res = await axios.post('/api/admin/blocklist', { rollNumbers, reason });
      report(res.data);
      if (res.data.invalid.length === 0) { setText(''); setReason(''); }
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to add to the block list.');
    } finally { setBusy(false); }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    if (reason.trim()) form.append('reason', reason.trim());
    setBusy(true);
    try {
      const res = await axios.post('/api/admin/blocklist/import', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      report(res.data);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to import the Excel file.');
    } finally { setBusy(false); }
  };

  const handleRemove = async () => {
    if (!toRemove) return;
    try {
      await axios.delete(`/api/admin/blocklist/${toRemove.id}`);
      toast.success(`${toRemove.rollNumber} removed from the block list.`);
      setToRemove(null);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to remove.');
    }
  };

  const handleClear = async () => {
    try {
      const res = await axios.delete('/api/admin/blocklist');
      toast.success(`Block list cleared (${res.data.removed} removed).`);
      setConfirmClear(false);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to clear the block list.');
    }
  };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter(i => i.rollNumber.toLowerCase().includes(q) || i.studentName.toLowerCase().includes(q)) : items;
  }, [items, query]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 xl:h-[calc(100dvh-260px)] xl:min-h-[400px]">
      {/* Left: add */}
      <form onSubmit={handleAdd} className="xl:col-span-3 min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border p-5 space-y-3 self-start xl:self-stretch xl:overflow-auto">
        <div className="flex items-center space-x-2 text-pvpsit-danger">
          <Ban className="w-5 h-5" />
          <h3 className="font-bold text-sm">Add to Block List</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-3 min-w-0">
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Roll numbers (one per line, or separated by commas)</label>
              <textarea
                rows={5}
                className="w-full px-3 py-2 text-xs font-mono border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none focus:border-pvpsit-blue"
                placeholder={'23501A0501\n23501A0502'}
                value={text}
                onChange={e => setText(e.target.value)}
              />
              <p className="text-[11px] text-slate-400 mt-1">{parseRolls(text).length} roll number(s) entered</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Reason (optional)</label>
              <input
                type="text"
                maxLength={200}
                className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                placeholder="e.g. Fee dues, disciplinary"
                value={reason}
                onChange={e => setReason(e.target.value)}
              />
            </div>

            <button type="submit" disabled={busy} className="w-full flex items-center justify-center px-4 py-2 text-xs font-bold bg-pvpsit-danger hover:bg-red-700 disabled:opacity-60 text-white rounded-lg">
              <Plus className="w-4 h-4 mr-1.5" /> Block these roll numbers
            </button>
          </div>

          <div className="space-y-2 min-w-0 sm:border-l sm:border-slate-100 sm:pl-5">
            <label className="block text-xs font-semibold text-pvpsit-dark">Or import from Excel</label>
            <SpreadsheetImport
              compact
              disabled={busy}
              onFile={handleFile}
              columns={['Roll Number']}
              rows={[['23501A0501'], ['23501A0502']]}
              note="If there is no header, column A is used. The reason on the left applies to all imported rows."
            />
          </div>
        </div>
      </form>

      {/* Right: list */}
      <div className="xl:col-span-2 min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border overflow-hidden flex flex-col xl:h-full max-h-[70vh] xl:max-h-none">
        <div className="p-3 border-b border-pvpsit-border bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <h3 className="font-bold text-pvpsit-blue text-sm">Blocked students ({items.length})</h3>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Search roll number or name"
              className="px-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white focus:outline-none w-full sm:w-44"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {items.length > 0 && (
              <button onClick={() => setConfirmClear(true)} className="px-3 py-1.5 text-xs font-bold text-pvpsit-danger border border-red-200 rounded-lg hover:bg-red-50">
                Clear all
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">Loading...</div>
        ) : shown.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">{items.length === 0 ? 'No students are blocked.' : 'No matches.'}</div>
        ) : (
          <div className="overflow-auto flex-1 min-h-0">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 sticky top-0 border-b border-pvpsit-border text-slate-600 font-semibold">
                <tr>
                  <th className="px-3 py-2.5">Roll Number</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5 hidden 2xl:table-cell">Section</th>
                  <th className="px-3 py-2.5">Reason</th>
                  <th className="px-3 py-2.5 hidden 2xl:table-cell">Added</th>
                  <th className="px-3 py-2.5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {shown.map(i => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold text-pvpsit-dark">{i.rollNumber}</td>
                    <td className="px-3 py-2">{i.studentName || <span className="text-slate-400">Not in roster</span>}</td>
                    <td className="px-3 py-2 hidden 2xl:table-cell">{i.section || '-'}</td>
                    <td className="px-3 py-2">{i.reason || '-'}</td>
                    <td className="px-3 py-2 whitespace-nowrap hidden 2xl:table-cell">{new Date(i.createdAt).toLocaleDateString()}</td>
                    <td className="px-3 py-2 text-right">
                      <button onClick={() => setToRemove(i)} className="p-1.5 text-slate-400 hover:text-pvpsit-danger" title="Remove from block list" aria-label={`Remove ${i.rollNumber}`}>
                        <Trash className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={!!toRemove}
        title="Remove from Block List"
        message={`Allow ${toRemove?.rollNumber || ''} to scan again?`}
        onConfirm={handleRemove}
        onCancel={() => setToRemove(null)}
      />
      <ConfirmModal
        isOpen={confirmClear}
        title="Clear the Block List"
        message="This removes every blocked roll number. They will all be able to scan again."
        onConfirm={handleClear}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
};
