import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { changedFields } from '../../utils/changedFields';
import toast from 'react-hot-toast';
import { Pencil, Trash, Plus, ShieldAlert } from 'lucide-react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { ElectiveStudents } from '../../components/ElectiveStudents';

import { CourseType, COURSE_TYPES, courseTypeOf } from '../../utils/courseType';
import { SubCrumb } from '../../components/HeaderCrumb';

interface ISubject {
  _id: string;
  subjectCode: string;
  subjectName: string;
  shortName: string;
  year: number;
  semester: number;
  department: string;
  isLaboratory: boolean;
  courseType?: CourseType;
  credits: number;
}

export const SubjectManagement: React.FC = () => {
  const [subjects, setSubjects] = useState<ISubject[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Simple filters above the list
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [semFilter, setSemFilter] = useState('');
  const [tab, setTab] = useState<'CORE' | 'ELECTIVES' | 'LAB'>('CORE');

  // Students linked to each PE / OE subject this term, and the subject whose list is open
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [studentsFor, setStudentsFor] = useState<ISubject | null>(null);

  // In-app delete modal states
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [subjectToDelete, setSubjectToDelete] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    subjectCode: '',
    subjectName: '',
    shortName: '',
    year: 4,
    semester: 1,
    department: 'CSE',
    courseType: 'CORE' as CourseType,
    credits: 3
  });

  const openedWith = useRef<any>(null);

  const fetchSubjects = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [res, groups] = await Promise.all([
        axios.get('/api/admin/subjects'),
        axios.get('/api/admin/elective-groups').catch(() => ({ data: { data: [] } }))
      ]);
      if (res.data.success) {
        setSubjects(res.data.data);
      }
      const byId: Record<string, number> = {};
      for (const g of groups.data.data || []) if (g.subject?._id) byId[g.subject._id] = g.count;
      setCounts(byId);
    } catch (err) {
      toast.error('Failed to load subjects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSubjects();
  }, []);
  // Show changes other administrators made while this tab was in the background
  useRefreshOnFocus(() => fetchSubjects(true));

  const handleOpenCreate = () => {
    setEditingId(null);
    setFormData({
      subjectCode: '',
      subjectName: '',
      shortName: '',
      year: 4,
      semester: 1,
      department: 'CSE',
      // a new subject starts in the type of the tab being viewed
      courseType: (tab === 'ELECTIVES' ? 'PE' : tab) as CourseType,
      credits: 3
    });
    setShowModal(true);
  };

  const handleOpenEdit = (sub: ISubject) => {
    setEditingId(sub._id);
    const values = {
      subjectCode: sub.subjectCode,
      subjectName: sub.subjectName,
      shortName: sub.shortName,
      year: sub.year,
      semester: sub.semester,
      department: sub.department,
      courseType: courseTypeOf(sub),
      credits: sub.credits
    };
    openedWith.current = values;
    setFormData(values as typeof formData);
    setShowModal(true);
  };

  const shown = subjects.filter((s) => {
    if (yearFilter && String(s.year) !== yearFilter) return false;
    if (semFilter && String(s.semester) !== semFilter) return false;
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const text = `${s.subjectCode} ${s.subjectName} ${s.shortName}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const filtering = !!(search.trim() || yearFilter || semFilter);
  const clearFilters = () => { setSearch(''); setYearFilter(''); setSemFilter(''); };

  const handleDeleteClick = (id: string) => {
    setSubjectToDelete(id);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!subjectToDelete) return;
    try {
      const res = await axios.delete(`/api/admin/subjects/${subjectToDelete}`);
      if (res.data.success) {
        toast.success('Subject deactivated.');
        fetchSubjects();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to deactivate subject.');
    } finally {
      setDeleteModalOpen(false);
      setSubjectToDelete(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        const res = await axios.put(`/api/admin/subjects/${editingId}`, changedFields(openedWith.current, formData));
        if (res.data.success) {
          toast.success('Subject updated.');
          setShowModal(false);
          fetchSubjects();
        }
      } else {
        const res = await axios.post('/api/admin/subjects', formData);
        if (res.data.success) {
          toast.success('Subject created.');
          setShowModal(false);
          fetchSubjects();
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed.');
    }
  };

  const inTab = (s: ISubject, t: 'CORE' | 'ELECTIVES' | 'LAB') => (t === 'ELECTIVES' ? ['PE', 'OE'].includes(courseTypeOf(s)) : courseTypeOf(s) === t);
  const byTerm = (a: ISubject, b: ISubject) => a.year - b.year || a.semester - b.semester || a.subjectCode.localeCompare(b.subjectCode);
  const inThisTab = shown.filter((s) => inTab(s, tab)).sort(byTerm);
  const TABS: { key: 'CORE' | 'ELECTIVES' | 'LAB'; label: string }[] = [
    { key: 'CORE', label: 'Core' },
    { key: 'ELECTIVES', label: 'Electives' },
    { key: 'LAB', label: 'Labs' }
  ];

  // Core and Labs are listed under Year and Semester headings; Electives under PE and OE headings
  const sections: { key: string; title: string; list: ISubject[]; electives: boolean }[] =
    tab === 'ELECTIVES'
      ? [
          { key: 'PE', title: 'Professional Electives (PE)', list: inThisTab.filter((s) => courseTypeOf(s) === 'PE'), electives: true },
          { key: 'OE', title: 'Open Electives (OE)', list: inThisTab.filter((s) => courseTypeOf(s) === 'OE'), electives: true }
        ]
      : Array.from(new Set(inThisTab.map((s) => `${s.year}-${s.semester}`))).map((k) => {
          const [y, se] = k.split('-');
          return { key: k, title: `Year ${y} · Semester ${se}`, list: inThisTab.filter((s) => `${s.year}-${s.semester}` === k), electives: false };
        });

  const renderTable = (list: ISubject[], electives: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] table-fixed text-left border-collapse text-sm">
        <thead className="bg-slate-50 border-y border-pvpsit-border text-slate-600 font-semibold">
          <tr>
            <th className="px-6 py-3 w-36">Code</th>
            <th className="px-6 py-3">Subject Name</th>
            <th className="px-6 py-3 w-36">Acronym</th>
            {electives && <th className="px-6 py-3 w-40 whitespace-nowrap">Year/Sem</th>}
            <th className="px-6 py-3 w-24">Credits</th>
            {electives && <th className="px-6 py-3 w-40">Students</th>}
            <th className="px-6 py-3 w-28 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-pvpsit-border">
          {list.map((sub) => (
            <tr key={sub._id} className="hover:bg-slate-50/50 transition-colors">
              <td className="px-6 py-3 font-semibold text-pvpsit-dark">{sub.subjectCode}</td>
              <td className="px-6 py-3 font-medium">{sub.subjectName}</td>
              <td className="px-6 py-3 text-slate-600">{sub.shortName}</td>
              {electives && <td className="px-6 py-3 whitespace-nowrap">Year {sub.year} / Sem {sub.semester}</td>}
              <td className="px-6 py-3 font-medium">{sub.credits}</td>
              {electives && (
                <td className="px-6 py-3">
                  <button
                    type="button"
                    onClick={() => setStudentsFor(sub)}
                    aria-label={`Students of ${sub.shortName}`}
                    className="px-2.5 py-1 rounded-lg border border-pvpsit-border text-xs font-semibold text-pvpsit-blue hover:bg-slate-50 whitespace-nowrap"
                  >
                    {counts[sub._id] ? `${counts[sub._id]} students` : 'Add students'}
                  </button>
                </td>
              )}
              <td className="px-6 py-3 text-right space-x-2 whitespace-nowrap">
                <button aria-label={`Edit ${sub.shortName}`} onClick={() => handleOpenEdit(sub)} className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-pvpsit-blue rounded transition-colors inline-flex">
                  <Pencil className="w-4 h-4" />
                </button>
                <button aria-label={`Delete ${sub.shortName}`} onClick={() => handleDeleteClick(sub._id)} className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-pvpsit-danger rounded transition-colors inline-flex">
                  <Trash className="w-4 h-4" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-6">
      <SubCrumb label={({ CORE: '', ELECTIVES: 'Electives', LAB: 'Labs' } as Record<string, string>)[tab]} />
      <div className="flex items-center justify-between border-b border-pvpsit-border pb-4">
        <div>
          <h1 className="text-2xl font-bold text-pvpsit-blue">Subject Management</h1>
        </div>
        <button
          onClick={handleOpenCreate}
          className="flex items-center px-4 py-2.5 bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4 mr-2" />
          Add Subject
        </button>
      </div>

      {!loading && subjects.length > 0 && (
        <>
          <div role="tablist" aria-label="Subject type" className="flex gap-1 border-b border-pvpsit-border" data-testid="subject-tabs">
            {TABS.map((t) => {
              const n = shown.filter((s) => inTab(s, t.key)).length;
              const on = tab === t.key;
              return (
                <button
                  key={t.key}
                  role="tab"
                  type="button"
                  aria-selected={on}
                  data-testid={`tab-${t.key.toLowerCase()}`}
                  onClick={() => setTab(t.key)}
                  className={`px-5 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors ${on ? 'border-pvpsit-blue text-pvpsit-blue' : 'border-transparent text-slate-500 hover:text-pvpsit-dark'}`}
                >
                  {t.label} <span className={`ml-1 text-xs ${on ? 'text-pvpsit-blue' : 'text-slate-400'}`}>{n}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2" data-testid="subject-filters">
            <input
              type="search"
              aria-label="Search subjects"
              placeholder="Search by code, name or acronym..."
              className="flex-1 min-w-[12rem] px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-white focus:outline-none"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select aria-label="Year" className="px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-white" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
              <option value="">All years</option>
              <option value="1">Year 1</option>
              <option value="2">Year 2</option>
              <option value="3">Year 3</option>
              <option value="4">Year 4</option>
            </select>
            <select aria-label="Semester" className="px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-white" value={semFilter} onChange={(e) => setSemFilter(e.target.value)}>
              <option value="">Both semesters</option>
              <option value="1">Sem 1</option>
              <option value="2">Sem 2</option>
            </select>
            {filtering && (
              <button type="button" onClick={clearFilters} className="px-3 py-2 text-sm font-semibold text-pvpsit-blue hover:underline">Clear</button>
            )}
            <span className="text-xs text-slate-500 font-semibold ml-auto" data-testid="subject-count">
              {filtering ? `${shown.length} of ${subjects.length}` : `${subjects.length}`} subjects
            </span>
          </div>
        </>
      )}

      {loading ? (
        <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-12 flex flex-col items-center">
          <div className="w-10 h-10 border-4 border-pvpsit-blue border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-sm text-slate-500">Loading syllabus list...</p>
        </div>
      ) : subjects.length === 0 ? (
        <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-12 text-center text-slate-500">
          <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-medium">No subjects configured yet.</p>
        </div>
      ) : inThisTab.length === 0 && tab !== 'ELECTIVES' ? (
        <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-10 text-center text-sm text-slate-500" data-testid="empty-tab">
          {filtering ? 'No subjects match.' : `No ${tab === 'LAB' ? 'lab' : 'core'} subjects yet.`}{' '}
          {filtering && <button type="button" onClick={clearFilters} className="text-pvpsit-blue font-semibold hover:underline">Clear filters</button>}
        </div>
      ) : (
        <div className="space-y-5">
          {sections.map((sec) => (
            <section key={sec.key} data-testid={`section-${sec.key}`} className="bg-pvpsit-card rounded-xl border border-pvpsit-border overflow-hidden">
              <h2 className="px-6 py-3 text-sm font-bold text-pvpsit-blue flex items-center justify-between">
                <span>{sec.title}</span>
                <span className="text-xs font-semibold text-slate-400">{sec.list.length}</span>
              </h2>
              {sec.list.length === 0 ? (
                <p className="px-6 py-5 border-t border-pvpsit-border text-sm text-slate-400">
                  {filtering ? 'No subjects match.' : 'None yet.'}
                </p>
              ) : (
                renderTable(sec.list, sec.electives)
              )}
            </section>
          ))}
        </div>
      )}

      {studentsFor && (
        <ElectiveStudents
          subject={{ _id: studentsFor._id, subjectName: studentsFor.subjectName, shortName: studentsFor.shortName, courseType: courseTypeOf(studentsFor) }}
          onClose={() => setStudentsFor(null)}
          onSaved={() => fetchSubjects(true)}
        />
      )}

      {/* CREATE/EDIT MODAL */}
      {showModal && (
        <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="w-full max-w-lg bg-white rounded-xl border border-pvpsit-border shadow-md overflow-hidden">
            <div className="px-6 py-4 border-b border-pvpsit-border flex items-center justify-between">
              <h3 className="font-bold text-pvpsit-blue">
                {editingId ? 'Edit Subject Info' : 'Add New Subject'}
              </h3>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Subject Code *</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingId}
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={formData.subjectCode}
                    onChange={(e) => setFormData({ ...formData, subjectCode: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Short Acronym *</label>
                  <input
                    type="text"
                    required
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    placeholder="e.g. CNS / DS"
                    value={formData.shortName}
                    onChange={(e) => setFormData({ ...formData, shortName: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Subject Name *</label>
                <input
                  type="text"
                  required
                  className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                  value={formData.subjectName}
                  onChange={(e) => setFormData({ ...formData, subjectName: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Year *</label>
                  <select
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={formData.year}
                    onChange={(e) => setFormData({ ...formData, year: Number(e.target.value) })}
                  >
                    <option value={2}>II Year</option>
                    <option value={3}>III Year</option>
                    <option value={4}>IV Year</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Semester *</label>
                  <select
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={formData.semester}
                    onChange={(e) => setFormData({ ...formData, semester: Number(e.target.value) })}
                  >
                    <option value={1}>Sem 1</option>
                    <option value={2}>Sem 2</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Credits *</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={formData.credits}
                    onChange={(e) => setFormData({ ...formData, credits: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Department *</label>
                  <select
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                  >
                    <option value="CSE">CSE</option>
                    <option value="ECE">ECE</option>
                    <option value="EEE">EEE</option>
                    <option value="IT">IT</option>
                    <option value="ME">ME</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1" htmlFor="subject-category">Course Type</label>
                  <select
                    id="subject-category"
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={formData.courseType}
                    onChange={(e) => setFormData({ ...formData, courseType: e.target.value as CourseType })}
                  >
                    {COURSE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.title}</option>)}
                  </select>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-pvpsit-border flex items-center justify-end space-x-3 -mx-6 -mb-6 bg-slate-50 mt-6">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg"
                >
                  {editingId ? 'Save Updates' : 'Add Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={deleteModalOpen}
        title="Confirm Subject Deactivation"
        message="Are you sure you want to deactivate this subject? It will no longer be available to schedule in the timetables."
        onConfirm={handleConfirmDelete}
        onCancel={() => { setDeleteModalOpen(false); setSubjectToDelete(null); }}
      />
    </div>
  );
};
