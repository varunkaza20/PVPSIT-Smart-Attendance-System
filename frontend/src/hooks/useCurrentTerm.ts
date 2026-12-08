import { useEffect, useState } from 'react';
import axios from 'axios';

export interface Term {
  academicYear: string;
  semester: number;
}

/** The college's current term. `term` stays null if an admin has not set it yet. */
export function useCurrentTerm() {
  const [state, setState] = useState<{ term: Term | null; loaded: boolean }>({ term: null, loaded: false });

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/settings')
      .then((res) => {
        const s = res.data.data;
        const term = s?.currentAcademicYear && s?.currentSemester
          ? { academicYear: s.currentAcademicYear, semester: s.currentSemester }
          : null;
        if (!cancelled) setState({ term, loaded: true });
      })
      .catch(() => {
        if (!cancelled) setState({ term: null, loaded: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
