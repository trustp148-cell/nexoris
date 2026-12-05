import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Plus, X as XIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { t } from '../lib/i18n';
import { addDecimal, computeFinanceSummary, mulDecimal } from '../engines/finance';
import {
  addDaysYmd,
  buildHabitLogDocId,
  getUserLocalDateString,
  isHabitScheduledOnDate,
} from '../engines/habits';
import { computeTradingAnalytics } from '../engines/trading';
import type {
  CourseItem,
  FinancialAccountItem,
  GoalRecord,
  HabitLogItem,
  HabitRecord,
  ProjectRecord,
  SavingsGoalItem,
  StudySessionItem,
  TaskRecord,
  TradeItem,
  TradingAccountItem,
  TransactionItem,
  WorkoutSessionItem,
} from '../types/nexoris';

export const DashboardPage: React.FC = () => {
  const { user, workspace, language, timezone, baseCurrency } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: goals } = useUserCollection<GoalRecord>('goals', 200);
  const { items: projects } = useUserCollection<ProjectRecord>('projects', 200);
  const { items: tasks, updateItem: updateTask } = useUserCollection<TaskRecord>('tasks', 400);
  const { items: habits } = useUserCollection<HabitRecord>('habits', 150);
  const {
    items: habitLogs,
    createItem: createHabitLog,
    updateItem: updateHabitLog,
  } = useUserCollection<HabitLogItem>('habitLogs', 500);
  const { items: finAccounts } = useUserCollection<FinancialAccountItem>('financialAccounts', 100);
  const { items: transactions } = useUserCollection<TransactionItem>('transactions', 400);
  const { items: savingsGoals } = useUserCollection<SavingsGoalItem>('savingsGoals', 100);
  const { items: tradingAccounts } = useUserCollection<TradingAccountItem>('tradingAccounts', 100);
  const { items: trades } = useUserCollection<TradeItem>('trades', 400);
  const { items: courses } = useUserCollection<CourseItem>('courses', 100);
  const { items: studySessions } = useUserCollection<StudySessionItem>('studySessions', 300);
  const { items: workoutSessions } = useUserCollection<WorkoutSessionItem>('workoutSessions', 200);

  const activeGoals = useMemo(() => goals.filter((g) => !g.deletedAt), [goals]);
  const activeProjects = useMemo(() => projects.filter((p) => !p.deletedAt), [projects]);
  const activeTasks = useMemo(() => tasks.filter((tk) => !tk.deletedAt), [tasks]);
  const activeHabits = useMemo(() => habits.filter((h) => !h.deletedAt), [habits]);

  const todaysHabits = useMemo(
    () => activeHabits.filter((h) => isHabitScheduledOnDate(h, todayYmd)),
    [activeHabits, todayYmd],
  );

  const habitLogMap = useMemo(() => {
    const m = new Map<string, HabitLogItem>();
    for (const l of habitLogs) {
      if (l.logDate === todayYmd) m.set(l.habitId, l);
    }
    return m;
  }, [habitLogs, todayYmd]);

  const toggleHabitToday = async (habit: HabitRecord, status: 'completed' | 'missed') => {
    if (!user) return;
    const docId = buildHabitLogDocId(habit.id, todayYmd);
    const existing = habitLogMap.get(habit.id);
    if (existing) {
      await updateHabitLog(
        existing.id,
        { status },
        { module: 'habits', action: status, summary: `${habit.name} marked ${status} (${todayYmd})` },
      );
    } else {
      await createHabitLog(
        { id: docId, habitId: habit.id, logDate: todayYmd, status },
        { module: 'habits', action: status, summary: `${habit.name} marked ${status} (${todayYmd})` },
      );
    }
  };

  const todayTasks = useMemo(
    () => activeTasks.filter((tk) => tk.dueDate === todayYmd),
    [activeTasks, todayYmd],
  );
  const overdueTasks = useMemo(
    () =>
      activeTasks.filter(
        (tk) =>
          tk.dueDate &&
          tk.dueDate < todayYmd &&
          tk.status !== 'completed' &&
          tk.status !== 'failed' &&
          tk.status !== 'cancelled',
      ),
    [activeTasks, todayYmd],
  );
  const completedTasksCount = useMemo(
    () => activeTasks.filter((tk) => tk.status === 'completed').length,
    [activeTasks],
  );
  const failedTasksCount = useMemo(
    () => activeTasks.filter((tk) => tk.status === 'failed').length,
    [activeTasks],
  );

  const avgGoalProgress = useMemo(() => {
    if (activeGoals.length === 0) return 0;
    const sum = activeGoals.reduce((acc, g) => acc + (g.progressPercent || 0), 0);
    return Number((sum / activeGoals.length).toFixed(1));
  }, [activeGoals]);

  const accountRatesToBase = useMemo(() => {
    const rates: Record<string, string> = { [baseCurrency]: '1' };
    const datedTransactions = [...transactions]
      .filter((tx) => !tx.isInternalTransfer && (tx.txType === 'income' || tx.txType === 'expense'))
      .sort((a, b) => b.txDate.localeCompare(a.txDate));
    for (const tx of datedTransactions) {
      const rate = Number(tx.exchangeRateToBase);
      if (!rates[tx.currency] && Number.isFinite(rate) && rate > 0) {
        rates[tx.currency] = tx.exchangeRateToBase;
      }
    }
    return rates;
  }, [transactions, baseCurrency]);

  const financeSummary = useMemo(() => {
    const savedTotal = savingsGoals.reduce(
      (acc, sg) => addDecimal(
        acc,
        mulDecimal(sg.currentSavedAmount || '0', accountRatesToBase[sg.currency] ?? '1'),
      ),
      '0',
    );
    return computeFinanceSummary(finAccounts, transactions, savedTotal, accountRatesToBase);
  }, [finAccounts, transactions, savingsGoals, accountRatesToBase]);

  const tradingSummary = useMemo(() => {
    const cap = tradingAccounts.reduce((acc, ta) => acc + Number(ta.startingBalance || 0), 0);
    return computeTradingAnalytics(trades, cap.toFixed(2));
  }, [trades, tradingAccounts]);

  const missingFinanceFxCurrencies = useMemo(
    () => Array.from(new Set([
      ...finAccounts.map((account) => account.currency),
      ...savingsGoals.map((goal) => goal.currency),
    ].filter((currency) => currency !== baseCurrency && !accountRatesToBase[currency]))),
    [finAccounts, savingsGoals, baseCurrency, accountRatesToBase],
  );

  const studyHoursThisMonth = useMemo(() => {
    const ym = todayYmd.slice(0, 7);
    const mins = studySessions
      .filter((s) => s.startedAt.startsWith(ym))
      .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
    return Number((mins / 60).toFixed(1));
  }, [studySessions, todayYmd]);

  const completedWorkoutsThisWeek = useMemo(() => {
    const weekAgo = addDaysYmd(todayYmd, -6);
    return workoutSessions.filter(
      (w) => w.status === 'completed' && w.sessionDate >= weekAgo && w.sessionDate <= todayYmd,
    ).length;
  }, [workoutSessions, todayYmd]);

  const last7DaysChart = useMemo(() => {
    const rows: Array<{ day: string; completedTasks: number; completedHabits: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDaysYmd(todayYmd, -i);
      const tDone = activeTasks.filter(
        (tk) => tk.status === 'completed' && (tk.completedAt?.slice(0, 10) === d || tk.dueDate === d),
      ).length;
      const hDone = habitLogs.filter((l) => l.logDate === d && l.status === 'completed').length;
      rows.push({ day: d.slice(5), completedTasks: tDone, completedHabits: hDone });
    }
    return rows;
  }, [todayYmd, activeTasks, habitLogs]);

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            {t(language, 'welcomeBack')}, {workspace?.displayName || 'Explorer'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {todayYmd} · {timezone} · {baseCurrency}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/tasks"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            New Task
          </Link>
          <Link
            to="/goals"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            New Goal
          </Link>
          <Link
            to="/finance"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Log Transaction
          </Link>
          <Link
            to="/ai-coach"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Ask AI Coach
          </Link>
        </div>
      </div>

      {/* Key Workspace KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(language, 'dailyOverview')}
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
            {todayTasks.length} due · {overdueTasks.length} overdue
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {completedTasksCount} completed ·{' '}
            <Link to="/failures" className="hover:underline text-rose-600 dark:text-rose-400 font-medium">
              {failedTasksCount} failed
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(language, 'goalOverview')}
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
            {avgGoalProgress}%
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {activeGoals.length} goals · {activeProjects.length} projects
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(language, 'financeOverview')}
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
            {baseCurrency} {financeSummary.availableBalanceBase}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Net {financeSummary.netCashFlowBase} · Saved {financeSummary.totalSavingsBase}
          </div>
          {missingFinanceFxCurrencies.length > 0 && (
            <div role="status" className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
              FX rate missing: {missingFinanceFxCurrencies.join(', ')}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(language, 'tradingOverview')}
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold tabular-nums">
            {tradingSummary.netRealizedPnl}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {tradingSummary.winRatePct}% win rate · {tradingSummary.totalClosedTrades} closed
          </div>
        </div>
      </div>

      {/* Habits & Today's Tasks Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's Habits */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">{t(language, 'todaysHabits')}</h2>
            <Link to="/habits" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              Manage Habits
            </Link>
          </div>
          {todaysHabits.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">{t(language, 'noDataYet')}</p>
              <Link
                to="/habits"
                className="inline-block text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {t(language, 'addFirstRecord')}
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {todaysHabits.map((h) => {
                const log = habitLogMap.get(h.id);
                return (
                  <div key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium">{h.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {h.category} · {h.frequencyType.replace(/_/g, ' ')}
                        {log ? ` · ${log.status}` : ' · pending'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void toggleHabitToday(h, 'completed')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
                          log?.status === 'completed'
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 inline mr-1" />
                        Done
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleHabitToday(h, 'missed')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
                          log?.status === 'missed'
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                        }`}
                      >
                        <XIcon className="w-3.5 h-3.5 inline mr-1" />
                        Missed
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Today & Overdue Tasks with explicit COMPLETE / FAILED controls */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Action Queue (Today & Overdue)</h2>
            <Link to="/tasks" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              Open Tasks
            </Link>
          </div>
          {[...overdueTasks, ...todayTasks.filter((tk) => tk.status !== 'completed' && tk.status !== 'failed')].length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">{t(language, 'noDataYet')}</p>
              <Link
                to="/tasks"
                className="inline-block text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {t(language, 'addFirstRecord')}
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[...overdueTasks, ...todayTasks.filter((tk) => tk.status !== 'completed' && tk.status !== 'failed')]
                .slice(0, 8)
                .map((tk) => (
                  <div key={tk.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{tk.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {tk.priority} · Due {tk.dueDate || 'Unscheduled'}
                        {tk.dueDate && tk.dueDate < todayYmd ? ' · OVERDUE' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void updateTask(
                            tk.id,
                            { status: 'completed', completedAt: new Date().toISOString() },
                            { module: 'tasks', action: 'completed', summary: `Completed task: ${tk.title}` },
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        {t(language, 'completeBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void updateTask(
                            tk.id,
                            { status: 'failed', failedAt: new Date().toISOString() },
                            { module: 'tasks', action: 'failed', summary: `Marked failed: ${tk.title}` },
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-rose-600 hover:bg-rose-700 text-white"
                      >
                        {t(language, 'failedBtn')}
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      </div>

      {/* Learning, Fitness, Projects & Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold">Module Snapshots</h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-400">{t(language, 'projectOverview')}</span>
              <span className="font-semibold tabular-nums">
                {activeProjects.filter((p) => p.status === 'active').length} active
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-600 dark:text-slate-400">{t(language, 'learningOverview')}</span>
              <span className="font-semibold tabular-nums">
                {courses.length} courses · {studyHoursThisMonth}h month
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-600 dark:text-slate-400">{t(language, 'fitnessOverview')}</span>
              <span className="font-semibold tabular-nums">
                {completedWorkoutsThisWeek} sessions / 7d
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">{t(language, 'performanceAnalytics')} (Last 7 Days)</h2>
            <span className="text-xs text-slate-500">Tasks & Habits completed</span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last7DaysChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="completedTasks" name="Tasks" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completedHabits" name="Habits" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
