import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckSquare,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

export type NavRoute =
  | 'dashboard'
  | 'chat'
  | 'materials'
  | 'flashcards'
  | 'quiz'
  | 'planner'
  | 'analytics'
  | 'profile';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'chat', label: 'Tutor Chat', icon: MessageSquareText },
  { id: 'materials', label: 'Materials', icon: BookOpen },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'quiz', label: 'Quizzes', icon: CheckSquare },
  { id: 'planner', label: 'Study Plan', icon: CalendarClock },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: UserCircle2 },
];

const ROUTE_TITLES: Record<NavRoute, string> = {
  dashboard: 'Overview',
  chat: 'AI Tutor Chat',
  materials: 'Study Materials',
  flashcards: 'Flashcards',
  quiz: 'AI Quizzes',
  planner: 'Adaptive Study Plan',
  analytics: 'Learning Analytics',
  profile: 'Account & Profile',
};

interface AppShellProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  children: ReactNode;
  primaryAction?: ReactNode;
}

export function AppShell({ activeRoute, onNavigate, children, primaryAction }: AppShellProps) {
  const { theme, toggleTheme } = useTheme();
  const { profile, user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNav = (route: NavRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const displayName = profile?.displayName || user?.displayName || 'Student';
  const email = profile?.email || user?.email || '';

  return (
    <div className="min-h-screen flex text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col crystal-panel border-r border-white/60 dark:border-blue-200/12 sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-slate-300/45 dark:border-blue-200/10">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="touch-press font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 rounded-md px-1 -ml-1"
          >
            Study<span className="text-indigo-600 dark:text-indigo-400">AI</span>
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`touch-press w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-500/14 dark:bg-indigo-400/18 text-indigo-700 dark:text-indigo-200 border border-indigo-400/35 dark:border-indigo-300/28 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] dark:shadow-[inset_0_1px_0_rgba(224,238,255,0.18)]'
                    : 'border border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/55 dark:hover:bg-white/6 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-300/45 dark:border-blue-200/10 space-y-3">
          <div className="flex items-center gap-3 px-2">
            {profile?.photoURL ? (
              <img
                src={profile.photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full object-cover shrink-0 border border-white/80 dark:border-blue-200/20"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border border-indigo-400/25 flex items-center justify-center text-xs font-semibold shrink-0">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {displayName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="crystal-btn-secondary touch-press flex-1 flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign out"
              className="crystal-btn-secondary touch-press flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
          />
          <div className="animate-drawer-in relative z-10 w-68 max-w-[82vw] crystal-panel border-r border-white/60 dark:border-blue-200/14 flex flex-col h-full">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-300/45 dark:border-blue-200/10">
              <span className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Study<span className="text-indigo-600 dark:text-indigo-400">AI</span>
              </span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="touch-press p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/8"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`touch-press w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                      isActive
                        ? 'bg-indigo-500/14 dark:bg-indigo-400/18 text-indigo-700 dark:text-indigo-200 border border-indigo-400/35 dark:border-indigo-300/28'
                        : 'border border-transparent text-slate-600 dark:text-slate-400 hover:bg-white/45 dark:hover:bg-white/6'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-300/45 dark:border-blue-200/10 flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="crystal-btn-secondary touch-press flex-1 flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                aria-label="Sign out"
                className="crystal-btn-secondary touch-press rounded-lg px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 sticky top-0 z-30 crystal-panel border-b border-white/60 dark:border-blue-200/10 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="touch-press lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/8"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white truncate">
              {ROUTE_TITLES[activeRoute]}
            </h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="touch-press lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/8"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {primaryAction}
          </div>
        </header>

        <main
          key={activeRoute}
          className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-[1280px] w-full mx-auto animate-view-in"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
