import React, { useMemo, useState } from 'react';
import { Paperclip, Plus, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { ProtectedImage } from '../components/ProtectedImage';
import { uploadUserFile } from '../lib/api';
import { calculateProjectProgress } from '../engines/progress';
import { getUserLocalDateString } from '../engines/habits';
import type {
  AttachmentRef,
  GoalRecord,
  PriorityLevel,
  ProjectMilestoneRecord,
  ProjectRecord,
  ProjectStatus,
  TaskRecord,
} from '../types/nexoris';

export const ProjectsPage: React.FC = () => {
  const { timezone } = useAuth();
  const todayYmd = useMemo(() => getUserLocalDateString(new Date(), timezone), [timezone]);

  const { items: projects, createItem: createProject, updateItem: updateProject } =
    useUserCollection<ProjectRecord>('projects', 200);
  const { items: goals } = useUserCollection<GoalRecord>('goals', 200);
  const { items: tasks } = useUserCollection<TaskRecord>('tasks', 400);
  const { items: milestones, createItem: createProjectMilestone, updateItem: updateProjectMilestone } =
    useUserCollection<ProjectMilestoneRecord>('projectMilestones', 200);

  const [viewMode, setViewMode] = useState<'list' | 'kanban' | 'calendar' | 'timeline'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [goalId, setGoalId] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(todayYmd);
  const [deadline, setDeadline] = useState(todayYmd);
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [uploading, setUploading] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msDeadline, setMsDeadline] = useState(todayYmd);

  const activeProjects = useMemo(
    () =>
      projects
        .filter((p) => !p.deletedAt)
        .map((p) => ({
          ...p,
          computedProgress:
            p.status === 'completed' ? 100 : calculateProjectProgress(p.id, tasks.filter((tk) => !tk.deletedAt)),
        })),
    [projects, tasks],
  );

  const selected = activeProjects.find((p) => p.id === selectedId) ?? activeProjects[0] ?? null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await createProject(
      {
        name: name.trim(),
        goalId: goalId || undefined,
        description: description.trim(),
        startDate,
        deadline,
        priority,
        status: 'active',
        progressPercent: 0,
        attachments: [],
      },
      { module: 'projects', action: 'created', summary: `Created project: ${name.trim()}` },
    );
    setName('');
    setDescription('');
    setModalOpen(false);
  };

  const handleUploadAttachment = async (project: ProjectRecord, file: File, asCover?: boolean) => {
    setUploading(true);
    try {
      const uploaded = await uploadUserFile(file);
      if (asCover) {
        await updateProject(project.id, { coverImageUrl: uploaded.filePath });
      } else {
        const ref: AttachmentRef = {
          id: `att_${Date.now()}`,
          fileName: uploaded.fileName,
          filePath: uploaded.filePath,
          mimeType: uploaded.mimeType,
          byteSize: uploaded.byteSize,
          uploadedAt: new Date().toISOString(),
        };
        await updateProject(project.id, {
          attachments: [...(project.attachments ?? []), ref],
        });
      }
    } finally {
      setUploading(false);
    }
  };

  const statuses: ProjectStatus[] = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Projects Workspace</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Track milestones, deliverables, attachments, and automatic task rollup.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
            {(['list', 'kanban', 'calendar', 'timeline'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                  viewMode === m ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Plus className="w-4 h-4" />
            New Project
          </button>
        </div>
      </div>

      {activeProjects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">No projects yet. Create your first project to organize execution.</p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            Create First Project
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {statuses.map((st) => (
            <div key={st} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {st.replace(/_/g, ' ')} ({activeProjects.filter((p) => p.status === st).length})
              </div>
              <div className="space-y-2">
                {activeProjects
                  .filter((p) => p.status === st)
                  .map((p) => (
                    <div
                      key={p.id}
                      onClick={() => {
                        setSelectedId(p.id);
                        setViewMode('list');
                      }}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-indigo-400 cursor-pointer space-y-1.5"
                    >
                      <div className="text-sm font-medium">{p.name}</div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {p.computedProgress}% · {p.deadline || 'No deadline'}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      ) : viewMode === 'calendar' || viewMode === 'timeline' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold capitalize">{viewMode} Schedule</h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...activeProjects]
              .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'))
              .map((p) => (
                <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">{p.name}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {p.startDate || '—'} → {p.deadline || 'Unscheduled'} · {p.status}
                    </div>
                  </div>
                  <div className="w-full sm:w-48">
                    <div className="flex justify-between text-xs mb-1 tabular-nums">
                      <span>{p.priority}</span>
                      <span>{p.computedProgress}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-indigo-600" style={{ width: `${p.computedProgress}%` }} />
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-3">
            {activeProjects.map((p) => (
              <div
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                className={`cursor-pointer rounded-xl border p-4 ${
                  selected?.id === p.id
                    ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{p.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {p.status} · {p.priority} · {p.deadline || 'No deadline'}
                    </div>
                  </div>
                  <span className="text-sm font-bold tabular-nums text-indigo-600">
                    {p.computedProgress}%
                  </span>
                </div>
              </div>
            ))}
          </div>

          {selected && (
            <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
              {selected.coverImageUrl && (
                <ProtectedImage
                  src={selected.coverImageUrl}
                  alt={selected.name}
                  className="w-full h-40 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                />
              )}

              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl font-display font-bold">{selected.name}</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {selected.startDate || '—'} → {selected.deadline || 'No deadline'} ·{' '}
                    {selected.computedProgress}% complete
                  </p>
                  {selected.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                      {selected.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={selected.status}
                    onChange={(e) =>
                      void updateProject(selected.id, { status: e.target.value as ProjectStatus })
                    }
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {s.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      void updateProject(
                        selected.id,
                        { deletedAt: new Date().toISOString() },
                        { module: 'projects', action: 'soft_deleted', summary: `Moved project to Recycle Bin: ${selected.name}` },
                      )
                    }
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Project Milestones */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Project Milestones</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={msTitle}
                    onChange={(e) => setMsTitle(e.target.value)}
                    placeholder="New milestone title"
                    className="flex-1 min-w-44 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <input
                    type="date"
                    value={msDeadline}
                    onChange={(e) => setMsDeadline(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!msTitle.trim()) return;
                      void createProjectMilestone({
                        projectId: selected.id,
                        title: msTitle.trim(),
                        deadline: msDeadline,
                        status: 'pending',
                      });
                      setMsTitle('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white"
                  >
                    Add
                  </button>
                </div>
                <div className="space-y-1.5 pt-1">
                  {milestones
                    .filter((m) => m.projectId === selected.id)
                    .map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-800"
                      >
                        <div>
                          <span className="font-medium">{m.title}</span>
                          <span className="text-slate-500 ml-2">Due {m.deadline}</span>
                        </div>
                        <select
                          value={m.status}
                          onChange={(e) =>
                            void updateProjectMilestone(m.id, {
                              status: e.target.value as ProjectMilestoneRecord['status'],
                            })
                          }
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                        >
                          <option value="pending">Pending</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                          <option value="delayed">Delayed</option>
                        </select>
                      </div>
                    ))}
                </div>
              </div>

              {/* Cover & Append-only Attachments */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Project Files (Append-Only Vault)</h3>
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? 'Uploading...' : 'Cover Image'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadAttachment(selected, f, true);
                        }}
                      />
                    </label>
                    <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{uploading ? 'Uploading...' : 'Attach File'}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadAttachment(selected, f, false);
                        }}
                      />
                    </label>
                  </div>
                </div>
                {(selected.attachments ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">No files attached yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(selected.attachments ?? []).map((att) => (
                      <div
                        key={att.id}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-2"
                      >
                        <span className="truncate font-medium">{att.fileName}</span>
                        <span className="text-slate-500 tabular-nums shrink-0">
                          {Math.max(1, Math.round(att.byteSize / 1024))} KB
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* New Project Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New Project">
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Project Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Link to Goal (Optional)</label>
              <select
                value={goalId}
                onChange={(e) => setGoalId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="">Standalone Project</option>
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
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Deadline</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
              Create Project
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
