/** The college's current period, e.g. { academicYear: '2026-27', semester: 2 }. */
export interface Term {
  academicYear: string;
  semester: number;
}

export const isAcademicYear = (value: unknown): value is string => {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})$/.exec(value) : null;
  return !!m && Number(m[2]) === (Number(m[1]) + 1) % 100;
};

export const isSemester = (value: unknown): value is number => value === 1 || value === 2;

const formatAcademicYear = (startYear: number) => `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;

/** Calendar fallback (June to May), used only until an admin has set the current term. */
export const academicYearFromDate = (date: Date = new Date()): string =>
  formatAcademicYear(date.getMonth() >= 5 ? date.getFullYear() : date.getFullYear() - 1);

/** Sem 1 -> Sem 2 of the same year; Sem 2 -> Sem 1 of the next academic year. */
export const nextTerm = (term: Term): Term =>
  term.semester === 1
    ? { academicYear: term.academicYear, semester: 2 }
    : { academicYear: formatAcademicYear(Number(term.academicYear.slice(0, 4)) + 1), semester: 1 };

export const termFromSettings = (s: { currentAcademicYear?: string; currentSemester?: number }): Term | null =>
  s.currentAcademicYear && s.currentSemester
    ? { academicYear: s.currentAcademicYear, semester: s.currentSemester }
    : null;

export interface StudentPosition {
  year: number;
  semester: number;
  isActive: boolean;
  graduatedIn?: string;
}

export type MoveOutcome = 'ADVANCE' | 'GRADUATE' | 'DETAINED' | 'WAITING';

/**
 * What happens to one active student when the college leaves `term`.
 *  - WAITING: not studying this semester (detained earlier); stays put until it comes round again
 *  - DETAINED: repeats this semester, so also stays put
 */
export const planMove = (
  student: StudentPosition,
  term: Term,
  detained: boolean
): { outcome: MoveOutcome; after: StudentPosition } => {
  const stay: StudentPosition = {
    year: student.year,
    semester: student.semester,
    isActive: student.isActive,
    graduatedIn: student.graduatedIn
  };
  if (student.semester !== term.semester) return { outcome: 'WAITING', after: stay };
  if (detained) return { outcome: 'DETAINED', after: stay };
  if (student.semester === 1) return { outcome: 'ADVANCE', after: { ...stay, semester: 2 } };
  if (student.year < 4) return { outcome: 'ADVANCE', after: { ...stay, year: student.year + 1, semester: 1 } };
  return { outcome: 'GRADUATE', after: { ...stay, isActive: false, graduatedIn: term.academicYear } };
};
