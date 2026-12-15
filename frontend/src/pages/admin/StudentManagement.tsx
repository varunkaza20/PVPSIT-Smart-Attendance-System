import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { changedFields } from '../../utils/changedFields';
import toast from 'react-hot-toast';
import { Upload, Trash, Pencil, Users, ShieldAlert, Plus, Ban, Tag } from 'lucide-react';
import { BlockListTab } from './BlockListTab';
import { ImportTab } from './ImportTab';
import { WorkshopGroupsTab } from './WorkshopGroupsTab';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useCurrentTerm } from '../../hooks/useCurrentTerm';
import { LabelBadges } from '../../components/Labels';
import { LabelsTab } from './LabelsTab';
import { changeLabel, ILabel } from './labelApi';

interface IStudent {
  _id: string;
  rollNumber: string;
  firstName: string;
  lastName: string;
  fullName: string;
  section: string;
  year: number;
  semester: number;
  department: string;
  regulation: string;
  admissionYear: number;
  labels?: string[];
}

export const StudentManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'roster' | 'bulk-import' | 'custom-list' | 'block-list' | 'labels'>('roster');
  const { term } = useCurrentTerm();
  const [students, setStudents] = useState<IStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({
    year: 4,
    section: 'S1'
  });

  // Delete modal states
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [studentToDelete, setStudentToDelete] = useState<string | null>(null);

  // Edit Student states
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<IStudent | null>(null);
  const [editForm, setEditForm] = useState({
    firstName: '',
    lastName: '',
    section: '',
    year: 4,
    semester: 1,
    department: 'CSE',
    regulation: 'PVPS19',
    labels: [] as string[]
  });
  const [newLabel, setNewLabel] = useState('');

  // Labels
  const [allLabels, setAllLabels] = useState<ILabel[]>([]);
  const [ticked, setTicked] = useState<string[]>([]); // roll numbers
  const [bulkLabel, setBulkLabel] = useState('');

  const openedWith = useRef<any>(null);

  const fetchStudents = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await axios.get('/api/admin/students', { params: filters });
      if (res.data.success) {
        setStudents(res.data.data);
      }
    } catch (err) {
      toast.error('Failed to load students list.');
    } finally {
      setLoading(false);
    }
  };

  const fetchLabels = async () => {
    try {
      const res = await axios.get('/api/labels');
      setAllLabels(res.data.data);
    } catch (err) {
      toast.error('Failed to load labels.');
    }
  };

  useEffect(() => {
    setTicked([]);
    if (activeTab === 'roster') {
      fetchStudents();
    }
    if (activeTab === 'roster' || activeTab === 'labels') {
      fetchLabels();
    }
  }, [filters, activeTab]);

  useRefreshOnFocus(() => {
    if (activeTab === 'roster') fetchStudents(true);
    if (activeTab === 'roster' || activeTab === 'labels') fetchLabels();
  });

  const handleBulkLabel = async (action: 'assign' | 'unassign') => {
    if (!bulkLabel.trim()) {
      toast.error('Enter a label name.');
      return;
    }
    if (await changeLabel(action, ticked, bulkLabel)) {
      setTicked([]);
      fetchStudents();
      fetchLabels();
    }
  };

  const addLabelToForm = () => {
    const label = newLabel.trim().replace(/\s+/g, ' ');
    if (!label) return;
    if (label.includes(',')) {
      toast.error('Labels cannot contain commas.');
      return;
    }
    if (!editForm.labels.some((l) => l.toLowerCase() === label.toLowerCase())) {
      setEditForm({ ...editForm, labels: [...editForm.labels, label] });
    }
    setNewLabel('');
  };

  const handleDeleteClick = (id: string) => {
    setStudentToDelete(id);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!studentToDelete) return;
    try {
      const res = await axios.delete(`/api/admin/students/${studentToDelete}`);
      if (res.data.success) {
        toast.success('Student deactivated successfully.');
        fetchStudents();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to deactivate student.');
    } finally {
      setDeleteModalOpen(false);
      setStudentToDelete(null);
    }
  };

  const handleOpenEdit = (std: IStudent) => {
    setEditingStudent(std);
    const values = {
      firstName: std.firstName,
      lastName: std.lastName,
      section: std.section,
      year: std.year,
      semester: std.semester,
      department: std.department,
      regulation: std.regulation,
      labels: std.labels || []
    };
    openedWith.current = values;
    setEditForm(values);
    setNewLabel('');
    setShowEditModal(true);
  };

  const handleUpdateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    try {
      // A label typed but not yet added is still meant to be saved
      const labels = newLabel.trim() ? [...editForm.labels, newLabel] : editForm.labels;
      const res = await axios.put(`/api/admin/students/${editingStudent._id}`, changedFields(openedWith.current, { ...editForm, labels }));
      if (res.data.success) {
        toast.success('Student details updated.');
        setShowEditModal(false);
        fetchStudents();
        fetchLabels();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Update failed.');
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Tab Navigation header */}
      <div className="flex border-b border-pvpsit-border bg-white rounded-t-xl overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap p-1.5 space-x-1">
        <button
          onClick={() => setActiveTab('roster')}
          className={`flex items-center px-4 py-2.5 text-xs font-bold rounded-lg transition-colors ${
            activeTab === 'roster' ? 'bg-pvpsit-blue text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4 mr-1.5" />
          Students
        </button>
        <button
          onClick={() => setActiveTab('bulk-import')}
          className={`flex items-center px-4 py-2.5 text-xs font-bold rounded-lg transition-colors ${
            activeTab === 'bulk-import' ? 'bg-pvpsit-blue text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Upload className="w-4 h-4 mr-1.5" />
          Upload spreadsheet
        </button>
        <button
          onClick={() => setActiveTab('custom-list')}
          className={`flex items-center px-4 py-2.5 text-xs font-bold rounded-lg transition-colors ${
            activeTab === 'custom-list' ? 'bg-pvpsit-blue text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Workshop groups
        </button>
        <button
          onClick={() => setActiveTab('block-list')}
          className={`flex items-center px-4 py-2.5 text-xs font-bold rounded-lg transition-colors ${
            activeTab === 'block-list' ? 'bg-pvpsit-danger text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Ban className="w-4 h-4 mr-1.5" />
          Blocked students
        </button>
        <button
          onClick={() => setActiveTab('labels')}
          className={`flex items-center px-4 py-2.5 text-xs font-bold rounded-lg transition-colors ${
            activeTab === 'labels' ? 'bg-pvpsit-blue text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Tag className="w-4 h-4 mr-1.5" />
          Labels
        </button>
      </div>

      {/* --- TAB 1: ROSTER VIEW --- */}
      {activeTab === 'bulk-import' && <ImportTab />}
      {activeTab === 'custom-list' && (
        <WorkshopGroupsTab onCreated={(year, section) => { setActiveTab('roster'); setFilters({ year, section }); }} />
      )}

      {activeTab === 'roster' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          
          {/* Filters Sidebar */}
          <div className="min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border p-6 h-fit space-y-4">
            <h3 className="font-bold text-pvpsit-blue text-sm">Class Roster Filters</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Class Year</label>
                <select
                  className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                  value={filters.year}
                  onChange={(e) => setFilters({ ...filters, year: Number(e.target.value) })}
                >
                  <option value={2}>II Year (Sophomores)</option>
                  <option value={3}>III Year (Juniors)</option>
                  <option value={4}>IV Year (Seniors)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Section / Program Group</label>
                <select
                  className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                  value={filters.section}
                  onChange={(e) => setFilters({ ...filters, section: e.target.value })}
                >
                  <option value="S1">Section 1</option>
                  <option value="S2">Section 2</option>
                  <option value="S3">Section 3</option>
                  <option value="S4">Section 4</option>
                  {/* Handle any user entered custom section lookup dynamically */}
                  {filters.section !== 'S1' && filters.section !== 'S2' && filters.section !== 'S3' && filters.section !== 'S4' && (
                    <option value={filters.section}>{filters.section}</option>
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Student List Grid */}
          <div className="xl:col-span-2 min-w-0 space-y-4">
            {ticked.length > 0 && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
                <span className="text-xs font-bold text-pvpsit-blue">{ticked.length} selected</span>
                <input
                  aria-label="Label for selected students"
                  list="roster-labels"
                  maxLength={30}
                  className="flex-1 min-w-[160px] px-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white focus:outline-none"
                  placeholder="Pick or type a label"
                  value={bulkLabel}
                  onChange={(e) => setBulkLabel(e.target.value)}
                />
                <button type="button" onClick={() => handleBulkLabel('assign')} className="px-3 py-1.5 text-xs font-bold bg-pvpsit-blue text-white rounded-lg">
                  Add label
                </button>
                <button type="button" onClick={() => handleBulkLabel('unassign')} className="px-3 py-1.5 text-xs font-semibold border border-slate-200 bg-white text-slate-700 rounded-lg">
                  Remove label
                </button>
              </div>
            )}
            <datalist id="roster-labels">
              {allLabels.map((l) => <option key={l.name} value={l.name} />)}
            </datalist>
            <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border overflow-hidden">
              {loading ? (
                <div className="p-12 flex flex-col items-center">
                  <div className="w-10 h-10 border-4 border-pvpsit-blue border-t-transparent rounded-full animate-spin mb-4"></div>
                  <p className="text-sm text-slate-500">Loading student roster...</p>
                </div>
              ) : students.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  <ShieldAlert className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm font-semibold">No students registered in Section {filters.section}.</p>
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[500px]">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead className="bg-slate-50 border-b border-pvpsit-border text-slate-600 font-semibold sticky top-0">
                      <tr>
                        <th className="pl-4 py-3.5">
                          <input
                            type="checkbox"
                            aria-label="Select all students"
                            checked={students.length > 0 && ticked.length === students.length}
                            onChange={(e) => setTicked(e.target.checked ? students.map((s) => s.rollNumber) : [])}
                          />
                        </th>
                        <th className="px-3 py-3.5">Roll Number</th>
                        <th className="px-3 py-3.5">Student Name</th>
                        <th className="px-3 py-3.5">Section</th>
                        <th className="px-3 py-3.5">Sem</th>
                        <th className="px-3 py-3.5">Regulation</th>
                        <th className="px-3 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-pvpsit-border">
                      {students.map((std) => (
                        <tr key={std._id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="pl-4 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Select ${std.rollNumber}`}
                              checked={ticked.includes(std.rollNumber)}
                              onChange={(e) =>
                                setTicked((prev) => (e.target.checked ? [...prev, std.rollNumber] : prev.filter((r) => r !== std.rollNumber)))
                              }
                            />
                          </td>
                          <td className="px-3 py-3 font-semibold text-pvpsit-dark">{std.rollNumber}</td>
                          <td className="px-3 py-3 font-medium">
                            {std.fullName}
                            {std.labels && std.labels.length > 0 && (
                              <div className="flex flex-wrap gap-y-1 mt-1 -ml-1.5">
                                <LabelBadges labels={std.labels} />
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 text-slate-600">{std.section}</td>
                          <td className="px-3 py-3 text-slate-600">
                            {std.semester}
                            {term && std.semester !== term.semester && (
                              <span
                                className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold"
                                title="Not in this semester's classes. Rejoins when this semester comes round again."
                              >
                                Detained
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-slate-500">{std.regulation}</td>
                          <td className="px-3 py-3 text-right space-x-1 whitespace-nowrap">
                            <button
                              onClick={() => handleOpenEdit(std)}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-pvpsit-blue rounded transition-colors inline-flex"
                              title="Edit Info"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteClick(std._id)}
                              className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-pvpsit-danger rounded transition-colors inline-flex"
                              title="Deactivate Student"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- TAB 4: BLOCK LIST --- */}
      {activeTab === 'block-list' && <BlockListTab />}

      {/* --- TAB 5: LABELS --- */}
      {activeTab === 'labels' && <LabelsTab labels={allLabels} reload={fetchLabels} />}




      {/* EDIT REGULAR STUDENT INFO MODAL */}
      {showEditModal && editingStudent && (
        <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="w-full max-w-md bg-white rounded-xl border border-pvpsit-border shadow-md overflow-hidden">
            <div className="px-6 py-4 border-b border-pvpsit-border flex items-center justify-between">
              <h3 className="font-bold text-pvpsit-blue">Edit Student Info ({editingStudent.rollNumber})</h3>
              <button onClick={() => setShowEditModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            <form onSubmit={handleUpdateStudent} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                    value={editForm.firstName}
                    onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Last Name *</label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={editForm.lastName}
                    onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Section *</label>
                  <input
                    type="text"
                    required
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={editForm.section}
                    onChange={(e) => setEditForm({ ...editForm, section: e.target.value.toUpperCase() })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Regulation *</label>
                  <input
                    type="text"
                    required
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={editForm.regulation}
                    onChange={(e) => setEditForm({ ...editForm, regulation: e.target.value.toUpperCase() })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Class Year</label>
                  <select
                    aria-label="Class year"
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={editForm.year}
                    onChange={(e) => setEditForm({ ...editForm, year: Number(e.target.value) })}
                  >
                    <option value={2}>II Year</option>
                    <option value={3}>III Year</option>
                    <option value={4}>IV Year</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Semester</label>
                  <select
                    aria-label="Semester"
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    value={editForm.semester}
                    onChange={(e) => setEditForm({ ...editForm, semester: Number(e.target.value) })}
                  >
                    <option value={1}>Semester 1</option>
                    <option value={2}>Semester 2</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Labels</label>
                {editForm.labels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {editForm.labels.map((l) => (
                      <button
                        key={l}
                        type="button"
                        title={`Remove ${l}`}
                        onClick={() => setEditForm({ ...editForm, labels: editForm.labels.filter((x) => x !== l) })}
                        className="px-2 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold"
                      >
                        {l} ✕
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    aria-label="New label"
                    list="roster-labels"
                    maxLength={30}
                    className="flex-1 px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50"
                    placeholder="Pick or type a label"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addLabelToForm();
                      }
                    }}
                  />
                  <button type="button" onClick={addLabelToForm} className="px-3 text-xs font-bold border border-slate-200 rounded-lg bg-white">
                    Add
                  </button>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-pvpsit-border flex items-center justify-end space-x-3 -mx-6 -mb-6 bg-slate-50 mt-6">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 text-sm font-medium border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg"
                >
                  Save Updates
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRMATION IN-APP MODAL */}
      <ConfirmModal
        isOpen={deleteModalOpen}
        title="Confirm Student Deactivation"
        message="Are you sure you want to deactivate this student? They will not appear in subsequent class session rosters."
        onConfirm={handleConfirmDelete}
        onCancel={() => { setDeleteModalOpen(false); setStudentToDelete(null); }}
      />
    </div>
  );
};
