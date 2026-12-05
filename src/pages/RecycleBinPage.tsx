import React, { useMemo, useState } from 'react';
import { deleteField } from 'firebase/firestore';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useUserCollection } from '../hooks/useUserCollection';
import type {
  ActivityLogItem,
  FailureRecord,
  GoalRecord,
  HabitRecord,
  ProjectRecord,
  ResourceItem,
  TaskRecord,
} from '../types/nexoris';

export const RecycleBinPage: React.FC = () => {
  const [tab, setTab] = useState<'trash' | 'activity'>('trash');

  const { items: goals, updateItem: updateGoal, removeItem: deleteGoal } =
    useUserCollection<GoalRecord>('goals', 200);
  const { items: projects, updateItem: updateProject, removeItem: deleteProject } =
    useUserCollection<ProjectRecord>('projects', 200);
  const { items: tasks, updateItem: updateTask, removeItem: deleteTask } =
    useUserCollection<TaskRecord>('tasks', 400);
  const { items: habits, updateItem: updateHabit, removeItem: deleteHabit } =
    useUserCollection<HabitRecord>('habits', 150);
  const { items: resources, updateItem: updateResource, removeItem: deleteResource } =
    useUserCollection<ResourceItem>('resources', 200);
  const { items: failures, updateItem: updateFailure, removeItem: deleteFailure } =
    useUserCollection<FailureRecord>('failures', 200);
  const { items: activityLogs } = useUserCollection<ActivityLogItem>('activityLogs', 300);

  const deletedItems = useMemo(() => {
    const rows: Array<{
      id: string;
      type: 'Goal' | 'Project' | 'Task' | 'Habit' | 'Resource' | 'Failure';
      label: string;
      deletedAt: string;
      restore: () => Promise<void>;
      hardDelete: () => Promise<void>;
    }> = [];

    goals
      .filter((g) => Boolean(g.deletedAt))
      .forEach((g) =>
        rows.push({
          id: `g_${g.id}`,
          type: 'Goal',
          label: g.title,
          deletedAt: g.deletedAt || '',
          restore: () => updateGoal(g.id, { deletedAt: deleteField() as unknown as string }),
          hardDelete: () => deleteGoal(g.id),
        }),
      );
    projects
      .filter((p) => Boolean(p.deletedAt))
      .forEach((p) =>
        rows.push({
          id: `p_${p.id}`,
          type: 'Project',
          label: p.name,
          deletedAt: p.deletedAt || '',
          restore: () => updateProject(p.id, { deletedAt: deleteField() as unknown as string }),
          hardDelete: () => deleteProject(p.id),
        }),
      );
    tasks
      .filter((t) => Boolean(t.deletedAt))
      .forEach((t) =>
        rows.push({
          id: `t_${t.id}`,
          type: 'Task',
          label: t.title,
          deletedAt: t.deletedAt || '',
          restore: () => updateTask(t.id, { deletedAt: deleteField() as unknown as string }),
          hardDelete: () => deleteTask(t.id),
        }),
      );
    habits
      .filter((h) => Boolean(h.deletedAt))
      .forEach((h) =>
        rows.push({
          id: `h_${h.id}`,
          type: 'Habit',
          label: h.name,
          deletedAt: h.deletedAt || '',
          restore: () => updateHabit(h.id, { deletedAt: deleteField() as unknown as string }),
          hardDelete: () => deleteHabit(h.id),
        }),
      );
    resources
      .filter((r) => Boolean(r.deletedAt))
      .forEach((r) =>
        rows.push({
          id: `r_${r.id}`,
          type: 'Resource',
          label: r.title,
          deletedAt: r.deletedAt || '',
          restore: () => updateResource(r.id, { deletedAt: deleteField() as unknown as string }),
          hardDelete: () => deleteResource(r.id),
        }),
      );
    failures
      .filter((f) => Boolean(f.deletedAt))
      .forEach((f) =>
        rows.push({
          id: `f_${f.id}`,
          type: 'Failure',
          label: f.title,
          deletedAt: f.deletedAt || '',
          restore: () => updateFailure(f.id, { deletedAt: deleteField() as unknown as string }),
          hardDelete: () => deleteFailure(f.id),
        }),
      );

    return rows.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }, [goals, projects, tasks, habits, resources, failures, updateGoal, deleteGoal, updateProject, deleteProject, updateTask, deleteTask, updateHabit, deleteHabit, updateResource, deleteResource, updateFailure, deleteFailure]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Recycle Bin & Activity Logs</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Restore soft-deleted records or inspect workspace audit trails.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 self-start">
          <button
            type="button"
            onClick={() => setTab('trash')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'trash' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Recycle Bin ({deletedItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'activity' ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Activity Logs ({activityLogs.length})
          </button>
        </div>
      </div>

      {tab === 'trash' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {deletedItems.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Recycle Bin is empty.</p>
          ) : (
            deletedItems.map((item) => (
              <div key={item.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">{item.label}</div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {item.type} · Deleted {item.deletedAt.slice(0, 10)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void item.restore()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => void item.hardDelete()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-rose-600 text-white hover:bg-rose-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Forever
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {activityLogs.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No workspace activity logged yet.</p>
          ) : (
            activityLogs.map((log) => (
              <div key={log.id} className="p-3.5 text-xs flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{log.summary}</div>
                  <div className="text-slate-500">
                    {log.module} · {log.action}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
