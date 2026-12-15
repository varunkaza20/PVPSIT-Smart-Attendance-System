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
import { useCurrentTerm } from '../hooks/useCurrentTerm';
import {
  Play,
  AlertCircle,
  Clock,
  Search
} from 'lucide-react';
import { MovementLogPanel } from '../components/MovementLogPanel';

interface ITimetable {
  _id: string;
  year: number;
  semester: number;
  section: string;
  subjectId: { _id: string; subjectName: string; shortName: string };
  laboratoryId?: { _id: string; laboratoryName: string };
  startTime: string;
  endTime: string;
  duration: number;
  facultyId: { _id: string; fullName: string; employeeId: string };
}

interface IStudentScanned {
  studentId: string;
  rollNumber: string;
  studentName: string;
  status: 'PRESENT' | 'ABSENT' | 'AWAY';
  scans: any[];
  totalAwayMinutes: number;
  lastScanTime?: string;
}

interface IMovementLog {
  timestamp: string;
  rollNumber: string;
  studentName: string;
  logMessage: string;
  method?: 'CARD' | 'PHONE' | 'MANUAL';
}

interface IActiveSession {
  _id: string;
  sessionCode: string;
  startTime: string;
  subjectId: { subjectName: string; shortName: string };
  laboratoryId?: { laboratoryName: string };
  section: string;
  year: number;
  semester: number;
  totalStudents: number;
  scanMode?: ScanMode;
  attendance: IStudentScanned[];
}

/**
 * Rebuilds the movement log from the scans saved in the database, so the log shows EVERYTHING
 * that happened in the session even after a refresh/re-login (live entries only exist in memory).
 * Newest first. Same wording as the live messages sent by the server.
 */
const buildMovementHistory = (students: IStudentScanned[]): IMovementLog[] => {
  const entries: IMovementLog[] = [];
  students.forEach(st => {
    let lastOut: number | null = null;
    (st.scans || []).forEach((sc: any) => {
      const t = new Date(sc.timestamp).getTime();
      let logMessage = 'Entered class';
      if (sc.action === 'OUT') {
        lastOut = t;
        logMessage = 'Left class';
      } else if (lastOut !== null) {
        logMessage = `Returned (Away duration: ${Math.round((t - lastOut) / 60000)} min)`;
        lastOut = null;
      }
      entries.push({ timestamp: new Date(sc.timestamp).toISOString(), rollNumber: st.rollNumber, studentName: st.studentName, logMessage, method: sc.method || 'CARD' });
    });
  });
  return entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
};

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};

/** "Now" while the class is on, "Next" for the first one still to come today. */
const slotBadgeFor = (slot: ITimetable | undefined, all: ITimetable[], nowMin: number): '' | 'Now' | 'Next' => {
  if (!slot) return '';
  if (nowMin >= toMinutes(slot.startTime) && nowMin < toMinutes(slot.endTime)) return 'Now';
  const upcoming = all.filter((x) => toMinutes(x.startTime) > nowMin && !(nowMin >= toMinutes(x.startTime) && nowMin < toMinutes(x.endTime)));
  const nextOne = upcoming.sort((x, y) => toMinutes(x.startTime) - toMinutes(y.startTime))[0];
  return nextOne && nextOne._id === slot._id && !all.some((x) => nowMin >= toMinutes(x.startTime) && nowMin < toMinutes(x.endTime)) ? 'Next' : '';
};

/** The class to suggest first: the one on now, else the next one, else the first of the day. */
const bestSlot = (all: ITimetable[], nowMin: number): ITimetable =>
  all.find((x) => slotBadgeFor(x, all, nowMin) === 'Now') || all.find((x) => slotBadgeFor(x, all, nowMin) === 'Next') || all[0];

const ClassCard: React.FC<{ slot: ITimetable; selected?: boolean; badge?: string; onPick?: () => void }> = ({ slot, selected, badge, onPick }) => {
  const body = (
    <div data-testid={selected ? "selected-class" : undefined} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 p-4 text-left ${selected ? 'border-pvpsit-blue bg-blue-50/40' : 'border-pvpsit-border bg-white hover:border-pvpsit-blue'}`}>
      <div className="min-w-0">
        <div className="text-sm font-bold text-pvpsit-dark">{slot.subjectId.subjectName}</div>
        <div className="mt-0.5 text-xs font-semibold text-slate-500">
          {slot.startTime} - {slot.endTime} | {/^S\d+$/.test(slot.section) ? `Section ${slot.section.slice(1)}` : `Elective ${slot.section}`} | {slot.laboratoryId ? slot.laboratoryId.laboratoryName : 'Theory'}
        </div>
        {slot.facultyId?.fullName && <div className="mt-0.5 text-[11px] text-slate-400">{slot.facultyId.fullName}</div>}
      </div>
      {badge && <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badge === 'Now' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-pvpsit-blue'}`}>{badge}</span>}
    </div>
  );
  return onPick ? (
    <button type="button" onClick={onPick} className="block w-full">
      {body}
    </button>
  ) : (
    body
  );
};

export const RegularAttendance: React.FC<{ onActiveChange?: (active: boolean) => void }> = ({ onActiveChange }) => {
  // Navigation Stage
  const [session, setSession] = useState<IActiveSession | null>(null);
  useEffect(() => onActiveChange?.(!!session), [!!session]); // eslint-disable-line react-hooks/exhaustive-deps
  
  // Stage 1 (Setup) states
  const [schedule, setSchedule] = useState<ITimetable[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(true);
  const [setupConfig, setSetupConfig] = useState({
    year: 4,
    semester: 1,
    section: 'S1',
    timetableId: ''
  });

  const { term } = useCurrentTerm();
  // Only used when there is no class today; otherwise the first class fills in the form
  useEffect(() => {
    if (term && schedule.length === 0) setSetupConfig((prev) => ({ ...prev, semester: term.semester }));
  }, [term, schedule.length]);
  const nowMinutes = () => new Date().getHours() * 60 + new Date().getMinutes();
  const slotBadge = (slot: ITimetable | undefined) => slotBadgeFor(slot, schedule, nowMinutes());

  // Stage 2 (Live Session) states
  const [searchQuery, setSearchQuery] = useState('');
  const [elapsedTime, setElapsedTime] = useState('00:00:00');
  const [movementLog, setMovementLog] = useState<IMovementLog[]>([]);
  const [blockedPopup, setBlockedPopup] = useState<BlockedScanInfo | null>(null);
  const [manualAsk, setManualAsk] = useState<ManualEntryInfo | null>(null);
  const scanSettings = useScanSettings();
  const [chosenMode, setChosenMode] = useState<ScanMode | null>(null);
  const startMode: ScanMode = scanSettings.lockScanMode ? scanSettings.defaultScanMode : chosenMode ?? scanSettings.defaultScanMode;

  const changeScanMode = async (mode: ScanMode) => {
    if (!session) return;
    try {
      await axios.post('/api/attendance/scan-mode', { sessionId: session._id, scanMode: mode });
      setSession((prev) => prev && { ...prev, scanMode: mode });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not change the scan type.');
    }
  };
  
  // Highlight flash state
  const [highlightRoll, setHighlightRoll] = useState<string | null>(null);
  const [highlightStatus, setHighlightStatus] = useState<'PRESENT' | 'AWAY' | null>(null);

  // Review Dialog states
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [awayStudents, setAwayStudents] = useState<any[]>([]);
  const [reviewDecisions, setReviewDecisions] = useState<{ [rollNumber: string]: 'PRESENT' | 'ABSENT' }>({});

  const socketRef = useRef<Socket | null>(null);

  // 1. Fetch Today's schedule on load
  const fetchTodaySchedule = async () => {
    setLoadingSchedule(true);
    try {
      const res = await axios.get('/api/faculty/timetable/today');
      if (res.data.success) {
        setSchedule(res.data.data);
        if (res.data.data.length > 0) {
          const first = bestSlot(res.data.data, new Date().getHours() * 60 + new Date().getMinutes());
          // Keep the class already picked if it is still on today's timetable
          setSetupConfig((prev) =>
            res.data.data.some((s: ITimetable) => s._id === prev.timetableId)
              ? prev
              : { year: first.year, semester: first.semester, section: first.section, timetableId: first._id }
          );
        }
      }
    } catch (err) {
      toast.error("Failed to load today's class schedule.");
    } finally {
      setLoadingSchedule(false);
    }
  };

  // Load the alert sound ahead of time so the first refused scan beeps instantly
  useEffect(() => { preloadErrorBeep(); }, []);

  // Check for pre-existing active session on mount
  const checkActiveSession = async () => {
    try {
      const res = await axios.get('/api/attendance/active');
      if (res.data.success && res.data.data) {
        const active = res.data.data;
        setSession(active);
        setMovementLog(buildMovementHistory(active.attendance));
        // Refreshed or reconnected mid-review: show the review again
        if (active.sessionStatus === 'ENDING') requestEndSession(active._id);
      } else {
        setSession(null); // it may have ended while we were disconnected
        setShowReviewModal(false);
        fetchTodaySchedule();
      }
    } catch (err) {
      console.error('Failed to resolve active session.');
      fetchTodaySchedule();
    }
  };

  useEffect(() => {
    checkActiveSession();

    // Persist a socket listener for global timetable updates
    const socket = connectLive();
    socket.on('timetableUpdated', () => {
      fetchTodaySchedule();
    });
    // A class may have been added while this tab was in the background or offline
    socket.io.on('reconnect', () => fetchTodaySchedule());

    return () => {
      socket.disconnect();
    };
  }, []);

  // Auto-update timetableId when filters change to select the first matching slot
  useEffect(() => {
    setSetupConfig((prev) => {
      const matches = schedule.filter(
        (s) => s.year === prev.year && s.semester === prev.semester && s.section === prev.section
      );
      const keep = matches.some((s) => s._id === prev.timetableId);
      return keep ? prev : { ...prev, timetableId: matches[0]?._id || '' };
    });
  }, [setupConfig.year, setupConfig.semester, setupConfig.section, schedule]);

  // 2. Setup Socket.IO listener for active session
  useEffect(() => {
    if (!session) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }

    // Connect to server socket proxy link
    const socket = connectLive();
    socketRef.current = socket;

    // Rooms are lost when the connection drops, so join on every (re)connect and then reload
    socket.on('connect', () => {
      socket.emit('joinSession', session._id, () => checkActiveSession());
    });

    socket.on('studentScanned', (data: any) => {
      // Flash highlight updated row
      setHighlightRoll(data.rollNumber);
      setHighlightStatus(data.status === 'AWAY' ? 'AWAY' : 'PRESENT');
      
      setTimeout(() => {
        setHighlightRoll(null);
        setHighlightStatus(null);
      }, 800);

      // Update student table roster in memory
      setSession((prev) => {
        if (!prev) return null;
        const updated = prev.attendance.map((s) =>
          s.rollNumber.toUpperCase() === data.rollNumber.toUpperCase()
            ? { ...s, status: data.status, scans: data.scans, totalAwayMinutes: data.totalAwayMinutes, lastScanTime: data.lastScanTime }
            : s
        );
        return { ...prev, attendance: updated };
      });

      // Smooth scroll target row into view
      setTimeout(() => {
        const row = document.getElementById(`row-${data.rollNumber}`);
        row?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
    });

    socket.on('movementUpdated', (moveData: any) => {
      setMovementLog((prev) => [moveData, ...prev]); // keep every entry of the session
    });

    // Another window may end, resume, close or delete this session
    socket.on('sessionEnding', () => requestEndSession(session._id));
    socket.on('sessionReopened', () => setShowReviewModal(false));
    socket.on('scanModeChanged', (d: { scanMode: ScanMode }) => setSession((prev) => prev && { ...prev, scanMode: d.scanMode }));

    const leave = () => {
      setShowReviewModal(false);
      setReviewDecisions({});
      setSession(null);
      fetchTodaySchedule();
    };
    socket.on('sessionCompleted', () => {
      toast.success('Attendance session has been completed.', { id: 'session-closed' });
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

  // 3. Setup running session timer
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

  // 4. Global wedge keyboard scanner integrations
  const handleBarcodeProcess = async (barcode: string, manual = false) => {
    if (!session) return;
    try {
      const res = await axios.post('/api/attendance/scan', {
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
      if (err.response?.status === 403 && data?.reason === 'DEFAULTER') {
        // Blocked defaulter: double beep + the same pop-up used for the block list
        playErrorBeep();
        setBlockedPopup({
          message: data.message,
          rollNumber: data.details?.rollNumber,
          studentName: data.details?.studentName,
          detail: data.details?.percentage != null ? `Current attendance: ${data.details.percentage}%` : undefined
        });
        return;
      }
      toast.error(data?.message || 'Invalid barcode scanner input.');
      // The session may have been closed elsewhere
      if (err.response.status === 400 || err.response.status === 404) checkActiveSession();
    }
  };



  const [starting, setStarting] = useState(false);
  const handleStartSession = async () => {
    setStarting(true);
    try {
      const res = await axios.post('/api/attendance/start', { ...setupConfig, scanMode: startMode });
      if (res.data.success) {
        toast.success('Attendance session started successfully!');
        setSession(res.data.data);
        setMovementLog([]);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to start attendance session.');
      checkActiveSession(); // e.g. already started in another window
    } finally {
      setStarting(false);
    }
  };

  const requestEndSession = async (sessionId: string) => {
    try {
      const res = await axios.post('/api/attendance/end', { sessionId });
      if (res.data.success) {
        if (res.data.needsReview) {
          setAwayStudents(res.data.awayStudents);
          // Initialize review decisions to PRESENT by default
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
          toast.success('Attendance session completed successfully!', { id: 'session-closed' });
          setSession(null);
          fetchTodaySchedule();
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to end attendance session.');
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
      await axios.post('/api/attendance/reopen', { sessionId: session._id });
      setShowReviewModal(false);
      setReviewDecisions({});
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not resume scanning.');
    }
  };

  const handleFinalizeSession = async () => {
    if (!session) return;
    
    // Map decisions into array
    const decisionsArray = Object.keys(reviewDecisions).map((roll) => ({
      rollNumber: roll,
      finalDecision: reviewDecisions[roll]
    }));

    try {
      const res = await axios.post('/api/attendance/finalize', {
        sessionId: session._id,
        reviewDecisions: decisionsArray
      });
      if (res.data.success) {
        toast.success('Attendance session finalized & locked.', { id: 'session-closed' });
        setShowReviewModal(false);
        setSession(null);
        fetchTodaySchedule();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to finalize session decisions.');
      if (err.response?.status === 400 || err.response?.status === 404) checkActiveSession();
    }
  };

  // Preview selected schedule card values
  const getSelectedPreview = () => {
    return schedule.find((s) => s._id === setupConfig.timetableId);
  };

  const preview = getSelectedPreview();

  // Filter students based on search string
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
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="border-b border-pvpsit-border pb-4">
            <h1 className="text-2xl font-bold text-pvpsit-blue">Take class attendance</h1>
            <p className="text-xs text-slate-500 mt-1">Check the class below, then start.</p>
          </div>

          <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-6 space-y-5">
            {loadingSchedule ? (
              <div className="p-6 text-center text-slate-500">Finding your classes...</div>
            ) : schedule.length === 0 ? (
              <div className="p-6 bg-slate-50 border border-pvpsit-border rounded-lg text-center">
                <p className="text-sm font-bold text-pvpsit-dark">No classes are scheduled for you today.</p>
                <p className="text-xs text-slate-500 mt-1">For a workshop or training, use <b>An event</b> at the top of this page.</p>
              </div>
            ) : (
              <>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    {slotBadge(preview) === 'Now' ? 'Your class right now' : slotBadge(preview) === 'Next' ? 'Your next class' : 'Your class'}
                  </div>
                  {preview && <ClassCard slot={preview} selected badge={slotBadge(preview)} />}
                </div>
                {schedule.length > 1 && (
                  <details className="group" data-testid="other-classes">
                    <summary className="cursor-pointer select-none text-xs font-bold text-pvpsit-blue">
                      Choose a different class ({schedule.length - 1})
                    </summary>
                    <div className="mt-3 space-y-2">
                      {schedule
                        .filter((slot) => slot._id !== setupConfig.timetableId)
                        .map((slot) => (
                          <ClassCard
                            key={slot._id}
                            slot={slot}
                            badge={slotBadge(slot)}
                            onPick={() =>
                              setSetupConfig({ year: slot.year, semester: slot.semester, section: slot.section, timetableId: slot._id })
                            }
                          />
                        ))}
                    </div>
                  </details>
                )}
              </>
            )}

            <ScanModeControl value={startMode} onChange={setChosenMode} locked={scanSettings.lockScanMode} />

            <button
              onClick={handleStartSession}
              disabled={loadingSchedule || starting || !setupConfig.timetableId}
              className="w-full py-3 bg-pvpsit-blue hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition-colors disabled:bg-blue-300 flex items-center justify-center"
            >
              <Play className="w-4 h-4 mr-2" />
              START ATTENDANCE
            </button>
          </div>
        </div>
      ) : (
        
        // --- STAGE 2: LIVE ATTENDANCE DASHBOARD ---
        <div className="space-y-6 h-full flex flex-col">
          
          {/* Top Panel - Info Strip */}
          <div className="bg-pvpsit-card rounded-xl border border-pvpsit-border p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div>
              <span className="text-[10px] font-bold text-pvpsit-blue uppercase tracking-wider">
                Session Code: {session.sessionCode}
              </span>
              <h2 className="text-lg font-bold text-pvpsit-dark mt-0.5">
                {session.subjectId.shortName} - {session.subjectId.subjectName}
              </h2>
              <p className="text-xs text-slate-500 font-semibold mt-0.5">
                Section {session.section} | {session.laboratoryId?.laboratoryName || 'Theory Lecture Room'}
              </p>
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
              {/* Elapsed Timer */}
              <div className="flex items-center space-x-3 bg-slate-50 px-4 py-2 border border-pvpsit-border rounded-lg">
                <Clock className="w-5 h-5 text-pvpsit-blue" />
                <div className="text-center">
                  <div className="text-xs text-slate-400 font-bold uppercase tracking-wider leading-none">Running Timer</div>
                  <div className="text-base font-bold text-pvpsit-dark mt-0.5">{elapsedTime}</div>
                </div>
              </div>

              {/* Status Badge */}
              <span className="px-3 py-1.5 bg-green-50 text-pvpsit-success border border-green-200 text-xs font-bold rounded-lg animate-pulse">
                ACTIVE SCANNING
              </span>
            </div>
          </div>

          {/* Stats Bar */}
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



          {/* Main workspace splits */}
          <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 flex-1 overflow-hidden">
            
            {/* Left: Students Table (2 width) */}
            <div className="flex-1 min-w-0 bg-pvpsit-card rounded-xl border border-pvpsit-border flex flex-col overflow-hidden">
              <div className="p-4 border-b border-pvpsit-border flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-pvpsit-blue text-sm">Class Attendance list</h3>
                
                {/* Local search bar */}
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
                      <th className="px-4 py-3">Away Duration</th>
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
                            {std.scans.length ? new Date(std.scans[std.scans.length - 1].timestamp).toLocaleTimeString() : '-'}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{std.totalAwayMinutes} mins</td>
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
                These students were scanned OUT and are still away, or were refused at the scanner (defaulter / block list) so nothing was recorded for them. Mark each Present or Absent before final submission.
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
                  Submit & Lock Attendance
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
