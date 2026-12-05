import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  FolderKanban,
  Globe,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Monitor,
  Moon,
  NotebookPen,
  Repeat,
  Search,
  Settings,
  Sun,
  Target,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { signOutUser } from '../lib/firebase';
import { t, type TranslationKey } from '../lib/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';
import { GlobalSearchModal } from './GlobalSearchModal';
import { NotificationsPopover } from './NotificationsPopover';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', labelKey: 'navDashboard', icon: LayoutDashboard },
  { to: '/goals', labelKey: 'navGoals', icon: Target },
  { to: '/projects', labelKey: 'navProjects', icon: FolderKanban },
  { to: '/tasks', labelKey: 'navTasks', icon: CheckSquare },
  { to: '/habits', labelKey: 'navHabits', icon: Repeat },
  { to: '/calendar', labelKey: 'navCalendar', icon: Calendar },
  { to: '/ai-coach', labelKey: 'navAICoach', icon: Bot },
  { to: '/finance', labelKey: 'navFinance', icon: Wallet },
  { to: '/trading', labelKey: 'navTrading', icon: TrendingUp },
  { to: '/learning', labelKey: 'navLearning', icon: BookOpen },
  { to: '/fitness', labelKey: 'navFitness', icon: Dumbbell },
  { to: '/resources', labelKey: 'navResources', icon: Activity },
  { to: '/journal', labelKey: 'navJournal', icon: NotebookPen },
  { to: '/failures', labelKey: 'navFailures', icon: AlertTriangle },
  { to: '/connections', labelKey: 'navConnections', icon: Link2 },
  { to: '/recycle-bin', labelKey: 'navRecycleBin', icon: Trash2 },
  { to: '/settings', labelKey: 'navSettings', icon: Settings },
];

export const Layout: React.FC = () => {
  const navigate = useNavigate();
  const { workspace, language, setLanguageLocal, theme, setThemeLocal } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleNav = NAV_ITEMS;

  const cycleTheme = () => {
    const next = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
    void setThemeLocal(next);
  };

  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-slate-900 focus:shadow-lg">
        Skip to main content
      </a>
      <OfflineIndicator />

      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={`hidden md:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-200 shrink-0 ${
            collapsed ? 'w-16' : 'w-60'
          }`}
        >
          <div
            className={`h-14 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 ${
              collapsed ? 'px-2 gap-1' : 'px-4'
            }`}
          >
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label="NEXORIS Home"
              className="font-display font-bold tracking-tight text-base text-slate-900 dark:text-white flex items-center gap-2.5 min-w-0"
            >
              <img
                src="/assets/aistudio/unnamed_ebed682a.png"
                alt="NEXORIS logo"
                className={`${
                  collapsed ? 'w-7 h-7' : 'w-8 h-8'
                } rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs`}
              />
              {!collapsed && <span className="truncate">NEXORIS</span>}
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label="Toggle sidebar"
              className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  title={collapsed ? t(language, item.labelKey) : undefined}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{t(language, item.labelKey)}</span>}
                </NavLink>
              );
            })}
          </nav>

          <div className="p-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 dark:hover:text-rose-400"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!collapsed && <span>{t(language, 'signOut')}</span>}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <button
              type="button"
              aria-label="Close navigation menu"
              className="fixed inset-0 bg-slate-950/60 cursor-default"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative w-68 max-w-[80vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 z-10">
              <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    navigate('/');
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 font-display font-bold text-base text-slate-900 dark:text-white"
                >
                  <img
                    src="/assets/aistudio/unnamed_ebed682a.png"
                    alt="NEXORIS logo"
                    className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
                  />
                  <span>NEXORIS</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation"
                  className="p-1.5 rounded-lg text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium ${
                          isActive
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'text-slate-600 dark:text-slate-400'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{t(language, item.labelKey)}</span>
                    </NavLink>
                  );
                })}
              </nav>
              <div className="p-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-rose-600"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t(language, 'signOut')}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Shell */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 flex items-center justify-between gap-3 sticky top-0 z-30">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => navigate('/')}
                aria-label="NEXORIS Home"
                className="md:hidden shrink-0"
              >
                <img
                  src="/assets/aistudio/unnamed_ebed682a.png"
                  alt="NEXORIS logo"
                  className="w-7 h-7 rounded-md object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shadow-xs"
                />
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="w-full max-w-md flex items-center gap-2 px-3 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 text-left truncate"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(language, 'searchPlaceholder')}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <PWAInstallButton />

              <button
                type="button"
                onClick={() => void setLanguageLocal(language === 'en' ? 'so' : 'en')}
                title="Switch Language (English / Af-Soomaali)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="uppercase">{language}</span>
              </button>

              <button
                type="button"
                onClick={cycleTheme}
                title={`Theme: ${theme}`}
                aria-label="Toggle theme"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ThemeIcon className="w-4 h-4" />
              </button>

              <NotificationsPopover />

              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="hidden sm:inline-flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
              >
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[11px] font-semibold flex items-center justify-center">
                  {(workspace?.displayName || 'U').slice(0, 1).toUpperCase()}
                </span>
                <span className="max-w-28 truncate">{workspace?.displayName || 'Workspace'}</span>
              </button>
            </div>
          </header>

          {/* Content Area */}
          <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto pb-20 md:pb-8 outline-none">
            <Outlet />
          </main>
        </div>
      </div>

      {/* Compact Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur grid grid-cols-5">
        {[
          { to: '/', label: 'Home', icon: LayoutDashboard },
          { to: '/tasks', label: 'Tasks', icon: CheckSquare },
          { to: '/habits', label: 'Habits', icon: Repeat },
          { to: '/finance', label: 'Finance', icon: Wallet },
          { to: '/ai-coach', label: 'Coach', icon: Bot },
        ].map((m) => {
          const Icon = m.icon;
          return (
            <NavLink
              key={m.to}
              to={m.to}
              end={m.to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span>{m.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
};
