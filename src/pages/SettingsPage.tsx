import React, { useState } from 'react';
import { collection, deleteDoc, doc, getDocs, writeBatch } from '../lib/firestore';
import { Download, KeyRound, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ProtectedImage } from '../components/ProtectedImage';
import { apiFetch, uploadUserFile } from '../lib/api';
import { db, resetUserPassword, signOutUser } from '../lib/firebase';
import type { LanguageCode, ThemeMode } from '../types/nexoris';

const EXPORT_COLLECTIONS = [
  'goals',
  'goalMilestones',
  'goalProgressAudits',
  'projects',
  'projectMilestones',
  'tasks',
  'subtasks',
  'taskActivity',
  'habits',
  'habitLogs',
  'financialAccounts',
  'transactions',
  'transfers',
  'savingsGoals',
  'tradingAccounts',
  'trades',
  'tradingCashflows',
  'courses',
  'lessons',
  'studySessions',
  'learningNotes',
  'workoutPlans',
  'workoutSessions',
  'bodyMeasurements',
  'resources',
  'journalEntries',
  'failures',
  'calendarEvents',
  'connectedAccounts',
  'syncLogs',
  'notifications',
  'activityLogs',
  'aiConversations',
  'aiMessages',
  'aiActionLogs',
  'savingsContributions',
];

export const SettingsPage: React.FC = () => {
  const { user, workspace, privateProfile, updateWorkspace, updatePrivateProfile, setThemeLocal } = useAuth();

  const [displayName, setDisplayName] = useState(workspace?.displayName || '');
  const [timezone, setTimezone] = useState(workspace?.timezone || 'UTC');
  const [language, setLanguage] = useState<LanguageCode>(workspace?.language || 'en');
  const [baseCurrency, setBaseCurrency] = useState(workspace?.baseCurrency || 'USD');
  const [aiModel, setAiModel] = useState(workspace?.aiModel || 'gpt-4.1-mini');
  const [prefs, setPrefs] = useState(
    workspace?.notificationPrefs ?? {
      tasks: true,
      habits: true,
      projects: true,
      goals: true,
      study: true,
      workouts: true,
      finance: true,
    },
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [importing, setImporting] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await updateWorkspace({
        displayName: displayName.trim() || 'Explorer',
        timezone: timezone.trim() || 'UTC',
        language,
        baseCurrency: baseCurrency.toUpperCase(),
        aiModel,
        notificationPrefs: prefs,
      });
      setMsg('Workspace settings saved.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to save workspace settings.');
    } finally {
      setSaving(false);
    }
  };

  const exportWorkspaceJson = async () => {
    if (!user) return;
    const bundle: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      workspace,
      privateProfile,
      collections: {},
    };
    const cols: Record<string, unknown[]> = {};
    for (const colName of EXPORT_COLLECTIONS) {
      const snap = await getDocs(collection(db, 'users', user.uid, colName));
      cols[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
    bundle.collections = cols;
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexoris-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const importWorkspaceJson = async (file: File) => {
    if (!user) throw new Error('Sign in before importing workspace data.');
    if (!window.confirm('Import this NEXORIS backup into the current account? Records with matching IDs will be replaced.')) return;
    setImporting(true);
    try {
      const bundle = JSON.parse(await file.text()) as {
        workspace?: Record<string, unknown>;
        privateProfile?: Record<string, unknown>;
        collections?: Record<string, Array<Record<string, unknown>>>;
      };
      if (!bundle || !bundle.collections || typeof bundle.collections !== 'object') {
        throw new Error('This is not a valid NEXORIS workspace export.');
      }
      const normalize = (value: any): any => {
        if (Array.isArray(value)) return value.map(normalize);
        if (!value || typeof value !== 'object') return value;
        if (typeof value.seconds === 'number' && Object.keys(value).every((key) => key === 'seconds' || key === 'nanoseconds')) {
          return new Date(value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000)).toISOString();
        }
        const output: Record<string, unknown> = {};
        for (const [key, child] of Object.entries(value)) output[key] = normalize(child);
        return output;
      };
      if (bundle.workspace) await updateWorkspace({ ...normalize(bundle.workspace), userId: user.uid } as any);
      if (bundle.privateProfile) await updatePrivateProfile({ ...normalize(bundle.privateProfile), userId: user.uid } as any);

      let importedCount = 0;
      for (const colName of EXPORT_COLLECTIONS) {
        const records = bundle.collections[colName];
        if (!Array.isArray(records) || records.length === 0) continue;
        for (let offset = 0; offset < records.length; offset += 200) {
          const batch = writeBatch(db);
          for (const record of records.slice(offset, offset + 200)) {
            const id = typeof record?.id === 'string' ? record.id : '';
            if (!id) continue;
            const data = normalize(record);
            delete data.id;
            delete data.userId;
            batch.set(doc(db, 'users', user.uid, colName, id), { ...data, userId: user.uid });
            importedCount += 1;
          }
          await batch.commit();
        }
      }
      setMsg('Workspace import completed: ' + importedCount + ' records restored. Check file attachments separately if they were stored outside the JSON export.');
    } finally {
      setImporting(false);
    }
  };

  const exportTasksCsv = async () => {
    if (!user) return;
    const snap = await getDocs(collection(db, 'users', user.uid, 'tasks'));
    const rows = ['id,title,status,priority,dueDate,category'];
    snap.docs.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      rows.push([esc(d.id), esc(data.title), esc(data.status), esc(data.priority), esc(data.dueDate), esc(data.category)].join(','));
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexoris-tasks-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleDeleteWorkspace = async () => {
    if (!user) return;
    setDeleting(true);
    setMsg(null);
    try {
      for (const colName of EXPORT_COLLECTIONS) {
        const snap = await getDocs(collection(db, 'users', user.uid, colName));
        for (let offset = 0; offset < snap.docs.length; offset += 450) {
          const batch = writeBatch(db);
          for (const record of snap.docs.slice(offset, offset + 450)) {
            batch.delete(record.ref);
          }
          await batch.commit();
        }
      }
      await apiFetch<{ deleted: boolean }>('/api/files', { method: 'DELETE' });
      await deleteDoc(doc(db, 'users', user.uid, 'private', 'profile'));
      await deleteDoc(doc(db, 'users', user.uid));
      await signOutUser();
    } catch (err) {
      setMsg(err instanceof Error ? `Workspace deletion incomplete: ${err.message}` : 'Workspace deletion incomplete. Please retry.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-display font-bold">Settings & Data Control</h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Profile, theme, EN/SO localization, notifications, AI preferences, full data export, and account deletion.
        </p>
      </div>

      {msg && (
        <div className="text-xs rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 px-4 py-2.5">
          {msg}
        </div>
      )}

      {/* Profile & Preferences */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
      >
        <div className="flex items-center gap-4">
          {privateProfile?.avatarUrl ? (
            <ProtectedImage
              src={privateProfile.avatarUrl}
              alt="Avatar"
              className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-slate-700"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-lg">
              {(workspace?.displayName || 'U').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <div className="text-sm font-semibold">{privateProfile?.email || user?.email}</div>
            <label className="cursor-pointer inline-flex items-center gap-1 mt-1 text-xs text-indigo-600 hover:underline">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Profile Photo</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(f.type) || f.size > 5 * 1024 * 1024) {
                    setMsg('Choose a PNG, JPEG, WebP, or GIF image up to 5 MB.');
                    e.target.value = '';
                    return;
                  }
                  try {
                    const up = await uploadUserFile(f);
                    await updatePrivateProfile({ avatarUrl: up.filePath });
                    setMsg('Profile photo updated.');
                  } catch (err) {
                    setMsg(err instanceof Error ? err.message : 'Profile photo upload failed.');
                  } finally {
                    e.target.value = '';
                  }
                }}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Display Name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Timezone</label>
            <input
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="en">English (en)</option>
              <option value="so">Af-Soomaali (so)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Appearance</label>
            <select
              value={workspace?.theme || 'system'}
              onChange={(e) => void setThemeLocal(e.target.value as ThemeMode)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Base Currency</label>
            <input
              maxLength={3}
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">AI Model</label>
            <select
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="gpt-4.1-mini">GPT-4.1 mini (Default)</option>
              <option value="gpt-4.1">GPT-4.1</option>
              <option value="gpt-4o-mini">GPT-4o mini</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Notification Channels
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {(Object.keys(prefs) as Array<keyof typeof prefs>).map((key) => (
              <label key={key} className="flex items-center gap-2 capitalize">
                <input
                  type="checkbox"
                  checked={prefs[key]}
                  onChange={(e) => setPrefs((p) => ({ ...p, [key]: e.target.checked }))}
                />
                <span>{key}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={async () => {
              if (!user?.email) return;
              await resetUserPassword(user.email);
              setMsg(`Password reset email sent to ${user.email}.`);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Send Password Reset
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Data Export & Account Deletion */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-base font-semibold">Workspace Data Portability & Deletion</h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void exportWorkspaceJson().catch((err) => setMsg(err instanceof Error ? err.message : 'Workspace export failed.'))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
            Export Full Workspace (JSON)
          </button>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {importing ? 'Importing...' : 'Import Workspace (JSON)'}
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              disabled={importing}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importWorkspaceJson(file).catch((err) => setMsg(err instanceof Error ? err.message : 'Workspace import failed.')).finally(() => { event.target.value = ''; });
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => void exportTasksCsv().catch((err) => setMsg(err instanceof Error ? err.message : 'Task export failed.'))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
            Export Tasks (CSV)
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete All Workspace Data
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={() => void handleDeleteWorkspace()}
        title="Delete All Workspace Data"
        message="This permanently deletes all NEXORIS workspace records and uploaded files for this user, including finance, trading, learning, and journal data. It does not delete the Supabase sign-in account. This cannot be undone."
        confirmLabel="Purge & Sign Out"
        destructive
        busy={deleting}
      />
    </div>
  );
};
