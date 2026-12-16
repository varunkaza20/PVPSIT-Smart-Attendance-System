import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarRange, Download, Plus, Trash2 } from 'lucide-react';
import { readRolls } from '../utils/rolls';

export interface WorkshopRow {
  _id: string;
  title: string;
  venue: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  daysHeld: number;
  students: number;
}

interface WorkshopDay {
  _id: string;
  dayNumber: number;
  sessionCode: string;
  venue: string;
  status: 'ACTIVE' | 'ENDING' | 'COMPLETED';
  present: number;
  total: number;
}

interface WorkshopStudent {
  rollNumber: string;
  studentName: string;
  perDay: Record<number, 'P' | 'A'>;
  attended: number;
  percent: number;
}

interface WorkshopDetails {
  _id: string;
  title: string;
  venue: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  today: string;
  finished: boolean;
  todayDayNumber: number | null;
  days: WorkshopDay[];
  students: WorkshopStudent[];
}

/** "2026-12-15" -> a local date for day n of the workshop (day 1 is the first date). */
export const dayDate = (startDate: string, day: number): Date => {
  const [y, m, d] = startDate.split('-').map(Number);
  return new Date(y, m - 1, d + day - 1);
};
const shortDate = (date: Date): string => date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
export const rangeLabel = (startDate: string, totalDays: number): string =>
  `${shortDate(dayDate(startDate, 1))} – ${shortDate(dayDate(startDate, totalDays))} · ${totalDays} ${totalDays === 1 ? 'day' : 'days'}`;

/** The workshops you have made, newest first. */
export const WorkshopList: React.FC<{ onOpen: (id: string) => void; refreshKey?: number }> = ({ onOpen, refreshKey = 0 }) => {
  const [rows, setRows] = useState<WorkshopRow[]>([]);
  useEffect(() => {
    let live = true;
    axios
      .get('/api/workshops')
      .then((res) => live && setRows(res.data?.data || []))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [refreshKey]);
  if (rows.length === 0) return null;
  return (
    <div className="mb-6 rounded-xl border border-pvpsit-border bg-pvpsit-card p-5" data-testid="workshop-list">
      <h3 className="mb-3 flex items-center text-sm font-bold text-pvpsit-blue">
        <CalendarRange className="mr-1.5 h-4 w-4" /> Your workshops
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((w) => (
          <button
            key={w._id}
            type="button"
            onClick={() => onOpen(w._id)}
            className="rounded-lg border border-pvpsit-border bg-white p-3 text-left transition-colors hover:border-pvpsit-blue"
          >
            <div className="truncate text-sm font-bold text-pvpsit-dark">{w.title}</div>
            <div className="mt-0.5 text-[11px] font-semibold text-slate-500">{rangeLabel(w.startDate, w.totalDays)}</div>
            <div className="mt-1 text-[11px] text-slate-400">
              {w.daysHeld} of {w.totalDays} days taken · {w.students} students
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

/** One workshop: take a day, see who came on which day, add students, change the venue. */
export const WorkshopView: React.FC<{ id: string; onBack: () => void; onStarted: (session: any) => void; onGone: () => void }> = ({ id, onBack, onStarted, onGone }) => {
  const [w, setW] = useState<WorkshopDetails | null>(null);
  const [venue, setVenue] = useState('');
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [rolls, setRolls] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`/api/workshops/${id}`);
      const data: WorkshopDetails = res.data.data;
      setW(data);
      setVenue((v) => v || data.venue);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not open this workshop.');
      onGone();
    }
  }, [id, onGone]);
  useEffect(() => {
    load();
  }, [load]);

  if (!w) return <div className="py-12 text-center text-sm text-slate-400">Loading…</div>;

  const heldDays = new Map(w.days.map((d) => [d.dayNumber, d]));
  const nums = Array.from({ length: w.totalDays }, (_, i) => i + 1);
  const todayKey = w.today;
  const isFuture = (n: number) => {
    const d = dayDate(w.startDate, n);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return key > todayKey;
  };
  const keyOf = (n: number) => {
    const d = dayDate(w.startDate, n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  /** A card was clicked: a running day opens the live screen, a finished day opens its attendance, a day not taken yet starts. */
  const openDay = async (n: number) => {
    const held = heldDays.get(n);
    if (held && held.status === 'COMPLETED') {
      navigate(`/view-attendance?sessionId=${held._id}&type=custom`);
      return;
    }
    setBusy(true);
    try {
      if (!held) {
        await saveVenue(); // a venue typed in the box is used for the day you open
        await axios.post(`/api/workshops/${id}/days`, { date: keyOf(n) });
      }
      const res = await axios.get('/api/custom-attendance/active');
      if (!res.data?.data) throw new Error('This day is not running.');
      onStarted(res.data.data);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not open this day.');
      load();
    } finally {
      setBusy(false);
    }
  };

  const saveVenue = async () => {
    if (!venue.trim() || venue.trim() === w.venue) return;
    try {
      await axios.put(`/api/workshops/${id}`, { venue: venue.trim() });
      toast.success('Venue changed.');
      load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not change the venue.');
    }
  };

  const addStudents = async () => {
    const list = readRolls(rolls);
    if (list.length === 0) return toast.error('Type at least one roll number.');
    try {
      const res = await axios.post(`/api/workshops/${id}/students`, { students: list.map((rollNumber) => ({ rollNumber, studentName: '' })) });
      toast.success(`${res.data.data.added} added.`);
      setRolls('');
      setAdding(false);
      load();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not add them.');
    }
  };

  const remove = async () => {
    if (!window.confirm('Delete this workshop? This cannot be undone.')) return;
    try {
      await axios.delete(`/api/workshops/${id}`);
      toast.success('Workshop deleted.');
      onGone();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not delete it.');
    }
  };

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const head = ['Roll Number', 'Name', ...nums.map((n) => `Day ${n} (${shortDate(dayDate(w.startDate, n))})`), 'Days attended', 'Percent'];
    const rows = w.students.map((s) => [
      s.rollNumber,
      s.studentName,
      ...nums.map((n) => (heldDays.has(n) ? (s.perDay[n] === 'P' ? 'Present' : 'Absent') : '')),
      `${s.attended} of ${w.totalDays}`,
      `${s.percent}%`
    ]);
    const meta = [
      ['Workshop', w.title],
      ['Dates', rangeLabel(w.startDate, w.totalDays)],
      ['Venue', w.venue],
      []
    ];
    const sheet = XLSX.utils.aoa_to_sheet([...meta, head, ...rows]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Workshop');
    XLSX.writeFile(book, `${w.title.replace(/[\\/:*?"<>|]+/g, '-')} attendance.xlsx`);
  };

  return (
    <div className="space-y-5" data-testid="workshop-view">
      <div className="rounded-xl border border-pvpsit-border bg-pvpsit-card p-5">
        <button type="button" onClick={onBack} className="mb-2 flex items-center text-xs font-bold text-pvpsit-blue">
          <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back
        </button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-pvpsit-dark">{w.title}</h2>
            <p className="text-xs font-semibold text-slate-500">{rangeLabel(w.startDate, w.totalDays)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportExcel} className="flex items-center rounded border border-pvpsit-border bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
              <Download className="mr-1 h-3.5 w-3.5" /> Excel
            </button>
            {w.days.length === 0 && (
              <button type="button" onClick={remove} aria-label="Delete workshop" className="flex items-center rounded border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-pvpsit-danger">
                <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 max-w-md">
          <label htmlFor="ws-venue" className="mb-1 block text-xs font-semibold text-pvpsit-dark">Venue</label>
          <div className="flex gap-2">
            <input id="ws-venue" value={venue} onChange={(e) => setVenue(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-pvpsit-border bg-slate-50 px-3 py-2 text-sm" />
            <button type="button" onClick={saveVenue} disabled={!venue.trim() || venue.trim() === w.venue} className="rounded bg-pvpsit-blue px-3 text-xs font-semibold text-white disabled:bg-blue-300">
              Save
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-pvpsit-border bg-pvpsit-card p-5">
        <h3 className="mb-3 text-sm font-bold text-pvpsit-blue">Days</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="workshop-days">
          {nums.map((n) => {
            const held = heldDays.get(n);
            const future = isFuture(n);
            const isToday = w.todayDayNumber === n;
            return (
              <button
                key={n}
                type="button"
                data-testid={`day-${n}`}
                disabled={future || busy}
                onClick={() => openDay(n)}
                className={`rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed ${
                  held ? 'border-green-200 bg-green-50 hover:border-green-400' : future ? 'border-pvpsit-border bg-slate-50 opacity-70' : isToday ? 'border-pvpsit-blue bg-blue-50 hover:border-blue-700' : 'border-pvpsit-border bg-white hover:border-pvpsit-blue'
                }`}
              >
                <div className="text-xs font-bold text-pvpsit-dark">
                  Day {n}
                  {isToday && <span className="ml-1 text-[10px] text-pvpsit-blue">Today</span>}
                </div>
                <div className="text-[11px] text-slate-500">{shortDate(dayDate(w.startDate, n))}</div>
                {held ? (
                  <div className="mt-1 text-[11px] font-semibold text-green-700">
                    {held.status === 'COMPLETED' ? `${held.present} of ${held.total} present` : 'Running now'}
                    {held.venue !== w.venue && <div className="font-normal text-slate-500">at {held.venue}</div>}
                  </div>
                ) : future ? (
                  <div className="mt-1 text-[11px] text-slate-400">Not yet</div>
                ) : (
                  <div className="mt-1 text-[11px] text-slate-400">Not taken</div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-pvpsit-border bg-pvpsit-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-pvpsit-blue">
            Students ({w.students.length})
          </h3>
          <button type="button" onClick={() => setAdding((v) => !v)} className="flex items-center rounded border border-pvpsit-border bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
            <Plus className="mr-1 h-3.5 w-3.5" /> Add students
          </button>
        </div>
        {adding && (
          <div className="mb-3 space-y-2 rounded-lg border border-pvpsit-border bg-slate-50 p-3">
            <label htmlFor="ws-rolls" className="block text-xs font-semibold text-pvpsit-dark">Roll numbers, one per line</label>
            <textarea id="ws-rolls" value={rolls} onChange={(e) => setRolls(e.target.value)} className="h-24 w-full rounded-lg border border-pvpsit-border bg-white px-3 py-2 text-sm uppercase" />
            <p className="text-[11px] text-slate-400">Days already taken will show them as absent.</p>
            <button type="button" onClick={addStudents} className="rounded bg-pvpsit-blue px-4 py-1.5 text-xs font-semibold text-white">
              Add
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs" data-testid="workshop-summary">
            <thead className="border-y border-pvpsit-border bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Roll number</th>
                <th className="px-3 py-2">Name</th>
                {nums.map((n) => (
                  <th key={n} className="px-2 py-2 text-center">D{n}</th>
                ))}
                <th className="px-3 py-2">Days</th>
                <th className="px-3 py-2">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {w.students.map((s) => (
                <tr key={s.rollNumber} data-testid={`student-${s.rollNumber}`}>
                  <td className="px-3 py-2 font-bold text-pvpsit-dark">{s.rollNumber}</td>
                  <td className="px-3 py-2">{s.studentName}</td>
                  {nums.map((n) => (
                    <td key={n} className="px-2 py-2 text-center">
                      {!heldDays.has(n) ? <span className="text-slate-300">–</span> : s.perDay[n] === 'P' ? <span className="font-bold text-green-600" aria-label="Present">✓</span> : <span className="font-bold text-red-500" aria-label="Absent">✗</span>}
                    </td>
                  ))}
                  <td className="px-3 py-2 font-semibold">{s.attended} of {w.totalDays}</td>
                  <td className="px-3 py-2">{s.percent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
