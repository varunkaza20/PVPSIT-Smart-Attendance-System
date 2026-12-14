import { ScanMethodIcon } from '../components/ScanMethodIcon';
import React, { useState, useEffect, useRef } from 'react';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { useAuth } from '../contexts/AuthContext';
import { ConfirmModal } from '../components/ConfirmModal';
import { 
  Pencil, 
  Trash2, 
  Search, 
  Download, 
  Check, 
  X,
  FileSpreadsheet,
  AlertCircle
} from 'lucide-react';
import { getAcademicYearOptions } from '../utils/academicYear';
import { useLabelFilter, countStatuses, filterByLabels, badgesFor } from '../hooks/useLabelFilter';
import { LabelFilterBar, LabelBadges } from '../components/Labels';
import { ExportDialog } from '../components/ExportDialog';
import { MoreFiltersButton } from '../components/MoreFiltersButton';
import { SessionTable } from '../components/view/SessionTable';
import { reportService } from '../services/reportService';

interface IFaculty {
  _id: string;
  fullName: string;
  employeeId: string;
}

interface ISubject {
  _id: string;
  subjectName: string;
  shortName: string;
}

interface IScan {
  action: 'IN' | 'OUT';
  timestamp: string;
  method?: 'CARD' | 'PHONE' | 'MANUAL';
}

interface IAttendanceRecord {
  studentId: string;
  rollNumber: string;
  studentName: string;
  status: 'PRESENT' | 'ABSENT' | 'AWAY';
  scans: IScan[];
  totalAwayMinutes: number;
  section?: string; // dynamically resolved section
}

interface IAttendanceSession {
  _id: string;
  sessionCode: string;
  facultyId: IFaculty;
  subjectId?: ISubject; // optional to accommodate custom sessions
  sessionTitle?: string; // for custom sessions
  description?: string; // for custom sessions
  venue?: string; // for custom sessions
  laboratoryId?: { _id: string; laboratoryName: string };
  academicYear?: string;
  year?: number;
  semester?: number;
  section?: string;
  sessionDate: string;
  startTime: string;
  endTime?: string;
  totalStudents: number;
  sessionStatus: 'ACTIVE' | 'ENDING' | 'COMPLETED';
  attendance: IAttendanceRecord[];
  presentCount?: number; // returned by aggregation summary
  attendancePercentage?: number; // returned by aggregation summary
  eventDate?: string; // for custom sessions
}

export const ViewAttendance: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Navigation tabs: regular vs custom attendance sessions
  const [activeTab, setActiveTab] = useState<'regular' | 'custom'>('regular');

  // Selected Session (for detailed View/Edit panel)
  const [selectedSession, setSelectedSession] = useState<IAttendanceSession | null>(null);
  const [selectedStudentHistory, setSelectedStudentHistory] = useState<IAttendanceRecord | null>(null);
  
  // List of sessions & loading states
  const [sessions, setSessions] = useState<IAttendanceSession[]>([]);
  const [customSessions, setCustomSessions] = useState<IAttendanceSession[]>([]);
  const [faculties, setFaculties] = useState<IFaculty[]>([]);
  const [loading, setLoading] = useState(true);

  // Deletion Modal states
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null);

  // Edit Mode states
  const [editingRecord, setEditingRecord] = useState<{ studentId: string; currentStatus: string; rollNumber: string; studentName: string } | null>(null);
  const [editStatus, setEditStatus] = useState<'PRESENT' | 'ABSENT'>('PRESENT');
  const [editReason, setEditReason] = useState('');

  // PAGE 1: Filters & Search for Regular
  const [filters, setFilters] = useState({
    // Empty means "all": every session is listed until the user narrows it down
    academicYear: '',
    year: '',
    semester: '',
    section: '',
    date: '', // default to empty to allow loading previous sessions
    faculty: '',
    subject: ''
  });
  const [moreFilters, setMoreFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // PAGE 1: Search & Sorting for Custom (Preserved across drill-downs)
  const [customSearch, setCustomSearch] = useState('');
  const [customSortBy, setCustomSortBy] = useState('newest');
  const [debouncedCustomSearch, setDebouncedCustomSearch] = useState('');

  // PAGE 2: Filters row inside selected custom session details
  const [customSectionFilter, setCustomSectionFilter] = useState('');
  const [customStudentSearch, setCustomStudentSearch] = useState('');
  const [debouncedCustomStudentSearch, setDebouncedCustomStudentSearch] = useState('');

  // Label filter for the opened session (uses students' current labels, so old sessions work too)
  const labelFilter = useLabelFilter(selectedSession?._id, selectedSession?.attendance.map((r) => r.rollNumber) || []);
  const [exportKind, setExportKind] = useState<'excel' | 'pdf' | null>(null);

  // 1. Debounce searches
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedCustomSearch(customSearch);
    }, 300);
    return () => clearTimeout(handler);
  }, [customSearch]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedCustomStudentSearch(customStudentSearch);
    }, 300);
    return () => clearTimeout(handler);
  }, [customStudentSearch]);

  // 2. Fetch admins/faculty list if ADMIN logged in
  useEffect(() => {
    if (user?.role === 'ADMIN') {
      axios.get('/api/admin/faculty')
        .then(res => {
          if (res.data.success) {
            setFaculties(res.data.data);
          }
        })
        .catch(() => toast.error('Failed to load faculty listings.'));
    }
  }, [user]);

  // Only the newest request may update the screen (filters can change while one is loading)
  const listRequest = useRef(0);
  const openedId = useRef<string | null>(null);

  // 3. Retrieve sessions list matching filters
  const fetchSessions = async (quiet = false) => {
    const request = ++listRequest.current;
    if (!quiet) setLoading(true);
    try {
      const res = await axios.get('/api/attendance/sessions', { params: filters });
      if (request === listRequest.current && res.data.success) {
        setSessions(res.data.data);
      }
    } catch (err) {
      toast.error('Failed to retrieve attendance sessions.');
    } finally {
      setLoading(false);
    }
  };

  const fetchCustomSessions = async (quiet = false) => {
    const request = ++listRequest.current;
    if (!quiet) setLoading(true);
    try {
      const res = await axios.get('/api/custom-attendance/sessions', {
        params: { search: debouncedCustomSearch, sortBy: customSortBy }
      });
      if (request === listRequest.current && res.data.success) {
        setCustomSessions(res.data.data);
      }
    } catch (err) {
      toast.error('Failed to retrieve custom sessions.');
    } finally {
      setLoading(false);
    }
  };

  // Trigger fetches
  useEffect(() => {
    if (activeTab === 'regular') {
      fetchSessions();
    }
  }, [filters, activeTab]);

  useEffect(() => {
    if (activeTab === 'custom') {
      fetchCustomSessions();
    }
  }, [debouncedCustomSearch, customSortBy, activeTab]);

  // 4. Retrieve single session details if param has sessionId
  const fetchSessionDetails = async (id: string, typeParam?: string) => {
    try {
      const currentType = typeParam || activeTab;
      const endpoint = currentType === 'custom'
        ? `/api/custom-attendance/sessions/${id}`
        : `/api/attendance/sessions/${id}`;
      const res = await axios.get(endpoint);
      if (res.data.success) {
        setSelectedSession(res.data.data);
        // Page 2 filters start empty for a newly opened session, and stay put on a refresh
        if (openedId.current !== id) {
          setCustomSectionFilter('');
          setCustomStudentSearch('');
        }
        openedId.current = id;
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load details.');
      if (err.response?.status === 404) {
        setSelectedSession(null); // deleted elsewhere
        setSelectedStudentHistory(null);
      }
    }
  };

  // Coming back to this tab shows changes made elsewhere (live scans, edits, deletions)
  useRefreshOnFocus(() => {
    if (activeTab === 'regular') fetchSessions(true);
    else fetchCustomSessions(true);
    if (selectedSession) fetchSessionDetails(selectedSession._id);
  });

  useEffect(() => {
    const sId = searchParams.get('sessionId');
    const type = searchParams.get('type');
    if (sId) {
      const resolvedType = type === 'custom' ? 'custom' : 'regular';
      setActiveTab(resolvedType);
      fetchSessionDetails(sId, resolvedType);
      // Clean query param
      setSearchParams({});
    }
  }, [searchParams]);

  const handleEditClick = (record: IAttendanceRecord) => {
    setEditingRecord({
      studentId: record.studentId || '',
      currentStatus: record.status,
      rollNumber: record.rollNumber,
      studentName: record.studentName
    });
    setEditStatus(record.status === 'AWAY' ? 'PRESENT' : record.status as 'PRESENT' | 'ABSENT');
    setEditReason('');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession || !editingRecord) return;
    if (!editReason.trim()) {
      toast.error('Please enter a reason for the adjustment.');
      return;
    }

    try {
      const endpoint = activeTab === 'custom' 
        ? `/api/custom-attendance/sessions/${selectedSession._id}/student/${editingRecord.rollNumber}`
        : `/api/attendance/sessions/${selectedSession._id}/student/${editingRecord.studentId}`;

      const res = await axios.patch(endpoint, {
        newStatus: editStatus,
        reason: editReason
      });

      if (res.data.success) {
        toast.success('Roster attendance record updated.');
        setEditingRecord(null);
        fetchSessionDetails(selectedSession._id);
        if (activeTab === 'regular') fetchSessions();
        else fetchCustomSessions();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update record.');
    }
  };

  const handleDeleteRequest = (id: string) => {
    setSessionToDelete(id);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!sessionToDelete) return;
    try {
      const endpoint = activeTab === 'custom'
        ? `/api/custom-attendance/sessions/${sessionToDelete}`
        : `/api/attendance/sessions/${sessionToDelete}`;
      const res = await axios.delete(endpoint);
      if (res.data.success) {
        toast.success('Attendance session permanently deleted.');
        if (selectedSession?._id === sessionToDelete) {
          setSelectedSession(null);
          setSelectedStudentHistory(null);
        }
        if (activeTab === 'regular') fetchSessions();
        else fetchCustomSessions();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete session.');
    } finally {
      setDeleteModalOpen(false);
      setSessionToDelete(null);
    }
  };

  // The list holds summaries without class lists, so roll numbers are looked up on the server
  const [rollMatches, setRollMatches] = useState<Set<string>>(new Set());
  useEffect(() => {
    const roll = debouncedQuery.trim();
    setRollMatches(new Set());
    if (roll.length < 3 || !/\d/.test(roll)) return;
    let current = true;
    axios.get('/api/attendance/sessions', { params: { ...filters, roll } })
      .then((res) => { if (current) setRollMatches(new Set(res.data.data.map((s: any) => s._id))); })
      .catch(() => toast.error('Roll number search failed.'));
    return () => { current = false; };
  }, [debouncedQuery, sessions]);

  // Filter list locally for regular sessions based on search bar
  const getFilteredRegularSessions = () => {
    if (!debouncedQuery.trim()) return sessions;
    const q = debouncedQuery.toUpperCase();

    return sessions.filter((s) => {
      const matchSubject = (s.subjectId?.subjectName || '').toUpperCase().includes(q) || (s.subjectId?.shortName || '').toUpperCase().includes(q);
      const matchFaculty = s.facultyId.fullName.toUpperCase().includes(q);
      return matchSubject || matchFaculty || rollMatches.has(s._id);
    });
  };

  // Filter student checklist locally for Page 2 Drill-down Details
  const getFilteredRosterList = () => {
    if (!selectedSession) return [];
    let list = labelFilter.apply(selectedSession.attendance);

    // Apply Section filter if selected
    if (customSectionFilter) {
      list = list.filter(record => record.section === customSectionFilter);
    }

    // Apply student search (Roll Number or Name)
    if (debouncedCustomStudentSearch.trim()) {
      const q = debouncedCustomStudentSearch.toUpperCase();
      list = list.filter(record => 
        record.rollNumber.toUpperCase().includes(q) || 
        record.studentName.toUpperCase().includes(q)
      );
    }

    return list;
  };

  // Helper to extract unique sections for dropdown (Only if multiple sections exist)
  const getRosterSections = () => {
    if (!selectedSession) return [];
    const sections = selectedSession.attendance.map(r => r.section).filter(Boolean);
    return Array.from(new Set(sections)) as string[];
  };

  // Helper to get last scan time text
  const getLastScanTimeStr = (record: IAttendanceRecord) => {
    if (!record.scans || record.scans.length === 0) return 'N/A';
    const lastScan = record.scans[record.scans.length - 1];
    return new Date(lastScan.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  // Everything a report needs, for the whole session or only the chosen labels
  const getReportData = (session: IAttendanceSession, labels: string[]) => {
    const records = filterByLabels(session.attendance, labelFilter.labelsByRoll, labels);
    const total = labels.length ? records.length : session.totalStudents;
    const counts = countStatuses(records);
    return {
      records,
      total,
      presentCount: counts.present,
      absentCount: counts.absent,
      awayCount: counts.away,
      pct: total > 0 ? Math.round((counts.present / total) * 100) : 0,
      note: labels.length
        ? `Only students labelled ${labels.join(' or ')} (${records.length} of ${session.attendance.length})`
        : '',
      // With two or more labels, say which of them each student has
      showLabels: labels.length > 1,
      labelsOf: (rollNumber: string) => badgesFor(rollNumber, labelFilter.labelsByRoll, labels).join(', '),
      fileSuffix: labels.length ? '_filtered' : ''
    };
  };

  // Skip the question when nobody in the session has a label
  const handleExportClick = (kind: 'excel' | 'pdf') => {
    if (!selectedSession) return;
    if (labelFilter.options.length) setExportKind(kind);
    else if (kind === 'excel') exportToExcel(selectedSession, []);
    else exportToPDF(selectedSession, []);
  };

  const handleExportConfirm = (labels: string[]) => {
    if (!selectedSession) return;
    if (exportKind === 'excel') exportToExcel(selectedSession, labels);
    else exportToPDF(selectedSession, labels);
    setExportKind(null);
  };

  // Export to Excel sheet
  const exportToExcel = (session: IAttendanceSession, labels: string[]) => {
    const report = getReportData(session, labels);
    const { presentCount, absentCount, pct } = report;
    const filterRows = report.note ? [['Filter', report.note]] : [];

    // Build worksheet metadata
    const metadata = activeTab === 'custom'
      ? [
          ['PVPSIT Smart Attendance Custom Session Report'],
          ['Session Code', session.sessionCode],
          ['Title', session.sessionTitle || 'N/A'],
          ['Description', session.description || 'N/A'],
          ['Faculty', session.facultyId.fullName],
          ['Venue', session.venue || 'N/A'],
          ['Session Date', new Date(session.startTime).toDateString()],
          ['Start Time', new Date(session.startTime).toLocaleTimeString()],
          ...filterRows,
          ['Total Students', report.total],
          ['Present count', presentCount],
          ['Absent count', absentCount],
          ['Attendance Rate', `${pct}%`],
          ['Generated On', new Date().toLocaleString()],
          []
        ]
      : [
          ['PVPSIT Smart Attendance Session Report'],
          ['Session Code', session.sessionCode],
          ['Subject', `${session.subjectId?.shortName || 'N/A'} - ${session.subjectId?.subjectName || 'No Subject'}`],
          ['Faculty', session.facultyId.fullName],
          ['Section', `Section ${session.section}`],
          ['Laboratory', session.laboratoryId?.laboratoryName || 'Theory Lecture Room'],
          ['Session Date', new Date(session.startTime).toDateString()],
          ['Start Time', new Date(session.startTime).toLocaleTimeString()],
          ...filterRows,
          ['Total Students', report.total],
          ['Present count', presentCount],
          ['Absent count', absentCount],
          ['Attendance Rate', `${pct}%`],
          ['Generated On', new Date().toLocaleString()],
          []
        ];

    // Build students roster list
    const labelHeader = report.showLabels ? ['Labels'] : [];
    const headers = [['Roll Number', 'Student Name', ...labelHeader, 'Section', 'Status', 'Away Duration (mins)', 'Scans Count']];
    const rows = report.records.map(r => [
      r.rollNumber,
      r.studentName,
      ...(report.showLabels ? [report.labelsOf(r.rollNumber)] : []),
      r.section || 'N/A',
      r.status,
      r.totalAwayMinutes,
      r.scans.length
    ]);

    const worksheet = XLSX.utils.aoa_to_sheet([...metadata, ...headers, ...rows]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance Session');

    XLSX.writeFile(workbook, `PVPSIT_Session_${session.sessionCode}${report.fileSuffix}.xlsx`);
    toast.success('Spreadsheet generated and downloaded!');
  };

  // Export to PDF: the server builds the file and the browser downloads it
  const exportToPDF = async (session: IAttendanceSession, labels: string[]) => {
    const report = getReportData(session, labels);
    const time = (value: string) => new Date(value).toLocaleTimeString();
    const about = activeTab === 'custom'
      ? [
          ['Title', session.sessionTitle || 'N/A'],
          ['Description', session.description || 'N/A'],
          ['Faculty', session.facultyId.fullName],
          ['Venue', session.venue || 'N/A']
        ]
      : [
          ['Subject', `${session.subjectId?.shortName || 'N/A'} - ${session.subjectId?.subjectName || 'No Subject'}`],
          ['Faculty', session.facultyId.fullName],
          ['Class Section', session.section || 'N/A'],
          ['Venue', session.laboratoryId?.laboratoryName || 'Theory Room']
        ];
    const details = [
      ['Session Code', session.sessionCode],
      ...about,
      ['Date', new Date(session.startTime).toDateString()],
      ['Time', `${time(session.startTime)} - ${session.endTime ? time(session.endTime) : 'N/A'}`],
      ['Total Students', report.total],
      ['Present', report.presentCount],
      ['Absent', report.absentCount],
      ['Attendance Percentage', `${report.pct}%`]
    ];

    const waiting = toast.loading('Preparing PDF...');
    try {
      const { blob } = await reportService.export('pdf', {
        reportType: `PVPSIT_Session_${session.sessionCode}${report.fileSuffix}`,
        title: 'Attendance Session Report',
        filters: report.note ? [{ label: 'Students', value: report.note }] : [],
        charts: [],
        tables: [
          { title: 'Session Details', columns: ['Detail', 'Value'], rows: details },
          {
            title: 'Students',
            columns: ['Roll Number', 'Student Name', ...(report.showLabels ? ['Labels'] : []), 'Section', 'Status', 'Away Minutes', 'Total Scans'],
            rows: report.records.map((r) => [
              r.rollNumber,
              r.studentName,
              ...(report.showLabels ? [report.labelsOf(r.rollNumber)] : []),
              r.section || session.section || 'N/A',
              r.status,
              r.totalAwayMinutes,
              r.scans.length
            ])
          }
        ]
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `PVPSIT_Session_${session.sessionCode}${report.fileSuffix}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('PDF downloaded!', { id: waiting });
    } catch {
      toast.error('Could not create the PDF.', { id: waiting });
    }
  };

  const handleFilterUpdate = (updater: (prev: any) => any) => {
    setSelectedSession(null);
    setSelectedStudentHistory(null);
    setFilters(updater);
  };

  const filteredRegularSessions = getFilteredRegularSessions();
  const hiddenFiltersInUse = [filters.academicYear, filters.semester, filters.date, filters.faculty].filter(Boolean).length;

  const closeSession = () => { setSelectedSession(null); setSelectedStudentHistory(null); };
  const canModifySelected = !!selectedSession && (user?.role === 'ADMIN' || selectedSession.facultyId?._id === user?.id);

  const shortDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const clockTime = (value: string) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  // When and where the opened session took place
  const whenText = (session: IAttendanceSession) =>
    `${shortDate(session.eventDate || session.startTime)}, ${clockTime(session.startTime)}${session.endTime ? ` - ${clockTime(session.endTime)}` : ''}`;

  const toRow = (s: IAttendanceSession, custom: boolean) => {
    const present = s.presentCount !== undefined ? s.presentCount : (s.attendance || []).filter(r => r.status === 'PRESENT').length;
    const percentage = s.attendancePercentage !== undefined
      ? Math.round(s.attendancePercentage)
      : (s.totalStudents > 0 ? Math.round((present / s.totalStudents) * 100) : 0);
    return {
      id: s._id,
      date: shortDate(s.eventDate || s.startTime),
      name: custom ? s.sessionTitle || s.sessionCode : `${s.subjectId?.shortName || 'N/A'} - ${s.subjectId?.subjectName || 'No Subject'}`,
      where: custom ? s.venue || '-' : s.section || '-',
      faculty: s.facultyId?.fullName || 'N/A',
      present,
      total: s.totalStudents || 0,
      percentage,
      status: s.sessionStatus && s.sessionStatus !== 'COMPLETED' ? s.sessionStatus : undefined
    };
  };

  const deleteButton = canModifySelected && (
    <button
      onClick={() => handleDeleteRequest(selectedSession!._id)}
      className="flex items-center px-3.5 py-2 text-xs font-bold text-pvpsit-danger bg-red-50 hover:bg-pvpsit-danger hover:text-white transition-all rounded-lg"
    >
      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
      Delete session
    </button>
  );
  const rosterList = getFilteredRosterList();
  const uniqueRosterSections = getRosterSections();
  // Counts on the details page follow the label filter
  const labelledRecords = selectedSession ? labelFilter.apply(selectedSession.attendance) : [];
  const shownTotal = labelFilter.active ? labelledRecords.length : selectedSession?.totalStudents || 0;
  const shownCounts = countStatuses(labelledRecords);
  const shownPct = shownTotal > 0 ? Math.round((shownCounts.present / shownTotal) * 100) : 0;
  const filterBar = selectedSession && (
    <LabelFilterBar
      options={labelFilter.options}
      selected={labelFilter.selected}
      onToggle={labelFilter.toggle}
      onClear={labelFilter.clear}
      counts={shownCounts}
      rosterSize={selectedSession.attendance.length}
    />
  );

  return (
    <div className="space-y-6 pb-12">
      
      {/* 1. HEADER */}
      <h1 className="text-2xl font-bold text-pvpsit-blue">Past Sessions</h1>

      {/* 2. TAB SELECTION */}
      <div className="flex border-b border-pvpsit-border bg-white rounded-xl overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap p-1.5 space-x-1 shadow-sm">
        <button
          onClick={() => {
            setActiveTab('regular');
            setSelectedSession(null);
            setSelectedStudentHistory(null);
          }}
          className={`flex items-center px-4 py-2.5 text-xs font-bold rounded-lg transition-all ${
            activeTab === 'regular' ? 'bg-pvpsit-blue text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Regular Attendance
        </button>
        <button
          onClick={() => {
            setActiveTab('custom');
            setSelectedSession(null);
            setSelectedStudentHistory(null);
          }}
          className={`flex items-center px-4 py-2.5 text-xs font-bold rounded-lg transition-all ${
            activeTab === 'custom' ? 'bg-pvpsit-blue text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Custom Attendance
        </button>
      </div>

      {/* =========================================================================== */}
      {/* ======================= REGULAR ATTENDANCE TAB ========================== */}
      {/* =========================================================================== */}
      {activeTab === 'regular' && (
        <>
          {/* FILTERS: only on the list, so an opened session has the screen to itself */}
          {!selectedSession && (
            <div className="bg-white rounded-xl border border-pvpsit-border p-4 shadow-sm space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-[9rem_9rem_1fr_auto] gap-3 items-end [&>*]:min-w-0">
                <div>
                  <label htmlFor="filter-year" className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Year</label>
                  <select
                    id="filter-year"
                    className="w-full px-2.5 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-semibold focus:outline-none"
                    value={filters.year}
                    onChange={(e) => handleFilterUpdate((prev) => ({ ...prev, year: e.target.value }))}
                  >
                    <option value="">All Years</option>
                    <option value="2">2nd Year</option>
                    <option value="3">3rd Year</option>
                    <option value="4">4th Year</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="filter-section" className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Section</label>
                  <select
                    id="filter-section"
                    className="w-full px-2.5 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-semibold focus:outline-none"
                    value={filters.section}
                    onChange={(e) => handleFilterUpdate((prev) => ({ ...prev, section: e.target.value }))}
                  >
                    <option value="">All Sections</option>
                    <option value="S1">S1</option>
                    <option value="S2">S2</option>
                    <option value="S3">S3</option>
                    <option value="S4">S4</option>
                  </select>
                </div>
                <div className="col-span-2 md:col-span-1">
                  <label htmlFor="filter-search" className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Search</label>
                  <div className="relative">
                    <input
                      id="filter-search"
                      type="text"
                      placeholder="Search by Subject, Faculty, or Roll..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-pvpsit-border rounded-lg focus:outline-none focus:border-pvpsit-blue"
                    />
                    <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
                  </div>
                </div>
                <div className="col-span-2 md:col-span-1 flex flex-col">
                  <MoreFiltersButton open={moreFilters} active={hiddenFiltersInUse} onClick={() => setMoreFilters((v) => !v)} />
                </div>
              </div>

              {moreFilters && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-slate-100 pt-3 [&>*]:min-w-0">
                  <div>
                    <label htmlFor="filter-academicYear" className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Academic Year</label>
                    <select
                      id="filter-academicYear"
                      className="w-full px-2.5 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-semibold focus:outline-none"
                      value={filters.academicYear}
                      onChange={(e) => handleFilterUpdate((prev) => ({ ...prev, academicYear: e.target.value }))}
                    >
                      <option value="">All</option>
                      {getAcademicYearOptions().map((ay) => (
                        <option key={ay} value={ay}>{ay}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="filter-semester" className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Semester</label>
                    <select
                      id="filter-semester"
                      className="w-full px-2.5 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-semibold focus:outline-none"
                      value={filters.semester}
                      onChange={(e) => handleFilterUpdate((prev) => ({ ...prev, semester: e.target.value }))}
                    >
                      <option value="">Both</option>
                      <option value="1">1st Sem</option>
                      <option value="2">2nd Sem</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="filter-date" className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Date</label>
                    <input
                      id="filter-date"
                      type="date"
                      className="w-full px-2.5 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-semibold focus:outline-none"
                      value={filters.date}
                      onChange={(e) => handleFilterUpdate((prev) => ({ ...prev, date: e.target.value }))}
                    />
                  </div>
                  {user?.role === 'ADMIN' && (
                    <div>
                      <label htmlFor="filter-faculty" className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Faculty</label>
                      <select
                        id="filter-faculty"
                        className="w-full px-2.5 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-semibold focus:outline-none"
                        value={filters.faculty}
                        onChange={(e) => handleFilterUpdate((prev) => ({ ...prev, faculty: e.target.value }))}
                      >
                        <option value="">All Faculty Members</option>
                        {faculties.map((f) => (
                          <option key={f._id} value={f._id}>{f.fullName}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {!selectedSession ? (
            /* REGULAR LIST VIEW */
            <div className="space-y-4 animate-fade-in">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Sessions ({sessions.length >= 2000 ? 'newest 2000 shown, use the filters to find older' : filteredRegularSessions.length})
              </h3>

              {loading ? (
                <div className="bg-white rounded-xl border border-pvpsit-border p-12 text-center text-slate-500">
                  <div className="w-8 h-8 border-4 border-pvpsit-blue border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                  <span className="text-xs font-semibold">Retrieving matching sessions...</span>
                </div>
              ) : filteredRegularSessions.length === 0 ? (
                <div className="bg-white rounded-xl border border-pvpsit-border p-12 text-center text-slate-400">
                  <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-semibold">No regular attendance sessions match these parameters.</p>
                </div>
              ) : (
                <SessionTable
                  rows={filteredRegularSessions.map((session) => toRow(session, false))}
                  nameHeading="Subject"
                  whereHeading="Section"
                  showFaculty={user?.role === 'ADMIN'}
                  onOpen={(id) => fetchSessionDetails(id)}
                />
              )}
            </div>
          ) : (
            /* REGULAR DETAILED VIEW */
            <div className="bg-white rounded-xl border border-pvpsit-border p-3 sm:p-6 shadow-md space-y-6 animate-fade-in">
              
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pvpsit-border pb-4">
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <button 
                    onClick={closeSession}
                    className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-all rounded-lg"
                  >
                    ← Back to Sessions List
                  </button>
                  <div>
                    <h3 className="font-extrabold text-pvpsit-dark text-base">{selectedSession.sessionCode}</h3>
                    <p className="text-xs text-slate-500 font-semibold mt-0.5">
                      {whenText(selectedSession)} · Section {selectedSession.section} · {selectedSession.laboratoryId?.laboratoryName || 'Theory Room'}
                    </p>
                  </div>
                </div>
                {deleteButton}
              </div>

              {/* Stats Overview */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border text-center">
                  <div className="text-[9px] font-bold text-slate-400 uppercase">Roster Count</div>
                  <div className="text-xl font-black text-pvpsit-dark mt-1">{shownTotal}</div>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border text-center">
                  <div className="text-[9px] font-bold text-slate-400 uppercase">Present Rate</div>
                  <div className="text-xl font-black text-pvpsit-success mt-1">
                    {shownPct}%
                  </div>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border text-center">
                  <div className="text-[9px] font-bold text-slate-400 uppercase">Subject</div>
                  <div className="text-xs font-black text-pvpsit-blue mt-2 truncate">
                    {selectedSession.subjectId?.shortName || 'N/A'} - {selectedSession.subjectId?.subjectName || 'No Subject'}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border text-center">
                  <div className="text-[9px] font-bold text-slate-400 uppercase">Faculty</div>
                  <div className="text-xs font-black text-slate-600 mt-2 truncate">{selectedSession.facultyId.fullName}</div>
                </div>
              </div>

              {/* Action buttons */}
              <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-500">Download Reports:</span>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => handleExportClick('excel')}
                    className="flex items-center px-4 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-650 border border-emerald-250 text-xs font-bold rounded-lg transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4 mr-2" />
                    Excel spreadsheet
                  </button>
                  <button
                    onClick={() => handleExportClick('pdf')}
                    className="flex items-center px-4 py-2 bg-red-50 text-pvpsit-danger hover:bg-pvpsit-danger hover:text-white border border-red-200 text-xs font-bold rounded-lg transition-colors"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    PDF Document
                  </button>
                </div>
              </div>

              {/* Students Checklist Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-400 uppercase">Roster Attendance Checklist</span>
                  <span className="text-[10px] font-semibold text-pvpsit-blue bg-blue-50 px-2.5 py-1 rounded">
                    ℹ️ Click any row to view raw logs in popup
                  </span>
                </div>

                <div className="border border-pvpsit-border rounded-xl overflow-hidden bg-white shadow-sm">
                  {filterBar}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-500 border-b border-pvpsit-border font-semibold">
                        <tr>
                          <th className="py-3 px-4">Roll Number</th>
                          <th className="py-3 px-4">Student Name</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4">Away Duration</th>
                          <th className="py-3 px-4">Scan count</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {labelledRecords.map((record) => (
                          <tr 
                            key={record.rollNumber}
                            onClick={() => setSelectedStudentHistory(record)}
                            className="hover:bg-slate-50/60 cursor-pointer transition-colors"
                          >
                            <td className="py-3.5 px-4 font-bold text-slate-700 font-mono">{record.rollNumber}</td>
                            <td className="py-3.5 px-4 font-semibold text-pvpsit-dark">
                              {record.studentName}
                              <LabelBadges labels={labelFilter.badgesFor(record.rollNumber)} />
                            </td>
                            <td className="py-3.5 px-4">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                record.status === 'PRESENT' ? 'bg-green-100 text-green-700' :
                                record.status === 'AWAY' ? 'bg-orange-100 text-orange-700' :
                                'bg-red-100 text-red-700'
                              }`}>
                                {record.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-slate-500 font-semibold">{record.totalAwayMinutes} mins</td>
                            <td className="py-3.5 px-4 text-slate-400 font-bold">{record.scans.length} scans</td>
                            <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={() => handleEditClick(record)}
                                className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-pvpsit-blue rounded-lg transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

            </div>
          )}
        </>
      )}

      {/* =========================================================================== */}
      {/* ======================== CUSTOM ATTENDANCE TAB ========================== */}
      {/* =========================================================================== */}
      {activeTab === 'custom' && (
        <>
          {!selectedSession ? (
            /* PAGE 1: CUSTOM SESSIONS LIST VIEW */
            <div className="space-y-6 animate-fade-in">
              
              {/* SEARCH & SORT PANEL (NO METADATA FILTERS ROW AT ALL) */}
              <div className="bg-white rounded-xl border border-pvpsit-border p-5 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Search Sessions</label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Search by Title, Training Code, Faculty, or Venue..."
                      value={customSearch}
                      onChange={(e) => setCustomSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 text-xs border border-pvpsit-border rounded-lg focus:outline-none focus:border-pvpsit-blue"
                    />
                    <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Sort By</label>
                  <select
                    value={customSortBy}
                    onChange={(e) => setCustomSortBy(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 font-semibold focus:outline-none"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="name">Session Name</option>
                    <option value="percentage">Attendance Percentage</option>
                  </select>
                </div>
              </div>

              {/* LIST CONTAINER */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Custom SDP / Training Sessions ({customSessions.length >= 2000 ? 'newest 2000 shown, search to find older' : customSessions.length})
                </h3>

                {loading ? (
                  <div className="bg-white rounded-xl border border-pvpsit-border p-12 text-center text-slate-500">
                    <div className="w-8 h-8 border-4 border-pvpsit-blue border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                    <span className="text-xs font-semibold">Retrieving matching sessions...</span>
                  </div>
                ) : customSessions.length === 0 ? (
                  <div className="bg-white rounded-xl border border-pvpsit-border p-12 text-center text-slate-400 space-y-3">
                    <AlertCircle className="w-10 h-10 text-slate-350 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">No Custom Attendance Sessions Found</p>
                    <p className="text-xs text-slate-400 font-semibold max-w-sm mx-auto">Create a new Custom Attendance Session to start recording attendance.</p>
                  </div>
                ) : (
                  <SessionTable
                    rows={customSessions.map((session) => toRow(session, true))}
                    nameHeading="Session"
                    whereHeading="Venue"
                    showFaculty={user?.role === 'ADMIN'}
                    onOpen={(id) => fetchSessionDetails(id)}
                  />
                )}
              </div>

            </div>
          ) : (
            /* PAGE 2: DETAILED SESSION VIEW AND DRILL DOWN */
            <div className="bg-white rounded-xl border border-pvpsit-border p-3 sm:p-6 shadow-md space-y-6 animate-fade-in">
              
              {/* Back strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pvpsit-border pb-4">
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <button 
                    onClick={closeSession}
                    className="px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-all rounded-lg"
                  >
                    ← Back to Sessions
                  </button>
                  <div>
                    <h3 className="font-extrabold text-pvpsit-dark text-base">{selectedSession.sessionTitle}</h3>
                    <p className="text-xs text-slate-500 font-semibold mt-0.5">{whenText(selectedSession)}</p>
                    {selectedSession.description && <p className="text-xs text-slate-400 mt-0.5">{selectedSession.description}</p>}
                  </div>
                </div>
                {deleteButton}
              </div>

              {/* Stats Overview */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border text-center">
                  <div className="text-[9px] font-bold text-slate-400 uppercase">Participants</div>
                  <div className="text-xl font-black text-pvpsit-dark mt-1">{shownTotal}</div>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border text-center">
                  <div className="text-[9px] font-bold text-slate-400 uppercase">Present</div>
                  <div className="text-xl font-black text-pvpsit-success mt-1">
                    {shownCounts.present}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border text-center">
                  <div className="text-[9px] font-bold text-slate-400 uppercase">Absent</div>
                  <div className="text-xl font-black text-pvpsit-danger mt-1">
                    {shownCounts.absent}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border text-center">
                  <div className="text-[9px] font-bold text-slate-400 uppercase">Attendance %</div>
                  <div className="text-xl font-black text-pvpsit-blue mt-1">
                    {shownPct}%
                  </div>
                </div>
              </div>

              {/* Metadata details row */}
              <div className="p-4 bg-slate-50 border border-pvpsit-border rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs font-semibold text-slate-650">
                <div>
                  <span className="text-[9px] text-slate-400 uppercase block">Training Code</span>
                  <span className="text-pvpsit-blue font-mono font-bold text-sm mt-0.5 block">{selectedSession.sessionCode}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 uppercase block">Venue</span>
                  <span className="text-pvpsit-dark font-bold text-sm mt-0.5 block">{selectedSession.venue}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 uppercase block">Faculty In Charge</span>
                  <span className="text-pvpsit-dark font-bold text-sm mt-0.5 block">{selectedSession.facultyId.fullName}</span>
                </div>
              </div>

              {/* Downloads & Roster Details */}
              <div className="p-4 bg-slate-50 rounded-lg border border-pvpsit-border flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-500">Download Reports:</span>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => handleExportClick('excel')}
                    className="flex items-center px-4 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200 text-xs font-bold rounded-lg transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4 mr-2" />
                    Excel spreadsheet
                  </button>
                  <button
                    onClick={() => handleExportClick('pdf')}
                    className="flex items-center px-4 py-2 bg-red-50 text-pvpsit-danger hover:bg-pvpsit-danger hover:text-white border border-red-200 text-xs font-bold rounded-lg transition-colors"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    PDF Document
                  </button>
                </div>
              </div>

              {/* PAGE 2 FILTERS (Shown ONLY inside detailed view) */}
              <div className="bg-slate-50/50 p-4 border border-pvpsit-border rounded-xl flex items-center space-x-4">
                {/* Section filter - Only if multiple sections exist */}
                {uniqueRosterSections.length > 1 && (
                  <div className="w-48">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Section</label>
                    <select
                      value={customSectionFilter}
                      onChange={(e) => setCustomSectionFilter(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white font-semibold focus:outline-none"
                    >
                      <option value="">All Sections</option>
                      {uniqueRosterSections.map(sec => (
                        <option key={sec} value={sec}>Section {sec}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex-1">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Search Keywords</label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Search student by Roll Number or Name..."
                      value={customStudentSearch}
                      onChange={(e) => setCustomStudentSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white focus:outline-none focus:border-pvpsit-blue"
                    />
                    <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400" />
                  </div>
                </div>
              </div>

              {/* Students Checklist Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-400 uppercase">Roster Attendance Checklist</span>
                  <span className="text-[10px] font-semibold text-pvpsit-blue bg-blue-50 px-2.5 py-1 rounded">
                    ℹ️ Click any row to view raw entry/exit logs in a popup modal
                  </span>
                </div>

                <div className="border border-pvpsit-border rounded-xl overflow-hidden bg-white shadow-sm">
                  {filterBar}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 text-slate-500 border-b border-pvpsit-border font-semibold">
                        <tr>
                          <th className="py-3 px-4">Roll Number</th>
                          <th className="py-3 px-4">Student Name</th>
                          <th className="py-3 px-4">Section</th>
                          <th className="py-3 px-4">Attendance Status</th>
                          <th className="py-3 px-4">Away Duration</th>
                          <th className="py-3 px-4">Scan count</th>
                          <th className="py-3 px-4">Last Scan Time</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rosterList.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center font-semibold text-slate-400 text-xs">
                              No students match the current search filters.
                            </td>
                          </tr>
                        ) : (
                          rosterList.map((record) => (
                            <tr 
                              key={record.rollNumber}
                              onClick={() => setSelectedStudentHistory(record)}
                              className="hover:bg-slate-50/60 cursor-pointer transition-colors"
                            >
                              <td className="py-3.5 px-4 font-bold text-slate-700 font-mono">{record.rollNumber}</td>
                              <td className="py-3.5 px-4 font-semibold text-pvpsit-dark">
                              {record.studentName}
                              <LabelBadges labels={labelFilter.badgesFor(record.rollNumber)} />
                            </td>
                              <td className="py-3.5 px-4 font-semibold text-slate-500">{record.section || 'N/A'}</td>
                              <td className="py-3.5 px-4">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  record.status === 'PRESENT' ? 'bg-green-100 text-green-700' :
                                  record.status === 'AWAY' ? 'bg-orange-100 text-orange-700' :
                                  'bg-red-100 text-red-700'
                                }`}>
                                  {record.status}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-slate-500 font-semibold">{record.totalAwayMinutes} mins</td>
                              <td className="py-3.5 px-4 text-slate-455 font-bold">{record.scans.length} scans</td>
                              <td className="py-3.5 px-4 text-slate-450 font-mono">{getLastScanTimeStr(record)}</td>
                              <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                                <button
                                  onClick={() => handleEditClick(record)}
                                  className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-pvpsit-blue rounded-lg transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

            </div>
          )}
        </>
      )}

      {/* STUDENT HISTORY MODAL TIMELINE OVERLAY */}
      {selectedStudentHistory && (
        <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="w-full max-w-md bg-white rounded-xl border border-pvpsit-border shadow-md overflow-hidden">
            
            <div className="px-6 py-4 border-b border-pvpsit-border flex items-center justify-between">
              <div>
                <h3 className="font-bold text-pvpsit-blue">Scan Movement Logs</h3>
                <p className="text-[10px] text-slate-500 font-semibold mt-0.5 font-mono">
                  {selectedStudentHistory.rollNumber} — {selectedStudentHistory.studentName}
                </p>
              </div>
              <button 
                onClick={() => setSelectedStudentHistory(null)} 
                className="text-slate-450 hover:text-slate-700 font-black text-sm"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex justify-between items-center text-xs font-semibold text-slate-650 border-b border-slate-100 pb-2">
                <span>Total Away Duration:</span>
                <span className="font-bold text-pvpsit-blue bg-blue-50 px-2 py-0.5 rounded">
                  {selectedStudentHistory.totalAwayMinutes} Mins
                </span>
              </div>

              <div className="relative pl-4 border-l border-slate-200 space-y-4 max-h-[300px] overflow-y-auto pr-1">
                {selectedStudentHistory.scans.length === 0 ? (
                  <div className="text-slate-400 text-center py-6 font-semibold text-xs">
                    No raw entry/exit movement logs recorded for this student.
                  </div>
                ) : (
                  selectedStudentHistory.scans.map((scan, idx) => (
                    <div key={idx} className="relative">
                      <div className={`absolute -left-[21px] top-1.5 w-2 h-2 rounded-full border-2 border-white ring-4 ${
                        scan.action === 'IN' ? 'bg-green-500 ring-green-50' : 'bg-orange-500 ring-orange-50'
                      }`}></div>
                      <div className="text-xs">
                        <span className="flex items-center justify-between gap-2">
                        <span className={`font-bold uppercase ${scan.action === 'IN' ? 'text-green-600' : 'text-orange-500'}`}>
                          {scan.action === 'IN' ? 'Entered Room' : 'Left Room'}
                        </span>
                        <ScanMethodIcon method={scan.method} />
                        </span>
                        <p className="text-[10px] text-slate-450 font-semibold mt-0.5 font-mono">
                          {new Date(scan.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="px-6 py-4 border-t border-pvpsit-border flex items-center justify-end -mx-6 -mb-6 bg-slate-50 mt-6">
                <button
                  type="button"
                  onClick={() => setSelectedStudentHistory(null)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-100 transition-colors"
                >
                  Close Logs
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* EDIT MODAL DIALOG OVERLAY */}
      {editingRecord && (
        <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="w-full max-w-md bg-white rounded-xl border border-pvpsit-border shadow-md overflow-hidden">
            <div className="px-6 py-4 border-b border-pvpsit-border flex items-center justify-between">
              <h3 className="font-bold text-pvpsit-blue">Adjust Student Attendance</h3>
              <button onClick={() => setEditingRecord(null)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            
            <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
              
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Student</span>
                <span className="text-sm font-black text-pvpsit-dark font-mono">{editingRecord.rollNumber}</span>
                <span className="text-xs text-slate-500 font-semibold block">{editingRecord.studentName}</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1.5">Change Status To *</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setEditStatus('PRESENT')}
                    className={`py-2 text-xs font-bold rounded-lg border-2 transition-all flex items-center justify-center ${
                      editStatus === 'PRESENT'
                        ? 'border-pvpsit-success bg-green-50 text-pvpsit-success'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 mr-1" />
                    PRESENT
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditStatus('ABSENT')}
                    className={`py-2 text-xs font-bold rounded-lg border-2 transition-all flex items-center justify-center ${
                      editStatus === 'ABSENT'
                        ? 'border-pvpsit-danger bg-red-50 text-pvpsit-danger'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    ABSENT
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Reason for Adjustment *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Late Correction / Scanner bypass"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none focus:border-pvpsit-blue"
                />
              </div>

              <div className="px-6 py-4 border-t border-pvpsit-border flex items-center justify-end space-x-3 -mx-6 -mb-6 bg-slate-50 mt-6">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  Save Changes
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {exportKind && selectedSession && (
        <ExportDialog
          kind={exportKind}
          options={labelFilter.options}
          initial={labelFilter.selected}
          rosterSize={selectedSession.attendance.length}
          countFor={(labels) => filterByLabels(selectedSession.attendance, labelFilter.labelsByRoll, labels).length}
          onExport={handleExportConfirm}
          onCancel={() => setExportKind(null)}
        />
      )}

      {/* CONFIRM DELETE MODAL */}
      <ConfirmModal
        isOpen={deleteModalOpen}
        title="Delete Attendance Session"
        message="Are you sure you want to delete this attendance session? This action cannot be easily undone and will permanently remove this record from the database."
        onConfirm={handleConfirmDelete}
        onCancel={() => { setDeleteModalOpen(false); setSessionToDelete(null); }}
      />

    </div>
  );
};
