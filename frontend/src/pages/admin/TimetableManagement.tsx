import React, { useState, useEffect } from 'react';
import { venueOf } from '../../utils/venue';
import { courseTypeOf } from '../../utils/courseType';
import axios from 'axios';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import toast from 'react-hot-toast';
import { 
  Plus, 
  Trash, 
  Pencil,
  Clock, 
  Calendar, 
  User, 
  BookOpen
} from 'lucide-react';
import { getCurrentAcademicYear, getAcademicYearOptions } from '../../utils/academicYear';
import { ConfirmModal } from '../../components/ConfirmModal';
import { SearchSelect } from '../../components/SearchSelect';
import { useCurrentTerm } from '../../hooks/useCurrentTerm';

interface ITimetable {
  _id: string;
  academicYear: string;
  year: number;
  semester: number;
  section: string;
  facultyId: { _id: string; fullName: string; employeeId: string };
  subjectId: { _id: string; subjectName: string; shortName: string; isLaboratory: boolean };
  laboratoryId?: { _id: string; laboratoryName: string };
  venue?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  duration: number;
}

interface IFaculty {
  _id: string;
  fullName: string;
  employeeId: string;
}

interface ISubject {
  _id: string;
  subjectCode?: string;
  year?: number;
  semester?: number;
  subjectName: string;
  shortName: string;
  isLaboratory: boolean;
  courseType?: string;
}

// Time Slots Definitions
const shortSlot = (label: string) => {
  const [from, to] = label.split(' - ');
  const part = (t: string) => ({ h: String(Number(t.split(':')[0])), ap: t.slice(-2) });
  const f = part(from), t = part(to);
  return f.ap === t.ap ? `${f.h}–${t.h} ${t.ap}` : `${f.h} ${f.ap}–${t.h} ${t.ap}`;
};

const TIME_SLOTS = [
  { id: 1, label: '09:00 AM - 10:00 AM', start: '09:00', end: '10:00', value: 60 },
  { id: 2, label: '10:00 AM - 11:00 AM', start: '10:00', end: '11:00', value: 60 },
  { id: 3, label: '11:00 AM - 12:00 PM', start: '11:00', end: '12:00', value: 60 },
  { id: 4, label: '01:00 PM - 02:00 PM', start: '13:00', end: '14:00', value: 60 },
  { id: 5, label: '02:00 PM - 03:00 PM', start: '14:00', end: '15:00', value: 60 },
  { id: 6, label: '03:00 PM - 04:00 PM', start: '15:00', end: '16:00', value: 60 },
  { id: 7, label: '04:00 PM - 05:00 PM', start: '16:00', end: '17:00', value: 60 }
];

const DAYS = [
  { id: 1, name: 'Monday' },
  { id: 2, name: 'Tuesday' },
  { id: 3, name: 'Wednesday' },
  { id: 4, name: 'Thursday' },
  { id: 5, name: 'Friday' },
  { id: 6, name: 'Saturday' }
];

export const TimetableManagement: React.FC = () => {
  const [timetable, setTimetable] = useState<ITimetable[]>([]);
  const [faculties, setFaculties] = useState<IFaculty[]>([]);
  const [subjects, setSubjects] = useState<ISubject[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  // In-app delete confirm states
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [timetableToDelete, setTimetableToDelete] = useState<string | null>(null);

  // Header Filter States
  const [filters, setFilters] = useState({
    academicYear: getCurrentAcademicYear(),
    year: 4,
    semester: 1,
    section: 'S1'
  });
  const { term } = useCurrentTerm();
  // Elective groups of the chosen year and term: each one is a "section" of its own
  const [groups, setGroups] = useState<{ _id: string; name: string; subject: { _id: string } }[]>([]);
  useEffect(() => {
    let live = true;
    axios
      .get('/api/admin/elective-groups', { params: { year: filters.year, semester: filters.semester, academicYear: filters.academicYear } })
      .then((res) => {
        if (!live) return;
        const list = res.data.data || [];
        setGroups(list);
        setFilters((prev) => (/^S\d+$/.test(prev.section) || list.some((g: any) => g.name === prev.section) ? prev : { ...prev, section: 'S1' }));
      })
      .catch(() => live && setGroups([]));
    return () => { live = false; };
  }, [filters.year, filters.semester, filters.academicYear]);
  const activeGroup = groups.find((g) => g.name === filters.section);
  useEffect(() => {
    if (term) setFilters((prev) => ({ ...prev, academicYear: term.academicYear, semester: term.semester }));
  }, [term]);

  // Modal form states
  const [targetCell, setTargetCell] = useState<{ dayId: number; slotId: number } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    dayId: 1,
    facultyId: '',
    subjectId: '',
    venue: '',
    startSlotId: 1,
    endSlotId: 1
  });

  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [tRes, fRes, sRes] = await Promise.all([
        axios.get('/api/admin/timetable'),
        axios.get('/api/admin/faculty'),
        axios.get('/api/admin/subjects')
      ]);

      if (tRes.data.success) setTimetable(tRes.data.data);
      if (fRes.data.success) setFaculties(fRes.data.data);
      if (sRes.data.success) setSubjects(sRes.data.data);
    } catch (err) {
      toast.error('Failed to load timetable parameters.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);
  useRefreshOnFocus(() => fetchData(true));

  const handleDeleteClick = (id: string, e: React.MouseEvent) => {
    e.stopPropagation(); // prevent opening create modal on grid cell click
    setTimetableToDelete(id);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!timetableToDelete) return;
    try {
      const res = await axios.delete(`/api/admin/timetable/${timetableToDelete}`);
      if (res.data.success) {
        toast.success('Timetable entry deleted.');
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete slot.');
      fetchData(); // it may already be gone
    } finally {
      setDeleteModalOpen(false);
      setTimetableToDelete(null);
    }
  };

  const handleOpenCell = (dayId: number, slotId: number) => {
    setTargetCell({ dayId, slotId });
    setEditingId(null);
    setFormData({
      dayId,
      facultyId: faculties[0]?._id || '',
      subjectId: activeGroup?.subject?._id || subjects[0]?._id || '',
      venue: '',
      startSlotId: slotId,
      endSlotId: slotId
    });
    setShowModal(true);
  };

  // Open an existing class so every part of it can be changed
  const handleOpenEntry = (entry: ITimetable) => {
    const startId = TIME_SLOTS.find((t) => t.start === entry.startTime)?.id || 1;
    const endId = TIME_SLOTS.find((t) => t.end === entry.endTime)?.id || startId;
    setTargetCell({ dayId: entry.dayOfWeek, slotId: startId });
    setEditingId(entry._id);
    setFormData({
      dayId: entry.dayOfWeek,
      facultyId: entry.facultyId?._id || '',
      subjectId: entry.subjectId?._id || '',
      venue: venueOf(entry),
      startSlotId: startId,
      endSlotId: endId
    });
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCell) return;

    const startSlot = TIME_SLOTS.find(s => s.id === Number(formData.startSlotId));
    const endSlot = TIME_SLOTS.find(s => s.id === Number(formData.endSlotId));

    if (!startSlot || !endSlot) {
      toast.error('Invalid slot range.');
      return;
    }
    if (!formData.subjectId) {
      toast.error('Choose a subject.');
      return;
    }

    if (startSlot.id > endSlot.id) {
      toast.error('Start slot cannot be after end slot.');
      return;
    }

    // Check if slot range spans across Lunch Break (between Slot 3 [11:00-12:00] and Slot 4 [13:00-14:00])
    if (startSlot.id <= 3 && endSlot.id >= 4) {
      toast.error('Allocations cannot span across the 12:00 PM - 01:00 PM Lunch Break. Please split them into separate morning and afternoon entries.');
      return;
    }

    // The grid shows one class per period, so a longer class must not run into another
    for (let i = startSlot.id; i <= endSlot.id; i++) {
      const slot = TIME_SLOTS.find(ts => ts.id === i)!;
      const taken = getSlotAllocation(Number(formData.dayId), slot, editingId);
      if (taken) {
        toast.error(`${slot.label} already has ${taken.subjectId?.shortName || 'a class'}. Remove it first.`);
        return;
      }
    }

    // Helper to calculate total duration in minutes
    // Lunch break is 12:00 - 13:00 (60 mins) which is skipped if slot crosses it
    let totalDuration = 0;
    for (let i = startSlot.id; i <= endSlot.id; i++) {
      const slot = TIME_SLOTS.find(ts => ts.id === i);
      if (slot) totalDuration += slot.value;
    }

    const payload: any = {
      academicYear: filters.academicYear,
      year: filters.year,
      semester: filters.semester,
      section: filters.section,
      facultyId: formData.facultyId,
      subjectId: formData.subjectId,
      dayOfWeek: Number(formData.dayId),
      startTime: startSlot.start,
      endTime: endSlot.end,
      duration: totalDuration
    };

    // Always sent, so clearing the box removes an old venue
    payload.venue = formData.venue.trim();

    try {
      const res = editingId
        ? await axios.put(`/api/admin/timetable/${editingId}`, payload)
        : await axios.post('/api/admin/timetable', payload);
      if (res.data.success) {
        toast.success(editingId ? 'Timetable slot updated.' : 'Timetable slot added successfully.');
        setShowModal(false);
        fetchData();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || (editingId ? 'Failed to update timetable slot.' : 'Failed to add timetable slot.'));
    }
  };

  // Helper to retrieve matching schedule for a day and standard slot column
  const getSlotAllocation = (dayId: number, slot: typeof TIME_SLOTS[0], ignoreId?: string | null) => {
    return timetable.find(entry => {
      if (
        entry._id !== ignoreId &&
        entry.academicYear === filters.academicYear &&
        entry.year === filters.year &&
        entry.semester === filters.semester &&
        entry.section === filters.section &&
        entry.dayOfWeek === dayId
      ) {
        // Parse database start/end times and check overlap with column slot
        // Columns: 9-10, 10-11, 11-12, 13-14, 14-15, 15-16, 16-17
        const entStartHour = parseInt(entry.startTime.split(':')[0], 10);
        const entEndHour = parseInt(entry.endTime.split(':')[0], 10);
        const slotStartHour = parseInt(slot.start.split(':')[0], 10);

        return slotStartHour >= entStartHour && slotStartHour < entEndHour;
      }
      return false;
    });
  };

  // Subjects of the class being scheduled come first, then the rest
  const subjectOptions = subjects
    .map((s) => ({
      value: s._id,
      label: `${s.subjectName} (${s.shortName})${` [${courseTypeOf(s)==='CORE'?'Core':courseTypeOf(s)}]`}`,
      keywords: `${s.subjectCode || ''} ${s.shortName}`,
      hint: s.subjectCode,
      mine: s.year === filters.year && s.semester === filters.semester
    }))
    .sort((a, b) => Number(b.mine) - Number(a.mine));

  return (
    <div className="space-y-6">
      
      {/* HEADING AND FILTERS ON ONE ROW */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-pvpsit-border pb-4">
        <h1 className="text-2xl font-bold text-pvpsit-blue">Timetable Scheduler</h1>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[9rem]">
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Academic Year</label>
            <select
              aria-label="Academic year"
              className="w-full px-3 py-1.5 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
              value={filters.academicYear}
              onChange={(e) => setFilters({ ...filters, academicYear: e.target.value })}
            >
              {getAcademicYearOptions().map((ay) => (
                <option key={ay} value={ay}>{ay}</option>
              ))}
            </select>
          </div>
          <div className="min-w-[9rem]">
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Class Year</label>
            <select
              className="w-full px-3 py-1.5 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
              value={filters.year}
              onChange={(e) => setFilters({ ...filters, year: Number(e.target.value) })}
            >
              <option value={2}>II Year (Sophomores)</option>
              <option value={3}>III Year (Juniors)</option>
              <option value={4}>IV Year (Seniors)</option>
            </select>
          </div>
          <div className="min-w-[9rem]">
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Semester</label>
            <select
              className="w-full px-3 py-1.5 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
              value={filters.semester}
              onChange={(e) => setFilters({ ...filters, semester: Number(e.target.value) })}
            >
              <option value={1}>Semester 1</option>
              <option value={2}>Semester 2</option>
            </select>
          </div>
          <div className="min-w-[9rem]">
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Section Group</label>
            <select
              className="w-full px-3 py-1.5 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
              value={filters.section}
              onChange={(e) => setFilters({ ...filters, section: e.target.value })}
            >
              <option value="S1">Section 1</option>
              <option value="S2">Section 2</option>
              <option value="S3">Section 3</option>
              <option value="S4">Section 4</option>
              {groups.length > 0 && (
                <optgroup label="Electives">
                  {groups.map((g) => (
                    <option key={g._id} value={g.name}>{g.name}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>
      </div>

      {term && (term.academicYear !== filters.academicYear || term.semester !== filters.semester) && (
        <p className="text-xs font-semibold text-amber-700">
          You are viewing a term other than the current one ({term.academicYear}, Semester {term.semester}). Faculty do not see these classes today.
        </p>
      )}

      {/* WEEKLY GRID LAYOUT */}
      <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-12 flex flex-col items-center">
            <div className="w-10 h-10 border-4 border-pvpsit-blue border-t-transparent rounded-full animate-spin mb-4"></div>
            <p className="text-sm text-slate-500 font-semibold">Generating scheduler grid...</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-center border-collapse border border-slate-200">
              <thead className="bg-slate-50 text-slate-600 font-semibold text-xs">
                <tr className="divide-x divide-slate-200 border-b border-slate-200">
                  <th className="px-3 py-4 w-28 text-left bg-slate-100">Day</th>
                  {TIME_SLOTS.map((ts, idx) => (
                    <React.Fragment key={ts.id}>
                      {idx === 3 && <th className="px-2 py-4 bg-slate-100 w-24 whitespace-nowrap" aria-label="12:00 PM - 01:00 PM">12–1 PM</th>}
                      <th className="px-4 py-3 min-w-[110px] whitespace-nowrap" aria-label={ts.label}>{shortSlot(ts.label)}</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {DAYS.map(day => (
                  <tr key={day.id} className="divide-x divide-slate-200 hover:bg-slate-50/20">
                    {/* Day label */}
                    <td className="px-3 py-6 font-bold text-pvpsit-dark text-left bg-slate-50">{day.name}</td>
                    
                    {/* Time slots mapping */}
                    {TIME_SLOTS.map((ts, idx) => {
                      const entry = getSlotAllocation(day.id, ts);
                      
                      // Check if this slot represents the starting point of an allocation card
                      const isStart = entry && entry.startTime === ts.start;

                      const elements: React.ReactNode[] = [];

                      // Add Lunch Break column
                      if (idx === 3) {
                        elements.push(
                          <td key={`lunch-${day.id}`} className="bg-slate-100/60 font-semibold text-[10px] text-slate-400 select-none cursor-not-allowed">
                            LUNCH BREAK
                          </td>
                        );
                      }

                      if (entry) {
                        if (isStart) {
                          // Compute columns span based on times
                          const startId = TIME_SLOTS.find(t => t.start === entry.startTime)?.id || 1;
                          const endId = TIME_SLOTS.find(t => t.end === entry.endTime)?.id || 1;
                          const colSpan = endId - startId + 1;

                          elements.push(
                            <td
                              key={ts.id}
                              colSpan={colSpan}
                              className="p-1.5"
                            >
                              <div
                                data-testid="timetable-entry"
                                onClick={() => handleOpenEntry(entry)}
                                className={`group relative p-2.5 rounded-lg border text-left shadow-sm flex flex-col justify-between h-20 transition-all cursor-pointer hover:shadow-md ${
                                entry.subjectId?.isLaboratory 
                                  ? 'bg-amber-50/80 border-amber-200 text-amber-900' 
                                  : 'bg-blue-50/80 border-blue-200 text-pvpsit-blue'
                              }`}>
                                <div className="space-y-1">
                                  <div className="font-bold flex items-center justify-between">
                                    <span className="truncate flex items-center">
                                      <BookOpen className="w-3.5 h-3.5 mr-1 text-slate-400 shrink-0" />
                                      {entry.subjectId?.shortName || 'Subject'}
                                    </span>
                                    <span className="flex items-center shrink-0">
                                    <button
                                      onClick={(e) => { e.stopPropagation(); handleOpenEntry(entry); }}
                                      className="p-1 text-slate-400 hover:text-pvpsit-blue rounded hover:bg-white/70 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity"
                                      title="Edit this class"
                                      aria-label="Edit this class"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <button
                                      onClick={(e) => handleDeleteClick(entry._id, e)}
                                      className="p-1 text-slate-400 hover:text-pvpsit-danger rounded hover:bg-white/70 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity"
                                      title="Remove allocation"
                                    >
                                      <Trash className="w-3 h-3" />
                                    </button>
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-semibold text-slate-600 flex items-center truncate">
                                    <User className="w-3 h-3 mr-1 text-slate-400 shrink-0" />
                                    {entry.facultyId?.fullName}
                                  </div>
                                </div>
                                
                                {venueOf(entry) && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 bg-white border border-amber-200 rounded self-start truncate mt-1">
                                    {venueOf(entry)}
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        }
                        // Overlapping cells of spanned entries are skipped in colSpan rendering
                      } else {
                        // Render empty cell
                        elements.push(
                          <td
                            key={ts.id}
                            onClick={() => handleOpenCell(day.id, ts.id)}
                            className="p-2 cursor-pointer hover:bg-blue-50/40 group transition-all"
                          >
                            <div className="h-16 border border-dashed border-slate-200 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 text-slate-400 font-bold hover:border-pvpsit-blue/50 hover:text-pvpsit-blue">
                              <Plus className="w-4 h-4" />
                            </div>
                          </td>
                        );
                      }

                      return elements;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CREATE SLOT ALLOCATION MODAL */}
      {showModal && targetCell && (
        <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="w-full max-w-lg bg-white rounded-xl border border-pvpsit-border shadow-md overflow-hidden">
            <div className="px-6 py-4 border-b border-pvpsit-border flex items-center justify-between">
              <h3 className="font-bold text-pvpsit-blue flex items-center text-sm">
                <Calendar className="w-4 h-4 mr-2" />
                {editingId ? 'Edit Class Slot' : 'Assign Class Allocation Slot'}
              </h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Target Section Group</label>
                  <input
                    type="text"
                    disabled
                    className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-100 font-semibold"
                    value={`Year ${filters.year} Sem ${filters.semester} - ${activeGroup ? `Elective ${filters.section}` : `Section ${filters.section}`}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Academic Year</label>
                  <input
                    type="text"
                    disabled
                    className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-100 font-semibold"
                    value={filters.academicYear}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="tt-day">Day *</label>
                <select
                  id="tt-day"
                  className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                  value={formData.dayId}
                  onChange={(e) => setFormData({ ...formData, dayId: Number(e.target.value) })}
                >
                  {DAYS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="tt-subject">Select Subject *</label>
                <SearchSelect
                  id="tt-subject"
                  testId="subject-search"
                  placeholder="Type a subject name or code..."
                  disabled={!!activeGroup}
                  value={formData.subjectId}
                  onChange={(id) => setFormData({ ...formData, subjectId: id })}
                  options={subjectOptions}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="tt-faculty">Assigned Faculty Member *</label>
                  <select
                    id="tt-faculty"
                    required
                    className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                    value={formData.facultyId}
                    onChange={(e) => setFormData({ ...formData, facultyId: e.target.value })}
                  >
                    {faculties.map(f => (
                      <option key={f._id} value={f._id}>
                        {f.fullName} ({f.employeeId})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="tt-venue">Venue (Optional)</label>
                  <input
                    id="tt-venue"
                    type="text"
                    maxLength={80}
                    placeholder="e.g. Room 204 or CSE Lab 2"
                    className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                    value={formData.venue}
                    onChange={(e) => setFormData({ ...formData, venue: e.target.value })}
                  />
                </div>
              </div>

              {/* SLOT RANGE SELECTOR FOR LAB COMBINATIONS */}
              <div className="p-4 bg-slate-50 border border-slate-100 rounded-lg space-y-3">
                <div className="font-semibold text-slate-500 text-xs flex items-center">
                  <Clock className="w-4 h-4 mr-1 text-pvpsit-blue" /> Choose Allocation Slot Range
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1" htmlFor="tt-start">Start Time Slot</label>
                    <select
                      id="tt-start"
                      className="w-full px-3 py-1.5 text-xs border border-pvpsit-border rounded bg-white"
                      value={formData.startSlotId}
                      onChange={(e) => { const v = Number(e.target.value); setFormData({ ...formData, startSlotId: v, endSlotId: Math.max(formData.endSlotId, v) }); }}
                    >
                      {TIME_SLOTS.map(ts => (
                        <option key={ts.id} value={ts.id}>{ts.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1" htmlFor="tt-end">End Time Slot</label>
                    <select
                      id="tt-end"
                      className="w-full px-3 py-1.5 text-xs border border-pvpsit-border rounded bg-white"
                      value={formData.endSlotId}
                      onChange={(e) => setFormData({ ...formData, endSlotId: Number(e.target.value) })}
                    >
                      {TIME_SLOTS.filter(ts => ts.id >= formData.startSlotId).map(ts => (
                        <option key={ts.id} value={ts.id}>{ts.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
                
                <p className="text-[10px] text-slate-400 font-medium">
                  * Select contiguous slots (e.g. 09:00 AM - 12:00 PM) to schedule multi-hour laboratory sessions.
                </p>
              </div>

              <div className="px-6 py-4 border-t border-pvpsit-border flex items-center justify-end space-x-3 -mx-6 -mb-6 bg-slate-50 mt-6">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg"
                >
                  {editingId ? 'Save Changes' : 'Assign to Grid'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IN-APP CONFIRMATION MODAL */}
      <ConfirmModal
        isOpen={deleteModalOpen}
        title="Confirm Timetable Deletion"
        message="Are you sure you want to remove this timetable slot allocation? Associated faculty classes for this session will be cancelled."
        onConfirm={handleConfirmDelete}
        onCancel={() => { setDeleteModalOpen(false); setTimetableToDelete(null); }}
      />
    </div>
  );
};
