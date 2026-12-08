import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';

/**
 * Label filter for one session's roster. Filtering happens here in the browser,
 * so live scan updates keep flowing while a filter is on. It never changes
 * attendance; it only decides who is shown.
 */
export const useLabelFilter = (sessionId: string | undefined, rollNumbers: string[]) => {
  const [labelsByRoll, setLabelsByRoll] = useState<Record<string, string[]>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const rosterKey = rollNumbers.join(',');

  const load = useCallback(async () => {
    if (!rosterKey) {
      setLabelsByRoll({});
      return;
    }
    try {
      const res = await axios.post('/api/labels/lookup', { rollNumbers: rosterKey.split(',') });
      setLabelsByRoll(res.data.data);
    } catch {
      toast.error('Could not load student labels.', { id: 'labels-load' });
    }
  }, [rosterKey]);

  useEffect(() => {
    load();
    // Pick up labels the admin changed while this screen was open elsewhere
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  useEffect(() => { setPicked([]); }, [sessionId]);

  /** Labels held by at least one student in this session, with how many hold each */
  const options = useMemo(() => {
    const counts = new Map<string, number>();
    for (const roll of rosterKey.split(',')) {
      for (const label of labelsByRoll[roll] || []) counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
  }, [labelsByRoll, rosterKey]);

  const selected = useMemo(() => picked.filter((p) => options.some((o) => o.name === p)), [picked, options]);

  const toggle = (label: string) =>
    setPicked((prev) => (prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]));

  return {
    labelsByRoll,
    options,
    selected,
    active: selected.length > 0,
    toggle,
    clear: () => setPicked([]),
    /** Students with any of the selected labels (everyone when none is selected) */
    apply: <T extends { rollNumber: string }>(records: T[]): T[] => filterByLabels(records, labelsByRoll, selected),
    /** Names are tagged only when two or more labels are selected */
    badgesFor: (rollNumber: string): string[] => badgesFor(rollNumber, labelsByRoll, selected)
  };
};

export const filterByLabels = <T extends { rollNumber: string }>(
  records: T[],
  labelsByRoll: Record<string, string[]>,
  selected: string[]
): T[] =>
  selected.length
    ? records.filter((r) => (labelsByRoll[r.rollNumber] || []).some((l) => selected.includes(l)))
    : records;

export const badgesFor = (rollNumber: string, labelsByRoll: Record<string, string[]>, selected: string[]): string[] =>
  selected.length > 1 ? (labelsByRoll[rollNumber] || []).filter((l) => selected.includes(l)) : [];

export const countStatuses = (records: { status: string }[]) => ({
  total: records.length,
  present: records.filter((r) => r.status === 'PRESENT').length,
  absent: records.filter((r) => r.status === 'ABSENT').length,
  away: records.filter((r) => r.status === 'AWAY').length
});
