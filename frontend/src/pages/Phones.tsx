import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Smartphone, Check, X, RotateCcw, Search } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { PHONES_CHANGED } from '../hooks/useHeaderStatus';

interface IDevice {
  _id: string;
  rollNumber: string;
  studentName: string;
  section?: string;
  year?: number;
  status: 'PENDING' | 'APPROVED';
  requestedAt: string;
  approvedAt?: string;
  approvedByName?: string;
}

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * Faculty approve a student's phone while the student is standing in front of them,
 * then the phone can mark attendance. A reset lets the student register a different phone.
 */
export const Phones: React.FC = () => {
  const [pending, setPending] = useState<IDevice[]>([]);
  const [approved, setApproved] = useState<IDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [resetting, setResetting] = useState<IDevice | null>(null);
  // The requests that were on screen when the button was pressed; ones that arrive later are left alone
  const [bulk, setBulk] = useState<{ kind: 'approve' | 'reject'; devices: IDevice[] } | null>(null);

  const sectionSummary = (list: IDevice[]) => {
    const counts = new Map<string, number>();
    list.forEach((d) => counts.set(d.section || 'no section', (counts.get(d.section || 'no section') || 0) + 1));
    return [...counts].map(([s, n]) => `${s}: ${n}`).join(', ');
  };

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [p, a] = await Promise.all([
        axios.get('/api/faculty/devices', { params: { status: 'PENDING' } }),
        axios.get('/api/faculty/devices', { params: { status: 'APPROVED', q: query.trim() || undefined } })
      ]);
      setPending(p.data.data);
      setApproved(a.data.data);
      window.dispatchEvent(new Event(PHONES_CHANGED)); // the badge in the header
    } catch {
      toast.error('Could not load phones.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const t = setTimeout(() => load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  // New requests arrive while the student waits at the desk
  useEffect(() => {
    const t = setInterval(() => load(true), 8000);
    return () => clearInterval(t);
  }, [load]);
  useRefreshOnFocus(() => load(true));

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      if (done) toast.success(done);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'That did not work.');
    }
    load(true);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="flex items-center text-xl font-bold text-pvpsit-dark">
          <Smartphone className="mr-2 h-5 w-5 text-pvpsit-blue" /> Student phones
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Students open this site on their phone and choose <b>For Students</b>. Check the student in front of you, then approve.
        </p>
      </div>

      <section className="rounded-xl border border-pvpsit-border bg-pvpsit-card p-4 shadow-sm" aria-label="Waiting for approval">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-pvpsit-dark">
            Waiting for approval <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">{pending.length}</span>
          </h2>
          {pending.length > 1 && (
            <div className="flex gap-2">
              <button
                onClick={() => setBulk({ kind: 'approve', devices: pending })}
                className="flex items-center rounded-lg bg-pvpsit-blue px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
              >
                <Check className="mr-1 h-3.5 w-3.5" /> Approve all ({pending.length})
              </button>
              <button
                onClick={() => setBulk({ kind: 'reject', devices: pending })}
                className="flex items-center rounded-lg border border-pvpsit-border px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                <X className="mr-1 h-3.5 w-3.5" /> Reject all
              </button>
            </div>
          )}
        </div>
        {loading ? (
          <p className="text-xs text-slate-400">Loading...</p>
        ) : pending.length === 0 ? (
          <p className="text-xs text-slate-400">No one is waiting.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pending.map((d) => (
              <li key={d._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="text-sm font-bold text-pvpsit-dark">{d.studentName}</div>
                  <div className="text-xs font-semibold text-slate-500">
                    {d.rollNumber}
                    {d.section ? ` | Section ${d.section}` : ''}
                    {d.year ? ` | Year ${d.year}` : ''} | asked {when(d.requestedAt)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => act(() => axios.post(`/api/faculty/devices/${d._id}/approve`), `${d.studentName}'s phone approved.`)}
                    className="flex items-center rounded-lg bg-pvpsit-blue px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    <Check className="mr-1 h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => act(() => axios.delete(`/api/faculty/devices/${d._id}`), 'Request rejected.')}
                    className="flex items-center rounded-lg border border-pvpsit-border px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    <X className="mr-1 h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-pvpsit-border bg-pvpsit-card p-4 shadow-sm" aria-label="Approved phones">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-pvpsit-dark">
            Approved phones <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{approved.length}</span>
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search roll number or name"
              aria-label="Search approved phones"
              className="w-full rounded-lg border border-pvpsit-border bg-slate-50 py-2 pl-9 pr-3 text-xs focus:outline-none focus:border-pvpsit-blue"
            />
          </div>
        </div>
        {approved.length === 0 ? (
          <p className="text-xs text-slate-400">{query ? 'No match.' : 'No phones approved yet.'}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {approved.map((d) => (
              <li key={d._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="text-sm font-bold text-pvpsit-dark">{d.studentName}</div>
                  <div className="text-xs font-semibold text-slate-500">
                    {d.rollNumber}
                    {d.section ? ` | Section ${d.section}` : ''} | approved {when(d.approvedAt)}
                    {d.approvedByName ? ` by ${d.approvedByName}` : ''}
                  </div>
                </div>
                <button
                  onClick={() => setResetting(d)}
                  className="flex items-center rounded-lg border border-pvpsit-border px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reset
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmModal
        isOpen={!!bulk}
        title={bulk?.kind === 'approve' ? `Approve ${bulk.devices.length} phones?` : `Reject ${bulk?.devices.length ?? 0} requests?`}
        message={
          bulk?.kind === 'approve'
            ? `Only approve students you have seen in person. (${sectionSummary(bulk.devices)})`
            : 'These students will have to ask again from their phones.'
        }
        confirmLabel={bulk?.kind === 'approve' ? 'Approve all' : 'Reject all'}
        onConfirm={() => {
          const b = bulk;
          setBulk(null);
          if (!b) return;
          const ids = b.devices.map((d) => d._id);
          act(
            async () => {
              const res = await axios.post(`/api/faculty/devices/${b.kind}-all`, { ids });
              toast.success(b.kind === 'approve' ? `${res.data.data.count} phones approved.` : `${res.data.data.count} requests rejected.`);
            },
            ''
          );
        }}
        onCancel={() => setBulk(null)}
      />

      <ConfirmModal
        isOpen={!!resetting}
        title="Reset this phone?"
        message={`${resetting?.studentName ?? ''} will not be able to mark attendance with the old phone, and can register a new one.`}
        confirmLabel="Reset"
        onConfirm={() => {
          const d = resetting;
          setResetting(null);
          if (d) act(() => axios.delete(`/api/faculty/devices/${d._id}`), 'Phone reset.');
        }}
        onCancel={() => setResetting(null)}
      />
    </div>
  );
};
