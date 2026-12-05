import React, { useMemo, useState } from 'react';
import { Paperclip, Plus, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { uploadUserFile } from '../lib/api';
import { getUserLocalDateString } from '../engines/habits';
import type { AttachmentRef, JournalEntryItem } from '../types/nexoris';

const ENTRY_TYPES: Array<{ id: JournalEntryItem['entryType']; label: string }> = [
  { id: 'daily_journal', label: 'Daily Journal' },
  { id: 'daily_review', label: 'Daily Review' },
  { id: 'weekly_review', label: 'Weekly Review' },
  { id: 'monthly_review', label: 'Monthly Review' },
  { id: 'reflection', label: 'Reflection' },
  { id: 'lesson_learned', label: 'Lesson Learned' },
  { id: 'achievement', label: 'Achievement' },
];

export const JournalPage: React.FC = () => {
  const { timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: entries, createItem: createEntry } =
    useUserCollection<JournalEntryItem>('journalEntries', 300);

  const [typeFilter, setTypeFilter] = useState<'all' | JournalEntryItem['entryType']>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [entryType, setEntryType] = useState<JournalEntryItem['entryType']>('daily_journal');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [entryDate, setEntryDate] = useState(todayYmd);
  const [mood, setMood] = useState('Focused');
  const [tagsInput, setTagsInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentRef[]>([]);

  const filtered = useMemo(
    () =>
      entries
        .filter((e) => {
          if (typeFilter !== 'all' && e.entryType !== typeFilter) return false;
          const q = search.trim().toLowerCase();
          if (!q) return true;
          return (
            e.title.toLowerCase().includes(q) ||
            e.content.toLowerCase().includes(q) ||
            e.tags.some((t) => t.toLowerCase().includes(q))
          );
        })
        .sort((a, b) => b.entryDate.localeCompare(a.entryDate)),
    [entries, typeFilter, search],
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await createEntry(
      {
        entryType,
        title: title.trim(),
        content: content.trim(),
        entryDate,
        mood: mood.trim() || undefined,
        tags: tagsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        attachments,
        aiGenerated: false,
      },
      { module: 'journal', action: 'created', summary: `Added journal entry: ${title.trim()}` },
    );
    setTitle('');
    setContent('');
    setTagsInput('');
    setAttachments([]);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Journal & Reviews</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Private daily logs, structured reflections, lessons learned, and achievements.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Entry
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search journal entries and tags..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | JournalEntryItem['entryType'])}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
        >
          <option value="all">All Entry Types</option>
          {ENTRY_TYPES.map((et) => (
            <option key={et.id} value={et.id}>
              {et.label}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          No journal entries yet. Record your first reflection or daily review.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((j) => (
            <article
              key={j.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">
                    {j.entryDate} · {j.entryType.replace(/_/g, ' ')}
                    {j.mood ? ` · Mood: ${j.mood}` : ''}
                    {j.aiGenerated ? ' · AI Assisted' : ''}
                  </div>
                  <h2 className="text-base font-semibold mt-0.5">{j.title}</h2>
                </div>
                {j.tags.length > 0 && (
                  <span className="text-xs text-slate-500">{j.tags.join(' · ')}</span>
                )}
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {j.content}
              </p>
              {j.attachments && j.attachments.length > 0 && (
                <div className="text-xs text-slate-500 pt-1">
                  Attachments: {j.attachments.map((a) => a.fileName).join(', ')}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Journal Entry">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as JournalEntryItem['entryType'])}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {ENTRY_TYPES.map((et) => (
                  <option key={et.id} value={et.id}>
                    {et.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Mood</label>
              <input
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Content</label>
            <textarea
              required
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags (comma separated)"
              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              <Paperclip className="w-3.5 h-3.5" />
              <span>Attach ({attachments.length})</span>
              <input
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const up = await uploadUserFile(f);
                  setAttachments((prev) => [
                    ...prev,
                    {
                      id: `att_${Date.now()}`,
                      fileName: up.fileName,
                      filePath: up.filePath,
                      mimeType: up.mimeType,
                      byteSize: up.byteSize,
                      uploadedAt: new Date().toISOString(),
                    },
                  ]);
                }}
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Entry
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
