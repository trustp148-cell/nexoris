import React, { useMemo, useState } from 'react';
import { deleteField } from 'firebase/firestore';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus, SlidersHorizontal, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { calculateGoalProgress, calculateMilestoneProgress, isMilestoneDelayed } from '../engines/progress';
import { getUserLocalDateString } from '../engines/habits';
import type {
  GoalHorizon,
  GoalMilestoneRecord,
  GoalRecord,
  GoalStatus,
  MilestoneStatus,
  PriorityLevel,
  ProjectRecord,
  TaskRecord,
} from '../types/nexoris';

const BUILTIN_GOAL_CATEGORIES = [
  'Faith / Spirituality',
  'Career / Work',
  'Business / Entrepreneurship',
  'Finance / Wealth',
  'Learning / Knowledge',
  'Health / Fitness',
  'Personal Development',
  'Relationships / Family',
];

export const GoalsPage: React.FC = () => {
  const { workspace, updateWorkspace, timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: goals, createItem: createGoal, updateItem: updateGoal } =
    useUserCollection<GoalRecord>('goals', 200);
  const {
    items: milestones,
    createItem: createMilestone,
    updateItem: updateMilestone,
  } = useUserCollection<GoalMilestoneRecord>('goalMilestones', 300);
  const { items: projects } = useUserCollection<ProjectRecord>('projects', 200);
  const { items: tasks } = useUserCollection<TaskRecord>('tasks', 400);
  const { items: audits, createItem: createAudit } = useUserCollection<{
    id: string;
    userId: string;
    goalId: string;
    previousProgress: number;
    newProgress: number;
    source: 'auto_recalc' | 'manual_override';
    reason: string;
  }>('goalProgressAudits', 100);

  const [tab, setTab] = useState<'list' | 'analytics'>('list');
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [milestoneModalGoalId, setMilestoneModalGoalId] = useState<string | null>(null);
  const [overrideGoal, setOverrideGoal] = useState<GoalRecord | null>(null);
  const [customCategoryInput, setCustomCategoryInput] = useState('');

  // Goal Form State
  const [title, setTitle] = useState('');
  const [visionStatement, setVisionStatement] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(BUILTIN_GOAL_CATEGORIES[0]);
  const [horizon, setHorizon] = useState<GoalHorizon>('90_days');
  const [startDate, setStartDate] = useState(todayYmd);
  const [targetDate, setTargetDate] = useState(todayYmd);
  const [priority, setPriority] = useState<PriorityLevel>('high');

  // Milestone Form State
  const [msTitle, setMsTitle] = useState('');
  const [msDeadline, setMsDeadline] = useState(todayYmd);
  const [msPriority, setMsPriority] = useState<PriorityLevel>('medium');

  // Override Form State
  const [overridePct, setOverridePct] = useState('0');
  const [overrideReason, setOverrideReason] = useState('');

  const allCategories = useMemo(
    () => [...BUILTIN_GOAL_CATEGORIES, ...(workspace?.customGoalCategories ?? [])],
    [workspace],
  );

  const activeGoals = useMemo(() => goals.filter((g) => !g.deletedAt), [goals]);
  const activeMilestones = useMemo(() => milestones.filter((m) => !m.deletedAt), [milestones]);
  const activeProjects = useMemo(() => projects.filter((p) => !p.deletedAt), [projects]);
  const activeTasks = useMemo(() => tasks.filter((tk) => !tk.deletedAt), [tasks]);

  const enrichedGoals = useMemo(
    () =>
      activeGoals.map((g) => {
        const computed = calculateGoalProgress({
          goalId: g.id,
          milestones: activeMilestones,
          projects: activeProjects,
          tasks: activeTasks,
          manualProgressOverride: g.manualProgressOverride ?? null,
        });
        return { ...g, computedProgress: computed };
      }),
    [activeGoals, activeMilestones, activeProjects, activeTasks],
  );

  const handleAddCategory = async () => {
    const clean = customCategoryInput.trim();
    if (!clean || allCategories.includes(clean)) return;
    await updateWorkspace({
      customGoalCategories: [...(workspace?.customGoalCategories ?? []), clean],
    });
    setCategory(clean);
    setCustomCategoryInput('');
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    await createGoal(
      {
        title: title.trim(),
        visionStatement: visionStatement.trim(),
        description: description.trim(),
        category,
        horizon,
        startDate,
        targetDate,
        priority,
        status: 'active',
        progressPercent: 0,
      },
      { module: 'goals', action: 'created', summary: `Created goal: ${title.trim()}` },
    );
    setTitle('');
    setVisionStatement('');
    setDescription('');
    setGoalModalOpen(false);
  };

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!milestoneModalGoalId) return;
    await createMilestone(
      {
        goalId: milestoneModalGoalId,
        title: msTitle.trim(),
        deadline: msDeadline,
        priority: msPriority,
        status: 'pending',
        progressPercent: 0,
      },
      { module: 'goals', action: 'milestone_created', summary: `Added milestone: ${msTitle.trim()}` },
    );
    setMsTitle('');
    setMilestoneModalGoalId(null);
  };

  const handleManualOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideGoal) return;
    const pct = Math.max(0, Math.min(100, Number(overridePct) || 0));
    await updateGoal(
      overrideGoal.id,
      { manualProgressOverride: pct, progressPercent: pct },
      { module: 'goals', action: 'manual_override', summary: `Overrode ${overrideGoal.title} to ${pct}%` },
    );
    await createAudit({
      goalId: overrideGoal.id,
      previousProgress: overrideGoal.progressPercent,
      newProgress: pct,
      source: 'manual_override',
      reason: overrideReason.trim() || 'User manual progress calibration',
    });
    setOverrideGoal(null);
    setOverrideReason('');
  };

  const selectedGoal = enrichedGoals.find((g) => g.id === selectedGoalId) ?? enrichedGoals[0] ?? null;

  const analyticsByCategory = useMemo(() => {
    const map = new Map<string, { category: string; count: number; avgProgress: number }>();
    for (const g of enrichedGoals) {
      const curr = map.get(g.category) ?? { category: g.category, count: 0, avgProgress: 0 };
      curr.avgProgress = Number(
        ((curr.avgProgress * curr.count + g.computedProgress) / (curr.count + 1)).toFixed(1),
      );
      curr.count += 1;
      map.set(g.category, curr);
    }
    return Array.from(map.values());
  }, [enrichedGoals]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Life Planner & Goals</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            VISION → GOALS → MILESTONES → PROJECTS → TASKS
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('list')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'list' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Goals & Hierarchy
            </button>
            <button
              type="button"
              onClick={() => setTab('analytics')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'analytics' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Analytics
            </button>
          </div>
          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="w-4 h-4" />
            New Goal
          </button>
        </div>
      </div>

      {tab === 'analytics' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Progress by Life Category (%)</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analyticsByCategory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="avgProgress" name="Avg %" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Progress Audit Trail</h2>
            {audits.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No progress audits recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {audits.map((a) => (
                  <div key={a.id} className="py-2 text-xs">
                    <div className="font-medium">
                      {a.source.replace(/_/g, ' ')} · {a.previousProgress}% → {a.newProgress}%
                    </div>
                    <div className="text-slate-500">{a.reason}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : enrichedGoals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No goals yet. Define your first life goal and break it down into milestones.
          </p>
          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            Create First Goal
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Goals List */}
          <div className="space-y-3">
            {enrichedGoals.map((g) => (
              <div
                key={g.id}
                onClick={() => setSelectedGoalId(g.id)}
                className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                  selectedGoal?.id === g.id
                    ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold truncate">{g.title}</h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {g.category} · {g.horizon.replace(/_/g, ' ')} · {g.status}
                    </div>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                    {g.computedProgress}%
                  </span>
                </div>
                <div className="mt-3 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-all"
                    style={{ width: `${g.computedProgress}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Goal Detail Panel */}
          {selectedGoal && (
            <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedGoal.category} · {selectedGoal.priority} priority · Target {selectedGoal.targetDate}
                  </div>
                  <h2 className="text-xl font-display font-bold mt-1">{selectedGoal.title}</h2>
                  {selectedGoal.visionStatement && (
                    <p className="text-xs italic text-indigo-600 dark:text-indigo-400 mt-1">
                      Vision: {selectedGoal.visionStatement}
                    </p>
                  )}
                  {selectedGoal.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                      {selectedGoal.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={selectedGoal.status}
                    onChange={(e) =>
                      void updateGoal(selectedGoal.id, { status: e.target.value as GoalStatus })
                    }
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="not_started">Not Started</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                    <option value="failed">Failed</option>
                    <option value="archived">Archived</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      setOverrideGoal(selectedGoal);
                      setOverridePct(String(selectedGoal.computedProgress));
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Override %
                  </button>

                  {selectedGoal.manualProgressOverride !== undefined && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateGoal(selectedGoal.id, {
                          manualProgressOverride: deleteField() as unknown as number,
                        })
                      }
                      className="text-xs text-indigo-600 hover:underline"
                    >
                      Auto-sync
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      void updateGoal(
                        selectedGoal.id,
                        { deletedAt: new Date().toISOString() },
                        { module: 'goals', action: 'soft_deleted', summary: `Moved goal to Recycle Bin: ${selectedGoal.title}` },
                      )
                    }
                    aria-label="Move goal to recycle bin"
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Milestones */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Milestones</h3>
                  <button
                    type="button"
                    onClick={() => setMilestoneModalGoalId(selectedGoal.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Milestone
                  </button>
                </div>

                {activeMilestones.filter((m) => m.goalId === selectedGoal.id).length === 0 ? (
                  <p className="text-xs text-slate-500">No milestones yet.</p>
                ) : (
                  <div className="space-y-2">
                    {activeMilestones
                      .filter((m) => m.goalId === selectedGoal.id)
                      .map((m) => {
                        const delayed = isMilestoneDelayed(m, todayYmd);
                        const msProgress =
                          m.status === 'completed'
                            ? 100
                            : calculateMilestoneProgress(m.id, activeTasks, activeProjects) ||
                              m.progressPercent;
                        return (
                          <div
                            key={m.id}
                            className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="text-sm font-medium flex items-center gap-2">
                                <span>{m.title}</span>
                                {delayed && (
                                  <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Delayed
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 tabular-nums">
                                Deadline {m.deadline} · {msProgress}% · {m.status}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <select
                                value={m.status}
                                onChange={(e) => {
                                  const next = e.target.value as MilestoneStatus;
                                  void updateMilestone(m.id, {
                                    status: next,
                                    progressPercent: next === 'completed' ? 100 : m.progressPercent,
                                  });
                                }}
                                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                              >
                                <option value="pending">Pending</option>
                                <option value="in_progress">In Progress</option>
                                <option value="completed">Completed</option>
                                <option value="delayed">Delayed</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                              {m.status !== 'completed' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void updateMilestone(m.id, { status: 'completed', progressPercent: 100 })
                                  }
                                  className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                                  title="Mark milestone completed"
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Linked Projects & Tasks */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Linked Projects ({activeProjects.filter((p) => p.goalId === selectedGoal.id).length})
                  </h4>
                  <ul className="space-y-1 text-xs">
                    {activeProjects
                      .filter((p) => p.goalId === selectedGoal.id)
                      .map((p) => (
                        <li key={p.id} className="flex justify-between">
                          <span className="truncate">{p.name}</span>
                          <span className="tabular-nums text-slate-500">{p.progressPercent}%</span>
                        </li>
                      ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Linked Tasks ({activeTasks.filter((tk) => tk.goalId === selectedGoal.id).length})
                  </h4>
                  <ul className="space-y-1 text-xs">
                    {activeTasks
                      .filter((tk) => tk.goalId === selectedGoal.id)
                      .slice(0, 6)
                      .map((tk) => (
                        <li key={tk.id} className="flex justify-between">
                          <span className="truncate">{tk.title}</span>
                          <span className="text-slate-500">{tk.status}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Goal Modal */}
      <Modal open={goalModalOpen} onClose={() => setGoalModalOpen(false)} title="Create Life Goal">
        <form onSubmit={(e) => void handleCreateGoal(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Goal Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Launch Profitable Software Studio"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Vision Statement</label>
            <input
              value={visionStatement}
              onChange={(e) => setVisionStatement(e.target.value)}
              placeholder="Why does this goal matter long-term?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Add Custom Category</label>
              <div className="flex gap-1">
                <input
                  value={customCategoryInput}
                  onChange={(e) => setCustomCategoryInput(e.target.value)}
                  placeholder="Custom category"
                  className="flex-1 px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => void handleAddCategory()}
                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Horizon</label>
              <select
                value={horizon}
                onChange={(e) => setHorizon(e.target.value as GoalHorizon)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="30_days">30 Days</option>
                <option value="90_days">90 Days</option>
                <option value="1_year">1 Year</option>
                <option value="3_years">3 Years</option>
                <option value="5_years">5 Years</option>
                <option value="10_years">10 Years</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Date</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGoalModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Goal
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Milestone Modal */}
      <Modal
        open={Boolean(milestoneModalGoalId)}
        onClose={() => setMilestoneModalGoalId(null)}
        title="Add Goal Milestone"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCreateMilestone(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Milestone Title</label>
            <input
              required
              value={msTitle}
              onChange={(e) => setMsTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Deadline</label>
              <input
                type="date"
                required
                value={msDeadline}
                onChange={(e) => setMsDeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={msPriority}
                onChange={(e) => setMsPriority(e.target.value as PriorityLevel)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMilestoneModalGoalId(null)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Add Milestone
            </button>
          </div>
        </form>
      </Modal>

      {/* Manual Progress Override Modal */}
      <Modal
        open={Boolean(overrideGoal)}
        onClose={() => setOverrideGoal(null)}
        title="Manual Goal Progress Override"
        subtitle="Recorded permanently in goal progress audit logs."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleManualOverride(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Progress % (0 - 100)</label>
            <input
              type="number"
              min={0}
              max={100}
              required
              value={overridePct}
              onChange={(e) => setOverridePct(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reason for Override</label>
            <input
              required
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Explain why manual adjustment is needed"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOverrideGoal(null)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Override
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
