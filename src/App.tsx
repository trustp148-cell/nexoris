import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { Layout } from './components/Layout';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const GoalsPage = lazy(() =>
  import('./pages/GoalsPage').then((m) => ({ default: m.GoalsPage })),
);
const ProjectsPage = lazy(() =>
  import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
);
const TasksPage = lazy(() =>
  import('./pages/TasksPage').then((m) => ({ default: m.TasksPage })),
);
const HabitsPage = lazy(() =>
  import('./pages/HabitsPage').then((m) => ({ default: m.HabitsPage })),
);
const CalendarPage = lazy(() =>
  import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })),
);
const AICoachPage = lazy(() =>
  import('./pages/AICoachPage').then((m) => ({ default: m.AICoachPage })),
);
const FinancePage = lazy(() =>
  import('./pages/FinancePage').then((m) => ({ default: m.FinancePage })),
);
const TradingPage = lazy(() =>
  import('./pages/TradingPage').then((m) => ({ default: m.TradingPage })),
);
const LearningPage = lazy(() =>
  import('./pages/LearningPage').then((m) => ({ default: m.LearningPage })),
);
const FitnessPage = lazy(() =>
  import('./pages/FitnessPage').then((m) => ({ default: m.FitnessPage })),
);
const ResourcesPage = lazy(() =>
  import('./pages/ResourcesPage').then((m) => ({ default: m.ResourcesPage })),
);
const JournalPage = lazy(() =>
  import('./pages/JournalPage').then((m) => ({ default: m.JournalPage })),
);
const ConnectionsPage = lazy(() =>
  import('./pages/ConnectionsPage').then((m) => ({ default: m.ConnectionsPage })),
);
const RecycleBinPage = lazy(() =>
  import('./pages/RecycleBinPage').then((m) => ({ default: m.RecycleBinPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const FailuresPage = lazy(() =>
  import('./pages/FailuresPage').then((m) => ({ default: m.FailuresPage })),
);

function LoadingScreen() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
      <img
        src="/assets/aistudio/unnamed_ebed682a.png"
        alt="NEXORIS logo"
        className="w-14 h-14 rounded-2xl object-contain bg-white p-1 border border-slate-200 dark:border-slate-700 shadow-sm"
      />
      <span>Loading NEXORIS...</span>
    </div>
  );
}

export default function App() {
  const { user, authReady, workspace, workspaceLoading } = useAuth();

  if (!authReady) {
    return <LoadingScreen />;
  }

  if (!user || !user.emailVerified) {
    return <AuthPage />;
  }

  if (workspaceLoading || !workspace) {
    return <LoadingScreen />;
  }

  if (!workspace.onboardingCompleted) {
    return <OnboardingPage />;
  }

  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/goals" element={<GoalsPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/habits" element={<HabitsPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/ai-coach" element={<AICoachPage />} />
            <Route path="/finance" element={<FinancePage />} />
            <Route path="/trading" element={<TradingPage />} />
            <Route path="/learning" element={<LearningPage />} />
            <Route path="/fitness" element={<FitnessPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/journal" element={<JournalPage />} />
            <Route path="/connections" element={<ConnectionsPage />} />
            <Route path="/recycle-bin" element={<RecycleBinPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/failures" element={<FailuresPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
