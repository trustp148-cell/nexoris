export type HabitFrequencyType =
  | 'daily'
  | 'weekdays'
  | 'custom_weekly'
  | 'monthly'
  | 'custom_interval';

export interface HabitScheduleSpec {
  id: string;
  frequencyType: HabitFrequencyType;
  startDate: string; // YYYY-MM-DD
  daysOfWeek?: number[]; // 0 (Sun) - 6 (Sat)
  daysOfMonth?: number[]; // 1 - 31
  intervalDays?: number; // e.g., every 3 days
  isActive: boolean;
}

export type HabitLogStatus = 'completed' | 'missed' | 'skipped';

export interface HabitLogRecord {
  habitId: string;
  logDate: string; // YYYY-MM-DD
  status: HabitLogStatus;
}

export function getUserLocalDateString(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function buildHabitLogDocId(habitId: string, logDate: string): string {
  return `${habitId}_${logDate}`;
}

export function parseYmdToUtcMidnight(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const dt = parseYmdToUtcMidnight(ymd);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function isHabitScheduledOnDate(habit: HabitScheduleSpec, ymd: string): boolean {
  if (!habit.isActive) return false;
  if (ymd < habit.startDate) return false;

  const dt = parseYmdToUtcMidnight(ymd);
  const dow = dt.getUTCDay(); // 0..6
  const dom = dt.getUTCDate(); // 1..31

  switch (habit.frequencyType) {
    case 'daily':
      return true;
    case 'weekdays':
      return dow >= 1 && dow <= 5;
    case 'custom_weekly':
      return Array.isArray(habit.daysOfWeek) && habit.daysOfWeek.includes(dow);
    case 'monthly':
      return Array.isArray(habit.daysOfMonth) && habit.daysOfMonth.includes(dom);
    case 'custom_interval': {
      const interval = Math.max(1, Math.floor(habit.intervalDays || 1));
      const start = parseYmdToUtcMidnight(habit.startDate);
      const diffDays = Math.round((dt.getTime() - start.getTime()) / 86_400_000);
      return diffDays >= 0 && diffDays % interval === 0;
    }
    default:
      return false;
  }
}

export interface HabitMetrics {
  completedDays: number;
  missedDays: number;
  scheduledDays: number;
  completionRate: number;
  currentStreak: number;
  longestStreak: number;
}

export function computeHabitMetrics(
  habit: HabitScheduleSpec,
  logs: HabitLogRecord[],
  todayYmd: string,
): HabitMetrics {
  const logMap = new Map<string, HabitLogStatus>();
  for (const l of logs) {
    if (l.habitId === habit.id) {
      logMap.set(l.logDate, l.status);
    }
  }

  let completedDays = 0;
  let missedDays = 0;
  let scheduledDays = 0;
  let runningStreak = 0;
  let longestStreak = 0;

  const start = habit.startDate <= todayYmd ? habit.startDate : todayYmd;
  const startDt = parseYmdToUtcMidnight(start);
  const endDt = parseYmdToUtcMidnight(todayYmd);
  const totalSpan = Math.min(3650, Math.max(0, Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000)));

  const scheduledDates: string[] = [];
  for (let i = 0; i <= totalSpan; i++) {
    const d = addDaysYmd(start, i);
    if (isHabitScheduledOnDate(habit, d)) {
      scheduledDates.push(d);
    }
  }

  for (const d of scheduledDates) {
    const status = logMap.get(d);
    if (status === 'skipped') continue;
    scheduledDays += 1;
    if (status === 'completed') {
      completedDays += 1;
      runningStreak += 1;
      if (runningStreak > longestStreak) longestStreak = runningStreak;
    } else {
      // If today is not yet completed, do not count today as missed in missedDays,
      // and do not reset current streak prematurely if yesterday was completed.
      if (d < todayYmd) {
        missedDays += 1;
        runningStreak = 0;
      } else if (status === 'missed') {
        missedDays += 1;
        runningStreak = 0;
      }
    }
  }

  // Compute current streak backward from the latest scheduled day <= todayYmd
  let currentStreak = 0;
  for (let i = scheduledDates.length - 1; i >= 0; i--) {
    const d = scheduledDates[i];
    const status = logMap.get(d);
    if (status === 'skipped') continue;
    if (d === todayYmd && !status) {
      // Today still open
      continue;
    }
    if (status === 'completed') {
      currentStreak += 1;
    } else {
      break;
    }
  }

  const completionRate =
    scheduledDays === 0 ? 0 : Number(((completedDays / scheduledDays) * 100).toFixed(1));

  return {
    completedDays,
    missedDays,
    scheduledDays,
    completionRate,
    currentStreak,
    longestStreak,
  };
}
