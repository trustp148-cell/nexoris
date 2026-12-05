import React, { useMemo, useState } from 'react';
import { deleteField } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { getUserLocalDateString } from '../engines/habits';
import {
  buildSystemFailureSignals,
  computeFailureAnalytics,
  filterFailures,
  type FailureSignal,
} from '../engines/failures';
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

const CATEGORY_OPTIONS: Array<{ id: FailureCategory; label: string }> = [
  { id: 'execution', label: 'Execution & Tasks' },
  { id: 'goal', label: 'Goals & Milestones' },
  { id: 'habit', label: 'Habits & Discipline' },
  { id: 'trading', label: 'Trading & Risk' },
  { id: 'finance', label: 'Finance & Spending' },
  { id: 'learning', label: 'Learning & Study' },
  { id: 'fitness', label: 'Fitness & Recovery' },
  { id: 'personal', label: 'Personal & Mindset' },
];

const SEVERITY_STYLES: Record<FailureSeverity, string> = {
  minor: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  moderate: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  major: 'bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300',
  critical: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

const STATUS_STYLES: Record<FailureStatus, string> = {
  open: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  analyzing: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  resolved: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
};

export const FailuresPage: React.FC = () => {
  const { timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const {
    items: failures,
    createItem: createFailure,
    updateItem: updateFailure,
  } = useUserCollection<FailureRecord>('failures', 300);

  const { items: tasks } = useUserCollection<TaskRecord>('tasks', 400);
  const { items: goals } = useUserCollection<GoalRecord>('goals', 200);
  const { items: habits } = useUserCollection<HabitRecord>('habits', 150);
  const { items: habitLogs } = useUserCollection<HabitLogItem>('habitLogs', 400);
  const { items: trades } = useUserCollection<TradeItem>('trades', 400);
  const { items: tradingAccounts } = useUserCollection<TradingAccountItem>('tradingAccounts', 100);

  const [tab, setTab] = useState<'log' | 'signals' | 'analytics'>('log');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FailureCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | FailureSeverity>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FailureStatus>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FailureRecord | null>(null);
  const [saving, setSaving] = useState(false);

  // Form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<FailureCategory>('execution');
  const [severity, setSeverity] = useState<FailureSeverity>('moderate');
  const [status, setStatus] = useState<FailureStatus>('open');
  const [occurredAt, setOccurredAt] = useState(todayYmd);
  const [rootCause, setRootCause] = useState('');
  const [lessonLearned, setLessonLearned] = useState('');
  const [preventionPlan, setPreventionPlan] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [linkedModule, setLinkedModule] = useState<FailureLinkedModule>('manual');
  const [linkedEntityId, setLinkedEntityId] = useState('');

  const signals = useMemo(
    () =>
      buildSystemFailureSignals({
        tasks,
        goals,
        habits,
        habitLogs,
        trades,
        tradingAccounts,
        failures,
      }),
    [tasks, goals, habits, habitLogs, trades, tradingAccounts, failures],
  );

  const analytics = useMemo(
    () => computeFailureAnalytics(failures, signals),
    [failures, signals],
  );

  const filtered = useMemo(
    () =>
      filterFailures(failures, {
        category: categoryFilter,
        severity: severityFilter,
        status: statusFilter,
        search,
      }),
    [failures, categoryFilter, severityFilter, statusFilter, search],
  );

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setCategory('execution');
    setSeverity('moderate');
    setStatus('open');
    setOccurredAt(todayYmd);
    setRootCause('');
    setLessonLearned('');
    setPreventionPlan('');
    setTagsInput('');
    setLinkedModule('manual');
    setLinkedEntityId('');
  };

  const openCreateModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEditModal = (item: FailureRecord) => {
    setEditing(item);
    setTitle(item.title);
    setCategory(item.category);
    setSeverity(item.severity);
    setStatus(item.status);
    setOccurredAt(item.occurredAt);
    setRootCause(item.rootCause);
    setLessonLearned(item.lessonLearned || '');
    setPreventionPlan(item.preventionPlan || '');
    setTagsInput(item.tags.join(', '));
    setLinkedModule(item.linkedModule || 'manual');
    setLinkedEntityId(item.linkedEntityId || '');
    setModalOpen(true);
  };

  const openFromSignal = (sig: FailureSignal) => {
    resetForm();
    setTitle(sig.title);
    setCategory(sig.category);
    setSeverity(sig.severity);
    setStatus('analyzing');
    setOccurredAt(sig.occurredAt !== '—' ? sig.occurredAt : todayYmd);
    setRootCause(`${sig.context}. `);
    setLinkedModule(sig.linkedModule);
    setLinkedEntityId(sig.linkedEntityId);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !rootCause.trim()) return;
    setSaving(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);

      if (editing) {
        const patch: Partial<Omit<FailureRecord, 'id' | 'userId'>> = {
          title: title.trim().slice(0, 200),
          category,
          severity,
          status,
          occurredAt,
          rootCause: rootCause.trim().slice(0, 4000),
          lessonLearned: lessonLearned.trim() ? lessonLearned.trim().slice(0, 4000) : (deleteField() as unknown as string),
          preventionPlan: preventionPlan.trim() ? preventionPlan.trim().slice(0, 4000) : (deleteField() as unknown as string),
          tags,
          resolvedAt:
            status === 'resolved'
              ? editing.resolvedAt || new Date().toISOString()
              : (deleteField() as unknown as string),
        };
        await updateFailure(editing.id, patch, {
          module: 'failures',
          action: 'updated',
          summary: `Updated failure post-mortem: ${title.trim()} (${status})`,
        });
      } else {
        const payload: Omit<FailureRecord, 'id' | 'userId'> = {
          title: title.trim().slice(0, 200),
          category,
          severity,
          status,
          occurredAt,
          rootCause: rootCause.trim().slice(0, 4000),
          lessonLearned: lessonLearned.trim() ? lessonLearned.trim().slice(0, 4000) : undefined,
          preventionPlan: preventionPlan.trim() ? preventionPlan.trim().slice(0, 4000) : undefined,
          tags,
          linkedModule,
          linkedEntityId: linkedEntityId ? linkedEntityId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) : undefined,
          resolvedAt: status === 'resolved' ? new Date().toISOString() : undefined,
        };
        await createFailure(payload, {
          module: 'failures',
          action: 'created',
          summary: `Logged failure post-mortem: ${title.trim()}`,
        });
      }
      resetForm();
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const toggleResolved = async (item: FailureRecord) => {
    const nextStatus: FailureStatus = item.status === 'resolved' ? 'open' : 'resolved';
    await updateFailure(
      item.id,
      {
        status: nextStatus,
        resolvedAt:
          nextStatus === 'resolved'
            ? new Date().toISOString()
            : (deleteField() as unknown as string),
      },
      {
        module: 'failures',
        action: nextStatus,
        summary: `${item.title} marked ${nextStatus}`,
      },
    );
  };

  const softDeleteFailure = async (item: FailureRecord) => {
    await updateFailure(
      item.id,
      { deletedAt: new Date().toISOString() },
      {
        module: 'failures',
        action: 'soft_deleted',
        summary: `Moved failure log to Recycle Bin: ${item.title}`,
      },
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0" />
            <span>Failures &amp; Post-Mortems</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Capture setbacks, isolate root causes, extract lessons, and convert mistakes into prevention rules.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Log Failure
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Logged Failures</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{analytics.totalLogged}</div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {analytics.resolvedCount} resolved
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Unresolved</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {analytics.openCount + analytics.analyzingCount}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {analytics.criticalUnresolvedCount} critical open
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Resolution Rate</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {analytics.resolutionRatePct}%
          </div>
          <div className="text-xs text-slate-500 mt-1">Post-mortems closed</div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">System Signals</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{analytics.signalCount}</div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {analytics.unanalyzedSignalCount} unanalyzed
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
        {[
          { id: 'log' as const, label: `Failure Log (${analytics.totalLogged})` },
          { id: 'signals' as const, label: `System Signals (${analytics.signalCount})` },
          { id: 'analytics' as const, label: 'Patterns & Analytics' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === item.id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'log' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search failure logs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search root causes, lessons, rules..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | FailureCategory)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="all">All Categories</option>
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'all' | FailureSeverity)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="all">All Severities</option>
              <option value="minor">Minor</option>
              <option value="moderate">Moderate</option>
              <option value="major">Major</option>
              <option value="critical">Critical</option>
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | FailureStatus)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="analyzing">Analyzing</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No failure post-mortems logged yet.
              </p>
              <p className="text-xs text-slate-500">
                Log a setback directly or convert an unanalyzed signal from Tasks, Goals, Habits, or Trading.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${SEVERITY_STYLES[item.severity]}`}
                        >
                          {item.severity}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${STATUS_STYLES[item.status]}`}
                        >
                          {item.status}
                        </span>
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {CATEGORY_OPTIONS.find((c) => c.id === item.category)?.label ?? item.category}
                        </span>
                        <span className="text-xs text-slate-400 tabular-nums">{item.occurredAt}</span>
                      </div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleResolved(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{item.status === 'resolved' ? 'Reopen' : 'Mark Resolved'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        aria-label={`Edit ${item.title}`}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void softDeleteFailure(item)}
                        aria-label={`Delete ${item.title}`}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid md:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        Root Cause
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {item.rootCause}
                      </p>
                    </div>

                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        Lesson Learned
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {item.lessonLearned || 'Not documented yet.'}
                      </p>
                    </div>

                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        Prevention Rule
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {item.preventionPlan || 'No prevention rule added yet.'}
                      </p>
                    </div>
                  </div>

                  {item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.tags.map((tg) => (
                        <span
                          key={tg}
                          className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                        >
                          #{tg}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'signals' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {signals.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No failed tasks, failed goals, missed habits, or losing trades detected across your workspace.
            </div>
          ) : (
            signals.map((sig) => (
              <div
                key={sig.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${SEVERITY_STYLES[sig.severity]}`}
                    >
                      {sig.severity}
                    </span>
                    <span className="text-xs uppercase font-medium text-indigo-600 dark:text-indigo-400">
                      {sig.linkedModule.replace('_', ' ')}
                    </span>
                    <span className="text-xs text-slate-400 tabular-nums">{sig.occurredAt}</span>
                    {sig.hasPostMortem && (
                      <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        Post-Mortem Logged
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {sig.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{sig.context}</div>
                </div>

                {!sig.hasPostMortem && (
                  <button
                    type="button"
                    onClick={() => openFromSignal(sig)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 shrink-0 self-start sm:self-center"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Analyze Failure
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'analytics' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-semibold">Failures &amp; Resolutions by Category</h2>
            {analytics.byCategory.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Log at least one failure post-mortem to inspect category patterns.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.byCategory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Logged" fill="#e11d48" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="resolvedCount" name="Resolved" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-semibold">Severity Distribution</h2>
            <div className="grid grid-cols-2 gap-3">
              {(['critical', 'major', 'moderate', 'minor'] as FailureSeverity[]).map((sev) => (
                <div
                  key={sev}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-1"
                >
                  <span
                    className={`inline-block text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${SEVERITY_STYLES[sev]}`}
                  >
                    {sev}
                  </span>
                  <div className="text-2xl font-bold tabular-nums">{analytics.bySeverity[sev]}</div>
                  <div className="text-xs text-slate-500">Logged incidents</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Failure Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          resetForm();
        }}
        title={editing ? 'Edit Failure Post-Mortem' : 'Log Failure Post-Mortem'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label htmlFor="failure-title" className="block text-xs font-medium mb-1">
              What failed? *
            </label>
            <input
              id="failure-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Missed deep-work sprint or broke daily drawdown limit"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="failure-category" className="block text-xs font-medium mb-1">
                Category
              </label>
              <select
                id="failure-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as FailureCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="failure-severity" className="block text-xs font-medium mb-1">
                Severity
              </label>
              <select
                id="failure-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as FailureSeverity)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              >
                <option value="minor">Minor</option>
                <option value="moderate">Moderate</option>
                <option value="major">Major</option>
                <option value="critical">Critical</option>
              </select>
            </div>

            <div>
              <label htmlFor="failure-status" className="block text-xs font-medium mb-1">
                Status
              </label>
              <select
                id="failure-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as FailureStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              >
                <option value="open">Open</option>
                <option value="analyzing">Analyzing</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>

            <div>
              <label htmlFor="failure-date" className="block text-xs font-medium mb-1">
                Date *
              </label>
              <input
                id="failure-date"
                type="date"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              />
            </div>
          </div>

          <div>
            <label htmlFor="failure-root-cause" className="block text-xs font-medium mb-1">
              Root Cause Analysis *
            </label>
            <textarea
              id="failure-root-cause"
              required
              rows={3}
              maxLength={4000}
              value={rootCause}
              onChange={(e) => setRootCause(e.target.value)}
              placeholder="Why did this happen? Identify the trigger, missing system, or decision error."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="failure-lesson" className="block text-xs font-medium mb-1">
                Lesson Learned
              </label>
              <textarea
                id="failure-lesson"
                rows={3}
                maxLength={4000}
                value={lessonLearned}
                onChange={(e) => setLessonLearned(e.target.value)}
                placeholder="What insight should you carry forward?"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              />
            </div>

            <div>
              <label htmlFor="failure-prevention" className="block text-xs font-medium mb-1">
                Prevention Plan / Rule
              </label>
              <textarea
                id="failure-prevention"
                rows={3}
                maxLength={4000}
                value={preventionPlan}
                onChange={(e) => setPreventionPlan(e.target.value)}
                placeholder="Concrete guardrail or habit change to prevent recurrence."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              />
            </div>
          </div>

          <div>
            <label htmlFor="failure-tags" className="block text-xs font-medium mb-1">
              Tags (comma separated)
            </label>
            <input
              id="failure-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="e.g. discipline, time-management, risk"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                resetForm();
              }}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Failure Log'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
