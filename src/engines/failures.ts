import type {
  FailureCategory,
  FailureLinkedModule,
  FailureRecord,
  FailureSeverity,
  FailureStatus,
  GoalRecord,
  HabitLogItem,
  HabitRecord,
  TaskRecord,
  TradeItem,
  TradingAccountItem,
} from '../types/nexoris';

export interface FailureSignal {
  id: string;
  linkedModule: Exclude<FailureLinkedModule, 'manual'>;
  linkedEntityId: string;
  title: string;
  category: FailureCategory;
  severity: FailureSeverity;
  occurredAt: string;
  context: string;
  hasPostMortem: boolean;
}

export interface FailureAnalytics {
  totalLogged: number;
  openCount: number;
  analyzingCount: number;
  resolvedCount: number;
  criticalUnresolvedCount: number;
  resolutionRatePct: number;
  signalCount: number;
  unanalyzedSignalCount: number;
  byCategory: Array<{ category: FailureCategory; count: number; resolvedCount: number }>;
  bySeverity: Record<FailureSeverity, number>;
}

export function buildSystemFailureSignals(params: {
  tasks: TaskRecord[];
  goals: GoalRecord[];
  habits: HabitRecord[];
  habitLogs: HabitLogItem[];
  trades: TradeItem[];
  tradingAccounts: TradingAccountItem[];
  failures: FailureRecord[];
}): FailureSignal[] {
  const activeFailures = params.failures.filter((f) => !f.deletedAt);
  const analyzedKeys = new Set(
    activeFailures
      .filter((f) => f.linkedModule && f.linkedEntityId)
      .map((f) => `${f.linkedModule}:${f.linkedEntityId}`),
  );

  const habitMap = new Map(params.habits.map((h) => [h.id, h]));
  const signals: FailureSignal[] = [];

  for (const tk of params.tasks) {
    if (tk.deletedAt || tk.status !== 'failed') continue;
    const occurredAt = (tk.failedAt || tk.dueDate || '').slice(0, 10) || '—';
    signals.push({
      id: `sig_task_${tk.id}`,
      linkedModule: 'task',
      linkedEntityId: tk.id,
      title: tk.title,
      category: 'execution',
      severity: tk.priority === 'critical' ? 'critical' : tk.priority === 'high' ? 'major' : 'moderate',
      occurredAt,
      context: `Failed task (${tk.priority} priority${tk.category ? ` · ${tk.category}` : ''})`,
      hasPostMortem: analyzedKeys.has(`task:${tk.id}`),
    });
  }

  for (const g of params.goals) {
    if (g.deletedAt || g.status !== 'failed') continue;
    signals.push({
      id: `sig_goal_${g.id}`,
      linkedModule: 'goal',
      linkedEntityId: g.id,
      title: g.title,
      category: 'goal',
      severity: g.priority === 'critical' ? 'critical' : 'major',
      occurredAt: g.targetDate || g.startDate || '—',
      context: `Failed goal (${g.category} · ${g.progressPercent}% reached)`,
      hasPostMortem: analyzedKeys.has(`goal:${g.id}`),
    });
  }

  for (const hl of params.habitLogs) {
    if (hl.status !== 'missed') continue;
    const habit = habitMap.get(hl.habitId);
    if (habit?.deletedAt) continue;
    signals.push({
      id: `sig_habit_${hl.id}`,
      linkedModule: 'habit',
      linkedEntityId: hl.id,
      title: habit ? `Missed habit: ${habit.name}` : `Missed habit (${hl.logDate})`,
      category: 'habit',
      severity: habit?.priority === 'critical' ? 'major' : 'minor',
      occurredAt: hl.logDate,
      context: habit ? `${habit.category} · ${hl.logDate}` : `Log date ${hl.logDate}`,
      hasPostMortem: analyzedKeys.has(`habit:${hl.id}`),
    });
  }

  for (const tr of params.trades) {
    if (tr.outcome !== 'loss') continue;
    const occurredAt = (tr.closedAt || tr.openedAt || '').slice(0, 10) || '—';
    signals.push({
      id: `sig_trade_${tr.id}`,
      linkedModule: 'trade',
      linkedEntityId: tr.id,
      title: `Losing trade: ${tr.pair} (${tr.direction.toUpperCase()})`,
      category: 'trading',
      severity: Math.abs(Number(tr.realizedPnl || 0)) >= 500 ? 'major' : 'moderate',
      occurredAt,
      context: `${tr.assetCategory} · Net P/L ${tr.realizedPnl}${tr.strategy ? ` · ${tr.strategy}` : ''}`,
      hasPostMortem: analyzedKeys.has(`trade:${tr.id}`),
    });
  }

  for (const acc of params.tradingAccounts) {
    if (acc.status !== 'breached' && acc.propStage !== 'breached') continue;
    signals.push({
      id: `sig_prop_${acc.id}`,
      linkedModule: 'prop_account',
      linkedEntityId: acc.id,
      title: `Breached account: ${acc.name}`,
      category: 'trading',
      severity: 'critical',
      occurredAt: (acc.expirationDate || acc.purchaseDate || '').slice(0, 10) || '—',
      context: `${acc.broker} · ${acc.accountMode} (${acc.currency})`,
      hasPostMortem: analyzedKeys.has(`prop_account:${acc.id}`),
    });
  }

  return signals.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

export function computeFailureAnalytics(
  failures: FailureRecord[],
  signals: FailureSignal[],
): FailureAnalytics {
  const active = failures.filter((f) => !f.deletedAt);
  const totalLogged = active.length;
  const openCount = active.filter((f) => f.status === 'open').length;
  const analyzingCount = active.filter((f) => f.status === 'analyzing').length;
  const resolvedCount = active.filter((f) => f.status === 'resolved').length;
  const criticalUnresolvedCount = active.filter(
    (f) => f.severity === 'critical' && f.status !== 'resolved',
  ).length;
  const resolutionRatePct =
    totalLogged === 0 ? 0 : Math.round((resolvedCount / totalLogged) * 100);

  const bySeverity: Record<FailureSeverity, number> = {
    minor: 0,
    moderate: 0,
    major: 0,
    critical: 0,
  };
  const catMap = new Map<FailureCategory, { count: number; resolvedCount: number }>();

  for (const item of active) {
    bySeverity[item.severity] = (bySeverity[item.severity] || 0) + 1;
    const prev = catMap.get(item.category) ?? { count: 0, resolvedCount: 0 };
    prev.count += 1;
    if (item.status === 'resolved') prev.resolvedCount += 1;
    catMap.set(item.category, prev);
  }

  const byCategory = Array.from(catMap.entries())
    .map(([category, stats]) => ({
      category,
      count: stats.count,
      resolvedCount: stats.resolvedCount,
    }))
    .sort((a, b) => b.count - a.count);

  const unanalyzedSignalCount = signals.filter((s) => !s.hasPostMortem).length;

  return {
    totalLogged,
    openCount,
    analyzingCount,
    resolvedCount,
    criticalUnresolvedCount,
    resolutionRatePct,
    signalCount: signals.length,
    unanalyzedSignalCount,
    byCategory,
    bySeverity,
  };
}

export function filterFailures(
  failures: FailureRecord[],
  filters: {
    category: 'all' | FailureCategory;
    severity: 'all' | FailureSeverity;
    status: 'all' | FailureStatus;
    search: string;
  },
): FailureRecord[] {
  const q = filters.search.trim().toLowerCase();
  return failures
    .filter((f) => {
      if (f.deletedAt) return false;
      if (filters.category !== 'all' && f.category !== filters.category) return false;
      if (filters.severity !== 'all' && f.severity !== filters.severity) return false;
      if (filters.status !== 'all' && f.status !== filters.status) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.rootCause.toLowerCase().includes(q) ||
        (f.lessonLearned?.toLowerCase().includes(q) ?? false) ||
        (f.preventionPlan?.toLowerCase().includes(q) ?? false) ||
        f.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}
