import React, { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Pencil, Trash, Tag } from 'lucide-react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { SpreadsheetImport } from '../../components/SpreadsheetImport';
import { changeLabel, ILabel } from './labelApi';

/** Splits pasted text on new lines, commas, semicolons, tabs and spaces. */
const parseRolls = (text: string): string[] =>
  Array.from(new Set(text.split(/[\s,;]+/).map(s => s.trim().toUpperCase()).filter(Boolean)));

export const LabelsTab: React.FC<{ labels: ILabel[]; reload: () => void }> = ({ labels, reload }) => {
  const [label, setLabel] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ from: string; to: string } | null>(null);
  const [toDelete, setToDelete] = useState<ILabel | null>(null);

  /** Reads the Roll Number column of an Excel sheet and adds those roll numbers to the box above. */
  const readSheet = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(new Uint8Array(ev.target?.result as ArrayBuffer), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json<any>(wb.Sheets[wb.SheetNames[0]]);
        const found = rows
          .map((r) => String(r['Roll Number'] ?? r['Roll_Number'] ?? r['RollNo'] ?? r['ROLL NUMBER'] ?? r['Roll_No'] ?? '').trim())
          .filter(Boolean);
        if (!found.length) { toast.error('No "Roll Number" column was found in that sheet.'); return; }
        setText((t) => parseRolls(`${t}\n${found.join('\n')}`).join('\n'));
        toast.success(`Added ${found.length} roll numbers.`);
      } catch {
        toast.error('That file could not be read.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const apply = async (action: 'assign' | 'unassign') => {
    const rollNumbers = parseRolls(text);
    if (!label.trim()) { toast.error('Enter a label name.'); return; }
    if (!rollNumbers.length) { toast.error('Enter at least one roll number.'); return; }
    setBusy(true);
    const result = await changeLabel(action, rollNumbers, label);
    // Keep the text when something was skipped, so it can be corrected
    if (result && !result.notFound.length && !result.full.length) setText('');
    setBusy(false);
    reload();
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await axios.put('/api/admin/labels', editing);
      toast.success('Label renamed.');
      setEditing(null);
      reload();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not rename the label.');
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await axios.delete('/api/admin/labels', { data: { label: toDelete.name } });
      toast.success('Label deleted.');
      reload();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not delete the label.');
    } finally {
      setToDelete(null);
    }
  };

  return (
    <div className={`grid grid-cols-1 xl:grid-cols-5 gap-4 ${'xl:h-[calc(100dvh-260px)] xl:min-h-[400px]'}`}>
      <div className="xl:col-span-3 min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border p-5 space-y-3 h-fit xl:h-full xl:overflow-auto">
        <h3 className="font-bold text-sm text-pvpsit-blue">Add or remove a label for many students</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-3 min-w-0">
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="label-name">Label</label>
              <input
                id="label-name"
                list="existing-labels"
                maxLength={30}
                className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                placeholder="Pick one or type a new one, e.g. Placement"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
              <datalist id="existing-labels">
                {labels.map((l) => <option key={l.name} value={l.name} />)}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="label-rolls">Roll numbers</label>
              <textarea
                id="label-rolls"
                rows={6}
                className="w-full px-3 py-2 text-xs font-mono border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                placeholder="Paste roll numbers, separated by new lines, commas or spaces"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <div className="flex justify-end space-x-3">
              <button type="button" disabled={busy} onClick={() => apply('unassign')} className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-700 hover:bg-slate-100">
                Remove label
              </button>
              <button type="button" disabled={busy} onClick={() => apply('assign')} className="px-4 py-2 text-xs font-bold bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg disabled:bg-blue-300">
                Add label
              </button>
            </div>
            <p className="text-[10px] text-slate-500 font-semibold">
              All faculty can see these labels, so avoid anything sensitive.
            </p>
          </div>

          <div className="space-y-2 min-w-0 sm:border-l sm:border-slate-100 sm:pl-5">
            <label className="block text-xs font-semibold text-pvpsit-dark">Or import from Excel</label>
            <SpreadsheetImport
              compact
              disabled={busy}
              onFile={readSheet}
              columns={['Roll Number']}
              rows={[['23501A0501'], ['23501A0502']]}
              note="The roll numbers are added to the box on the left, so you can check them before choosing Add or Remove."
            />
          </div>
        </div>
      </div>

      <div className="xl:col-span-2 min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border overflow-hidden h-fit xl:h-full flex flex-col">
        <div className="p-3 border-b border-pvpsit-border shrink-0">
          <h3 className="font-bold text-pvpsit-blue text-sm">All labels ({labels.length})</h3>
        </div>
        {labels.length === 0 ? (
          <div className="p-10 text-center text-slate-400 text-xs font-semibold">
            <Tag className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            No labels yet. A label is created when you first add it to a student.
          </div>
        ) : (
          <ul className="divide-y divide-pvpsit-border overflow-auto flex-1 min-h-0 max-h-[60vh] xl:max-h-none">
            {labels.map((l) => (
              <li key={l.name} className="px-4 py-3 flex items-center justify-between gap-3">
                {editing?.from === l.name ? (
                  <form onSubmit={handleRename} className="flex flex-1 gap-2">
                    <input
                      autoFocus
                      aria-label="New label name"
                      maxLength={30}
                      required
                      className="flex-1 px-2 py-1 text-xs border border-pvpsit-border rounded"
                      value={editing.to}
                      onChange={(e) => setEditing({ ...editing, to: e.target.value })}
                    />
                    <button type="submit" className="text-xs font-bold text-pvpsit-blue">Save</button>
                    <button type="button" onClick={() => setEditing(null)} className="text-xs font-semibold text-slate-500">Cancel</button>
                  </form>
                ) : (
                  <>
                    <span className="text-sm font-bold text-pvpsit-dark">
                      {l.name}
                      <span className="ml-2 text-[11px] font-semibold text-slate-400">{l.students} student(s)</span>
                    </span>
                    <span className="space-x-1">
                      <button type="button" title={`Rename ${l.name}`} onClick={() => setEditing({ from: l.name, to: l.name })} className="p-1.5 text-slate-600 hover:bg-slate-100 rounded inline-flex">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" title={`Delete ${l.name}`} onClick={() => setToDelete(l)} className="p-1.5 text-slate-600 hover:text-pvpsit-danger hover:bg-slate-100 rounded inline-flex">
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmModal
        isOpen={!!toDelete}
        title="Delete Label"
        message={`Remove the label "${toDelete?.name}" from every student? The students and their attendance are not affected.`}
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
