import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';

interface HealthSnapshot {
  status: string;
  uptimeSeconds: number;
  memoryMb: { rss: number; heapUsed: number };
  storage: { totalFiles: number; totalBytes: number };
  integrations: {
    aiConfigured: boolean;
    encryptionKeyConfigured: boolean;
    waafipayConfigured: boolean;
  };
  recentErrors: Array<{ at: string; source: string; message: string }>;
}

export const AdminPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const [snapshot, setSnapshot] = useState<HealthSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<HealthSnapshot>('/api/admin/health');
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch system health.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void loadHealth();
    }
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-6 text-sm text-rose-700 dark:text-rose-300">
        Access denied. Admin monitoring is restricted to authorized system administrators.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-600" />
            <span>Admin Health & Monitoring</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Infrastructure telemetry isolated strictly from users&apos; private records, journals, balances, and passwords.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadHealth()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="text-xs rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-4 py-2.5">
          {error}
        </div>
      )}

      {snapshot && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs text-slate-500">Server Status</div>
              <div className="mt-1 text-xl font-bold uppercase text-emerald-600">{snapshot.status}</div>
              <div className="text-xs text-slate-500 tabular-nums mt-1">
                Uptime: {snapshot.uptimeSeconds}s
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs text-slate-500">Memory Footprint</div>
              <div className="mt-1 text-xl font-bold tabular-nums">{snapshot.memoryMb.rss} MB RSS</div>
              <div className="text-xs text-slate-500 tabular-nums mt-1">
                Heap: {snapshot.memoryMb.heapUsed} MB
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs text-slate-500">File Vault Usage</div>
              <div className="mt-1 text-xl font-bold tabular-nums">{snapshot.storage.totalFiles} files</div>
              <div className="text-xs text-slate-500 tabular-nums mt-1">
                {Math.round(snapshot.storage.totalBytes / 1024)} KB total
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-xs text-slate-500">Service Flags</div>
              <div className="mt-1 text-xs space-y-1">
                <div>Gemini AI: {snapshot.integrations.aiConfigured ? 'Configured' : 'Missing Key'}</div>
                <div>Vault Key: {snapshot.integrations.encryptionKeyConfigured ? 'Env Key' : 'Ephemeral'}</div>
                <div>WaafiPay: {snapshot.integrations.waafipayConfigured ? 'Configured' : 'Not Configured'}</div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-semibold">Recent Server Error Buffer</h2>
            {snapshot.recentErrors.length === 0 ? (
              <p className="text-xs text-slate-500">Zero recent server errors logged.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {snapshot.recentErrors.map((e, idx) => (
                  <div key={idx} className="py-2">
                    <span className="font-mono text-slate-400 mr-2">{e.at}</span>
                    <span className="font-semibold mr-2">[{e.source}]</span>
                    <span className="text-rose-600">{e.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
