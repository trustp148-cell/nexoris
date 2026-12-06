import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Sun, Shield, CheckCircle2, Mail } from 'lucide-react';
import {
  resendVerificationEmail,
  resetUserPassword,
  signInWithEmail,
  signInWithGoogle,
  isGoogleProviderEnabled,
  signOutUser,
  signUpWithEmail,
} from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';

export const AuthPage: React.FC = () => {
  const { user, theme, setThemeLocal } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);

  const cycleTheme = () => {
    const next = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
    void setThemeLocal(next);
  };
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  useEffect(() => {
    let active = true;
    void isGoogleProviderEnabled()
      .then((enabled) => { if (active) setGoogleEnabled(enabled); })
      .catch(() => { if (active) setGoogleEnabled(false); });
    return () => { active = false; };
  }, []);

  const formatAuthError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    const normalized = msg.toLowerCase();
    if (normalized.includes('invalid login credentials') || normalized.includes('invalid_credentials')) return 'Invalid email or password.';
    if (normalized.includes('user already registered') || normalized.includes('user_already_exists')) return 'An account with this email already exists.';
    if (normalized.includes('password should be at least') || normalized.includes('weak_password')) return 'Password must be at least 6 characters.';
    if (normalized.includes('email not confirmed')) return 'Please verify your email address before signing in.';
    if (normalized.includes('provider is not enabled') || normalized.includes('unsupported provider')) return 'This sign-in provider is not enabled in Supabase Auth settings yet.';
    return msg;
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setVerificationEmail(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        setVerificationEmail(null);
        await signInWithEmail(email.trim(), password);
      } else if (mode === 'signup') {
        await signUpWithEmail(email.trim(), password);
        setVerificationEmail(email.trim());
        setNotice(
          'Account created. Please check your inbox and click the verification link before continuing.',
        );
      } else {
        await resetUserPassword(email.trim());
        setNotice('Password reset instructions have been sent to your email.');
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  if ((user && !user.emailVerified) || verificationEmail) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Mail className="w-5 h-5 text-indigo-600" />
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Verify your email address
            </h1>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            NEXORIS requires email verification to protect your workspace. We sent a verification link
            to <span className="font-medium text-slate-900 dark:text-slate-200">{user?.email || verificationEmail}</span>.
          </p>
          {notice && (
            <div className="text-xs rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 p-3">
              {notice}
            </div>
          )}
          {error && (
            <div className="text-xs rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 p-3">
              {error}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              I Verified My Email
            </button>
            <button
              type="button"
              onClick={async () => {
                setError(null);
                try {
                  await resendVerificationEmail(verificationEmail || user?.email || undefined);
                  setNotice('Verification email resent.');
                } catch (err) {
                  setError(formatAuthError(err));
                }
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              Resend Link
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="px-4 py-2 text-sm font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-14 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2.5 font-display font-bold text-base">
          <img
            src="/assets/aistudio/unnamed_ebed682a.png"
            alt="NEXORIS logo"
            className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
          />
          <span>NEXORIS</span>
        </div>
        <button
          type="button"
          onClick={cycleTheme}
          aria-label="Toggle theme"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
        >
          <ThemeIcon className="w-3.5 h-3.5" />
          <span className="capitalize">{theme}</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-4xl w-full grid md:grid-cols-2 gap-8 items-center">
          {/* Left Overview */}
          <div className="space-y-5">
            <img
              src="/assets/aistudio/unnamed_ebed682a.png"
              alt="NEXORIS"
              className="w-20 h-20 rounded-2xl object-contain bg-white p-1.5 border border-slate-200 dark:border-slate-700 shadow-sm"
            />
            <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
              Your Personal Operating System.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Unify your goals, milestones, projects, tasks, daily habits, finances, trading
              accounts, learning, and fitness into one verified workspace.
            </p>
            <div className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Zero fake or demo records — everything reflects real actions</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>English & Af-Soomaali AI Life Coach with approval gates</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Private tenant-isolated database & encrypted credentials vault</span>
              </div>
            </div>
          </div>

          {/* Right Auth Form */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
            <div className="flex gap-1 border-b border-slate-200 dark:border-slate-800 pb-3">
              {(['signin', 'signup', 'reset'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setError(null);
                    setNotice(null);
                  }}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    mode === m
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {m === 'signin' ? 'Sign In' : m === 'signup' ? 'Create Account' : 'Reset'}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={busy || !googleEnabled}
              onClick={() => void handleGoogle()}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/70 text-sm font-medium flex items-center justify-center gap-2"
            >
              <span>{googleEnabled ? 'Continue with Google' : 'Google sign-in setup required'}</span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
              <span className="px-3 text-xs text-slate-400 bg-white dark:bg-slate-900">or</span>
              <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
            </div>

            <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
                  />
                </div>
              )}

              {error && (
                <div className="text-xs rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 p-3">
                  {error}
                </div>
              )}
              {notice && (
                <div className="text-xs rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 p-3">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-60"
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'signin'
                    ? 'Sign In with Email'
                    : mode === 'signup'
                      ? 'Create NEXORIS Account'
                      : 'Send Password Reset Email'}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
