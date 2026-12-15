import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import type { Socket } from 'socket.io-client';
import { connectLive } from '../utils/liveSocket';
import { ScannerInput } from '../components/ScannerInput';
import { HeaderActions } from '../components/HeaderActions';
import { playErrorBeep, preloadErrorBeep } from '../utils/errorBeep';
import { ScanBlockedPopup, BlockedScanInfo } from '../components/ScanBlockedPopup';
import { ScanModeControl, ScanMode } from '../components/ScanModeControl';
import { ManualEntryDialog, ManualEntryInfo } from '../components/ManualEntryDialog';
import { useScanSettings } from '../hooks/useScanSettings';
import { useLabelFilter, countStatuses } from '../hooks/useLabelFilter';
import { LabelFilterBar, LabelBadges } from '../components/Labels';
import { defaultDecision, reviewDetail } from '../utils/reviewReason';
import {
  Clock,
  Search,
  Plus,
  AlertCircle,
  Clipboard
} from 'lucide-react';
import { MovementLogPanel } from '../components/MovementLogPanel';
import { getCurrentAcademicYear, getAcademicYearOptions } from '../utils/academicYear';
import { useCurrentTerm } from '../hooks/useCurrentTerm';

interface IStudentRoster {
  rollNumber: string;
  studentName: string;
}

interface IActiveCustomSession {
  _id: string;
  sessionCode: string;
  sessionTitle: string;
  venue: string;
  startTime: string;
  totalStudents: number;
  scanMode?: ScanMode;
  attendance: any[];
}

/** Rebuilds the movement log from scans saved in the database (survives refresh/re-login). Newest first. */
const buildMovementHistory = (students: any[]): any[] => {
  const entries: any[] = [];
  students.forEach(st => {
    let lastOut: number | null = null;
    (st.scans || []).forEach((sc: any) => {
      const t = new Date(sc.timestamp).getTime();
      let logMessage = 'Entered session';
      if (sc.action === 'OUT') {
        lastOut = t;
        logMessage = 'Left session';
      } else if (lastOut !== null) {
        logMessage = `Returned (Away duration: ${Math.round((t - lastOut) / 60000)} min)`;
        lastOut = null;
      }
      entries.push({ timestamp: new Date(sc.timestamp).toISOString(), rollNumber: st.rollNumber, studentName: st.studentName, logMessage, method: sc.method || 'CARD' });
    });
  });
  return entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
};

export const CustomAttendance: React.FC<{ onActiveChange?: (active: boolean) => void }> = ({ onActiveChange }) => {
  const [session, setSession] = useState<IActiveCustomSession | null>(null);
  useEffect(() => onActiveChange?.(!!session), [!!session]); // eslint-disable-line react-hooks/exhaustive-deps

  // Setup form states
  const [sessionTitle, setSessionTitle] = useState('');
  const [venue, setVenue] = useState('Auditorium');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState(new Date().toISOString().split('T')[0]);
  const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear());
  const [year, setYear] = useState('');
  const [semester, setSemester] = useState('');
  const { term } = useCurrentTerm();
  useEffect(() => {
    if (term) setAcademicYear(term.academicYear);
  }, [term]);
  const [section, setSection] = useState('');
  const [classYear, setClassYear] = useState('2');
  const [classSection, setClassSection] = useState('S1');
  const [rosterSource, setRosterSource] = useState<'class' | 'excel' | 'manual'>('class');
  const [studentRoster, setStudentRoster] = useState<IStudentRoster[]>([]);

  // Manual entry states
  const [manualRoll, setManualRoll] = useState('');
  const [manualName, setManualName] = useState('');

  // Live session states
  const [elapsedTime, setElapsedTime] = useState('00:00:00');
  const [searchQuery, setSearchQuery] = useState('');
  const [movementLog, setMovementLog] = useState<any[]>([]);
  const [blockedPopup, setBlockedPopup] = useState<BlockedScanInfo | null>(null);
  const [manualAsk, setManualAsk] = useState<ManualEntryInfo | null>(null);
  const scanSettings = useScanSettings();
  const [chosenMode, setChosenMode] = useState<ScanMode | null>(null);
  const startMode: ScanMode = scanSettings.lockScanMode ? scanSettings.defaultScanMode : chosenMode ?? scanSettings.defaultScanMode;

  const changeScanMode = async (mode: ScanMode) => {
    if (!session) return;
    try {
      await axios.post('/api/custom-attendance/scan-mode', { sessionId: session._id, scanMode: mode });
      setSession((prev) => prev && { ...prev, scanMode: mode });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not change the scan type.');
    }
  };

  // Flash highlight state
  const [highlightRoll, setHighlightRoll] = useState<string | null>(null);
  const [highlightStatus, setHighlightStatus] = useState<'PRESENT' | 'AWAY' | null>(null);

  // Review Dialog states
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [awayStudents, setAwayStudents] = useState<any[]>([]);
  const [reviewDecisions, setReviewDecisions] = useState<{ [rollNumber: string]: 'PRESENT' | 'ABSENT' }>({});

  const socketRef = useRef<Socket | null>(null);

  // Load the alert sound ahead of time so the first refused scan beeps instantly
  useEffect(() => { preloadErrorBeep(); }, []);

  // Check for active custom session on mount
  const checkActiveSession = async () => {
    try {
      const res = await axios.get('/api/custom-attendance/active');
      if (res.data.success && res.data.data) {
        const active = res.data.data;
        setSession(active);
        setMovementLog(buildMovementHistory(active.attendance || []));
        // Refreshed or reconnected mid-review: show the review again
        if (active.sessionStatus === 'ENDING') requestEndSession(active._id);
      } else {
        setSession(null); // it may have ended while we were disconnected
        setShowReviewModal(false);
      }
    } catch (err) {
      console.error('Failed to load active custom session.');
    }
  };

  useEffect(() => {
    checkActiveSession();
  }, []);

  // WebSockets configurations
  useEffect(() => {
    if (!session) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }

    const socket = connectLive();
    socketRef.current = socket;

    // Rooms are lost when the connection drops, so join on every (re)connect and then reload
    socket.on('connect', () => {
      socket.emit('joinSession', session._id, () => checkActiveSession());
    });

    socket.on('studentScanned', (data: any) => {
      setHighlightRoll(data.rollNumber);
      setHighlightStatus(data.status === 'AWAY' ? 'AWAY' : 'PRESENT');
      setTimeout(() => {
        setHighlightRoll(null);
        setHighlightStatus(null);
      }, 800);

      setSession((prev) => {
        if (!prev) return null;
        const updated = prev.attendance.map((s) =>
          s.rollNumber.toUpperCase() === data.rollNumber.toUpperCase()
            ? { ...s, status: data.status, scans: data.scans, totalAwayMinutes: data.totalAwayMinutes, lastScanTime: data.lastScanTime }
            : s
        );
        return { ...prev, attendance: updated };
      });

      setTimeout(() => {
        const row = document.getElementById(`row-${data.rollNumber}`);
        row?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
    });

    socket.on('movementUpdated', (moveData: any) => {
      setMovementLog((prev) => [moveData, ...prev]);
    });

    // Another window may end, resume, close or delete this session
    socket.on('sessionEnding', () => requestEndSession(session._id));
    socket.on('sessionReopened', () => setShowReviewModal(false));
    socket.on('scanModeChanged', (d: { scanMode: ScanMode }) => setSession((prev) => prev && { ...prev, scanMode: d.scanMode }));

    const leave = () => {
      setShowReviewModal(false);
      setReviewDecisions({});
      setSession(null);
    };
    socket.on('sessionCompleted', () => {
      toast.success('Custom session completed.', { id: 'session-closed' });
      leave();
    });
    socket.on('sessionDeleted', () => {
      toast.error('This session was deleted.', { id: 'session-closed' });
      leave();
    });

    return () => {
      socket.disconnect();
    };
  }, [session?._id]);

  // Session elapsed timer
  useEffect(() => {
    if (!session) return;

    const updateTimer = () => {
      const start = new Date(session.startTime).getTime();
      const diff = Date.now() - start;
      const secs = Math.floor((diff / 1000) % 60);
      const mins = Math.floor((diff / (1000 * 60)) % 60);
      const hours = Math.floor(diff / (1000 * 60 * 60));

      const padded = (n: number) => n.toString().padStart(2, '0');
      setElapsedTime(`${padded(hours)}:${padded(mins)}:${padded(secs)}`);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [session]);

  // Parse Excel sheets client-side
  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;

    const file = e.target.files[0];
    const reader = new FileReader();

    reader.onload = async (event) => {
      const XLSX = await import('xlsx');
      const data = new Uint8Array(event.target?.result as ArrayBuffer);
      const workbook = XLSX.read(data, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const json = XLSX.utils.sheet_to_json<any>(sheet);

      const parsedRoster: IStudentRoster[] = [];
      json.forEach((row: any) => {
        const roll = String(row['Roll_Number'] || row['Roll Number'] || row['RollNo'] || row['ROLL NUMBER'] || '').trim().toUpperCase();
        const name = String(row['Name'] || row['Student Name'] || row['studentName'] || row['STUDENT NAME'] || '').trim();
        if (roll && name) {
          parsedRoster.push({ rollNumber: roll, studentName: name });
        }
      });

      if (parsedRoster.length > 0) {
        setStudentRoster(parsedRoster);
        toast.success(`Loaded ${parsedRoster.length} students from spreadsheet.`);
      } else {
        toast.error('No valid roll numbers/names columns found in the spreadsheet.');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const loadClass = async () => {
    try {
      const res = await axios.get('/api/faculty/class-roster', { params: { year: classYear, section: classSection } });
      const list: IStudentRoster[] = res.data.data || [];
      setStudentRoster(list);
      if (list.length === 0) toast.error('No students found in that class.');
      else toast.success(`Added ${list.length} students.`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not load that class.');
    }
  };

  const handleAddManual = () => {
    if (!manualRoll || !manualName) {
      toast.error('Please enter both roll number and name.');
      return;
    }
    const exists = studentRoster.some((s) => s.rollNumber.toUpperCase() === manualRoll.trim().toUpperCase());
    if (exists) {
      toast.error('Student roll number already exists in roster.');
      return;
    }
    setStudentRoster([...studentRoster, { rollNumber: manualRoll.trim().toUpperCase(), studentName: manualName.trim() }]);
    setManualRoll('');
    setManualName('');
  };

  const handleRemoveManual = (idx: number) => {
    setStudentRoster(studentRoster.filter((_, i) => i !== idx));
  };

  const [starting, setStarting] = useState(false);
  const handleStartSession = async () => {
    if (!sessionTitle.trim() || studentRoster.length === 0) {
      toast.error('Session Title and Student roster are required.');
      return;
    }

    setStarting(true);
    try {
      const res = await axios.post('/api/custom-attendance/start', {
        sessionTitle,
        venue,
        description,
        eventDate,
        studentRoster,
        academicYear,
        year: year ? Number(year) : undefined,
        semester: semester ? Number(semester) : undefined,
        section: section || undefined,
        scanMode: startMode
      });
      if (res.data.success) {
        toast.success('Custom session active!');
        setSession(res.data.data);
        setMovementLog([]);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to start custom session.');
      checkActiveSession(); // e.g. already started in another window
    } finally {
      setStarting(false);
    }
  };

  const handleBarcodeProcess = async (barcode: string, manual = false) => {
    if (!session) return;
    try {
      const res = await axios.post('/api/custom-attendance/scan', {
        sessionId: session._id,
        rollNumber: barcode,
        ...(manual ? { manual: true } : {})
      });
      // Show the result straight from the reply, in case the live connection is down
      const saved = res.data.student;
      setSession((prev) =>
        prev && {
          ...prev,
          attendance: prev.attendance.map((s) =>
            s.rollNumber === saved.rollNumber
              ? { ...s, status: saved.status, scans: saved.scans, totalAwayMinutes: saved.totalAwayMinutes }
              : s
          )
        }
      );
    } catch (err: any) {
      const data = err.response?.data;
      if (!err.response || err.response.status >= 500) {
        playErrorBeep();
        toast.error(`${barcode} was NOT recorded. Check the connection and scan again.`, { duration: 8000 });
        return;
      }
      if (err.response?.status === 403 && data?.reason === 'PHONE_REQUIRED') {
        playErrorBeep();
        setManualAsk({ rollNumber: data.details?.rollNumber || barcode, studentName: data.details?.studentName });
        return;
      }
      if (typeof data?.reason === 'string' && data.reason.startsWith('QR_')) {
        // A phone code that is old, copied or from an unknown phone
        playErrorBeep();
        toast.error(data.message, { duration: 6000 });
        return;
      }
      if (err.response?.status === 403 && data?.reason === 'BLOCKLIST') {
        playErrorBeep();
        setBlockedPopup({ message: data.message, rollNumber: data.details?.rollNumber, studentName: data.details?.studentName });
        return;
      }
      toast.error(data?.message || 'Invalid barcode scanner input.');
      // The session may have been closed elsewhere
      if (err.response.status === 400 || err.response.status === 404) checkActiveSession();
    }
  };



  const requestEndSession = async (sessionId: string) => {
    try {
      const res = await axios.post('/api/custom-attendance/end', { sessionId });
      if (res.data.success) {
        if (res.data.needsReview) {
          setAwayStudents(res.data.awayStudents);
          // Keep choices already made if the review is loaded again (e.g. after a reconnect)
          setReviewDecisions((previous) => {
            const next: { [roll: string]: 'PRESENT' | 'ABSENT' } = {};
            res.data.awayStudents.forEach((s: any) => {
              next[s.rollNumber] = previous[s.rollNumber] || defaultDecision(s.reason);
            });
            return next;
          });
          setShowReviewModal(true);
        } else {
          toast.success('Custom session ended successfully.', { id: 'session-closed' });
          setSession(null);
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to end custom session.');
      if (err.response?.status === 400 || err.response?.status === 404) checkActiveSession();
    }
  };

  const handleEndSession = () => {
    if (session) requestEndSession(session._id);
  };

  // Closing the review without submitting puts the session back into scanning
  const handleCancelReview = async () => {
    if (!session) return;
    try {
      await axios.post('/api/custom-attendance/reopen', { sessionId: session._id });
      setShowReviewModal(false);
      setReviewDecisions({});
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not resume scanning.');
    }
  };

  const handleFinalizeSession = async () => {
    if (!session) return;
    const decisionsArray = Object.keys(reviewDecisions).map((roll) => ({
      rollNumber: roll,
      finalDecision: reviewDecisions[roll]
    }));

    try {
      const res = await axios.post('/api/custom-attendance/finalize', {
        sessionId: session._id,
        reviewDecisions: decisionsArray
      });
      if (res.data.success) {
        toast.success('Custom attendance locked.', { id: 'session-closed' });
        setShowReviewModal(false);
        setSession(null);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to finalize decisions.');
      if (err.response?.status === 400 || err.response?.status === 404) checkActiveSession();
    }
  };

  // Label filter: view only, scanning and ending the session still cover everyone
  const labelFilter = useLabelFilter(session?._id, session?.attendance.map((s) => s.rollNumber) || []);
  const labelledStudents = labelFilter.apply(session?.attendance || []);
  const shownStats = countStatuses(labelledStudents);

  const filteredStudents = labelledStudents.filter(
    (std) =>
      std.rollNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      std.studentName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="h-full">
      {!session ? (
        
        // --- STAGE 1: SETUP PANEL ---
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border p-6 space-y-4">
            <h3 className="font-bold text-pvpsit-blue text-sm">About the event</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Event name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Guest lecture, Hackathon"
                  className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Where *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Seminar hall"
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Date</label>
                  <input
                    type="date"
                    className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="text-xs font-semibold text-pvpsit-dark">Who is it for?</div>
                <div className="flex flex-wrap gap-2" role="tablist" aria-label="Who is it for">
                  {([['class', 'A whole class'], ['excel', 'From a spreadsheet'], ['manual', 'Type them in']] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={rosterSource === key}
                      onClick={() => { setRosterSource(key); setStudentRoster([]); }}
                      className={`px-3 py-1.5 rounded text-xs font-bold transition-all ${
                        rosterSource === key ? 'bg-pvpsit-blue text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {rosterSource === 'class' ? (
                  <div className="p-4 bg-slate-50 border border-pvpsit-border rounded-lg space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <select aria-label="Year" value={classYear} onChange={(e) => setClassYear(e.target.value)} className="px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-white font-semibold">
                        <option value="2">2nd Year</option>
                        <option value="3">3rd Year</option>
                        <option value="4">4th Year</option>
                      </select>
                      <select aria-label="Section" value={classSection} onChange={(e) => setClassSection(e.target.value)} className="px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-white font-semibold">
                        {['S1', 'S2', 'S3', 'S4'].map((sec) => <option key={sec} value={sec}>Section {sec.slice(1)}</option>)}
                      </select>
                    </div>
                    <button type="button" onClick={loadClass} className="flex items-center px-4 py-2 bg-pvpsit-blue text-white rounded text-xs font-semibold">
                      <Plus className="w-3.5 h-3.5 mr-1" /> Add this class
                    </button>
                  </div>
                ) : rosterSource === 'excel' ? (
                  <div className="p-4 bg-slate-50 border border-pvpsit-border rounded-lg space-y-1">
                    <input
                      type="file"
                      accept=".xlsx, .xls"
                      onChange={handleExcelImport}
                      className="w-full min-w-0 text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-slate-200 file:text-slate-700 cursor-pointer"
                    />
                    <p className="text-[11px] text-slate-400">The sheet needs a Roll Number column and a Name column.</p>
                  </div>
                ) : (
                  <div className="p-4 bg-slate-50 border border-pvpsit-border rounded-lg space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="Roll number (e.g. 23501A0501)"
                        className="px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-white uppercase"
                        value={manualRoll}
                        onChange={(e) => setManualRoll(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="Full name"
                        className="px-3 py-2 text-xs border border-pvpsit-border rounded-lg bg-white"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddManual}
                      className="flex items-center px-4 py-2 bg-pvpsit-blue text-white rounded text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" /> Add student
                    </button>
                  </div>
                )}
              </div>

              <details className="group" data-testid="event-more-options">
                <summary className="cursor-pointer select-none text-xs font-bold text-pvpsit-blue">More options</summary>
                <div className="mt-3 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 bg-slate-50 p-4 border border-pvpsit-border rounded-xl">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Academic year</label>
                      <select className="w-full px-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white font-semibold focus:outline-none" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)}>
                        {getAcademicYearOptions().map((ay) => (<option key={ay} value={ay}>{ay}</option>))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Year</label>
                      <select className="w-full px-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white font-semibold focus:outline-none" value={year} onChange={(e) => setYear(e.target.value)}>
                        <option value="">Any</option>
                        <option value="2">2nd Year</option>
                        <option value="3">3rd Year</option>
                        <option value="4">4th Year</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Semester</label>
                      <select className="w-full px-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white font-semibold focus:outline-none" value={semester} onChange={(e) => setSemester(e.target.value)}>
                        <option value="">Any</option>
                        <option value="1">1st Sem</option>
                        <option value="2">2nd Sem</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Section</label>
                      <select className="w-full px-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-white font-semibold focus:outline-none" value={section} onChange={(e) => setSection(e.target.value)}>
                        <option value="">Any</option>
                        <option value="S1">S1</option>
                        <option value="S2">S2</option>
                        <option value="S3">S3</option>
                        <option value="S4">S4</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-pvpsit-dark mb-1">Note</label>
                    <textarea className="w-full px-3 py-2 text-sm border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none h-16" value={description} onChange={(e) => setDescription(e.target.value)} />
                  </div>
                </div>
              </details>
            </div>
          </div>

          {/* Setup right side (roster preview) */}
          <div className="min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border p-6 flex flex-col justify-between overflow-hidden max-h-[400px]">
            <h3 className="font-bold text-pvpsit-blue text-sm mb-2 flex items-center">
              <Clipboard className="w-4 h-4 mr-1.5" />
              Students ({studentRoster.length})
            </h3>
            
            <div className="flex-1 overflow-auto border border-slate-100 rounded-lg">
              {studentRoster.length === 0 ? (
                <div className="text-center text-xs text-slate-400 mt-12">Nobody added yet.</div>
              ) : (
                <table className="w-full text-left border-collapse text-[10px]">
                  <tbody className="divide-y divide-slate-100">
                    {studentRoster.map((std, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-bold text-pvpsit-dark">{std.rollNumber}</td>
                        <td className="px-3 py-2 truncate max-w-[100px]">{std.studentName}</td>
                        {rosterSource === 'manual' && (
                          <td className="px-3 py-2 text-right">
                            <button onClick={() => handleRemoveManual(idx)} className="text-pvpsit-danger">✕</button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="mt-4">
              <ScanModeControl value={startMode} onChange={setChosenMode} locked={scanSettings.lockScanMode} />
            </div>

            <button
              onClick={handleStartSession}
              disabled={starting || studentRoster.length === 0 || !sessionTitle.trim()}
              className="w-full mt-4 py-2.5 bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors disabled:bg-blue-300"
            >
              START EVENT ATTENDANCE
            </button>
          </div>
        </div>
      ) : (
        
        // --- STAGE 2: LIVE ATTENDANCE DASHBOARD ---
        <div className="space-y-6 h-full flex flex-col animate-fade-in">
          
          <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div>
              <span className="text-[10px] font-bold text-pvpsit-blue uppercase tracking-wider">
                Custom Session Code: {session.sessionCode}
              </span>
              <h2 className="text-lg font-bold text-pvpsit-dark mt-0.5">{session.sessionTitle}</h2>
              <p className="text-xs text-slate-500 font-semibold mt-0.5">Venue: {session.venue}</p>
            </div>

            {/* Active Scanner Text Box */}
            <div className="flex flex-col items-start gap-2">
              <ScannerInput
                onScan={(code) => handleBarcodeProcess(code)}
                enabled={!!session && !showReviewModal}
              />
              <ScanModeControl value={session.scanMode || 'BOTH'} onChange={changeScanMode} locked={scanSettings.lockScanMode} label="Accepting" />
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:gap-6">
              <div className="flex items-center space-x-3 bg-slate-50 px-4 py-2 border border-pvpsit-border rounded-lg">
                <Clock className="w-5 h-5 text-pvpsit-blue" />
                <div className="text-center">
                  <div className="text-xs text-slate-400 font-bold uppercase tracking-wider leading-none">Running Timer</div>
                  <div className="text-base font-bold text-pvpsit-dark mt-0.5">{elapsedTime}</div>
                </div>
              </div>
              <span className="px-3 py-1.5 bg-green-50 text-pvpsit-success border border-green-200 text-xs font-bold rounded-lg animate-pulse">
                ACTIVE SCANNING
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-4 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-slate-400 uppercase">{labelFilter.active ? 'Filtered Count' : 'Roster Count'}</span>
              <span className="text-2xl font-bold text-pvpsit-dark mt-1">{shownStats.total}</span>
            </div>
            <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-4 flex flex-col justify-between border-l-4 border-l-pvpsit-success">
              <span className="text-[10px] font-bold text-pvpsit-success uppercase">Present</span>
              <span className="text-2xl font-bold text-pvpsit-success mt-1">{shownStats.present}</span>
            </div>
            <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-4 flex flex-col justify-between border-l-4 border-l-pvpsit-danger">
              <span className="text-[10px] font-bold text-pvpsit-danger uppercase">Absent</span>
              <span className="text-2xl font-bold text-pvpsit-danger mt-1">{shownStats.absent}</span>
            </div>
            <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-4 flex flex-col justify-between border-l-4 border-l-pvpsit-warning">
              <span className="text-[10px] font-bold text-pvpsit-warning uppercase">Away</span>
              <span className="text-2xl font-bold text-pvpsit-warning mt-1">{shownStats.away}</span>
            </div>
          </div>



          {/* Live Scanner workspace splits */}
          <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 flex-1 overflow-hidden">
            <div className="flex-1 min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border flex flex-col overflow-hidden">
              <div className="p-4 border-b border-pvpsit-border flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-pvpsit-blue text-sm"> Roster list</h3>
                <div className="relative w-full sm:w-auto">
                  <input
                    type="text"
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-pvpsit-border rounded-lg bg-slate-50 focus:outline-none"
                    placeholder="Search by Roll/Name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
                </div>
              </div>

              <LabelFilterBar
                options={labelFilter.options}
                selected={labelFilter.selected}
                onToggle={labelFilter.toggle}
                onClear={labelFilter.clear}
                counts={shownStats}
                rosterSize={session.attendance.length}
              />

              <div className="flex-1 overflow-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-pvpsit-border text-slate-600 font-semibold sticky top-0">
                    <tr>
                      <th className="px-4 py-3">Roll Number</th>
                      <th className="px-4 py-3">Student Name</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Scan Count</th>
                      <th className="px-4 py-3">Last Scan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pvpsit-border">
                    {filteredStudents.map((std) => {
                      const isHighlighted = highlightRoll === std.rollNumber;
                      return (
                        <tr
                          key={std.rollNumber}
                          id={`row-${std.rollNumber}`}
                          className={`transition-all duration-300 hover:bg-slate-50/50 ${
                            isHighlighted
                              ? highlightStatus === 'AWAY'
                                ? 'scan-highlight-away'
                                : 'scan-highlight-present'
                              : ''
                          }`}
                        >
                          <td className="px-4 py-3 font-semibold text-pvpsit-dark">{std.rollNumber}</td>
                          <td className="px-4 py-3 font-medium">
                            {std.studentName}
                            <LabelBadges labels={labelFilter.badgesFor(std.rollNumber)} />
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              std.status === 'PRESENT'
                                ? 'bg-green-50 text-pvpsit-success border border-green-200'
                                : std.status === 'AWAY'
                                ? 'bg-amber-50 text-pvpsit-warning border border-amber-200'
                                : 'bg-red-50 text-pvpsit-danger border border-red-200'
                            }`}>
                              {std.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-semibold">{std.scans.length}</td>
                          <td className="px-4 py-3 text-slate-500">
                            {std.lastScanTime ? new Date(std.lastScanTime).toLocaleTimeString() : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <MovementLogPanel entries={movementLog} />
          </div>

          {/* End Session lives in the top bar, next to the clock */}
          <HeaderActions>
            <button
              onClick={handleEndSession}
              className="px-4 py-2 bg-pvpsit-danger hover:bg-red-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm whitespace-nowrap"
            >
              End Session &amp; Submit
            </button>
          </HeaderActions>
        </div>
      )}

      <ScanBlockedPopup info={blockedPopup} onClose={() => setBlockedPopup(null)} />
      <ManualEntryDialog
        info={manualAsk}
        onClose={() => setManualAsk(null)}
        onConfirm={() => {
          const roll = manualAsk?.rollNumber;
          setManualAsk(null);
          if (roll) handleBarcodeProcess(roll, true);
        }}
      />

      {/* AWAY REVIEW DIALOG MODAL */}
      {showReviewModal && (
        <div className="modal-overlay fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="w-full max-w-2xl bg-white rounded-xl border border-pvpsit-border shadow-md overflow-hidden">
            <div className="px-6 py-4 border-b border-pvpsit-border bg-red-50 flex items-center justify-between">
              <h3 className="font-bold text-pvpsit-danger text-sm flex items-center">
                <AlertCircle className="w-4 h-4 mr-2" />
                Students Needing Your Decision
              </h3>
            </div>
            
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-500 font-medium">
                These students are still away, or were refused at the scanner (block list) so nothing was recorded for them. Mark each Present or Absent before final submission.
              </p>

              <div className="max-h-[300px] overflow-auto border border-pvpsit-border rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-pvpsit-border font-semibold">
                    <tr>
                      <th className="px-4 py-2.5">Roll Number</th>
                      <th className="px-4 py-2.5">Student Name</th>
                      <th className="px-4 py-2.5">Reason</th>
                      <th className="px-4 py-2.5 text-right">Final Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pvpsit-border">
                    {awayStudents.map((std) => (
                      <tr key={std.rollNumber}>
                        <td className="px-4 py-3 font-semibold text-pvpsit-dark">{std.rollNumber}</td>
                        <td className="px-4 py-3 font-medium">
                            {std.studentName}
                            <LabelBadges labels={labelFilter.badgesFor(std.rollNumber)} />
                          </td>
                        <td className="px-4 py-3">{reviewDetail(std)}</td>
                        <td className="px-4 py-3 text-right space-x-3">
                          <label className="inline-flex items-center cursor-pointer">
                            <input
                              type="radio"
                              name={`decision-${std.rollNumber}`}
                              className="w-3.5 h-3.5 text-pvpsit-success"
                              checked={reviewDecisions[std.rollNumber] === 'PRESENT'}
                              onChange={() => setReviewDecisions({ ...reviewDecisions, [std.rollNumber]: 'PRESENT' })}
                            />
                            <span className="ml-1 text-xs font-bold text-pvpsit-success">Present</span>
                          </label>
                          <label className="inline-flex items-center cursor-pointer">
                            <input
                              type="radio"
                              name={`decision-${std.rollNumber}`}
                              className="w-3.5 h-3.5 text-pvpsit-danger"
                              checked={reviewDecisions[std.rollNumber] === 'ABSENT'}
                              onChange={() => setReviewDecisions({ ...reviewDecisions, [std.rollNumber]: 'ABSENT' })}
                            />
                            <span className="ml-1 text-xs font-bold text-pvpsit-danger">Absent</span>
                          </label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-6 py-4 border-t border-pvpsit-border flex items-center justify-end space-x-3 -mx-6 -mb-6 bg-slate-50 mt-6">
                <button
                  type="button"
                  onClick={handleCancelReview}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleFinalizeSession}
                  className="px-4 py-2 text-xs font-semibold bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg"
                >
                  Finalize & Submit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
