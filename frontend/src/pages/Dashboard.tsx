import React, { useState, useEffect } from 'react';
import { venueOf } from '../utils/venue';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../contexts/AuthContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { 
  Play, 
  PlusCircle, 
  Eye, 
  Calendar, 
  Clock, 
  Activity,
  ArrowRight
} from 'lucide-react';
import { formatTime, time12 } from '../utils/time';

interface ITimetableItem {
  _id: string;
  year: number;
  semester: number;
  section: string;
  subjectId: { _id: string; subjectName: string; shortName: string };
  laboratoryId?: { _id: string; laboratoryName: string };
  venue?: string;
  startTime: string;
  endTime: string;
  facultyId: { _id: string; fullName: string };
}

interface IRecentSession {
  _id: string;
  sessionCode: string;
  subjectId?: { _id: string; subjectName: string; shortName: string };
  sessionTitle?: string;
  section?: string;
  venue?: string;
  startTime: string;
  totalStudents: number;
  attendance: any[];
  sessionStatus?: 'ACTIVE' | 'ENDING' | 'COMPLETED';
  isCustom?: boolean;
  presentCount?: number;
  attendancePercentage?: number;
}

export const Dashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [greeting, setGreeting] = useState('');
  const [schedule, setSchedule] = useState<ITimetableItem[]>([]);
  const [recentSessions, setRecentSessions] = useState<IRecentSession[]>([]);
  const [activeSessionsState, setActiveSessionsState] = useState<IRecentSession[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(true);
  const [loadingRecent, setLoadingRecent] = useState(true);

  // Calculate dynamic greeting based on local time
  useEffect(() => {
    const hrs = new Date().getHours();
    if (hrs < 12) setGreeting('Good Morning');
    else if (hrs < 17) setGreeting('Good Afternoon');
    else setGreeting('Good Evening');
  }, []);

  // Fetch today's schedule
  const fetchTodaySchedule = async (quiet = false) => {
    if (!quiet) setLoadingSchedule(true);
    try {
      const res = await axios.get('/api/faculty/timetable/today');
      if (res.data.success) {
        let slots = res.data.data as ITimetableItem[];
        // Both Admin and Faculty should see only their own schedule
        slots = slots.filter(s => s.facultyId?._id === user?.id);
        // Sort chronologically by startTime (e.g. 09:00 AM)
        slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
        setSchedule(slots);
      }
    } catch (err) {
      console.error('Failed to load today\'s timetable.');
    } finally {
      setLoadingSchedule(false);
    }
  };

  // Fetch recent completed sessions and calculate stats
  const fetchRecentAndStats = async (quiet = false) => {
    if (!quiet) setLoadingRecent(true);
    try {
      // Ask only for what is shown: open sessions, the latest few, and today's. (Fetching every
      // session ever taken grew with each semester.)
      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      const wanted = [{ status: 'open' }, { status: 'completed', limit: 5 }, { status: 'completed', since: midnight.toISOString() }];
      const load = (url: string, isCustom: boolean) =>
        Promise.all(wanted.map((params) => axios.get(url, { params: isCustom ? { ...params, sortBy: 'started' } : params })))
          .then((replies) => {
            // The latest five and today's overlap
            const unique = new Map<string, any>(replies.flatMap((r) => r.data.data).map((s: any) => [s._id, s]));
            return Array.from(unique.values()).map((s) => ({ ...s, isCustom }));
          });
      const [regular, custom] = await Promise.all([
        load('/api/attendance/sessions', false),
        load('/api/custom-attendance/sessions', true)
      ]);
      const allSessions: IRecentSession[] = [...regular, ...custom];

      // Sort chronologically descending (latest first)
      allSessions.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

      // Under "Recent Attendance Sessions", show the completed sessions (sessionStatus === 'COMPLETED')
      const completedSessions = allSessions.filter(s => s.sessionStatus === 'COMPLETED');
      setRecentSessions(completedSessions.slice(0, 5));

      // Under "Active Sessions", show active sessions (sessionStatus !== 'COMPLETED')
      const activeSessions = allSessions.filter(s => s.sessionStatus === 'ACTIVE' || s.sessionStatus === 'ENDING');
      setActiveSessionsState(activeSessions);
    } catch (err) {
      console.error('Failed to fetch sessions data.');
    } finally {
      setLoadingRecent(false);
    }
  };

  useEffect(() => {
    fetchTodaySchedule();
    fetchRecentAndStats();
  }, [user?.id]);

  useRefreshOnFocus(() => {
    fetchTodaySchedule(true);
    fetchRecentAndStats(true);
  });

  // Derive schedule slot status based on time comparisons
  const getSlotStatus = (startTimeStr: string, endTimeStr: string): 'Upcoming' | 'Active' | 'Completed' => {
    const now = new Date();
    const timeToMinutes = (tStr: string) => {
      const [time, modifier] = tStr.split(' ');
      let [hours, minutes] = time.split(':').map(Number);
      if (modifier === 'PM' && hours < 12) hours += 12;
      if (modifier === 'AM' && hours === 12) hours = 0;
      return hours * 60 + minutes;
    };

    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const startMinutes = timeToMinutes(startTimeStr);
    const endMinutes = timeToMinutes(endTimeStr);

    if (currentMinutes < startMinutes) return 'Upcoming';
    if (currentMinutes > endMinutes) return 'Completed';
    return 'Active';
  };



  const isAdmin = user?.role === 'ADMIN';
  const statusStyle = (status: string) =>
    status === 'Completed' ? 'bg-slate-100 text-slate-500' :
    status === 'Active' ? 'bg-green-50 text-pvpsit-success border border-green-200 animate-pulse' :
    'bg-blue-50 text-pvpsit-blue border border-blue-100';

  return (
    <div className="space-y-5 animate-fade-in pb-8">

      {/* 1. WELCOME AND THE THREE THINGS PEOPLE DO MOST, ON ONE LINE */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-pvpsit-dark">
          {greeting}, {user?.fullName || 'User'}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => navigate('/take-attendance?type=class')}
            className="flex h-11 items-center gap-2 rounded-lg bg-pvpsit-blue px-5 text-base font-bold text-white transition-opacity hover:opacity-90"
          >
            <Play className="h-5 w-5" /> Take class attendance
          </button>
          <button
            onClick={() => navigate('/take-attendance?type=event')}
            className="flex h-11 items-center gap-2 rounded-lg border border-pvpsit-border bg-white px-4 text-base font-semibold text-pvpsit-dark transition-colors hover:border-pvpsit-blue"
          >
            <PlusCircle className="h-5 w-5 text-amber-600" /> Take event attendance
          </button>
          <button
            onClick={() => navigate('/view-attendance')}
            className="flex h-11 items-center gap-2 rounded-lg border border-pvpsit-border bg-white px-4 text-base font-semibold text-pvpsit-dark transition-colors hover:border-pvpsit-blue"
          >
            <Eye className="h-5 w-5 text-emerald-600" /> Past sessions
          </button>
        </div>
      </div>

      {/* 2. A RUNNING SESSION COMES FIRST, SO IT IS NEVER LOST */}
      {activeSessionsState.map((act) => {
        const isCustom = act.isCustom;
        return (
          <div key={act._id} data-testid="running-banner" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-green-300 bg-green-50 p-4">
            <div className="flex items-center gap-3 min-w-0">
              <Activity className="w-5 h-5 shrink-0 animate-pulse text-pvpsit-success" />
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase text-green-700">{isCustom ? 'Event running' : 'Class running'}</div>
                <div className="truncate text-base font-bold text-pvpsit-dark">
                  {isCustom ? act.sessionTitle : `${act.subjectId?.shortName || 'Class'}${act.subjectId?.subjectName ? ' - ' + act.subjectId.subjectName : ''}`}
                </div>
              </div>
            </div>
            <button
              onClick={() => navigate(isCustom ? '/take-attendance?type=event' : '/take-attendance?type=class')}
              className="px-4 py-2 bg-pvpsit-success hover:opacity-90 text-white rounded-lg text-sm font-bold"
            >
              Back to scanning
            </button>
          </div>
        );
      })}

      {/* 3. TODAY'S CLASSES (left) AND RECENT SESSIONS (right) SIDE BY SIDE ON WIDE SCREENS */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">

        <section className="min-w-0 rounded-xl border border-pvpsit-border bg-white p-5 shadow-sm xl:col-span-3">
          <h2 className="mb-3 flex items-center text-base font-bold text-pvpsit-blue">
            <Calendar className="mr-2 h-5 w-5" />
            Today's classes ({schedule.length})
          </h2>

          {loadingSchedule ? (
            <p className="py-6 text-center text-sm text-slate-500">Loading today's classes...</p>
          ) : schedule.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm font-semibold text-slate-400">
              No classes today. For a workshop or training, start an event.
            </p>
          ) : (
            <ul className="divide-y divide-pvpsit-border">
              {schedule.map((item) => {
                const status = getSlotStatus(item.startTime, item.endTime);
                return (
                  <li key={item._id} className="flex items-center gap-4 py-3">
                    <div className="flex w-40 shrink-0 items-center text-base font-bold text-slate-700">
                      <Clock className="mr-2 h-4 w-4 text-slate-400" />
                      {time12(item.startTime)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-base font-bold text-pvpsit-dark">
                        {item.subjectId?.subjectName || 'No Subject'}
                        <span className="ml-2 text-sm font-semibold text-slate-400">{item.subjectId?.shortName}</span>
                      </div>
                      <div className="truncate text-sm font-medium text-slate-500">
                        Section {item.section}
                        {venueOf(item) && <> · {venueOf(item)}</>}
                        {isAdmin && <> · {item.facultyId?.fullName || 'Unassigned'}</>}
                        <> · until {time12(item.endTime)}</>
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold uppercase ${statusStyle(status)}`}>
                      {status}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="min-w-0 rounded-xl border border-pvpsit-border bg-white p-5 shadow-sm xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-pvpsit-blue">Recent sessions</h2>
            <button
              onClick={() => navigate('/view-attendance')}
              className="flex items-center text-sm font-bold text-pvpsit-blue hover:text-blue-700"
            >
              See all
              <ArrowRight className="ml-1 h-4 w-4" />
            </button>
          </div>

          {loadingRecent ? (
            <p className="py-6 text-center text-sm text-slate-500">Loading sessions...</p>
          ) : recentSessions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm font-semibold text-slate-400">
              No sessions yet.
            </p>
          ) : (
            <ul className="divide-y divide-pvpsit-border">
              {recentSessions.slice(0, 5).map((session) => {
                const present = session.presentCount || 0;
                const pct = session.totalStudents > 0 ? Math.round((present / session.totalStudents) * 100) : 0;
                const isCustom = session.isCustom;
                const dateStr = new Date(session.startTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                return (
                  <li key={session._id}>
                    <button
                      onClick={() => navigate(`/view-attendance?sessionId=${session._id}&type=${isCustom ? 'custom' : 'regular'}`)}
                      className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-base font-bold text-pvpsit-dark">
                            {isCustom ? session.sessionTitle : (session.subjectId?.subjectName || 'No Subject')}
                          </span>
                          {isCustom && (
                            <span className="shrink-0 rounded border border-orange-100 bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-orange-600">Event</span>
                          )}
                        </div>
                        <div className="truncate text-sm font-medium text-slate-500">
                          {isCustom ? session.venue : `Section ${session.section}`} · {dateStr}, {formatTime(session.startTime)} · {present}/{session.totalStudents} present
                        </div>
                      </div>
                      <span className="w-12 shrink-0 text-right text-base font-black text-pvpsit-blue">{pct}%</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
