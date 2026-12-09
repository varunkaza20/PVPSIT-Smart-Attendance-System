import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { CalendarClock, AlertTriangle } from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import { Term } from '../hooks/useCurrentTerm';
import { getAcademicYearOptions, getCurrentAcademicYear } from '../utils/academicYear';

interface Status {
  current: Term | null;
  next: Term | null;
  openSessions: number;
  lastChange: { id: string; kind: 'SETUP' | 'ADVANCE'; from: Term | null; to: Term; at: string; undoBlockedBy: string | null } | null;
}

interface SetupPreview {
  term: Term;
  students: number;
  studentsToUpdate: number;
  timetableSlots: { matching: number; other: number };
  completedClasses: { matching: number; other: number };
}

interface Row {
  rollNumber: string;
  studentName: string;
  section: string;
  year: number;
  semester: number;
  outcome: 'ADVANCE' | 'GRADUATE' | 'WAITING';
}

interface AdvancePreview {
  current: Term;
  next: Term;
  openSessions: number;
  nextTimetableSlots: number;
  students: Row[];
}

const label = (t: Term) => `${t.academicYear}, Semester ${t.semester}`;
const ROMAN: Record<number, string> = { 2: 'II', 3: 'III', 4: 'IV' };
const message = (err: any, fallback: string) => err?.response?.data?.message || fallback;

const button = 'px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-50';
const primary = `${button} bg-pvpsit-blue hover:bg-blue-700 text-white`;
const secondary = `${button} border border-slate-200 bg-white hover:bg-slate-100 text-slate-700`;
const input = 'px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none';

export const TermPanel: React.FC = () => {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [setupForm, setSetupForm] = useState({ academicYear: getCurrentAcademicYear(), semester: 1 });
  const [setupPreview, setSetupPreview] = useState<SetupPreview | null>(null);
  const [preview, setPreview] = useState<AdvancePreview | null>(null);
  const [detained, setDetained] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [confirm, setConfirm] = useState<'setup' | 'advance' | 'undo' | null>(null);

  const load = async () => {
    try {
      const res = await axios.get('/api/admin/term');
      setStatus(res.data.data);
    } catch (err) {
      toast.error(message(err, 'Failed to load the current term.'));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const run = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      toast.error(message(err, fallback));
      await load(); // someone else may have changed things
      setPreview(null);
      setSetupPreview(null);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const checkSetup = () =>
    run(async () => {
      const res = await axios.get('/api/admin/term/setup-preview', { params: setupForm });
      setSetupPreview(res.data.data);
    }, 'Could not check the setup.');

  const doSetup = () =>
    run(async () => {
      const res = await axios.post('/api/admin/term/setup', setupPreview!.term);
      toast.success(`Current term set. ${res.data.data.updated} students updated.`);
      setSetupPreview(null);
      await load();
    }, 'Setup failed.');

  const openAdvance = () =>
    run(async () => {
      const res = await axios.get('/api/admin/term/advance-preview');
      setPreview(res.data.data);
      setDetained(new Set());
      setSearch('');
    }, 'Could not prepare the preview.');

  const doAdvance = () =>
    run(async () => {
      const res = await axios.post('/api/admin/term/advance', {
        expected: preview!.current,
        detained: [...detained]
      });
      const r = res.data.data;
      toast.success(`Now in ${label(r.current)}. ${r.advanced} moved, ${r.graduated} graduated, ${r.detained} detained.`);
      setPreview(null);
      await load();
    }, 'The semester was not changed.');

  const doUndo = () =>
    run(async () => {
      await axios.post('/api/admin/term/undo', { changeId: status!.lastChange!.id });
      toast.success('The last term change was undone.');
      setPreview(null);
      await load();
    }, 'Undo failed.');

  /** Counts per class, taking the ticked students into account. */
  const summary = useMemo(() => {
    if (!preview) return [];
    return [2, 3, 4]
      .map((year) => {
        const studying = preview.students.filter((s) => s.year === year && s.semester === preview.current.semester);
        const held = studying.filter((s) => detained.has(s.rollNumber)).length;
        const to =
          preview.current.semester === 1 ? `${ROMAN[year]} Year Sem 2` : year < 4 ? `${ROMAN[year + 1]} Year Sem 1` : 'Graduated';
        return { year, total: studying.length, held, moving: studying.length - held, to };
      })
      .filter((r) => r.total > 0);
  }, [preview, detained]);

  const waiting = preview?.students.filter((s) => s.outcome === 'WAITING') ?? [];
  const query = search.trim().toLowerCase();
  const listed = (preview?.students ?? []).filter(
    (s) =>
      s.outcome !== 'WAITING' &&
      (detained.has(s.rollNumber) || (query.length >= 2 && `${s.rollNumber} ${s.studentName}`.toLowerCase().includes(query)))
  );

  const toggle = (roll: string) =>
    setDetained((prev) => {
      const next = new Set(prev);
      if (next.has(roll)) next.delete(roll);
      else next.add(roll);
      return next;
    });

  if (!status) return null;
  const last = status.lastChange;

  return (
    <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-pvpsit-border flex items-center bg-slate-50">
        <CalendarClock className="w-4 h-4 mr-2 text-pvpsit-blue" />
        <h3 className="font-bold text-pvpsit-blue text-sm">Academic Term</h3>
      </div>

      <div className="p-6 space-y-4 text-sm">
        {!status.current ? (
          <>
            <p className="text-slate-600">
              The current term has not been set. Choose what the college is in <strong>right now</strong>. All current
              students will be placed in that semester. Take a database backup first.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Current academic year"
                className={input}
                value={setupForm.academicYear}
                onChange={(e) => { setSetupForm({ ...setupForm, academicYear: e.target.value }); setSetupPreview(null); }}
              >
                {getAcademicYearOptions().map((ay) => <option key={ay} value={ay}>{ay}</option>)}
              </select>
              <select
                aria-label="Current semester"
                className={input}
                value={setupForm.semester}
                onChange={(e) => { setSetupForm({ ...setupForm, semester: Number(e.target.value) }); setSetupPreview(null); }}
              >
                <option value={1}>Semester 1</option>
                <option value={2}>Semester 2</option>
              </select>
              <button type="button" className={secondary} disabled={busy} onClick={checkSetup}>Check</button>
            </div>
            {setupPreview && (
              <div className="border border-pvpsit-border rounded-lg p-4 space-y-2 text-xs text-slate-600">
                <p><strong>{setupPreview.studentsToUpdate}</strong> of {setupPreview.students} students will be moved to Semester {setupPreview.term.semester}.</p>
                <p>Timetable slots for this term: <strong>{setupPreview.timetableSlots.matching}</strong>. Slots labelled differently (these will stop showing): <strong>{setupPreview.timetableSlots.other}</strong>.</p>
                <p>Completed classes in this term: <strong>{setupPreview.completedClasses.matching}</strong>. Labelled differently (these will not count towards this semester's attendance): <strong>{setupPreview.completedClasses.other}</strong>.</p>
                <button type="button" className={primary} disabled={busy} onClick={() => setConfirm('setup')}>
                  Set {label(setupPreview.term)}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-slate-600">Current term: <strong className="text-pvpsit-dark">{label(status.current)}</strong></p>

            {status.openSessions > 0 && (
              <p className="flex items-start text-xs text-amber-700">
                <AlertTriangle className="w-4 h-4 mr-1.5 shrink-0" />
                {status.openSessions} attendance session(s) are still open. End them before moving to the next semester.
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              {!preview && (
                <button type="button" className={primary} disabled={busy || status.openSessions > 0} onClick={openAdvance}>
                  Move to next semester
                </button>
              )}
              {last && !last.undoBlockedBy && !preview && (
                <button type="button" className={secondary} disabled={busy} onClick={() => setConfirm('undo')}>
                  Undo last change
                </button>
              )}
            </div>
            {last?.undoBlockedBy && !preview && <p className="text-xs text-slate-400">{last.undoBlockedBy}</p>}

            {preview && (
              <div className="border border-pvpsit-border rounded-lg p-4 space-y-4">
                <p className="font-semibold text-pvpsit-dark">{label(preview.current)} → {label(preview.next)}</p>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-slate-500 text-left">
                      <tr><th className="py-1">Class</th><th>Students</th><th>Detained</th><th>Moving to</th></tr>
                    </thead>
                    <tbody>
                      {summary.map((r) => (
                        <tr key={r.year} className="border-t border-slate-100">
                          <td className="py-1.5">{ROMAN[r.year]} Year Sem {preview.current.semester}</td>
                          <td>{r.total}</td>
                          <td>{r.held}</td>
                          <td>{r.moving} → {r.to}</td>
                        </tr>
                      ))}
                      {summary.length === 0 && (
                        <tr><td colSpan={4} className="py-1.5 text-slate-400">No students are studying in this semester.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {waiting.length > 0 && (
                  <p className="text-xs text-slate-500">
                    {waiting.length} student(s) detained earlier stay where they are: {waiting.slice(0, 8).map((s) => s.rollNumber).join(', ')}
                    {waiting.length > 8 ? ', ...' : ''}
                  </p>
                )}
                {preview.nextTimetableSlots === 0 && (
                  <p className="flex items-start text-xs text-amber-700">
                    <AlertTriangle className="w-4 h-4 mr-1.5 shrink-0" />
                    No timetable exists for {label(preview.next)} yet. Faculty will see no classes until you add it on the Timetable page.
                  </p>
                )}

                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Detained students (they repeat this semester)</label>
                  <input
                    type="text"
                    className={`${input} w-full text-xs`}
                    placeholder="Search by roll number or name, then tick"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <div className="mt-2 max-h-48 overflow-y-auto">
                    {listed.map((s) => (
                      <label key={s.rollNumber} className="flex items-center gap-2 py-1 text-xs">
                        <input type="checkbox" checked={detained.has(s.rollNumber)} onChange={() => toggle(s.rollNumber)} />
                        <span className="font-semibold">{s.rollNumber}</span>
                        <span>{s.studentName}</span>
                        <span className="text-slate-400">{ROMAN[s.year]} Year {s.section}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-3">
                  <button type="button" className={secondary} disabled={busy} onClick={() => setPreview(null)}>Cancel</button>
                  <button type="button" className={primary} disabled={busy || preview.openSessions > 0} onClick={() => setConfirm('advance')}>
                    Move to {label(preview.next)}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmModal
        isOpen={confirm !== null}
        title={confirm === 'undo' ? 'Undo the last change?' : confirm === 'setup' ? 'Set the current term?' : 'Move to the next semester?'}
        message={
          confirm === 'undo' && last
            ? `Students and the term go back to how they were before the change to ${label(last.to)}.`
            : confirm === 'setup' && setupPreview
              ? `The current term becomes ${label(setupPreview.term)}.`
              : preview
                ? `All students move to ${label(preview.next)}. ${detained.size} marked as detained.`
                : ''
        }
        confirmLabel="Yes, continue"
        onConfirm={() => {
          if (busy) return;
          if (confirm === 'undo') doUndo();
          else if (confirm === 'setup') doSetup();
          else doAdvance();
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
};
