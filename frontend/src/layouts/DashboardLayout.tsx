import { Footer } from '../components/Footer';
import React, { useState, useEffect } from 'react';
import { usePendingPhones, useRunningSession } from '../hooks/useHeaderStatus';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  Calendar,
  Users,
  Layers,
  BookOpen,
  ClipboardList,
  Sliders,
  LogOut,
  Clock,
  UserCheck,
  Menu,
  ChevronLeft,
  LayoutDashboard,
  Eye,
  Smartphone,
  Play,
  Radio
} from 'lucide-react';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

const WIDE = '(min-width: 1024px)';

const ITEM_ON = 'bg-pvpsit-blue text-white';
const ITEM_OFF = 'text-slate-600 hover:bg-slate-100';

/** The red number on a menu item or icon */
const Badge: React.FC<{ n: number; className?: string }> = ({ n, className = '' }) =>
  n > 0 ? (
    <span
      data-testid="phones-badge"
      aria-label={`${n} waiting`}
      className={`inline-flex min-w-[18px] items-center justify-center rounded-full bg-pvpsit-danger px-1 text-[10px] font-bold leading-[18px] text-white ${className}`}
    >
      {n > 99 ? '99+' : n}
    </span>
  ) : null;

/** True on laptop and desktop widths, where the menu stays on screen. */
const useWideScreen = () => {
  const [wide, setWide] = useState(() => window.matchMedia?.(WIDE).matches ?? true);
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    if (!query) return;
    const update = () => setWide(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
};

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({ children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  
  // Collapse state for sidebar
  const [collapsedPreference, setCollapsedPreference] = useState<boolean>(() => {
    const saved = localStorage.getItem('sidebar_collapsed');
    return saved === 'true';
  });

  const isWide = useWideScreen();
  const [menuOpen, setMenuOpen] = useState(false);
  const pendingPhones = usePendingPhones(location.pathname);
  const running = useRunningSession(location.pathname);
  const onTakeAttendance = location.pathname === '/take-attendance';
  // The slide-out menu is always shown in full
  const isCollapsed = isWide && collapsedPreference;

  useEffect(() => setMenuOpen(false), [location.pathname, isWide]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  // State for live clock
  const [time, setTime] = useState<Date>(new Date());

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleSidebar = () => {
    setCollapsedPreference(prev => {
      const next = !prev;
      localStorage.setItem('sidebar_collapsed', String(next));
      return next;
    });
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Build breadcrumbs dynamically based on path
  const getBreadcrumb = () => {
    const path = location.pathname;
    if (path.includes('/dashboard')) return 'Dashboard';
    if (path.includes('/take-attendance')) return 'Take Attendance';
    if (path.includes('/view-attendance')) return 'Past Sessions';
    if (path.includes('/phones')) return 'Student Phones';
    if (path.includes('/reports')) return 'Reports';
    if (path.includes('/settings')) return 'Settings';
    if (path.includes('/admin/faculty')) return 'Faculty';
    if (path.includes('/admin/students')) return 'Students';
    if (path.includes('/admin/subjects')) return 'Subjects';
    if (path.includes('/admin/elective-groups')) return 'Elective groups';
    if (path.includes('/admin/timetable')) return 'Timetable';
    return 'Dashboard';
  };

  const formattedDate = time.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });

  const formattedTime = time.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  return (
    <div className="flex h-screen h-[100dvh] w-full overflow-hidden bg-pvpsit-bg">

      {!isWide && menuOpen && (
        <div className="fixed inset-0 z-40 bg-black/40" data-testid="menu-backdrop" onClick={() => setMenuOpen(false)} />
      )}
      
      {/* SIDEBAR */}
      <aside 
        id="main-menu"
        // Choosing the page you are already on also closes the menu
        onClick={e => { if ((e.target as HTMLElement).closest('a')) setMenuOpen(false); }}
        className={`h-full shrink-0 bg-pvpsit-card flex flex-col overflow-y-auto border-r border-pvpsit-border transition-all duration-300 ${
          isCollapsed ? 'w-[72px]' : 'w-[280px]'
        } ${
          isWide ? '' : `fixed inset-y-0 left-0 z-50 max-w-[85vw] shadow-xl ${menuOpen ? 'translate-x-0 visible' : '-translate-x-full invisible'}`
        }`}
      >
        {/* LOGO AREA */}
        <div className={`shrink-0 border-b border-pvpsit-border flex flex-col items-center justify-center transition-all ${
          isCollapsed ? 'p-4 h-[120px]' : 'p-4 lg:p-6 h-[130px] lg:h-[150px]'
        }`}>
          <img 
            src="/pvpsit_logo.png" 
            alt="PVPSIT Logo" 
            className={`object-contain transition-all ${
              isCollapsed ? 'w-10 h-10' : 'w-16 h-16 mb-2'
            }`} 
          />
          {!isCollapsed && (
            <>
              <span className="text-base font-bold text-pvpsit-blue text-center">PVPSIT</span>
              <span className="text-[10px] font-bold text-pvpsit-dark text-center tracking-wide uppercase mt-0.5">
                Smart Attendance
              </span>
            </>
          )}
        </div>

        {/* NAVIGATION LINKS */}
        <nav className="flex-1 shrink-0 lg:shrink lg:min-h-0 px-3 py-6 space-y-1 lg:overflow-y-auto">
          
          {/* Main Navigation Group */}
          {!isCollapsed && (
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-2">
              Menu
            </div>
          )}

          {([
            ['/dashboard', 'Home', <LayoutDashboard key="i" className="w-5 h-5 shrink-0" />, 0],
            ['/take-attendance', 'Take Attendance', <Play key="i" className="w-5 h-5 shrink-0" />, 0],
            ['/phones', 'Student Phones', <Smartphone key="i" className="w-5 h-5 shrink-0" />, pendingPhones]
          ] as const).map(([to, label, icon, badge]) => (
            <Link
              key={to}
              to={to}
              title={isCollapsed ? label : ''}
              className={`flex items-center py-2.5 text-xs font-semibold rounded-lg transition-all ${isCollapsed ? 'justify-center px-0' : 'px-3'} ${location.pathname === to ? ITEM_ON : ITEM_OFF}`}
            >
              <span className={`relative ${isCollapsed ? '' : 'mr-3'}`}>
                {icon}
                {isCollapsed && <Badge n={badge} className="absolute -right-2 -top-2" />}
              </span>
              {!isCollapsed && <span className="flex-1">{label}</span>}
              {!isCollapsed && <Badge n={badge} />}
            </Link>
          ))}

          <div className="border-t border-slate-100 my-4"></div>
          {!isCollapsed && <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-2">Records</div>}
          {([
            ['/view-attendance', 'Past Sessions', <Eye key="i" className="w-5 h-5 shrink-0" />],
            ['/reports', 'Reports', <ClipboardList key="i" className="w-5 h-5 shrink-0" />]
          ] as const).map(([to, label, icon]) => (
            <Link
              key={to}
              to={to}
              title={isCollapsed ? label : ''}
              className={`flex items-center py-2.5 text-xs font-semibold rounded-lg transition-all ${isCollapsed ? 'justify-center px-0' : 'px-3'} ${location.pathname === to ? ITEM_ON : ITEM_OFF}`}
            >
              <span className={isCollapsed ? '' : 'mr-3'}>{icon}</span>
              {!isCollapsed && <span>{label}</span>}
            </Link>
          ))}

          {/* Admin Specific Links */}
          {user?.role === 'ADMIN' && (
            <>
              <div className="border-t border-slate-100 my-4"></div>
              {!isCollapsed && <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-2">Admin</div>}
              {([
                ['/admin/faculty', 'Faculty', <UserCheck key="i" className="w-5 h-5 shrink-0" />],
                ['/admin/students', 'Students', <Users key="i" className="w-5 h-5 shrink-0" />],
                ['/admin/subjects', 'Subjects', <BookOpen key="i" className="w-5 h-5 shrink-0" />],
                ['/admin/elective-groups', 'Electives', <Layers key="i" className="w-5 h-5 shrink-0" />],
                ['/admin/timetable', 'Timetable', <Calendar key="i" className="w-5 h-5 shrink-0" />],
                ['/settings', 'Settings', <Sliders key="i" className="w-5 h-5 shrink-0" />]
              ] as const).map(([to, label, icon]) => (
                <Link
                  key={to}
                  to={to}
                  title={isCollapsed ? label : ''}
                  className={`flex items-center py-2.5 text-xs font-semibold rounded-lg transition-all ${isCollapsed ? 'justify-center px-0' : 'px-3'} ${location.pathname === to ? ITEM_ON : ITEM_OFF}`}
                >
                  <span className={isCollapsed ? '' : 'mr-3'}>{icon}</span>
                  {!isCollapsed && <span>{label}</span>}
                </Link>
              ))}
            </>
          )}
        </nav>

        {/* BOTTOM USER LOGOUT AREA */}
        <div className={`shrink-0 border-t border-pvpsit-border bg-slate-50 transition-all ${
          isCollapsed ? 'p-2 flex flex-col items-center py-4' : 'p-4'
        }`}>
          <div className="flex items-center w-full">
            <div 
              className="w-10 h-10 bg-slate-200 text-slate-700 rounded-full flex items-center justify-center font-bold text-sm shrink-0"
              title={isCollapsed ? `${user?.fullName} (${user?.employeeId})` : ""}
            >
              {user?.fullName?.slice(0, 2).toUpperCase() || 'U'}
            </div>
            {!isCollapsed && (
              <div className="ml-3 overflow-hidden">
                <div className="text-sm font-bold text-pvpsit-dark truncate">{user?.fullName}</div>
                <div className="text-[10px] font-bold text-slate-500 truncate">{user?.employeeId} ({user?.role})</div>
              </div>
            )}
          </div>
          
        </div>
      </aside>

      {/* HEADER & MAIN VIEWPORT */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* HEADER */}
        <header className="min-h-[60px] lg:min-h-[72px] bg-pvpsit-card border-b border-pvpsit-border flex items-center justify-between gap-2 px-3 sm:px-6 py-2 shrink-0">

          {/* Left: menu button + page name */}
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              onClick={isWide ? toggleSidebar : () => setMenuOpen(true)}
              className="p-2.5 lg:p-2 shrink-0 hover:bg-slate-100 rounded-lg border border-slate-200/60 transition-colors text-slate-600 flex items-center justify-center"
              title={!isWide ? "Open menu" : isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              aria-controls="main-menu"
              aria-expanded={isWide ? !isCollapsed : menuOpen}
            >
              {!isWide || isCollapsed ? <Menu className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <span className="text-sm font-semibold text-pvpsit-blue truncate">{getBreadcrumb()}</span>
          </div>

          {/* Right: page actions (e.g. End Session) + Clock Widget */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
            {running && !onTakeAttendance && (
              <Link
                to={`/take-attendance?type=${running.kind}`}
                data-testid="running-pill"
                title="Go back to scanning"
                className="flex min-w-0 items-center gap-2 rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-xs font-bold text-green-700 hover:bg-green-100"
              >
                <Radio className="h-4 w-4 shrink-0 animate-pulse" />
                <span className="truncate max-w-[9rem] sm:max-w-[16rem]">
                  <span className="hidden sm:inline">Running: </span>
                  {running.title}
                </span>
              </Link>
            )}
            {!running && !onTakeAttendance && (
              <Link
                to="/take-attendance?type=class"
                data-testid="start-class"
                className="flex items-center gap-2 rounded-lg bg-pvpsit-success px-3 py-2 text-xs font-bold text-white hover:opacity-90"
              >
                <Play className="h-4 w-4" />
                <span className="hidden sm:inline">Start class</span>
                <span className="sr-only sm:hidden">Start class</span>
              </Link>
            )}
            <Link
              to="/phones"
              title="Student phones"
              aria-label="Student phones"
              className="relative hidden sm:flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100"
            >
              <Smartphone className="h-4 w-4" />
              <Badge n={pendingPhones} className="absolute -right-2 -top-2" />
            </Link>
            <div id="header-actions" className="flex items-center" />
            <div className="hidden md:flex items-center space-x-4 bg-slate-50 px-4 py-2 rounded-lg border border-pvpsit-border">
              <Clock className="w-4 h-4 text-pvpsit-blue" />
              <span className="text-xs text-slate-600 font-medium">
                {formattedDate} | {formattedTime}
              </span>
            </div>
            <button
              onClick={handleLogout}
              title="Logout"
              className="flex items-center justify-center gap-2 px-3 py-2 border border-slate-200 text-xs font-medium rounded-lg text-slate-700 bg-white hover:bg-slate-100 hover:text-pvpsit-danger hover:border-pvpsit-danger transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* MAIN VIEWPORT BODY */}
        <main className={`flex-1 overflow-auto p-3 sm:p-5 lg:p-8 ${isWide ? '' : 'pb-20'}`} style={{ scrollbarGutter: 'stable' }}>
          {/* Pages that fill the screen on a laptop grow with their content on small screens, so the footer follows them */}
          <div className={isWide ? 'h-full' : '[&>*]:!h-auto'}>{children}</div>
          {!isWide && (
            <div className="mt-6 -mx-3 -mb-3 sm:-mx-5 sm:-mb-5">
              <Footer />
            </div>
          )}
        </main>
        {isWide && <Footer />}
      </div>

      {/* On phones and tablets the main places sit at the bottom, within thumb reach */}
      {!isWide && (
        <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-pvpsit-border bg-pvpsit-card print:hidden">
          {([
            ['/dashboard', 'Home', <LayoutDashboard key="i" className="h-5 w-5" />, 0],
            ['/take-attendance', 'Attendance', <Play key="i" className="h-5 w-5" />, 0],
            ['/view-attendance', 'Records', <Eye key="i" className="h-5 w-5" />, 0],
            ['/phones', 'Phones', <Smartphone key="i" className="h-5 w-5" />, pendingPhones]
          ] as const).map(([to, label, icon, badge]) => (
            <Link
              key={to}
              to={to}
              className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${location.pathname === to ? 'text-pvpsit-blue' : 'text-slate-500'}`}
            >
              <span className="relative">
                {icon}
                <Badge n={badge} className="absolute -right-3 -top-2" />
              </span>
              {label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
};
