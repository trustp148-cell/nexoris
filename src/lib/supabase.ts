const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
export const SUPABASE_URL = supabaseUrl ?? '';
export const SUPABASE_PUBLISHABLE_KEY = supabasePublishableKey ?? '';
const SESSION_KEY = 'nexoris_supabase_session';

export interface SupabaseUser {
  uid: string;
  id: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string;
  photoURL: string | null;
  getIdToken: () => Promise<string>;
}
export interface SupabaseSession {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user: any;
}
let session: SupabaseSession | null = null;
const authListeners = new Set<(user: SupabaseUser | null) => void>();

function readStoredSession(): SupabaseSession | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) as SupabaseSession : null;
  } catch { return null; }
}
function saveSession(next: SupabaseSession | null) {
  session = next;
  if (typeof localStorage !== 'undefined') {
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else localStorage.removeItem(SESSION_KEY);
  }
  const user = toUser(next?.user);
  authListeners.forEach((listener) => listener(user));
}
function toUser(raw: any): SupabaseUser | null {
  if (!raw?.id) return null;
  return {
    uid: String(raw.id),
    id: String(raw.id),
    email: raw.email ?? null,
    emailVerified: Boolean(raw.email_confirmed_at || raw.confirmed_at),
    displayName: raw.user_metadata?.full_name || raw.user_metadata?.name || '',
    photoURL: raw.user_metadata?.avatar_url || raw.user_metadata?.picture || null,
    getIdToken: async () => {
      let current = session ?? readStoredSession();
      if (!current?.access_token) throw new Error('Authentication session expired.');
      if (current.expires_at && current.expires_at * 1000 < Date.now() + 60000 && current.refresh_token) {
        const refreshed = await supabaseRequest<any>('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: current.refresh_token }) });
        current = { ...refreshed, expires_at: refreshed.expires_at || Math.floor(Date.now() / 1000) + Number(refreshed.expires_in || 3600) };
        saveSession(current);
      }
      return current.access_token;
    },
  };
}
if (typeof window !== 'undefined') {
  session = readStoredSession();
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const accessToken = hash.get('access_token');
  if (accessToken) {
    const rawUser = {
      id: hash.get('user_id'),
      email: hash.get('email'),
      email_confirmed_at: hash.get('confirmed_at') || new Date().toISOString(),
      user_metadata: {},
    };
    saveSession({ access_token: accessToken, refresh_token: hash.get('refresh_token') || undefined, expires_at: Math.floor(Date.now() / 1000) + Number(hash.get('expires_in') || 3600), user: rawUser });
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  }
}

export async function supabaseRequest<T>(path: string, options: RequestInit = {}, accessToken?: string): Promise<T> {
  if (!isSupabaseConfigured) throw new Error('Supabase configuration is missing.');
  const headers = new Headers(options.headers);
  headers.set('apikey', SUPABASE_PUBLISHABLE_KEY);
  headers.set('Authorization', 'Bearer ' + (accessToken || SUPABASE_PUBLISHABLE_KEY));
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(SUPABASE_URL + path, { ...options, headers });
  const raw = await response.text();
  let payload: any = raw;
  try { payload = raw ? JSON.parse(raw) : null; } catch { /* retain response text */ }
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && (payload.msg || payload.message || payload.error_description || payload.error);
    throw new Error(typeof message === 'string' ? message : 'Supabase request failed (' + response.status + ').');
  }
  return payload as T;
}

export const supabaseAuth = {
  async signUp(email: string, password: string, redirectTo?: string) {
    const query = redirectTo ? '?redirect_to=' + encodeURIComponent(redirectTo) : '';
    return supabaseRequest<any>('/auth/v1/signup' + query, { method: 'POST', body: JSON.stringify({ email, password }) });
  },
  async signIn(email: string, password: string) {
    const result = await supabaseRequest<any>('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) });
    if (result?.access_token) saveSession({ ...result, expires_at: result.expires_at || Math.floor(Date.now() / 1000) + Number(result.expires_in || 3600) });
    return result;
  },
  async signInWithGoogle() {
    const redirect = typeof window !== 'undefined' ? window.location.origin : '';
    const url = SUPABASE_URL + '/auth/v1/authorize?provider=google&flow_type=implicit&redirect_to=' + encodeURIComponent(redirect);
    window.location.assign(url);
  },
  async signOut() {
    const current = session ?? readStoredSession();
    if (current?.access_token) await supabaseRequest<void>('/auth/v1/logout', { method: 'POST' }, current.access_token);
    saveSession(null);
  },
  async resetPassword(email: string, redirectTo?: string) {
    const query = redirectTo ? '?redirect_to=' + encodeURIComponent(redirectTo) : '';
    return supabaseRequest<void>('/auth/v1/recover' + query, { method: 'POST', body: JSON.stringify({ email }) });
  },
  async resendVerificationEmail(email: string) {
    return supabaseRequest<void>('/auth/v1/resend', { method: 'POST', body: JSON.stringify({ type: 'signup', email }) });
  },
};

export function onSupabaseAuthStateChanged(callback: (user: SupabaseUser | null) => void) {
  authListeners.add(callback);
  const current = session ?? readStoredSession();
  if (current?.access_token) {
    void supabaseRequest<any>('/auth/v1/user', {}, current.access_token)
      .then((user) => { if (authListeners.has(callback)) { session = { ...current, user }; callback(toUser(user)); } })
      .catch(() => { saveSession(null); });
  } else callback(null);
  return () => authListeners.delete(callback);
}
export function getSupabaseAccessToken(): string | null {
  return (session ?? readStoredSession())?.access_token ?? null;
}
export const supabaseAuthClient = {
  get currentUser() { return toUser(session?.user ?? readStoredSession()?.user); },
};

export async function uploadToSupabaseStorage(accessToken: string, userId: string, file: File): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-150) || 'upload';
  const objectPath = userId + '/' + crypto.randomUUID() + '-' + safeName;
  await supabaseRequest('/storage/v1/object/nexoris-user-files/' + objectPath.split('/').map(encodeURIComponent).join('/'), {
    method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' }, body: file,
  }, accessToken);
  return objectPath;
}
