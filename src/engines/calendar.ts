import { isHabitScheduledOnDate, type HabitScheduleSpec } from './habits';

export type UnifiedCalendarSource =
  | 'task'
  | 'project_deadline'
  | 'goal_milestone'
  | 'habit'
  | 'study'
  | 'workout'
  | 'personal';

export interface UnifiedCalendarItem {
  id: string;
  source: UnifiedCalendarSource;
  title: string;
  dateYmd: string; // YYYY-MM-DD in user's local timezone
  timeLabel?: string;
  status?: string;
  route: string;
}

export function utcIsoToUserYmd(isoOrYmd: string, timeZone: string): string {
  if (!isoOrYmd) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)) return isoOrYmd;
  const parsed = new Date(isoOrYmd);
  if (Number.isNaN(parsed.getTime())) return isoOrYmd.slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(parsed);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return parsed.toISOString().slice(0, 10);
}

export function buildUnifiedCalendarItems(params: {
  timeZone: string;
  dateRangeYmd: string[]; // List of YYYY-MM-DD days to expand habits over
  tasks: Array<{ id: string; title: string; dueDate?: string; status: string; deletedAt?: string }>;
  projects: Array<{ id: string; name: string; deadline?: string; status: string; deletedAt?: string }>;
  milestones: Array<{ id: string; title: string; deadline: string; status: string; deletedAt?: string }>;
  habits: HabitScheduleSpec[];
  studySessions: Array<{ id: string; title: string; startedAt: string }>;
  workoutSessions: Array<{ id: string; title: string; sessionDate: string; status: string }>;
  events: Array<{ id: string; title: string; startAt: string; eventType: string }>;
}): UnifiedCalendarItem[] {
  const items: UnifiedCalendarItem[] = [];
  const { timeZone } = params;

  for (const t of params.tasks) {
    if (t.deletedAt || !t.dueDate) continue;
    items.push({
      id: `task_${t.id}`,
      source: 'task',
      title: t.title,
      dateYmd: utcIsoToUserYmd(t.dueDate, timeZone),
      status: t.status,
      route: '/tasks',
    });
  }

  for (const p of params.projects) {
    if (p.deletedAt || !p.deadline) continue;
    items.push({
      id: `proj_${p.id}`,
      source: 'project_deadline',
      title: p.name,
      dateYmd: utcIsoToUserYmd(p.deadline, timeZone),
      status: p.status,
      route: '/projects',
    });
  }

  for (const m of params.milestones) {
    if (m.deletedAt || !m.deadline) continue;
    items.push({
      id: `ms_${m.id}`,
      source: 'goal_milestone',
      title: m.title,
      dateYmd: utcIsoToUserYmd(m.deadline, timeZone),
      status: m.status,
      route: '/goals',
    });
  }

  for (const d of params.dateRangeYmd) {
    for (const h of params.habits) {
      if (isHabitScheduledOnDate(h, d)) {
        items.push({
          id: `habit_${h.id}_${d}`,
          source: 'habit',
          title: (h as HabitScheduleSpec & { name?: string }).name || 'Habit',
          dateYmd: d,
          route: '/habits',
        });
      }
    }
  }

  for (const s of params.studySessions) {
    items.push({
      id: `study_${s.id}`,
      source: 'study',
      title: s.title,
      dateYmd: utcIsoToUserYmd(s.startedAt, timeZone),
      route: '/learning',
    });
  }

  for (const w of params.workoutSessions) {
    items.push({
      id: `workout_${w.id}`,
      source: 'workout',
      title: w.title,
      dateYmd: utcIsoToUserYmd(w.sessionDate, timeZone),
      status: w.status,
      route: '/fitness',
    });
  }

  for (const ev of params.events) {
    items.push({
      id: `event_${ev.id}`,
      source: 'personal',
      title: ev.title,
      dateYmd: utcIsoToUserYmd(ev.startAt, timeZone),
      route: '/calendar',
    });
  }

  return items;
}
