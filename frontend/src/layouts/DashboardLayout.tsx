import { Footer } from '../components/Footer';
import React, { useState, useEffect, useRef } from 'react';
import { usePendingPhones, useRunningSession } from '../hooks/useHeaderStatus';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  Calendar,
  Users,
  BookOpen,
  ClipboardList,
  Sliders,
  LogOut,
  UserCheck,
  ChevronRight,
  ChevronDown,
  LayoutDashboard,
  Eye,
  Smartphone,
  Play,
  Radio,
  ShieldCheck,
  Ellipsis,
  Menu
} from 'lucide-react';
import { formatTime } from '../utils/time';
import { HEADER_CRUMB_ID } from '../components/HeaderCrumb';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

const WIDE = '(min-width: 1024px)';

const ITEM_ON = 'bg-pvpsit-blue text-white';
const ITEM_OFF = 'text-slate-600 hover:bg-slate-100';

/** The four administrator pages, kept together under one "Admin" heading. */
const ADMIN_PAGES = [
  ['/admin/faculty', 'Faculty', UserCheck],
  ['/admin/students', 'Students', Users],
  ['/admin/subjects', 'Subjects', BookOpen],
  ['/admin/timetable', 'Timetable', Calendar]
] as const;

const PAGE_NAMES: [string, string][] = [
  ['/dashboard', 'Dashboard'],
  ['/take-attendance', 'Take Attendance'],
  ['/view-attendance', 'Past Sessions'],
  ['/phones', 'Student Phones'],
  ['/reports', 'Reports'],
  ['/settings', 'Settings'],
  ['/admin/faculty', 'Faculty'],
  ['/admin/students', 'Students'],
  ['/admin/subjects', 'Subjects'],
  ['/admin/timetable', 'Timetable']
];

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
  const path = location.pathname;
  const isAdmin = user?.role === 'ADMIN';

  // The menu is a slim strip of icons. Hovering opens it over the page; the button at the top keeps it open.
  const [pinned, setPinned] = useState<boolean>(() => localStorage.getItem('sidebar_pinned') === 'true');
  const [adminOpen, setAdminOpen] = useState(() => path.startsWith('/admin'));
  const [moreOpen, setMoreOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const isWide = useWideScreen();
  const pendingPhones = usePendingPhones(path);
  const running = useRunningSession(path);
  const onTakeAttendance = path === '/take-attendance';
  const expanded = isWide && pinned;
  const isCollapsed = !expanded;
  const onAdminPage = path.startsWith('/admin');

  useEffect(() => {
    setMoreOpen(false);
    setUserMenuOpen(false);
    if (path.startsWith('/admin')) setAdminOpen(true);
  }, [path, isWide]);

  useEffect(() => {
    if (!moreOpen && !userMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMoreOpen(false);
      setUserMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [moreOpen, userMenuOpen]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!userMenuRef.current?.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [userMenuOpen]);

  // State for the clock (hours and minutes only)
  const [time, setTime] = useState<Date>(new Date());
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  const togglePinned = () => {
    setPinned(prev => {
      const next = !prev;
      localStorage.setItem('sidebar_pinned', String(next));
      return next;
    });
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const pageName = PAGE_NAMES.find(([p]) => path.includes(p))?.[1] || 'Dashboard';
  const formattedDate = time.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
  const formattedTime = formatTime(time);
  const initials = user?.fullName?.slice(0, 2).toUpperCase() || 'U';

  const link = (to: string, label: string, Icon: React.ElementType, badge = 0) => (
    <Link
      key={to}
      to={to}
      title={isCollapsed ? label : ''}
      className={`flex items-center py-2.5 text-xs font-semibold rounded-lg transition-all ${isCollapsed ? 'justify-center px-0' : 'px-3'} ${path === to ? ITEM_ON : ITEM_OFF}`}
    >
      <span className={`relative ${isCollapsed ? '' : 'mr-3'}`}>
        <Icon className="w-5 h-5 shrink-0" />
        {isCollapsed && <Badge n={badge} className="absolute -right-2 -top-2" />}
      </span>
      {!isCollapsed && <span className="flex-1 whitespace-nowrap">{label}</span>}
      {!isCollapsed && <Badge n={badge} />}
    </Link>
  );

  const moreActive = ['/phones', '/reports', ...ADMIN_PAGES.map(([to]) => to)].includes(path);

  return (
    <div className="flex h-screen h-[100dvh] w-full overflow-hidden bg-pvpsit-bg">

      {/* SIDEBAR (laptops and desktops). It keeps its place; opening it covers the page instead of pushing it. */}
      {isWide && (
        <div className={`relative h-full shrink-0 transition-[width] duration-200 ${pinned ? 'w-[232px]' : 'w-[60px]'}`}>
          <aside
            id="main-menu"
            className={`absolute inset-y-0 left-0 z-40 bg-pvpsit-card flex flex-col overflow-y-auto overflow-x-hidden border-r border-pvpsit-border transition-[width] duration-200 ${
              expanded ? 'w-[232px]' : 'w-[60px]'
            }`}
          >
            {/* KEEP OPEN / SHRINK BUTTON, at the top of the sidebar */}
            <div className="shrink-0 px-3 py-2 border-b border-pvpsit-border">
              <button
                type="button"
                onClick={togglePinned}
                data-testid="sidebar-toggle"
                title={pinned ? 'Collapse Sidebar' : 'Expand Sidebar'}
                aria-label={pinned ? 'Collapse Sidebar' : 'Expand Sidebar'}
                aria-controls="main-menu"
                aria-expanded={pinned}
                className={`w-full flex items-center py-2 text-xs font-semibold rounded-lg text-slate-500 hover:bg-slate-100 transition-colors ${isCollapsed ? 'justify-center px-0' : 'px-3'}`}
              >
                <Menu className={`w-5 h-5 shrink-0 ${isCollapsed ? '' : 'mr-3'}`} />
                {!isCollapsed && <span className="whitespace-nowrap">Collapse menu</span>}
              </button>
            </div>

            {/* LOGO: only while the menu is open */}
            {!isCollapsed && (
              <div className="shrink-0 border-b border-pvpsit-border flex flex-col items-center justify-center p-4 h-[170px]">
                <img src="/pvpsit_logo.png" alt="PVPSIT Logo" className="w-24 h-24 object-contain mb-2" />
                <span className="text-base font-bold text-pvpsit-blue text-center">PVPSIT</span>
                <span className="text-[10px] font-bold text-pvpsit-dark text-center tracking-wide uppercase mt-0.5">
                  Smart Attendance
                </span>
              </div>
            )}

            {/* NAVIGATION LINKS */}
            <nav className="flex-1 shrink-0 px-3 py-4 space-y-1">
              {!isCollapsed && <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-2">Menu</div>}
              {link('/dashboard', 'Home', LayoutDashboard)}
              {link('/take-attendance', 'Take Attendance', Play)}
              {link('/phones', 'Student Phones', Smartphone, pendingPhones)}

              <div className="border-t border-slate-100 my-3"></div>
              {!isCollapsed && <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-2">Records</div>}
              {link('/view-attendance', 'Past Sessions', Eye)}
              {link('/reports', 'Reports', ClipboardList)}

              {/* Administrator pages, folded under one heading */}
              {isAdmin && (
                <>
                  <div className="border-t border-slate-100 my-3"></div>
                  <button
                    type="button"
                    onClick={() => setAdminOpen(open => !open)}
                    aria-expanded={adminOpen}
                    aria-controls="admin-pages"
                    title={isCollapsed ? 'Admin' : ''}
                    className={`w-full flex items-center py-2.5 text-xs font-semibold rounded-lg transition-all ${isCollapsed ? 'justify-center px-0' : 'px-3'} ${onAdminPage && !adminOpen ? ITEM_ON : ITEM_OFF}`}
                  >
                    <ShieldCheck className={`w-5 h-5 shrink-0 ${isCollapsed ? '' : 'mr-3'}`} />
                    {!isCollapsed && <span className="flex-1 text-left">Admin</span>}
                    {!isCollapsed && <ChevronDown className={`w-4 h-4 transition-transform ${adminOpen ? '' : '-rotate-90'}`} />}
                  </button>
                  {adminOpen && (
                    <div id="admin-pages" className={`space-y-1 ${isCollapsed ? '' : 'ml-3 border-l border-slate-100 pl-2'}`}>
                      {ADMIN_PAGES.map(([to, label, Icon]) => link(to, label, Icon))}
                    </div>
                  )}
                </>
              )}
            </nav>
          </aside>
        </div>
      )}

      {/* HEADER & MAIN VIEWPORT */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* HEADER */}
        <header className="min-h-[48px] lg:min-h-[52px] bg-pvpsit-card border-b border-pvpsit-border flex items-center justify-between gap-2 px-3 sm:px-6 py-1.5 shrink-0">

          {/* Left: where you are. On a laptop only the administrator pages show it; the pages have their own headings. */}
          <nav aria-label="Breadcrumb" className={`flex items-center gap-2 min-w-0 text-sm font-semibold text-pvpsit-blue ${isWide && !onAdminPage ? 'hidden' : ''}`}>
            {onAdminPage && (
              <>
                <span className="hidden sm:inline text-slate-400">Admin</span>
                <ChevronRight className="hidden sm:block h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              </>
            )}
            <span className="truncate">{pageName}</span>
            <span id={HEADER_CRUMB_ID} className="flex items-center gap-2 min-w-0" />
          </nav>

          {/* Right: page actions, clock and the user menu */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0 ml-auto">
            {running && !onTakeAttendance && (
              <Link
                to={`/take-attendance?type=${running.kind}`}
                data-testid="running-pill"
                title="Go back to scanning"
                className="flex min-w-0 items-center gap-2 rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700 hover:bg-green-100"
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
                className="flex items-center gap-2 rounded-lg bg-pvpsit-success px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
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
              className="relative hidden sm:flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <Smartphone className="h-4 w-4" />
              <Badge n={pendingPhones} className="absolute -right-2 -top-2" />
            </Link>
            <div id="header-actions" className="flex items-center" />
            <span data-testid="clock" title={formattedDate} className="hidden md:block text-xs font-semibold text-slate-600 tabular-nums">
              {formattedTime}
            </span>

            {/* User menu */}
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen(open => !open)}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-label="Account menu"
                title={`${user?.fullName} (${user?.employeeId})`}
                className="w-9 h-9 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-full flex items-center justify-center font-bold text-xs shrink-0 transition-colors"
              >
                {initials}
              </button>
              {userMenuOpen && (
                <div role="menu" className="absolute right-0 mt-2 w-56 bg-white border border-pvpsit-border rounded-xl shadow-md py-1 z-50">
                  <div className="px-4 py-3 border-b border-slate-100">
                    <div className="text-sm font-bold text-pvpsit-dark truncate">{user?.fullName}</div>
                    <div className="text-[10px] font-bold text-slate-500 truncate">{user?.employeeId} ({user?.role})</div>
                  </div>
                  {isAdmin && (
                    <Link to="/settings" role="menuitem" className="flex items-center px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                      <Sliders className="w-4 h-4 mr-2 text-slate-500" /> Settings
                    </Link>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="w-full flex items-center px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-pvpsit-danger text-left"
                  >
                    <LogOut className="w-4 h-4 mr-2" /> Logout
                  </button>
                </div>
              )}
            </div>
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
        <>
          {moreOpen && (
            <div className="fixed inset-0 z-40 bg-black/40" data-testid="more-backdrop" onClick={() => setMoreOpen(false)} />
          )}
          {moreOpen && (
            <div id="more-sheet" role="menu" aria-label="More" className="fixed inset-x-0 bottom-[56px] z-50 max-h-[70vh] overflow-y-auto rounded-t-2xl border-t border-pvpsit-border bg-pvpsit-card p-3 shadow-xl">
              {([
                ['/phones', 'Student Phones', Smartphone, pendingPhones],
                ['/reports', 'Reports', ClipboardList, 0]
              ] as const).map(([to, label, Icon, badge]) => (
                <Link key={to} to={to} role="menuitem" className={`flex items-center rounded-lg px-3 py-3 text-sm font-semibold ${path === to ? ITEM_ON : ITEM_OFF}`}>
                  <Icon className="mr-3 h-5 w-5" />
                  <span className="flex-1">{label}</span>
                  <Badge n={badge} />
                </Link>
              ))}
              {isAdmin && (
                <>
                  <div className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">Admin</div>
                  {ADMIN_PAGES.map(([to, label, Icon]) => (
                    <Link key={to} to={to} role="menuitem" className={`flex items-center rounded-lg px-3 py-3 text-sm font-semibold ${path === to ? ITEM_ON : ITEM_OFF}`}>
                      <Icon className="mr-3 h-5 w-5" />
                      {label}
                    </Link>
                  ))}
                </>
              )}
            </div>
          )}
          <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-50 flex h-[56px] border-t border-pvpsit-border bg-pvpsit-card print:hidden">
            {([
              ['/dashboard', 'Home', LayoutDashboard],
              ['/take-attendance', 'Attendance', Play],
              ['/view-attendance', 'Past Sessions', Eye]
            ] as const).map(([to, label, Icon]) => (
              <Link
                key={to}
                to={to}
                className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${path === to ? 'text-pvpsit-blue' : 'text-slate-500'}`}
              >
                <Icon className="h-5 w-5" />
                {label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => setMoreOpen(open => !open)}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              aria-controls="more-sheet"
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${moreOpen || moreActive ? 'text-pvpsit-blue' : 'text-slate-500'}`}
            >
              <span className="relative">
                <Ellipsis className="h-5 w-5" />
                <Badge n={pendingPhones} className="absolute -right-3 -top-2" />
              </span>
              More
            </button>
          </nav>
        </>
      )}
    </div>
  );
};
