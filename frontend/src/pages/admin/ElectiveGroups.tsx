import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Pencil, Trash, Plus } from 'lucide-react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useCurrentTerm } from '../../hooks/useCurrentTerm';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';

interface IGroup {
  _id: string;
  name: string;
  year: number;
  semester: number;
  subject: { _id: string; subjectName: string; shortName: string } | null;
  faculty: { _id: string; firstName: string; lastName: string; employeeId: string } | null;
  rollNumbers: string[];
  count: number;
}
interface ISubject { _id: string; subjectName: string; shortName: string; year: number; semester: number; isLaboratory: boolean }
interface IFaculty { _id: string; fullName: string; employeeId: string }

/** Roll numbers from pasted text: capitals, no repeats. */
export const readRolls = (text: string): string[] =>
  Array.from(new Set(text.split(/[\s,;]+/).map((r) => r.trim().toUpperCase()).filter(Boolean)));

const blank = { name: '', year: 4, subjectId: '', facultyId: '', rolls: '' };

export const ElectiveGroups: React.FC = () => {
  const { term } = useCurrentTerm();
  const [year, setYear] = useState(4);
  const [groups, setGroups] = useState<IGroup[]>([]);
  const [subjects, setSubjects] = useState<ISubject[]>([]);
  const [faculty, setFaculty] = useState<IFaculty[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<IGroup | null>(null);
  const [form, setForm] = useState<typeof blank | null>(null);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<IGroup | null>(null);

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [g, s, f] = await Promise.all([
        axios.get('/api/admin/elective-groups', { params: { year } }),
        axios.get('/api/admin/subjects'),
        axios.get('/api/admin/faculty')
      ]);
      setGroups(g.data.data || []);
      setSubjects(s.data.data || []);
      setFaculty(f.data.data || []);
    } catch {
      toast.error('Could not load the elective groups.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [year]); // eslint-disable-line react-hooks/exhaustive-deps
  useRefreshOnFocus(() => load(true));

  const openNew = () => {
    setEditing(null);
    setForm({ ...blank, year });
  };
  const openEdit = (g: IGroup) => {
    setEditing(g);
    setForm({ name: g.name, year: g.year, subjectId: g.subject?._id || '', facultyId: g.faculty?._id || '', rolls: g.rollNumbers.join('\n') });
  };

  const readSheet = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !form) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(new Uint8Array(ev.target?.result as ArrayBuffer), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json<any>(wb.Sheets[wb.SheetNames[0]]);
        const found = rows
          .map((r) => String(r['Roll_Number'] ?? r['Roll Number'] ?? r['RollNo'] ?? r['ROLL NUMBER'] ?? r['Roll_No'] ?? '').trim())
          .filter(Boolean);
        if (found.length === 0) {
          toast.error('No "Roll Number" column was found in that sheet.');
          return;
        }
        setForm((f) => (f ? { ...f, rolls: readRolls(`${f.rolls}\n${found.join('\n')}`).join('\n') } : f));
        toast.success(`Added ${found.length} roll numbers.`);
      } catch {
        toast.error('That file could not be read.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    const body = { name: form.name, year: form.year, subjectId: form.subjectId, facultyId: form.facultyId, rollNumbers: readRolls(form.rolls) };
    try {
      if (editing) await axios.put(`/api/admin/elective-groups/${editing._id}`, body);
      else await axios.post('/api/admin/elective-groups', body);
      toast.success('Saved.');
      setForm(null);
      load(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not save the group.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    try {
      await axios.delete(`/api/admin/elective-groups/${toDelete._id}`);
      toast.success('Group deleted.');
      load(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not delete the group.');
    } finally {
      setToDelete(null);
    }
  };

  const choices = form
    ? subjects.filter((s) => !s.isLaboratory && s.year === form.year && (!term || s.semester === term.semester))
    : [];
  const rollCount = form ? readRolls(form.rolls).length : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-pvpsit-border pb-4">
        <div>
          <h1 className="text-2xl font-bold text-pvpsit-blue">Elective groups</h1>
          <p className="text-xs text-slate-500 mt-1">
            Each Professional or Open Elective has its own group of students and one teacher. Make the group here, then put its class on the Timetable page.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))} className="px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-white font-semibold">
            <option value={2}>2nd Year</option>
            <option value={3}>3rd Year</option>
            <option value={4}>4th Year</option>
          </select>
          <button onClick={openNew} className="flex items-center px-4 py-2 bg-pvpsit-blue text-white rounded-lg text-xs font-semibold">
            <Plus className="w-4 h-4 mr-1" /> New group
          </button>
        </div>
      </div>

      {term && <p className="text-xs text-slate-500">Showing {term.academicYear}, Semester {term.semester}. Groups are made again for every semester.</p>}

      <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading...</div>
        ) : groups.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No elective groups for this year yet.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Group</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Teacher</th>
                <th className="px-4 py-3 text-right">Students</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groups.map((g) => (
                <tr key={g._id}>
                  <td className="px-4 py-3 font-bold text-pvpsit-dark">{g.name}</td>
                  <td className="px-4 py-3">{g.subject?.subjectName || '-'}</td>
                  <td className="px-4 py-3">{g.faculty ? `${g.faculty.firstName} ${g.faculty.lastName}` : '-'}</td>
                  <td className="px-4 py-3 text-right font-semibold">{g.count}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button aria-label={`Edit ${g.name}`} onClick={() => openEdit(g)} className="p-1.5 text-slate-500 hover:text-pvpsit-blue"><Pencil className="w-4 h-4" /></button>
                    <button aria-label={`Delete ${g.name}`} onClick={() => setToDelete(g)} className="p-1.5 text-slate-500 hover:text-pvpsit-danger"><Trash className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {form && (
        <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form onSubmit={save} className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-xl border border-pvpsit-border shadow-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-pvpsit-blue text-sm">{editing ? `Edit ${editing.name}` : 'New elective group'}</h3>
              <button type="button" onClick={() => setForm(null)} aria-label="Close" className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="eg-name">Group name *</label>
                <input id="eg-name" required disabled={!!editing} placeholder="e.g. PE1-AI" maxLength={20} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 uppercase disabled:bg-slate-100" />
                {!editing && <p className="text-[11px] text-slate-400 mt-1">Use a short name such as PE1-AI or OE1-ROBOTICS.</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="eg-year">Year *</label>
                <select id="eg-year" disabled={!!editing} value={form.year} onChange={(e) => setForm({ ...form, year: Number(e.target.value), subjectId: '' })} className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 disabled:bg-slate-100">
                  <option value={2}>2nd Year</option>
                  <option value={3}>3rd Year</option>
                  <option value={4}>4th Year</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="eg-subject">Subject *</label>
              <select id="eg-subject" required value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50">
                <option value="">Choose the elective subject</option>
                {choices.map((s) => <option key={s._id} value={s._id}>{s.subjectName} ({s.shortName})</option>)}
              </select>
              {choices.length === 0 && <p className="text-[11px] text-amber-700 mt-1">No subjects for this year and semester yet. Add the elective on the Subjects page first.</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="eg-faculty">Teacher *</label>
              <select id="eg-faculty" required value={form.facultyId} onChange={(e) => setForm({ ...form, facultyId: e.target.value })} className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50">
                <option value="">Choose the teacher</option>
                {faculty.map((f) => <option key={f._id} value={f._id}>{f.fullName} ({f.employeeId})</option>)}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="eg-rolls">Students who chose it * <span className="font-normal text-slate-400">({rollCount})</span></label>
              <textarea id="eg-rolls" required value={form.rolls} onChange={(e) => setForm({ ...form, rolls: e.target.value })} placeholder="Paste roll numbers, one per line or separated by commas" className="w-full h-32 px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-mono" />
              <div className="mt-2 text-[11px] text-slate-500">
                Or add them from a spreadsheet with a Roll Number column:
                <input type="file" accept=".xlsx,.xls" onChange={readSheet} aria-label="Spreadsheet" className="mt-1 block w-full min-w-0 text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-slate-200 file:text-slate-700 cursor-pointer" />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setForm(null)} className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-pvpsit-blue rounded-lg disabled:bg-blue-300">{saving ? 'Saving...' : 'Save group'}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        isOpen={!!toDelete}
        title="Delete this group?"
        message={`${toDelete?.name || ''} will be removed. A group with past attendance or a timetable class cannot be deleted.`}
        onConfirm={remove}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
