import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import {
  addDaysYmd,
  buildHabitLogDocId,
  computeHabitMetrics,
  getUserLocalDateString,
  isHabitScheduledOnDate,
} from '../engines/habits';
import type {
  GoalRecord,
  HabitFrequencyType,
  HabitLogItem,
  HabitRecord,
  PriorityLevel,
} from '../types/nexoris';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const HabitsPage: React.FC = () => {
  const { timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: habits, createItem: createHabit, updateItem: updateHabit } =
    useUserCollection<HabitRecord>('habits', 150);
  const {
    items: logs,
    createItem: createLog,
    updateItem: updateLog,
  } = useUserCollection<HabitLogItem>('habitLogs', 500);
  const { items: goals } = useUserCollection<GoalRecord>('goals', 150);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Health & Discipline');
  const [frequencyType, setFrequencyType] = useState<HabitFrequencyType>('daily');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [daysOfMonthInput, setDaysOfMonthInput] = useState('1,15');
  const [intervalDays, setIntervalDays] = useState('3');
  const [targetDurationMinutes, setTargetDurationMinutes] = useState('20');
  const [reminderTime, setReminderTime] = useState('07:00');
  const [priority, setPriority] = useState<PriorityLevel>('high');
  const [goalId, setGoalId] = useState('');

  const activeHabits = useMemo(() => habits.filter((h) => !h.deletedAt), [habits]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const daysOfMonth = daysOfMonthInput
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31);

    await createHabit(
      {
        name: name.trim(),
        category: category.trim(),
        frequencyType,
        daysOfWeek: frequencyType === 'custom_weekly' ? daysOfWeek : undefined,
        daysOfMonth: frequencyType === 'monthly' ? daysOfMonth : undefined,
        intervalDays: frequencyType === 'custom_interval' ? Math.max(1, Number(intervalDays) || 2) : undefined,
        startDate: todayYmd,
        targetDurationMinutes: Number(targetDurationMinutes) || 15,
        reminderTime: reminderTime || undefined,
        priority,
        goalId: goalId || undefined,
        isActive: true,
      },
      { module: 'habits', action: 'created', summary: `Created habit: ${name.trim()}` },
    );
    setName('');
    setModalOpen(false);
  };

  const logToday = async (habit: HabitRecord, status: 'completed' | 'missed' | 'skipped') => {
    const docId = buildHabitLogDocId(habit.id, todayYmd);
    const existing = logs.find((l) => l.habitId === habit.id && l.logDate === todayYmd);
    if (existing) {
      await updateLog(existing.id, { status });
    } else {
      await createLog({
        id: docId,
        habitId: habit.id,
        logDate: todayYmd,
        status,
      });
    }
  };

  const last14DaysChart = useMemo(() => {
    const rows: Array<{ day: string; completed: number; missed: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = addDaysYmd(todayYmd, -i);
      const completed = logs.filter((l) => l.logDate === d && l.status === 'completed').length;
      const missed = logs.filter((l) => l.logDate === d && l.status === 'missed').length;
      rows.push({ day: d.slice(5), completed, missed });
    }
    return rows;
  }, [logs, todayYmd]);

  // 42-day workspace habit heatmap
  const heatmapDays = useMemo(() => {
    const arr: Array<{ ymd: string; ratio: number }> = [];
    for (let i = 41; i >= 0; i--) {
      const d = addDaysYmd(todayYmd, -i);
      const scheduled = activeHabits.filter((h) => isHabitScheduledOnDate(h, d));
      if (scheduled.length === 0) {
        arr.push({ ymd: d, ratio: -1 });
      } else {
        const done = scheduled.filter((h) =>
          logs.some((l) => l.habitId === h.id && l.logDate === d && l.status === 'completed'),
        ).length;
        arr.push({ ymd: d, ratio: done / scheduled.length });
      }
    }
    return arr;
  }, [activeHabits, logs, todayYmd]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Habits & Routines</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            5 schedule modes, date-locked daily logs, streaks, and missed-day analytics.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Habit
        </button>
      </div>

      {activeHabits.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">No habits configured yet. Start building daily consistency.</p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            Add First Habit
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeHabits.map((h) => {
              const scheduledToday = isHabitScheduledOnDate(h, todayYmd);
              const todayLog = logs.find((l) => l.habitId === h.id && l.logDate === todayYmd);
              const metrics = computeHabitMetrics(h, logs, todayYmd);

              return (
                <div
                  key={h.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold">{h.name}</h3>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {h.category} · {h.frequencyType.replace(/_/g, ' ')} ·{' '}
                        {scheduledToday ? 'Scheduled today' : 'Off-schedule today'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void updateHabit(
                          h.id,
                          { deletedAt: new Date().toISOString() },
                          { module: 'habits', action: 'soft_deleted', summary: `Moved habit to Recycle Bin: ${h.name}` },
                        )
                      }
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center border-y border-slate-100 dark:border-slate-800 py-3">
                    <div>
                      <div className="text-xs text-slate-500">Streak</div>
                      <div className="text-base font-bold tabular-nums">{metrics.currentStreak}d</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Best</div>
                      <div className="text-base font-bold tabular-nums">{metrics.longestStreak}d</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Rate</div>
                      <div className="text-base font-bold tabular-nums">{metrics.completionRate}%</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Missed</div>
                      <div className="text-base font-bold tabular-nums text-rose-600">
                        {metrics.missedDays}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">
                      Today ({todayYmd}): {todayLog?.status ?? 'Pending'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void logToday(h, 'completed')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
                          todayLog?.status === 'completed'
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 inline mr-1" />
                        Done
                      </button>
                      <button
                        type="button"
                        onClick={() => void logToday(h, 'missed')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
                          todayLog?.status === 'missed'
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <X className="w-3.5 h-3.5 inline mr-1" />
                        Missed
                      </button>
                      <button
                        type="button"
                        onClick={() => void logToday(h, 'skipped')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
                          todayLog?.status === 'skipped'
                            ? 'bg-slate-700 border-slate-700 text-white'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Skip
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-base font-semibold">42-Day Consistency Heatmap</h2>
              <div className="grid grid-cols-7 gap-1.5">
                {heatmapDays.map((cell) => {
                  let bg = 'bg-slate-100 dark:bg-slate-800';
                  if (cell.ratio >= 0.9) bg = 'bg-emerald-600';
                  else if (cell.ratio >= 0.5) bg = 'bg-emerald-400';
                  else if (cell.ratio > 0) bg = 'bg-amber-400';
                  else if (cell.ratio === 0) bg = 'bg-rose-200 dark:bg-rose-950/60';
                  return (
                    <div
                      key={cell.ymd}
                      title={`${cell.ymd}: ${cell.ratio < 0 ? 'No habits scheduled' : `${Math.round(cell.ratio * 100)}% completed`}`}
                      className={`h-7 rounded ${bg} flex items-center justify-center text-[10px] tabular-nums opacity-90`}
                    >
                      {cell.ymd.slice(8)}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-base font-semibold">14-Day Completion vs Missed</h2>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={last14DaysChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="missed" name="Missed" fill="#e11d48" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Habit">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Habit Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Fajr & Morning Quran Reading"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Schedule Type</label>
              <select
                value={frequencyType}
                onChange={(e) => setFrequencyType(e.target.value as HabitFrequencyType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="daily">Every Day</option>
                <option value="weekdays">Weekdays (Mon–Fri)</option>
                <option value="custom_weekly">Specific Days of Week</option>
                <option value="monthly">Specific Days of Month</option>
                <option value="custom_interval">Every X Days</option>
              </select>
            </div>
          </div>

          {frequencyType === 'custom_weekly' && (
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((lbl, idx) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() =>
                    setDaysOfWeek((prev) =>
                      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx],
                    )
                  }
                  className={`px-2.5 py-1 text-xs rounded border ${
                    daysOfWeek.includes(idx)
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}

          {frequencyType === 'monthly' && (
            <div>
              <label className="block text-xs font-medium mb-1">Days of Month (comma separated)</label>
              <input
                value={daysOfMonthInput}
                onChange={(e) => setDaysOfMonthInput(e.target.value)}
                placeholder="1, 15"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          )}

          {frequencyType === 'custom_interval' && (
            <div>
              <label className="block text-xs font-medium mb-1">Repeat Every N Days</label>
              <input
                type="number"
                min={1}
                value={intervalDays}
                onChange={(e) => setIntervalDays(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Duration (min)</label>
              <input
                type="number"
                min={1}
                value={targetDurationMinutes}
                onChange={(e) => setTargetDurationMinutes(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reminder</label>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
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
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Link to Goal (Optional)</label>
            <select
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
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

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Create Habit
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
