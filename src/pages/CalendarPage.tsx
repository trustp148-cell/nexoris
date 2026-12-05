import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { buildUnifiedCalendarItems } from '../engines/calendar';
import { addDaysYmd, getUserLocalDateString } from '../engines/habits';
import type {
  CalendarEventItem,
  GoalMilestoneRecord,
  HabitRecord,
  ProjectRecord,
  StudySessionItem,
  TaskRecord,
  WorkoutSessionItem,
} from '../types/nexoris';

export const CalendarPage: React.FC = () => {
  const navigate = useNavigate();
  const { timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const [view, setView] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [anchorYmd, setAnchorYmd] = useState(todayYmd);
  const [modalOpen, setModalOpen] = useState(false);

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(todayYmd);
  const [evType, setEvType] = useState<CalendarEventItem['eventType']>('personal');
  const [evDesc, setEvDesc] = useState('');

  const { items: tasks } = useUserCollection<TaskRecord>('tasks', 300);
  const { items: projects } = useUserCollection<ProjectRecord>('projects', 150);
  const { items: milestones } = useUserCollection<GoalMilestoneRecord>('goalMilestones', 200);
  const { items: habits } = useUserCollection<HabitRecord>('habits', 100);
  const { items: studySessions } = useUserCollection<StudySessionItem>('studySessions', 200);
  const { items: workoutSessions } = useUserCollection<WorkoutSessionItem>('workoutSessions', 200);
  const { items: events, createItem: createEvent } = useUserCollection<CalendarEventItem>('calendarEvents', 200);

  const dateRangeYmd = useMemo(() => {
    if (view === 'day') return [anchorYmd];
    if (view === 'week') {
      return Array.from({ length: 7 }, (_, i) => addDaysYmd(anchorYmd, i - 3));
    }
    const ym = anchorYmd.slice(0, 7);
    const [y, m] = ym.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: daysInMonth }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  }, [view, anchorYmd]);

  const items = useMemo(
    () =>
      buildUnifiedCalendarItems({
        timeZone: timezone,
        dateRangeYmd,
        tasks,
        projects,
        milestones,
        habits: habits.filter((h) => !h.deletedAt),
        studySessions,
        workoutSessions,
        events,
      }),
    [timezone, dateRangeYmd, tasks, projects, milestones, habits, studySessions, workoutSessions, events],
  );

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    await createEvent(
      {
        title: evTitle.trim(),
        description: evDesc.trim() || undefined,
        eventType: evType,
        startAt: `${evDate}T09:00:00`,
        endAt: `${evDate}T10:00:00`,
        allDay: false,
      },
      { module: 'calendar', action: 'created', summary: `Added calendar event: ${evTitle.trim()}` },
    );
    setEvTitle('');
    setEvDesc('');
    setModalOpen(false);
  };

  const shiftAnchor = (delta: number) => {
    if (view === 'day') setAnchorYmd((d) => addDaysYmd(d, delta));
    else if (view === 'week') setAnchorYmd((d) => addDaysYmd(d, delta * 7));
    else if (view === 'month') setAnchorYmd((d) => addDaysYmd(d, delta * 30));
    else setAnchorYmd((d) => addDaysYmd(d, delta * 365));
  };

  const yearMonths = useMemo(() => {
    const yr = anchorYmd.slice(0, 4);
    return Array.from({ length: 12 }, (_, i) => `${yr}-${String(i + 1).padStart(2, '0')}`);
  }, [anchorYmd]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Unified Calendar</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Tasks, project deadlines, milestones, habits, study, workouts, and personal events ({timezone}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
            {(['day', 'week', 'month', 'year'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                  view === v ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            <Plus className="w-4 h-4" />
            Add Event
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5">
        <button type="button" onClick={() => shiftAnchor(-1)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-sm font-semibold tabular-nums">
          {view === 'year' ? anchorYmd.slice(0, 4) : view === 'month' ? anchorYmd.slice(0, 7) : anchorYmd}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAnchorYmd(todayYmd)}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Today
          </button>
          <button type="button" onClick={() => shiftAnchor(1)} className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {view === 'year' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {yearMonths.map((ym) => {
            const count = items.filter((it) => it.dateYmd.startsWith(ym)).length;
            return (
              <button
                key={ym}
                type="button"
                onClick={() => {
                  setAnchorYmd(`${ym}-01`);
                  setView('month');
                }}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-indigo-400"
              >
                <div className="text-sm font-semibold tabular-nums">{ym}</div>
                <div className="text-xs text-slate-500 mt-1 tabular-nums">{count} scheduled items</div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {dateRangeYmd.map((d) => {
            const dayItems = items.filter((it) => it.dateYmd === d);
            return (
              <div
                key={d}
                className={`rounded-xl border p-3.5 space-y-2 ${
                  d === todayYmd
                    ? 'border-indigo-500 bg-indigo-50/30 dark:bg-indigo-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                  <span>{d}</span>
                  <span className="text-slate-400">{dayItems.length}</span>
                </div>
                {dayItems.length === 0 ? (
                  <div className="text-[11px] text-slate-400">Clear</div>
                ) : (
                  <div className="space-y-1">
                    {dayItems.slice(0, 6).map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => navigate(it.route)}
                        className="w-full text-left text-xs px-2 py-1 rounded bg-slate-50 dark:bg-slate-800/70 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 truncate block"
                      >
                        <span className="text-slate-400 mr-1.5">[{it.source.replace(/_/g, ' ')}]</span>
                        {it.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Personal Event" maxWidthClass="max-w-md">
        <form onSubmit={(e) => void handleCreateEvent(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Title</label>
            <input
              required
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input
                type="date"
                required
                value={evDate}
                onChange={(e) => setEvDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select
                value={evType}
                onChange={(e) => setEvType(e.target.value as CalendarEventItem['eventType'])}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="personal">Personal</option>
                <option value="study">Study</option>
                <option value="workout">Workout</option>
                <option value="deadline">Deadline</option>
                <option value="reminder">Reminder</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              rows={2}
              value={evDesc}
              onChange={(e) => setEvDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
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
              Save Event
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
