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
      return current!.access_token;
    },
  };
}
function base64Url(bytes: Uint8Array) {
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
async function sha256(value: string) {
  return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}
const authInitialization = (async () => {
  if (typeof window === 'undefined') return;
  session = readStoredSession();
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  if (code) {
    const verifier = sessionStorage.getItem('nexoris_supabase_code_verifier');
    const expectedState = sessionStorage.getItem('nexoris_supabase_oauth_state');
    const returnedState = params.get('state');
    if (expectedState && returnedState && expectedState !== returnedState) {
      throw new Error('Authentication state verification failed.');
    }
    if (verifier) {
      const tokens = await supabaseRequest<any>('/auth/v1/token?grant_type=pkce', {
        method: 'POST', body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      });
      if (tokens?.access_token) saveSession({ ...tokens, expires_at: tokens.expires_at || Math.floor(Date.now() / 1000) + Number(tokens.expires_in || 3600) });
    }
    sessionStorage.removeItem('nexoris_supabase_code_verifier');
    sessionStorage.removeItem('nexoris_supabase_oauth_state');
    params.delete('code');
    params.delete('state');
    window.history.replaceState({}, document.title, window.location.pathname + (params.toString() ? '?' + params.toString() : ''));
  }
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const accessToken = hash.get('access_token');
  if (accessToken) {
    // Supabase's implicit email-confirmation redirect does not guarantee a user_id in the URL fragment.
    // Resolve the authenticated user from Auth before publishing a session to the rest of the app.
    const rawUser = await supabaseRequest<any>('/auth/v1/user', {}, accessToken);
    if (!rawUser?.id) throw new Error('Supabase did not return a valid user for the confirmation session.');
    saveSession({
      access_token: accessToken,
      refresh_token: hash.get('refresh_token') || undefined,
      expires_at: Math.floor(Date.now() / 1000) + Number(hash.get('expires_in') || 3600),
      user: rawUser,
    });
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  }
})();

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
    const redirect = window.location.origin;
    const random = new Uint8Array(32);
    crypto.getRandomValues(random);
    const verifier = base64Url(random);
    const stateBytes = new Uint8Array(24);
    crypto.getRandomValues(stateBytes);
    const state = base64Url(stateBytes);
    sessionStorage.setItem('nexoris_supabase_code_verifier', verifier);
    sessionStorage.setItem('nexoris_supabase_oauth_state', state);
    const challenge = await sha256(verifier);
    const params = new URLSearchParams({
      provider: 'google',
      redirect_to: redirect,
      code_challenge: challenge,
      code_challenge_method: 's256',
      state,
    });
    window.location.assign(SUPABASE_URL + '/auth/v1/authorize?' + params.toString());
  },
  async signOut() {
    const current = session ?? readStoredSession();
    try {
      if (current?.access_token) await supabaseRequest<void>('/auth/v1/logout', { method: 'POST' }, current.access_token);
    } finally {
      saveSession(null);
    }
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
  void authInitialization.then(() => {
  const current = session ?? readStoredSession();
  if (current?.access_token) {
    const currentUser = toUser(current.user);
    const tokenPromise = currentUser ? currentUser.getIdToken() : Promise.resolve(current.access_token);
    void tokenPromise
      .then((token) => supabaseRequest<any>('/auth/v1/user', {}, token))
      .then((user) => { if (authListeners.has(callback)) { session = { ...current, user }; callback(toUser(user)); } })
      .catch((error) => { console.error('Supabase session restore failed:', error); if (authListeners.has(callback)) callback(null); });
  } else callback(null);
  }).catch((error) => { console.error('Supabase auth callback initialization failed:', error); if (authListeners.has(callback)) callback(null); });
  return () => { authListeners.delete(callback); };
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
