import React, { useMemo, useState } from 'react';
import { History, Paperclip, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { t } from '../lib/i18n';
import { uploadUserFile } from '../lib/api';
import { getUserLocalDateString } from '../engines/habits';
import type {
  AttachmentRef,
  GoalMilestoneRecord,
  GoalRecord,
  PriorityLevel,
  ProjectRecord,
  SubtaskRecord,
  TaskActivityRecord,
  TaskRecord,
  TaskStatus,
} from '../types/nexoris';

type TaskViewTab = 'today' | 'upcoming' | 'overdue' | 'completed' | 'failed' | 'all' | 'calendar' | 'kanban';

export const TasksPage: React.FC = () => {
  const { language, timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: tasks, createItem: createTask, updateItem: updateTask } =
    useUserCollection<TaskRecord>('tasks', 500);
  const { items: subtasks, createItem: createSubtask, updateItem: updateSubtask } =
    useUserCollection<SubtaskRecord>('subtasks', 500);
  const { items: activity, createItem: createActivity } =
    useUserCollection<TaskActivityRecord>('taskActivity', 300);
  const { items: goals } = useUserCollection<GoalRecord>('goals', 200);
  const { items: milestones } = useUserCollection<GoalMilestoneRecord>('goalMilestones', 200);
  const { items: projects } = useUserCollection<ProjectRecord>('projects', 200);

  const [view, setView] = useState<TaskViewTab>('today');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [goalFilter, setGoalFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [correctTask, setCorrectTask] = useState<TaskRecord | null>(null);
  const [correctStatus, setCorrectStatus] = useState<TaskStatus>('in_progress');
  const [correctReason, setCorrectReason] = useState('');
  const [historyTaskId, setHistoryTaskId] = useState<string | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState('');

  // Form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(todayYmd);
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [category, setCategory] = useState('Execution');
  const [goalId, setGoalId] = useState('');
  const [milestoneId, setMilestoneId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('30');

  const activeTasks = useMemo(() => tasks.filter((tk) => !tk.deletedAt), [tasks]);

  const filtered = useMemo(() => {
    return activeTasks.filter((tk) => {
      if (priorityFilter !== 'all' && tk.priority !== priorityFilter) return false;
      if (goalFilter !== 'all' && tk.goalId !== goalFilter) return false;
      if (projectFilter !== 'all' && tk.projectId !== projectFilter) return false;

      if (view === 'today') {
        return tk.dueDate === todayYmd && tk.status !== 'completed' && tk.status !== 'failed' && tk.status !== 'cancelled';
      }
      if (view === 'upcoming') {
        return Boolean(tk.dueDate && tk.dueDate > todayYmd && tk.status !== 'completed' && tk.status !== 'failed' && tk.status !== 'cancelled');
      }
      if (view === 'overdue') {
        return Boolean(tk.dueDate && tk.dueDate < todayYmd && tk.status !== 'completed' && tk.status !== 'failed' && tk.status !== 'cancelled');
      }
      if (view === 'completed') return tk.status === 'completed';
      if (view === 'failed') return tk.status === 'failed';
      return true;
    });
  }, [activeTasks, priorityFilter, goalFilter, projectFilter, view, todayYmd]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = await createTask(
      {
        title: title.trim(),
        description: description.trim() || undefined,
        dueDate: dueDate || undefined,
        priority,
        category: category.trim() || 'Execution',
        status: 'not_started',
        goalId: goalId || undefined,
        milestoneId: milestoneId || undefined,
        projectId: projectId || undefined,
        estimatedMinutes: Number(estimatedMinutes) || 30,
        attachments: [],
      },
      { module: 'tasks', action: 'created', summary: `Created task: ${title.trim()}` },
    );
    await createActivity({
      taskId: id,
      newStatus: 'not_started',
      actionType: 'created',
      reason: 'Task created',
    });
    setTitle('');
    setDescription('');
    setCreateOpen(false);
  };

  const setTaskOutcome = async (task: TaskRecord, status: 'completed' | 'failed') => {
    const prev = task.status;
    await updateTask(
      task.id,
      {
        status,
        completedAt: status === 'completed' ? new Date().toISOString() : undefined,
        failedAt: status === 'failed' ? new Date().toISOString() : undefined,
      },
      { module: 'tasks', action: status, summary: `${task.title} -> ${status}` },
    );
    await createActivity({
      taskId: task.id,
      previousStatus: prev,
      newStatus: status,
      actionType: status,
      reason: `User marked ${status}`,
    });
  };

  const handleAuditCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctTask) return;
    const prev = correctTask.status;
    await updateTask(
      correctTask.id,
      { status: correctStatus },
      { module: 'tasks', action: 'corrected', summary: `Corrected ${correctTask.title}: ${prev} -> ${correctStatus}` },
    );
    await createActivity({
      taskId: correctTask.id,
      previousStatus: prev,
      newStatus: correctStatus,
      actionType: 'corrected',
      reason: correctReason.trim() || 'Manual status correction',
    });
    setCorrectTask(null);
    setCorrectReason('');
  };

  const detailTask = activeTasks.find((tk) => tk.id === detailTaskId) ?? null;

  const views: Array<{ id: TaskViewTab; label: string }> = [
    { id: 'today', label: 'Today' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'completed', label: 'Completed' },
    { id: 'failed', label: 'Failed' },
    { id: 'all', label: 'All' },
    { id: 'kanban', label: 'Kanban' },
    { id: 'calendar', label: 'Calendar' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Tasks & Daily Execution</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Explicit COMPLETE and FAILED outcome tracking with immutable status history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      {/* View Switcher & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setView(v.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                view === v.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | PriorityLevel)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={goalFilter}
            onChange={(e) => setGoalFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="all">All Goals</option>
            {goals
              .filter((g) => !g.deletedAt)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
          </select>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="all">All Projects</option>
            {projects
              .filter((p) => !p.deletedAt)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>
      </div>

      {/* Kanban View */}
      {view === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {(['not_started', 'in_progress', 'completed', 'failed', 'cancelled'] as TaskStatus[]).map(
            (st) => (
              <div
                key={st}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5"
              >
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {st.replace(/_/g, ' ')} ({filtered.filter((tk) => tk.status === st).length})
                </div>
                <div className="space-y-2">
                  {filtered
                    .filter((tk) => tk.status === st)
                    .map((tk) => (
                      <div
                        key={tk.id}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <button
                          type="button"
                          onClick={() => setDetailTaskId(tk.id)}
                          className="text-left text-xs font-semibold hover:text-indigo-600 block w-full"
                        >
                          {tk.title}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          {tk.priority} · {tk.dueDate || 'No date'}
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => void setTaskOutcome(tk, 'completed')}
                            className="flex-1 py-1 text-[10px] font-semibold rounded bg-emerald-600 text-white"
                          >
                            {t(language, 'completeBtn')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void setTaskOutcome(tk, 'failed')}
                            className="flex-1 py-1 text-[10px] font-semibold rounded bg-rose-600 text-white"
                          >
                            {t(language, 'failedBtn')}
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ),
          )}
        </div>
      ) : (
        /* List / Calendar Grouped List */
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No tasks match the current view and filters.
            </div>
          ) : (
            filtered.map((tk) => {
              const isOverdue = Boolean(
                tk.dueDate && tk.dueDate < todayYmd && tk.status !== 'completed' && tk.status !== 'failed',
              );
              return (
                <div
                  key={tk.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailTaskId(tk.id)}
                        className={`text-sm font-semibold text-left hover:text-indigo-600 ${
                          tk.status === 'completed'
                            ? 'line-through text-slate-400'
                            : tk.status === 'failed'
                              ? 'text-rose-600 dark:text-rose-400'
                              : ''
                        }`}
                      >
                        {tk.title}
                      </button>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {tk.status.replace(/_/g, ' ')} · {tk.priority} · {tk.category || 'General'} ·{' '}
                      {tk.dueDate ? `Due ${tk.dueDate}` : 'Unscheduled'}
                      {isOverdue ? ' · OVERDUE' : ''}
                    </div>
                  </div>

                  {/* TWO EXPLICIT OUTCOME BUTTONS + CORRECTION + HISTORY + SOFT DELETE */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void setTaskOutcome(tk, 'completed')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        tk.status === 'completed'
                          ? 'bg-emerald-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {t(language, 'completeBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void setTaskOutcome(tk, 'failed')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        tk.status === 'failed'
                          ? 'bg-rose-700 text-white'
                          : 'bg-rose-600 hover:bg-rose-700 text-white'
                      }`}
                    >
                      {t(language, 'failedBtn')}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCorrectTask(tk);
                        setCorrectStatus(tk.status);
                      }}
                      title={t(language, 'correctStatus')}
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setHistoryTaskId(tk.id)}
                      title="Activity History"
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void updateTask(
                          tk.id,
                          { deletedAt: new Date().toISOString() },
                          { module: 'tasks', action: 'soft_deleted', summary: `Moved task to Recycle Bin: ${tk.title}` },
                        )
                      }
                      title="Move to Recycle Bin"
                      className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Create Task Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New Task">
        <form onSubmit={(e) => void handleCreateTask(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Task Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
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
              <label className="block text-xs font-medium mb-1">Est. Minutes</label>
              <input
                type="number"
                min={5}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Link Goal</label>
              <select
                value={goalId}
                onChange={(e) => setGoalId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="">None</option>
                {goals
                  .filter((g) => !g.deletedAt)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Link Milestone</label>
              <select
                value={milestoneId}
                onChange={(e) => setMilestoneId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="">None</option>
                {milestones
                  .filter((m) => !m.deletedAt && (!goalId || m.goalId === goalId))
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Link Project</label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="">None</option>
                {projects
                  .filter((p) => !p.deletedAt)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Create Task
            </button>
          </div>
        </form>
      </Modal>

      {/* Auditable Status Correction Modal */}
      <Modal
        open={Boolean(correctTask)}
        onClose={() => setCorrectTask(null)}
        title="Auditable Task Status Correction"
        subtitle="Corrections never erase history — an immutable activity log entry is created."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleAuditCorrection(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Corrected Status</label>
            <select
              value={correctStatus}
              onChange={(e) => setCorrectStatus(e.target.value as TaskStatus)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="not_started">Not Started</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Correction Reason</label>
            <input
              required
              value={correctReason}
              onChange={(e) => setCorrectReason(e.target.value)}
              placeholder="e.g., Marked failed by mistake; completed before midnight"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCorrectTask(null)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Correction
            </button>
          </div>
        </form>
      </Modal>

      {/* Activity History Modal */}
      <Modal
        open={Boolean(historyTaskId)}
        onClose={() => setHistoryTaskId(null)}
        title="Task Audit History"
        maxWidthClass="max-w-lg"
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
          {activity
            .filter((a) => a.taskId === historyTaskId)
            .map((a) => (
              <div key={a.id} className="py-2.5 text-xs space-y-0.5">
                <div className="font-semibold">
                  {a.actionType.toUpperCase()} ·{' '}
                  {a.previousStatus ? `${a.previousStatus} → ` : ''}
                  {a.newStatus}
                </div>
                {a.reason && <div className="text-slate-500">{a.reason}</div>}
              </div>
            ))}
          {activity.filter((a) => a.taskId === historyTaskId).length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">No history entries yet.</p>
          )}
        </div>
      </Modal>

      {/* Task Details / Subtasks / Attachments Modal */}
      <Modal
        open={Boolean(detailTask)}
        onClose={() => setDetailTaskId(null)}
        title={detailTask?.title || 'Task Details'}
      >
        {detailTask && (
          <div className="space-y-4">
            {detailTask.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300">{detailTask.description}</p>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Subtasks
              </h3>
              <div className="flex gap-2">
                <input
                  value={subtaskTitle}
                  onChange={(e) => setSubtaskTitle(e.target.value)}
                  placeholder="Add subtask..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!subtaskTitle.trim()) return;
                    void createSubtask({
                      taskId: detailTask.id,
                      title: subtaskTitle.trim(),
                      status: 'pending',
                    });
                    setSubtaskTitle('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white"
                >
                  Add
                </button>
              </div>
              <div className="space-y-1.5">
                {subtasks
                  .filter((s) => s.taskId === detailTask.id)
                  .map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-800"
                    >
                      <span className={s.status === 'completed' ? 'line-through text-slate-400' : ''}>
                        {s.title}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => void updateSubtask(s.id, { status: 'completed' })}
                          className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px]"
                        >
                          Done
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateSubtask(s.id, { status: 'failed' })}
                          className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px]"
                        >
                          Failed
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Attachments
                </h3>
                <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Attach File</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const uploaded = await uploadUserFile(f);
                      const ref: AttachmentRef = {
                        id: `att_${Date.now()}`,
                        fileName: uploaded.fileName,
                        filePath: uploaded.filePath,
                        mimeType: uploaded.mimeType,
                        byteSize: uploaded.byteSize,
                        uploadedAt: new Date().toISOString(),
                      };
                      await updateTask(detailTask.id, {
                        attachments: [...(detailTask.attachments ?? []), ref],
                      });
                    }}
                  />
                </label>
              </div>
              {(detailTask.attachments ?? []).map((a) => (
                <div key={a.id} className="text-xs text-slate-600 dark:text-slate-300">
                  {a.fileName} ({Math.max(1, Math.round(a.byteSize / 1024))} KB)
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
