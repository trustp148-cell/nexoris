import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowRight } from 'lucide-react';
import { Modal } from './Modal';
import { useUserCollection } from '../hooks/useUserCollection';
import type {
  CourseItem,
  FailureRecord,
  GoalMilestoneRecord,
  GoalRecord,
  HabitRecord,
  JournalEntryItem,
  LearningNoteItem,
  ProjectRecord,
  ResourceItem,
  TaskRecord,
  TradeItem,
  TransactionItem,
} from '../types/nexoris';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

type SearchModule =
  | 'all'
  | 'goals'
  | 'projects'
  | 'tasks'
  | 'habits'
  | 'finance'
  | 'trading'
  | 'learning'
  | 'resources'
  | 'journal'
  | 'failures';

interface SearchResultItem {
  id: string;
  module: Exclude<SearchModule, 'all'>;
  title: string;
  meta: string;
  route: string;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const [queryText, setQueryText] = useState('');
  const [moduleFilter, setModuleFilter] = useState<SearchModule>('all');

  const { items: goals } = useUserCollection<GoalRecord>('goals', 150);
  const { items: milestones } = useUserCollection<GoalMilestoneRecord>('goalMilestones', 150);
  const { items: projects } = useUserCollection<ProjectRecord>('projects', 150);
  const { items: tasks } = useUserCollection<TaskRecord>('tasks', 200);
  const { items: habits } = useUserCollection<HabitRecord>('habits', 100);
  const { items: transactions } = useUserCollection<TransactionItem>('transactions', 200);
  const { items: trades } = useUserCollection<TradeItem>('trades', 200);
  const { items: courses } = useUserCollection<CourseItem>('courses', 100);
  const { items: notes } = useUserCollection<LearningNoteItem>('learningNotes', 100);
  const { items: resources } = useUserCollection<ResourceItem>('resources', 150);
  const { items: journal } = useUserCollection<JournalEntryItem>('journalEntries', 150);
  const { items: failures } = useUserCollection<FailureRecord>('failures', 150);

  useEffect(() => {
    if (!open) setQueryText('');
  }, [open]);

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const list: SearchResultItem[] = [];

    const matches = (...fields: Array<string | undefined | string[]>) => {
      if (!q) return true;
      return fields.some((f) => {
        if (Array.isArray(f)) return f.some((item) => item.toLowerCase().includes(q));
        return typeof f === 'string' && f.toLowerCase().includes(q);
      });
    };

    if (moduleFilter === 'all' || moduleFilter === 'goals') {
      goals
        .filter((g) => !g.deletedAt && matches(g.title, g.description, g.category))
        .forEach((g) =>
          list.push({
            id: `goal_${g.id}`,
            module: 'goals',
            title: g.title,
            meta: `Goal · ${g.category} · ${g.progressPercent}%`,
            route: '/goals',
          }),
        );
      milestones
        .filter((m) => !m.deletedAt && matches(m.title, m.description))
        .forEach((m) =>
          list.push({
            id: `ms_${m.id}`,
            module: 'goals',
            title: m.title,
            meta: `Milestone · Due ${m.deadline} · ${m.status}`,
            route: '/goals',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'projects') {
      projects
        .filter((p) => !p.deletedAt && matches(p.name, p.description, p.notes))
        .forEach((p) =>
          list.push({
            id: `proj_${p.id}`,
            module: 'projects',
            title: p.name,
            meta: `Project · ${p.status} · ${p.progressPercent}%`,
            route: '/projects',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'tasks') {
      tasks
        .filter((t) => !t.deletedAt && matches(t.title, t.description, t.category))
        .forEach((t) =>
          list.push({
            id: `task_${t.id}`,
            module: 'tasks',
            title: t.title,
            meta: `Task · ${t.status}${t.dueDate ? ` · Due ${t.dueDate}` : ''}`,
            route: '/tasks',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'habits') {
      habits
        .filter((h) => !h.deletedAt && matches(h.name, h.category, h.description))
        .forEach((h) =>
          list.push({
            id: `habit_${h.id}`,
            module: 'habits',
            title: h.name,
            meta: `Habit · ${h.category} · ${h.frequencyType}`,
            route: '/habits',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'finance') {
      transactions
        .filter((tx) => matches(tx.title, tx.category, tx.sourceOrPayee, tx.notes))
        .forEach((tx) =>
          list.push({
            id: `tx_${tx.id}`,
            module: 'finance',
            title: tx.title,
            meta: `Finance · ${tx.txType} · ${tx.amount} ${tx.currency} · ${tx.txDate}`,
            route: '/finance',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'trading') {
      trades
        .filter((tr) => matches(tr.pair, tr.strategy, tr.notes, tr.assetCategory))
        .forEach((tr) =>
          list.push({
            id: `tr_${tr.id}`,
            module: 'trading',
            title: `${tr.pair} (${tr.direction.toUpperCase()})`,
            meta: `Trading · ${tr.assetCategory} · Net ${tr.realizedPnl}`,
            route: '/trading',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'learning') {
      courses
        .filter((c) => matches(c.title, c.categoryName, c.instructor))
        .forEach((c) =>
          list.push({
            id: `course_${c.id}`,
            module: 'learning',
            title: c.title,
            meta: `${c.itemType} · ${c.categoryName} · ${c.progressPercent}%`,
            route: '/learning',
          }),
        );
      notes
        .filter((n) => matches(n.title, n.content, n.tags))
        .forEach((n) =>
          list.push({
            id: `lnote_${n.id}`,
            module: 'learning',
            title: n.title,
            meta: `Learning Note · ${n.tags.join(', ') || 'No tags'}`,
            route: '/learning',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'resources') {
      resources
        .filter((r) => !r.deletedAt && matches(r.title, r.category, r.description, r.tags))
        .forEach((r) =>
          list.push({
            id: `res_${r.id}`,
            module: 'resources',
            title: r.title,
            meta: `Resource · ${r.resourceType} · ${r.category}`,
            route: '/resources',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'journal') {
      journal
        .filter((j) => matches(j.title, j.content, j.tags))
        .forEach((j) =>
          list.push({
            id: `jrn_${j.id}`,
            module: 'journal',
            title: j.title,
            meta: `Journal · ${j.entryType} · ${j.entryDate}`,
            route: '/journal',
          }),
        );
    }

    if (moduleFilter === 'all' || moduleFilter === 'failures') {
      failures
        .filter((f) => !f.deletedAt && matches(f.title, f.rootCause, f.lessonLearned, f.preventionPlan, f.tags))
        .forEach((f) =>
          list.push({
            id: `fail_${f.id}`,
            module: 'failures',
            title: f.title,
            meta: `Failure · ${f.severity} · ${f.status} · ${f.occurredAt}`,
            route: '/failures',
          }),
        );
    }

    return list.slice(0, 40);
  }, [
    queryText,
    moduleFilter,
    goals,
    milestones,
    projects,
    tasks,
    habits,
    transactions,
    trades,
    courses,
    notes,
    resources,
    journal,
    failures,
  ]);

  const modules: Array<{ id: SearchModule; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'goals', label: 'Goals' },
    { id: 'projects', label: 'Projects' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'habits', label: 'Habits' },
    { id: 'finance', label: 'Finance' },
    { id: 'trading', label: 'Trading' },
    { id: 'learning', label: 'Learning' },
    { id: 'resources', label: 'Resources' },
    { id: 'journal', label: 'Journal' },
    { id: 'failures', label: 'Failures' },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Global Search" maxWidthClass="max-w-2xl">
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search across all NEXORIS modules..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
          {modules.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setModuleFilter(m.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                moduleFilter === m.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {results.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {queryText.trim()
                ? 'No matching records found in this workspace.'
                : 'Type to search goals, tasks, habits, trades, courses, or notes.'}
            </p>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  navigate(r.route);
                  onClose();
                }}
                className="w-full text-left py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {r.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.meta}</div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
};
