import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemFailureSignals,
  computeFailureAnalytics,
  filterFailures,
} from './failures';
import type {
  FailureRecord,
  GoalRecord,
  HabitLogItem,
  HabitRecord,
  TaskRecord,
  TradeItem,
  TradingAccountItem,
} from '../types/nexoris';

test('buildSystemFailureSignals aggregates failures across tasks, goals, habits, and trading and marks analyzed links', () => {
  const tasks: TaskRecord[] = [
    {
      id: 't1',
      userId: 'u1',
      title: 'Ship weekly memo',
      priority: 'high',
      status: 'failed',
      failedAt: '2026-12-03T10:00:00Z',
    },
    {
      id: 't2',
      userId: 'u1',
      title: 'Deleted failed task',
      priority: 'low',
      status: 'failed',
      deletedAt: '2026-12-03T12:00:00Z',
    },
  ];
  const goals: GoalRecord[] = [
    {
      id: 'g1',
      userId: 'u1',
      title: 'Launch beta',
      category: 'Career / Work',
      horizon: '30_days',
      startDate: '2026-11-01',
      targetDate: '2026-12-01',
      priority: 'critical',
      status: 'failed',
      progressPercent: 45,
    },
  ];
  const habits: HabitRecord[] = [
    {
      id: 'h1',
      userId: 'u1',
      name: 'Morning Run',
      category: 'Health',
      frequencyType: 'daily',
      startDate: '2026-11-01',
      priority: 'medium',
      isActive: true,
    },
  ];
  const habitLogs: HabitLogItem[] = [
    { id: 'h1_2026-12-02', userId: 'u1', habitId: 'h1', logDate: '2026-12-02', status: 'missed' },
    { id: 'h1_2026-12-01', userId: 'u1', habitId: 'h1', logDate: '2026-12-01', status: 'completed' },
  ];
  const trades: TradeItem[] = [
    {
      id: 'tr1',
      userId: 'u1',
      tradingAccountId: 'ta1',
      pair: 'XAUUSD',
      assetCategory: 'gold',
      direction: 'buy',
      status: 'closed',
      entryPrice: '2600',
      positionSize: '1',
      remainingSize: '0',
      contractSize: '100',
      quoteToAccountRate: '1',
      commission: '5',
      swap: '0',
      otherFees: '0',
      realizedPnl: '-620.00',
      unrealizedPnl: '0',
      outcome: 'loss',
      openedAt: '2026-12-04T08:00:00Z',
      closedAt: '2026-12-04T09:00:00Z',
    },
  ];
  const tradingAccounts: TradingAccountItem[] = [
    {
      id: 'ta1',
      userId: 'u1',
      name: 'Prop 50K',
      accountMode: 'prop_firm',
      broker: 'FTMO',
      currency: 'USD',
      startingBalance: '50000',
      currentBalance: '44900',
      currentEquity: '44900',
      propStage: 'breached',
      status: 'breached',
      purchaseDate: '2026-11-15',
    },
  ];
  const failures: FailureRecord[] = [
    {
      id: 'f1',
      userId: 'u1',
      title: 'Over-leveraged on CPI news',
      category: 'trading',
      severity: 'major',
      status: 'resolved',
      occurredAt: '2026-12-04',
      rootCause: 'Entered before volatility settled.',
      tags: ['news', 'risk'],
      linkedModule: 'trade',
      linkedEntityId: 'tr1',
    },
  ];

  const signals = buildSystemFailureSignals({
    tasks,
    goals,
    habits,
    habitLogs,
    trades,
    tradingAccounts,
    failures,
  });

  assert.equal(signals.length, 5);
  const tradeSig = signals.find((s) => s.linkedEntityId === 'tr1');
  const taskSig = signals.find((s) => s.linkedEntityId === 't1');
  assert.equal(tradeSig?.hasPostMortem, true);
  assert.equal(taskSig?.hasPostMortem, false);

  const analytics = computeFailureAnalytics(failures, signals);
  assert.equal(analytics.totalLogged, 1);
  assert.equal(analytics.resolvedCount, 1);
  assert.equal(analytics.resolutionRatePct, 100);
  assert.equal(analytics.unanalyzedSignalCount, 4);
});

test('filterFailures filters deleted records, category, severity, status, and search query', () => {
  const rows: FailureRecord[] = [
    {
      id: 'f1',
      userId: 'u1',
      title: 'Missed study milestone',
      category: 'learning',
      severity: 'moderate',
      status: 'open',
      occurredAt: '2026-12-02',
      rootCause: 'No calendar block reserved',
      lessonLearned: 'Time-block study every morning',
      tags: ['calendar'],
    },
    {
      id: 'f2',
      userId: 'u1',
      title: 'Revenge trade after stop out',
      category: 'trading',
      severity: 'critical',
      status: 'analyzing',
      occurredAt: '2026-12-04',
      rootCause: 'Ignored 2-loss daily cap',
      preventionPlan: 'Lock platform after 2 losses',
      tags: ['discipline'],
    },
    {
      id: 'f3',
      userId: 'u1',
      title: 'Deleted failure',
      category: 'trading',
      severity: 'minor',
      status: 'open',
      occurredAt: '2026-12-01',
      rootCause: 'N/A',
      tags: [],
      deletedAt: '2026-12-04T00:00:00Z',
    },
  ];

  assert.equal(
    filterFailures(rows, { category: 'all', severity: 'all', status: 'all', search: '' }).length,
    2,
  );
  const filtered = filterFailures(rows, {
    category: 'trading',
    severity: 'critical',
    status: 'analyzing',
    search: 'platform',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'f2');
});
