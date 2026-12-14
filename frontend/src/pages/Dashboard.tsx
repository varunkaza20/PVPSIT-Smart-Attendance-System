import React, { useState, useEffect } from 'react';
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
  AlertCircle,
  TrendingUp,
  Activity,
  ArrowRight
} from 'lucide-react';

interface ITimetableItem {
  _id: string;
  year: number;
  semester: number;
  section: string;
  subjectId: { _id: string; subjectName: string; shortName: string };
  laboratoryId?: { _id: string; laboratoryName: string };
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

  // Statistics State
  const [stats, setStats] = useState({
    sessionsCount: 0,
    presentCount: 0,
    absentCount: 0,
    averagePercentage: 0
  });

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

      // 2. Filter today's completed sessions to calculate Today's Stats
      const todayStr = new Date().toDateString();
      const todays = completedSessions.filter(s => new Date(s.startTime).toDateString() === todayStr);

      let sessionsCount = todays.length;
      let presentCount = 0;
      let totalRecordsCount = 0;

      todays.forEach(s => {
        // Both session lists are summaries: they carry counts, not the attendance array
        totalRecordsCount += s.totalStudents || 0;
        presentCount += s.presentCount || 0;
      });

      let absentCount = totalRecordsCount - presentCount;
      let averagePercentage = totalRecordsCount > 0 ? Math.round((presentCount / totalRecordsCount) * 100) : 0;

      setStats({
        sessionsCount,
        presentCount,
        absentCount,
        averagePercentage
      });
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



  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      
      {/* 1. WELCOME */}
      <div>
        <h1 className="text-2xl font-bold text-pvpsit-dark">
          {greeting}, {user?.fullName || 'User'}
        </h1>
        <p className="text-sm text-slate-500 font-medium mt-1">{todayFormatted}</p>
      </div>

      {/* 2. A RUNNING SESSION COMES FIRST, SO IT IS NEVER LOST */}
      {activeSessionsState.map((act) => {
        const isCustom = act.isCustom;
        return (
          <div key={act._id} data-testid="running-banner" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-green-300 bg-green-50 p-4">
            <div className="flex items-center gap-3 min-w-0">
              <Activity className="w-5 h-5 shrink-0 animate-pulse text-pvpsit-success" />
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase text-green-700">{isCustom ? 'Event running' : 'Class running'}</div>
                <div className="truncate text-sm font-bold text-pvpsit-dark">
                  {isCustom ? act.sessionTitle : `${act.subjectId?.shortName || 'Class'}${act.subjectId?.subjectName ? ' - ' + act.subjectId.subjectName : ''}`}
                </div>
              </div>
            </div>
            <button
              onClick={() => navigate(isCustom ? '/take-attendance?type=event' : '/take-attendance?type=class')}
              className="px-4 py-2 bg-pvpsit-success hover:opacity-90 text-white rounded-lg text-xs font-bold"
            >
              Back to scanning
            </button>
          </div>
        );
      })}

      {/* 3. THREE THINGS PEOPLE DO MOST */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {([
          ['/take-attendance?type=class', 'Take class attendance', 'From today\'s timetable', <Play key="a" className="w-5 h-5" />, 'text-pvpsit-blue bg-blue-50'],
          ['/take-attendance?type=event', 'Take event attendance', 'Workshop, training, seminar', <PlusCircle key="b" className="w-5 h-5" />, 'text-amber-600 bg-amber-50'],
          ['/view-attendance', 'Past sessions', 'Check, correct and download', <Eye key="c" className="w-5 h-5" />, 'text-emerald-600 bg-emerald-50']
        ] as const).map(([to, title, hint, icon, tone]) => (
          <button
            key={to}
            onClick={() => navigate(to)}
            className="bg-white border border-pvpsit-border hover:border-pvpsit-blue hover:shadow-md rounded-xl p-5 flex items-center gap-4 transition-all text-left"
          >
            <div className={`p-3 rounded-lg ${tone}`}>{icon}</div>
            <div>
              <div className="text-sm font-bold text-pvpsit-dark">{title}</div>
              <div className="text-[11px] font-semibold text-slate-400 mt-0.5">{hint}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Grid container for schedule & stats */}
      <div className="space-y-6">
        
        {/* 3. TODAY'S SCHEDULE (2 Cols) */}
        <div className="min-w-0 bg-white rounded-xl border border-pvpsit-border p-6 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-pvpsit-blue text-sm flex items-center">
              <Calendar className="w-4 h-4 mr-2" />
              Today's classes ({schedule.length})
            </h3>
          </div>

          {loadingSchedule ? (
            <div className="p-12 text-center text-slate-500 flex-1 flex flex-col items-center justify-center">
              <div className="w-8 h-8 border-4 border-pvpsit-blue border-t-transparent rounded-full animate-spin mb-3"></div>
              <span className="text-xs">Fetching daily schedule...</span>
            </div>
          ) : schedule.length === 0 ? (
            <div className="p-12 text-center text-slate-400 border-2 border-dashed border-slate-100 rounded-lg flex-1 flex flex-col items-center justify-center">
              <AlertCircle className="w-10 h-10 text-slate-300 mb-2" />
              <p className="text-xs font-semibold">No classes scheduled for you today.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-500 border-b border-pvpsit-border">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Time</th>
                    <th className="py-2.5 px-4 font-semibold">Subject</th>
                    <th className="py-2.5 px-4 font-semibold">Section</th>
                    {user?.role === 'ADMIN' && <th className="py-2.5 px-4 font-semibold">Faculty</th>}
                    <th className="py-2.5 px-4 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pvpsit-border">
                  {schedule.map((item) => {
                    const status = getSlotStatus(item.startTime, item.endTime);
                    return (
                      <tr key={item._id} className="hover:bg-slate-50/40">
                        <td className="py-3 px-4 font-bold text-slate-700 flex items-center">
                          <Clock className="w-3.5 h-3.5 text-slate-400 mr-1.5" />
                          {item.startTime} - {item.endTime}
                        </td>
                        <td className="py-3 px-4 font-semibold text-pvpsit-dark">
                          {item.subjectId?.shortName || 'N/A'} <span className="text-slate-400 font-medium">({item.subjectId?.subjectName || 'No Subject'})</span>
                          {item.laboratoryId && <span className="ml-1 text-[10px] font-bold text-slate-400">Lab: {item.laboratoryId.laboratoryName}</span>}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-600">{item.section}</td>
                        {user?.role === 'ADMIN' && (
                          <td className="py-3 px-4 text-slate-600 font-medium">
                            {item.facultyId?.fullName || 'Unassigned'}
                          </td>
                        )}
                        <td className="py-3 px-4 text-right">
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            status === 'Completed' ? 'bg-slate-100 text-slate-500' :
                            status === 'Active' ? 'bg-green-50 text-pvpsit-success border border-green-200 animate-pulse' :
                            'bg-blue-50 text-pvpsit-blue border border-blue-100'
                          }`}>
                            {status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 4. THE NUMBERS, FOR WHOEVER WANTS THEM */}
        <details className="bg-white rounded-xl border border-pvpsit-border p-4 shadow-sm" data-testid="today-numbers">
          <summary className="cursor-pointer select-none font-bold text-pvpsit-blue text-sm flex items-center">
            <TrendingUp className="w-4 h-4 mr-2" />
            Today's numbers
          </summary>
          <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-50 p-3 rounded-lg border border-pvpsit-border">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Sessions taken</div>
              <div className="text-lg font-bold text-pvpsit-dark mt-0.5">{stats.sessionsCount}</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg border border-pvpsit-border">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Present</div>
              <div className="text-lg font-bold text-pvpsit-success mt-0.5">{stats.presentCount}</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg border border-pvpsit-border">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Absent</div>
              <div className="text-lg font-bold text-pvpsit-danger mt-0.5">{stats.absentCount}</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg border border-pvpsit-border">
              <div className="text-[10px] font-bold text-slate-400 uppercase">Average attendance</div>
              <div className="text-lg font-bold text-pvpsit-blue mt-0.5">{stats.averagePercentage}%</div>
            </div>
          </div>
        </details>

      </div>

      {/* Grid container for recent sessions & activities */}
      <div>
        {/* 5. RECENT SESSIONS */}
        <div className="min-w-0 bg-white rounded-xl border border-pvpsit-border p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-pvpsit-blue text-sm">Recent sessions</h3>
            <button 
              onClick={() => navigate('/view-attendance')}
              className="text-xs font-bold text-pvpsit-blue hover:text-blue-700 flex items-center"
            >
              See all
              <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </button>
          </div>

          {loadingRecent ? (
            <div className="p-12 text-center text-slate-500">
              <div className="w-8 h-8 border-4 border-pvpsit-blue border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <span className="text-xs">Loading sessions...</span>
            </div>
          ) : recentSessions.length === 0 ? (
            <div className="p-12 text-center text-slate-400 border-2 border-dashed border-slate-100 rounded-lg">
              <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-semibold">No recent sessions found.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {recentSessions.slice(0, 5).map((session) => {
                const present = session.presentCount || 0;
                const pct = session.totalStudents > 0 ? Math.round((present / session.totalStudents) * 100) : 0;
                
                const timeStr = new Date(session.startTime).toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true
                });
                const dateStr = new Date(session.startTime).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric'
                });

                const isCustom = session.isCustom;

                return (
                  <div 
                    key={session._id}
                    onClick={() => navigate(`/view-attendance?sessionId=${session._id}&type=${isCustom ? 'custom' : 'regular'}`)}
                    className="p-4 border border-pvpsit-border hover:border-pvpsit-blue hover:shadow-sm rounded-xl cursor-pointer transition-all flex items-center justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="text-[9px] font-bold bg-slate-100 text-slate-500 px-2 py-0.5 rounded uppercase">
                          {session.sessionCode}
                        </span>
                        {isCustom && (
                          <span className="text-[8px] font-bold bg-orange-50 text-orange-600 px-1.5 py-0.5 rounded uppercase border border-orange-100">
                            Event
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-pvpsit-dark">
                        {isCustom ? session.sessionTitle : `${session.subjectId?.shortName || 'N/A'} - ${session.subjectId?.subjectName || 'No Subject'}`}
                      </h4>
                      <div className="flex items-center space-x-3 text-[11px] text-slate-500 font-semibold">
                        <span>{isCustom ? `Venue: ${session.venue}` : `Sec ${session.section}`}</span>
                        <span>•</span>
                        <span>{dateStr} | {timeStr}</span>
                        <span>•</span>
                        <span>{session.totalStudents} students</span>
                      </div>
                    </div>

                    <div className="text-right space-y-1">
                      <span className="text-sm font-black text-pvpsit-blue">{pct}%</span>
                      <div className="text-[9px] text-slate-400 font-bold uppercase">Rate</div>
                      <div className="w-24 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="bg-pvpsit-blue h-full rounded-full" 
                          style={{ width: `${pct}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>

    </div>
  );
};
