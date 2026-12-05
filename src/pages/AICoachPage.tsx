import React, { useMemo, useState } from 'react';
import { Bot, Check, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { apiFetch } from '../lib/api';
import { getUserLocalDateString } from '../engines/habits';
import type {
  AIConversationItem,
  AIMessageItem,
  CourseItem,
  FinancialAccountItem,
  GoalMilestoneRecord,
  GoalRecord,
  HabitRecord,
  JournalEntryItem,
  LanguageCode,
  PriorityLevel,
  ProjectRecord,
  TaskRecord,
  TradingAccountItem,
  WorkoutPlanItem,
} from '../types/nexoris';

const COACH_MODES: Array<{
  id: AIConversationItem['coachMode'];
  label: string;
  promptHint: string;
}> = [
  {
    id: 'life_coach',
    label: 'Life Coach',
    promptHint: 'Ask about aligning daily priorities with your long-term goals...',
  },
  {
    id: 'goal_planner',
    label: '8-Step Goal Planner',
    promptHint: 'Describe a goal you want broken into milestones, projects, tasks & habits...',
  },
  {
    id: 'daily_planner',
    label: 'Daily Schedule',
    promptHint: 'Plan today around your overdue tasks, deadlines, and scheduled habits...',
  },
  {
    id: 'weekly_review',
    label: 'Weekly / Monthly Review',
    promptHint: 'Generate an honest review of your progress, habits, and results...',
  },
  {
    id: 'fitness_coach',
    label: 'Fitness Coach',
    promptHint: 'Ask for a workout plan tailored to your equipment and goals...',
  },
];

export const AICoachPage: React.FC = () => {
  const { workspace, language, timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const {
    items: conversations,
    createItem: createConversation,
    updateItem: updateConversation,
    removeItem: deleteConversation,
  } = useUserCollection<AIConversationItem>('aiConversations', 100);
  const { items: messages, createItem: createMessage } = useUserCollection<AIMessageItem>('aiMessages', 500);
  const { items: actionLogs, createItem: createActionLog } = useUserCollection<{
    id: string;
    userId: string;
    conversationId?: string;
    actionName: string;
    status: 'pending' | 'approved' | 'rejected' | 'executed' | 'failed';
    summary: string;
  }>('aiActionLogs', 200);

  // Real workspace data for grounded AI context
  const { items: goals, createItem: createGoal } = useUserCollection<GoalRecord>('goals', 100);
  const { createItem: createMilestone } = useUserCollection<GoalMilestoneRecord>('goalMilestones', 100);
  const { items: projects, createItem: createProject } = useUserCollection<ProjectRecord>('projects', 100);
  const { items: tasks, createItem: createTask } = useUserCollection<TaskRecord>('tasks', 200);
  const { items: habits, createItem: createHabit } = useUserCollection<HabitRecord>('habits', 100);
  const { items: finAccounts } = useUserCollection<FinancialAccountItem>('financialAccounts', 50);
  const { items: tradingAccounts } = useUserCollection<TradingAccountItem>('tradingAccounts', 50);
  const { items: courses } = useUserCollection<CourseItem>('courses', 50);
  const { createItem: createWorkoutPlan } = useUserCollection<WorkoutPlanItem>('workoutPlans', 50);
  const { createItem: createJournalEntry } = useUserCollection<JournalEntryItem>('journalEntries', 100);

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [coachMode, setCoachMode] = useState<AIConversationItem['coachMode']>('life_coach');
  const [aiLang, setAiLang] = useState<LanguageCode>(language);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeConv = conversations.find((c) => c.id === selectedConvId) ?? conversations[0] ?? null;
  const activeMode = activeConv?.coachMode ?? coachMode;
  const activeLang = activeConv?.language ?? aiLang;

  const convMessages = useMemo(
    () => messages.filter((m) => activeConv && m.conversationId === activeConv.id),
    [messages, activeConv],
  );

  const actionStatusMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const log of actionLogs) {
      map.set(log.id, log.status);
    }
    return map;
  }, [actionLogs]);

  const buildContextSnapshot = () => ({
    todayYmd,
    timezone,
    activeGoals: goals
      .filter((g) => !g.deletedAt)
      .slice(0, 15)
      .map((g) => ({
        id: g.id,
        title: g.title,
        category: g.category,
        progressPercent: g.progressPercent,
        targetDate: g.targetDate,
        status: g.status,
      })),
    activeProjects: projects
      .filter((p) => !p.deletedAt)
      .slice(0, 15)
      .map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        progressPercent: p.progressPercent,
        deadline: p.deadline,
      })),
    recentTasks: tasks
      .filter((tk) => !tk.deletedAt)
      .slice(0, 25)
      .map((tk) => ({
        id: tk.id,
        title: tk.title,
        status: tk.status,
        priority: tk.priority,
        dueDate: tk.dueDate,
      })),
    activeHabits: habits
      .filter((h) => !h.deletedAt)
      .slice(0, 20)
      .map((h) => ({ id: h.id, name: h.name, frequencyType: h.frequencyType, category: h.category })),
    financeAccountsCount: finAccounts.length,
    tradingAccountsCount: tradingAccounts.length,
    coursesCount: courses.length,
  });

  const handleNewConversation = async () => {
    const id = await createConversation({
      title: `Session ${todayYmd}`,
      coachMode,
      language: aiLang,
    });
    setSelectedConvId(id);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    try {
      let convId = activeConv?.id;
      if (!convId) {
        convId = await createConversation({
          title: trimmed.slice(0, 48),
          coachMode,
          language: aiLang,
        });
        setSelectedConvId(convId);
      }

      await createMessage({
        conversationId: convId,
        role: 'user',
        content: trimmed,
      });
      setInput('');

      const res = await apiFetch<{
        reply: string;
        proposedActions: AIMessageItem['proposedActions'];
      }>('/api/ai/coach', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          coachMode: activeMode,
          language: activeLang,
          preferredModel: workspace?.aiModel || 'gemini-4-hydrogen',
          history: convMessages.slice(-12).map((m) => ({ role: m.role, content: m.content })),
          contextSnapshot: buildContextSnapshot(),
        }),
      });

      await createMessage({
        conversationId: convId,
        role: 'assistant',
        content: res.reply,
        proposedActions: res.proposedActions ?? [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Coach failed to respond.');
    } finally {
      setSending(false);
    }
  };

  const approveAction = async (
    action: NonNullable<AIMessageItem['proposedActions']>[number],
    convId?: string,
  ) => {
    const args = action.args;
    try {
      if (action.actionName === 'propose_goal_plan') {
        const goalId = await createGoal({
          title: String(args.goalTitle || 'AI Goal Plan'),
          category: String(args.category || 'Personal Development'),
          horizon: (String(args.horizon || '90_days') as GoalRecord['horizon']),
          startDate: todayYmd,
          targetDate: String(args.targetDate || todayYmd),
          priority: 'high',
          status: 'active',
          progressPercent: 0,
        });

        const msList = Array.isArray(args.milestones) ? args.milestones : [];
        for (const m of msList) {
          const rec = m as Record<string, unknown>;
          await createMilestone({
            goalId,
            title: String(rec.title || 'Milestone'),
            deadline: String(rec.deadline || todayYmd),
            priority: 'medium',
            status: 'pending',
            progressPercent: 0,
          });
        }

        const projList = Array.isArray(args.projects) ? args.projects : [];
        for (const p of projList) {
          const rec = p as Record<string, unknown>;
          await createProject({
            goalId,
            name: String(rec.name || 'Project'),
            deadline: rec.deadline ? String(rec.deadline) : undefined,
            priority: 'medium',
            status: 'active',
            progressPercent: 0,
          });
        }

        const taskList = Array.isArray(args.tasks) ? args.tasks : [];
        for (const tk of taskList) {
          const rec = tk as Record<string, unknown>;
          await createTask({
            goalId,
            title: String(rec.title || 'Action task'),
            priority: (String(rec.priority || 'medium') as PriorityLevel),
            dueDate: rec.dueDate ? String(rec.dueDate) : todayYmd,
            status: 'not_started',
          });
        }

        const habitList = Array.isArray(args.habits) ? args.habits : [];
        for (const h of habitList) {
          const rec = h as Record<string, unknown>;
          await createHabit({
            goalId,
            name: String(rec.name || 'Supporting Habit'),
            category: String(rec.category || 'Growth'),
            frequencyType: (String(rec.frequencyType || 'daily') as HabitRecord['frequencyType']),
            startDate: todayYmd,
            priority: 'medium',
            isActive: true,
          });
        }
      } else if (action.actionName === 'propose_create_task') {
        await createTask({
          title: String(args.title || 'AI Suggested Task'),
          description: args.description ? String(args.description) : undefined,
          priority: (String(args.priority || 'medium') as PriorityLevel),
          dueDate: args.dueDate ? String(args.dueDate) : todayYmd,
          category: args.category ? String(args.category) : 'AI Plan',
          status: 'not_started',
        });
      } else if (action.actionName === 'propose_create_habit') {
        await createHabit({
          name: String(args.name || 'AI Suggested Habit'),
          category: String(args.category || 'Discipline'),
          frequencyType: (String(args.frequencyType || 'daily') as HabitRecord['frequencyType']),
          startDate: todayYmd,
          targetDurationMinutes: Number(args.targetDurationMinutes) || 20,
          priority: (String(args.priority || 'medium') as PriorityLevel),
          isActive: true,
        });
      } else if (action.actionName === 'propose_workout_plan') {
        await createWorkoutPlan({
          name: String(args.name || 'AI Workout Program'),
          description: args.description ? String(args.description) : undefined,
          equipment: Array.isArray(args.equipment) ? (args.equipment as string[]) : [],
          scheduleDays: Array.isArray(args.scheduleDays)
            ? (args.scheduleDays as WorkoutPlanItem['scheduleDays'])
            : [],
          isActive: true,
          aiGenerated: true,
        });
      } else if (action.actionName === 'propose_save_review') {
        await createJournalEntry({
          entryType: (String(args.entryType || 'weekly_review') as JournalEntryItem['entryType']),
          title: String(args.title || `Review ${todayYmd}`),
          content: String(args.content || ''),
          entryDate: String(args.entryDate || todayYmd),
          tags: ['ai-review'],
          aiGenerated: true,
        });
      }

      await createActionLog({
        id: action.id,
        conversationId: convId,
        actionName: action.actionName,
        status: 'executed',
        summary: `Approved and saved ${action.actionName}`,
      });
    } catch (err) {
      await createActionLog({
        id: action.id,
        conversationId: convId,
        actionName: action.actionName,
        status: 'failed',
        summary: err instanceof Error ? err.message : 'Execution failed',
      });
    }
  };

  const rejectAction = async (
    action: NonNullable<AIMessageItem['proposedActions']>[number],
    convId?: string,
  ) => {
    await createActionLog({
      id: action.id,
      conversationId: convId,
      actionName: action.actionName,
      status: 'rejected',
      summary: `User declined ${action.actionName}`,
    });
  };

  const modeHint = COACH_MODES.find((m) => m.id === activeMode)?.promptHint ?? '';

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold flex items-center gap-2">
            <Bot className="w-6 h-6 text-indigo-600" />
            <span>NEXORIS AI Coach</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Grounded strictly in your verified workspace data · English & Af-Soomaali · Confirmation-gated actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeMode}
            onChange={(e) => {
              const mode = e.target.value as AIConversationItem['coachMode'];
              setCoachMode(mode);
              if (activeConv) void updateConversation(activeConv.id, { coachMode: mode });
            }}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            {COACH_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            value={activeLang}
            onChange={(e) => {
              const lang = e.target.value as LanguageCode;
              setAiLang(lang);
              if (activeConv) void updateConversation(activeConv.id, { language: lang });
            }}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="en">English (EN)</option>
            <option value="so">Af-Soomaali (SO)</option>
          </select>

          <button
            type="button"
            onClick={() => void handleNewConversation()}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>
      </div>

      {activeMode === 'fitness_coach' && (
        <div className="text-xs rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 px-4 py-2.5">
          Notice: AI fitness coaching is educational and not professional medical advice. Consult a qualified physician before intense physical training.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 min-h-[540px]">
        {/* Conversations Sidebar */}
        <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
            Conversations ({conversations.length})
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500 p-2">Start a conversation below.</p>
          ) : (
            <div className="space-y-1">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-1 px-2.5 py-2 rounded-lg text-xs cursor-pointer ${
                    activeConv?.id === c.id
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-medium'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                  onClick={() => setSelectedConvId(c.id)}
                >
                  <span className="truncate">{c.title}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteConversation(c.id);
                    }}
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Chat Area */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
          <div className="flex-1 p-4 space-y-4 overflow-y-auto max-h-[480px]">
            {convMessages.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <Sparkles className="w-8 h-8 text-indigo-500 mx-auto" />
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  {modeHint}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    'Plan my 90-day career & learning goal step by step',
                    'Organize my tasks and habits for today',
                    'Review my current workspace progress',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setInput(prompt)}
                      className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              convMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {msg.content}
                  </div>

                  {msg.proposedActions && msg.proposedActions.length > 0 && (
                    <div className="mt-2 max-w-[85%] space-y-2 w-full">
                      {msg.proposedActions.map((act) => {
                        const loggedStatus = actionStatusMap.get(act.id) ?? act.status;
                        return (
                          <div
                            key={act.id}
                            className="rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30 p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span>Proposed Action: {act.actionName.replace(/_/g, ' ')}</span>
                              <span className="uppercase text-[11px] text-indigo-600 dark:text-indigo-400">
                                {loggedStatus}
                              </span>
                            </div>
                            <pre className="text-[11px] text-slate-600 dark:text-slate-300 overflow-x-auto max-h-40">
                              {JSON.stringify(act.args, null, 2)}
                            </pre>
                            {loggedStatus === 'pending' && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void approveAction(act, activeConv?.id)}
                                  className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Approve & Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void rejectAction(act, activeConv?.id)}
                                  className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {error && (
            <div className="mx-4 mb-2 text-xs rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-3 py-2">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => void handleSend(e)}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                activeLang === 'so'
                  ? 'Waydii Tababarahaaga AI...'
                  : modeHint
              }
              className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? '...' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
