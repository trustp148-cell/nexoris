import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { SupabaseUser } from '../lib/supabase';
import { doc, onSnapshot, serverTimestamp, setDoc } from '../lib/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  testFirestoreConnection,
  onAuthStateChanged,
} from '../lib/firebase';
import type { LanguageCode, ThemeMode, UserPrivateProfile, UserWorkspace } from '../types/nexoris';

interface AuthContextValue {
  user: SupabaseUser | null;
  authReady: boolean;
  workspace: UserWorkspace | null;
  privateProfile: UserPrivateProfile | null;
  workspaceLoading: boolean;
  theme: ThemeMode;
  language: LanguageCode;
  timezone: string;
  baseCurrency: string;
  setThemeLocal: (theme: ThemeMode) => Promise<void>;
  setLanguageLocal: (lang: LanguageCode) => Promise<void>;
  updateWorkspace: (patch: Partial<UserWorkspace>) => Promise<void>;
  updatePrivateProfile: (patch: Partial<UserPrivateProfile>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyThemeToDom(theme: ThemeMode) {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  if (isDark) root.classList.add('dark');
  else root.classList.remove('dark');
}

const DEFAULT_THEME_KEY = 'nexoris_theme_pref';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspace, setWorkspace] = useState<UserWorkspace | null>(null);
  const [privateProfile, setPrivateProfile] = useState<UserPrivateProfile | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [localTheme, setLocalTheme] = useState<ThemeMode>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(DEFAULT_THEME_KEY) : null;
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
  });

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      // Never leave the previous account's private workspace visible during an account switch.
      setWorkspace(null);
      setPrivateProfile(null);
      setWorkspaceLoading(Boolean(u?.emailVerified));
      setUser(u);
      setAuthReady(true);
      if (!u || !u.emailVerified) {
        setWorkspaceLoading(false);
      }
    });
    return unsub;
  }, []);

  const activeTheme: ThemeMode = workspace?.theme ?? localTheme;

  useEffect(() => {
    applyThemeToDom(activeTheme);
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => {
      if (activeTheme === 'system') applyThemeToDom('system');
    };
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, [activeTheme]);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    setWorkspaceLoading(true);
    const userPath = `users/${user.uid}`;
    const privPath = `users/${user.uid}/private/profile`;

    const unsubWs = onSnapshot(
      doc(db, 'users', user.uid),
      async (snap) => {
        if (!snap.exists()) {
          const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
          const initialWorkspace = {
            userId: user.uid,
            displayName: user.displayName || '',
            timezone: browserTz,
            language: 'en' as LanguageCode,
            theme: localTheme,
            baseCurrency: 'USD',
            weekStartsOn: 1,
            onboardingCompleted: false,
            aiModel: 'gpt-4.1-mini',
            aiConfirmMutations: true,
            notificationPrefs: {
              tasks: true,
              habits: true,
              projects: true,
              goals: true,
              study: true,
              workouts: true,
              finance: true,
            },
            customGoalCategories: [],
            customLearningCategories: [],
            customFinanceCategories: [],
          };
          try {
            await setDoc(doc(db, 'users', user.uid), {
              ...initialWorkspace,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, userPath);
          }
          setWorkspace(initialWorkspace);
        } else {
          const data = snap.data() as UserWorkspace;
          setWorkspace(data);
          setLocalTheme(data.theme ?? 'system');
          localStorage.setItem(DEFAULT_THEME_KEY, data.theme ?? 'system');
        }
        setWorkspaceLoading(false);
      },
      (err) => {
        setWorkspaceLoading(false);
        handleFirestoreError(err, OperationType.GET, userPath);
      },
    );

    const unsubPriv = onSnapshot(
      doc(db, 'users', user.uid, 'private', 'profile'),
      async (snap) => {
        if (!snap.exists()) {
          const initPriv: UserPrivateProfile = {
            userId: user.uid,
            email: user.email ?? '',
            avatarUrl: user.photoURL ?? '',
          };
          try {
            await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
              ...initPriv,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, privPath);
          }
          setPrivateProfile(initPriv);
        } else {
          setPrivateProfile(snap.data() as UserPrivateProfile);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, privPath);
      },
    );

    return () => {
      unsubWs();
      unsubPriv();
    };
  }, [authReady, user]);

  const updateWorkspace = async (patch: Partial<UserWorkspace>) => {
    if (!user) return;
    const path = `users/${user.uid}`;
    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          ...patch,
          userId: user.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const updatePrivateProfile = async (patch: Partial<UserPrivateProfile>) => {
    if (!user) return;
    const path = `users/${user.uid}/private/profile`;
    try {
      await setDoc(
        doc(db, 'users', user.uid, 'private', 'profile'),
        {
          ...patch,
          userId: user.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const setThemeLocal = async (theme: ThemeMode) => {
    setLocalTheme(theme);
    localStorage.setItem(DEFAULT_THEME_KEY, theme);
    applyThemeToDom(theme);
    if (user && workspace) {
      await updateWorkspace({ theme });
    }
  };

  const setLanguageLocal = async (language: LanguageCode) => {
    if (user && workspace) {
      await updateWorkspace({ language });
    }
  };

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authReady,
      workspace,
      privateProfile,
      workspaceLoading,
      theme: activeTheme,
      language: workspace?.language ?? 'en',
      timezone: workspace?.timezone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'),
      baseCurrency: workspace?.baseCurrency ?? 'USD',
      setThemeLocal,
      setLanguageLocal,
      updateWorkspace,
      updatePrivateProfile,
    }),
    [user, authReady, workspace, privateProfile, workspaceLoading, activeTheme],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
