import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { readRolls } from '../utils/rolls';
import { SpreadsheetImport } from './SpreadsheetImport';

interface Props {
  subject: { _id: string; subjectName: string; shortName: string; courseType: string };
  onClose: () => void;
  onSaved: () => void;
}

/** Links students to a PE or OE subject for the current term. The teacher is chosen later, on the timetable. */
export const ElectiveStudents: React.FC<Props> = ({ subject, onClose, onSaved }) => {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    axios
      .get(`/api/admin/subjects/${subject._id}/students`)
      .then((res) => live && setText((res.data.data?.rollNumbers || []).join('\n')))
      .catch((err) => toast.error(err?.response?.data?.message || 'Could not load the students.'))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [subject._id]);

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
        if (found.length === 0) {
          toast.error('No "Roll Number" column was found in that sheet.');
          return;
        }
        setText((t) => readRolls(`${t}\n${found.join('\n')}`).join('\n'));
        toast.success(`Added ${found.length} roll numbers.`);
      } catch {
        toast.error('That file could not be read.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await axios.put(`/api/admin/subjects/${subject._id}/students`, { rollNumbers: readRolls(text) });
      toast.success(readRolls(text).length ? 'Students linked.' : 'Students unlinked.');
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not save the students.');
    } finally {
      setSaving(false);
    }
  };

  const count = readRolls(text).length;
  return (
    <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <form onSubmit={save} className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-xl border border-pvpsit-border shadow-md p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-pvpsit-blue text-sm">Students for {subject.shortName}</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">{subject.subjectName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
        </div>

        <div>
          <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="el-rolls">
            Roll numbers, one per line <span className="font-normal text-slate-400">({count})</span>
          </label>
          <textarea
            id="el-rolls"
            disabled={loading}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'23501A0501\n23501A0502\n23501A0507'}
            className="w-full h-36 px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-mono"
          />
          <div className="mt-3">
            <SpreadsheetImport
              compact
              onFile={readSheet}
              columns={['Roll Number']}
              rows={[['23501A0501'], ['23501A0502']]}
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-400">
          Saved for the current semester and replaces the earlier list. Leave it empty to unlink everyone. The teacher is chosen on the Timetable page.
        </p>

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg">Cancel</button>
          <button type="submit" disabled={saving || loading} className="px-4 py-2 text-xs font-semibold text-white bg-pvpsit-blue rounded-lg disabled:bg-blue-300">{saving ? 'Saving...' : 'Save students'}</button>
        </div>
      </form>
    </div>
  );
};
