import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';

/** Pages tell the header something changed so it does not wait for the next check. */
export const PHONES_CHANGED = 'phones-changed';
export const SESSION_CHANGED = 'session-changed';

const useEvery = (load: () => void, eventName: string, seconds: number, key: string) => {
  useEffect(() => {
    load();
    const timer = setInterval(() => !document.hidden && load(), seconds * 1000);
    window.addEventListener(eventName, load);
    window.addEventListener('focus', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener(eventName, load);
      window.removeEventListener('focus', load);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
};

/** How many student phones are waiting for approval, for the badge. */
export const usePendingPhones = (path: string): number => {
  const [count, setCount] = useState(0);
  const load = useCallback(() => {
    axios
      .get('/api/faculty/devices/count')
      .then((res) => setCount(Number(res.data?.data?.pending) || 0))
      .catch(() => undefined);
  }, []);
  useEvery(load, PHONES_CHANGED, 15, path);
  return count;
};

export interface RunningSession {
  kind: 'class' | 'event';
  title: string;
}

/** The session this faculty member has running right now, if any (a class or an event). */
export const useRunningSession = (path: string): RunningSession | null => {
  const [running, setRunning] = useState<RunningSession | null>(null);
  const load = useCallback(() => {
    Promise.all([
      axios.get('/api/attendance/active').catch(() => null),
      axios.get('/api/custom-attendance/active').catch(() => null)
    ]).then(([regular, custom]) => {
      const r = regular?.data?.data;
      const c = custom?.data?.data;
      if (r) setRunning({ kind: 'class', title: r.subjectId?.shortName || r.subjectId?.subjectName || 'Class' });
      else if (c) setRunning({ kind: 'event', title: c.sessionTitle || 'Event' });
      else setRunning(null);
    });
  }, []);
  useEvery(load, SESSION_CHANGED, 20, path);
  return running;
};
