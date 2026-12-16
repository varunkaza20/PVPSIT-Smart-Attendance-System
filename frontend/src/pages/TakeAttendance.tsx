import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useSearchParams } from 'react-router-dom';
import { GraduationCap, CalendarDays } from 'lucide-react';
import { RegularAttendance } from './RegularAttendance';
import { CustomAttendance } from './CustomAttendance';
import { SESSION_CHANGED } from '../hooks/useHeaderStatus';

type Kind = 'class' | 'event';

/**
 * One place to start attendance. A class comes from the timetable; an event
 * (workshop, training, seminar) is a list you choose. The switch hides while a session is running.
 */
export const TakeAttendance: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const asked = params.get('type');
  const [kind, setKind] = useState<Kind | null>(asked === 'event' ? 'event' : asked === 'class' ? 'class' : null);
  const [running, setRunning] = useState(false);

  // With no choice in the address, open the one that is running, or the class page
  useEffect(() => {
    if (kind) return;
    let live = true;
    axios
      .get('/api/custom-attendance/active')
      .then((res) => live && setKind(res.data?.data ? 'event' : 'class'))
      .catch(() => live && setKind('class'));
    return () => {
      live = false;
    };
  }, [kind]);

  // The header buttons link to ?type=..., so follow the address when it changes
  useEffect(() => {
    if (asked === 'event' || asked === 'class') setKind(asked);
  }, [asked]);

  const choose = (next: Kind) => {
    setKind(next);
    setParams({ type: next }, { replace: true });
  };

  const onActiveChange = (active: boolean) => {
    setRunning(active);
    window.dispatchEvent(new Event(SESSION_CHANGED));
  };

  if (!kind) return null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {!running && (
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 border-b border-pvpsit-border pb-4">
          <h1 className="text-2xl font-bold text-pvpsit-blue">Take Attendance</h1>
          <div role="tablist" aria-label="What are you taking attendance for?" className="inline-flex overflow-hidden rounded-xl border border-pvpsit-border bg-white p-1 shadow-sm">
            {([
              ['class', 'A class', <GraduationCap key="c" className="h-4 w-4" />],
              ['event', 'An event', <CalendarDays key="e" className="h-4 w-4" />]
            ] as const).map(([id, label, icon]) => (
              <button
                key={id}
                role="tab"
                aria-selected={kind === id}
                onClick={() => choose(id)}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 text-left transition-colors ${
                  kind === id ? 'bg-pvpsit-blue text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {icon}
                <span className="text-sm font-bold leading-tight">{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1">
        {kind === 'class' ? <RegularAttendance onActiveChange={onActiveChange} /> : <CustomAttendance onActiveChange={onActiveChange} />}
      </div>
    </div>
  );
};
