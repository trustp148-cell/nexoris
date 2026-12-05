import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { LanguageCode, ThemeMode } from '../types/nexoris';

const COMMON_TIMEZONES = [
  'Africa/Mogadishu',
  'UTC',
  'Africa/Nairobi',
  'Asia/Dubai',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
];

export const OnboardingPage: React.FC = () => {
  const { workspace, updateWorkspace } = useAuth();
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const [displayName, setDisplayName] = useState(workspace?.displayName || '');
  const [timezone, setTimezone] = useState(workspace?.timezone || browserTz);
  const [language, setLanguage] = useState<LanguageCode>(workspace?.language || 'en');
  const [baseCurrency, setBaseCurrency] = useState(workspace?.baseCurrency || 'USD');
  const [theme, setTheme] = useState<ThemeMode>(workspace?.theme || 'system');
  const [saving, setSaving] = useState(false);

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateWorkspace({
        displayName: displayName.trim() || 'Explorer',
        timezone,
        language,
        baseCurrency,
        theme,
        onboardingCompleted: true,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
      <form
        onSubmit={(e) => void handleFinish(e)}
        className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6 shadow-sm"
      >
        <div className="flex items-start gap-3.5">
          <img
            src="/assets/aistudio/unnamed_ebed682a.png"
            alt="NEXORIS logo"
            className="w-12 h-12 rounded-xl object-contain bg-white p-1 border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
          />
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              NEXORIS Workspace Setup
            </span>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
              Configure your personal OS
            </h1>
          </div>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 -mt-3">
          Your workspace starts completely clean with zero sample or placeholder records.
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Preferred Name
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="How should NEXORIS address you?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Timezone
              </label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              >
                {!COMMON_TIMEZONES.includes(browserTz) && (
                  <option value={browserTz}>{browserTz}</option>
                )}
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Primary Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              >
                <option value="en">English (en)</option>
                <option value="so">Af-Soomaali (so)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Base Finance Currency
              </label>
              <select
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              >
                <option value="USD">USD — US Dollar</option>
                <option value="EUR">EUR — Euro</option>
                <option value="GBP">GBP — British Pound</option>
                <option value="SOS">SOS — Somali Shilling</option>
                <option value="KES">KES — Kenyan Shilling</option>
                <option value="AED">AED — UAE Dirham</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Appearance
              </label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemeMode)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
              >
                <option value="system">System Default</option>
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </select>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-60"
        >
          {saving ? 'Entering Dashboard...' : 'Launch My Dashboard'}
        </button>
      </form>
    </div>
  );
};
