import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { db } from '../lib/firebase';
import { getUserLocalDateString, isHabitScheduledOnDate } from '../engines/habits';
import type {
  GoalMilestoneRecord,
  HabitLogItem,
  HabitRecord,
  NotificationRecord,
  ProjectRecord,
  TaskRecord,
  WorkoutSessionItem,
} from '../types/nexoris';

export const NotificationsPopover: React.FC = () => {
  const navigate = useNavigate();
  const { user, workspace, timezone } = useAuth();
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  const { items: notifications } = useUserCollection<NotificationRecord>('notifications', 100);
  const { items: tasks } = useUserCollection<TaskRecord>('tasks', 200);
  const { items: habits } = useUserCollection<HabitRecord>('habits', 100);
  const { items: habitLogs } = useUserCollection<HabitLogItem>('habitLogs', 200);
  const { items: milestones } = useUserCollection<GoalMilestoneRecord>('goalMilestones', 100);
  const { items: projects } = useUserCollection<ProjectRecord>('projects', 100);
  const { items: workouts } = useUserCollection<WorkoutSessionItem>('workoutSessions', 50);

  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Deduplicated reminder materialization respecting user preferences
  useEffect(() => {
    if (!user || !user.emailVerified || !workspace) return;
    const prefs = workspace.notificationPrefs ?? {
      tasks: true,
      habits: true,
      projects: true,
      goals: true,
      study: true,
      workouts: true,
      finance: true,
    };

    const existingKeys = new Set(notifications.map((n) => n.dedupeKey));
    const candidates: Array<{
      dedupeKey: string;
      notificationType: NotificationRecord['notificationType'];
      title: string;
      body: string;
      actionUrl: string;
    }> = [];

    if (prefs.tasks) {
      for (const t of tasks) {
        if (t.deletedAt || t.status === 'completed' || t.status === 'failed' || t.status === 'cancelled') {
          continue;
        }
        if (t.dueDate && t.dueDate <= todayYmd) {
          const isOverdue = t.dueDate < todayYmd;
          candidates.push({
            dedupeKey: `task_${t.id}_${todayYmd}`,
            notificationType: 'task_reminder',
            title: isOverdue ? `Overdue task: ${t.title}` : `Task due today: ${t.title}`,
            body: isOverdue
              ? `Was due on ${t.dueDate}. Mark Complete, Failed, or reschedule.`
              : `Scheduled for ${todayYmd}.`,
            actionUrl: '/tasks',
          });
        }
      }
    }

    if (prefs.habits) {
      const doneToday = new Set(
        habitLogs
          .filter((l) => l.logDate === todayYmd && l.status === 'completed')
          .map((l) => l.habitId),
      );
      for (const h of habits) {
        if (!h.deletedAt && isHabitScheduledOnDate(h, todayYmd) && !doneToday.has(h.id)) {
          candidates.push({
            dedupeKey: `habit_${h.id}_${todayYmd}`,
            notificationType: 'habit_reminder',
            title: `Habit scheduled today: ${h.name}`,
            body: h.reminderTime ? `Target reminder at ${h.reminderTime}.` : 'Daily habit check-in pending.',
            actionUrl: '/habits',
          });
        }
      }
    }

    if (prefs.goals) {
      for (const m of milestones) {
        if (!m.deletedAt && m.status !== 'completed' && m.status !== 'cancelled' && m.deadline <= todayYmd) {
          candidates.push({
            dedupeKey: `milestone_${m.id}_${todayYmd}`,
            notificationType: 'goal_milestone',
            title: `Goal milestone due: ${m.title}`,
            body: `Deadline ${m.deadline}.`,
            actionUrl: '/goals',
          });
        }
      }
    }

    if (prefs.projects) {
      for (const p of projects) {
        if (!p.deletedAt && p.status !== 'completed' && p.status !== 'cancelled' && p.deadline && p.deadline <= todayYmd) {
          candidates.push({
            dedupeKey: `project_${p.id}_${todayYmd}`,
            notificationType: 'project_deadline',
            title: `Project deadline: ${p.name}`,
            body: `Target deadline ${p.deadline}.`,
            actionUrl: '/projects',
          });
        }
      }
    }

    if (prefs.workouts) {
      for (const w of workouts) {
        if (w.status === 'scheduled' && w.sessionDate === todayYmd) {
          candidates.push({
            dedupeKey: `workout_${w.id}_${todayYmd}`,
            notificationType: 'workout_session',
            title: `Workout scheduled: ${w.title}`,
            body: `Ready to log today's training session.`,
            actionUrl: '/fitness',
          });
        }
      }
    }

    const toCreate = candidates.filter((c) => !existingKeys.has(c.dedupeKey)).slice(0, 8);
    if (toCreate.length === 0) return;

    toCreate.forEach((c) => {
      const safeId = c.dedupeKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      void setDoc(
        doc(db, 'users', user.uid, 'notifications', safeId),
        {
          userId: user.uid,
          notificationType: c.notificationType,
          title: c.title.slice(0, 200),
          body: c.body.slice(0, 1000),
          actionUrl: c.actionUrl,
          isRead: false,
          scheduledFor: todayYmd,
          dedupeKey: c.dedupeKey,
          createdAt: serverTimestamp(),
        },
        { merge: false },
      ).catch(() => {});
    });
  }, [user, workspace, notifications, tasks, habits, habitLogs, milestones, projects, workouts, todayYmd]);

  const sorted = useMemo(
    () => [...notifications].sort((a, b) => Number(a.isRead) - Number(b.isRead)),
    [notifications],
  );
  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);

  const markRead = async (n: NotificationRecord) => {
    if (!user || n.isRead) return;
    await updateDoc(doc(db, 'users', user.uid, 'notifications', n.id), { isRead: true });
  };

  const markAllRead = async () => {
    if (!user) return;
    await Promise.all(
      notifications
        .filter((n) => !n.isRead)
        .map((n) => updateDoc(doc(db, 'users', user.uid, 'notifications', n.id), { isRead: true })),
    );
  };

  const requestBrowserPush = async () => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  };

  return (
    <div className="relative" ref={popRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 text-[10px] font-semibold bg-rose-600 text-white rounded flex items-center justify-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl z-40 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Notifications ({unreadCount} unread)
            </span>
            <div className="flex items-center gap-2">
              {typeof Notification !== 'undefined' && Notification.permission === 'default' && (
                <button
                  type="button"
                  onClick={() => void requestBrowserPush()}
                  className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Enable Alerts
                </button>
              )}
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Read all
                </button>
              )}
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {sorted.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No notifications yet.
              </p>
            ) : (
              sorted.slice(0, 30).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    void markRead(n);
                    if (n.actionUrl) {
                      navigate(n.actionUrl);
                      setOpen(false);
                    }
                  }}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                    n.isRead ? 'opacity-65' : 'bg-indigo-50/40 dark:bg-indigo-950/20'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {n.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{n.body}</div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {n.notificationType.replace(/_/g, ' ')} · {n.scheduledFor}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
