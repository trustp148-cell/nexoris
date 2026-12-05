const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
export const SUPABASE_URL = supabaseUrl ?? '';
export const SUPABASE_PUBLISHABLE_KEY = supabasePublishableKey ?? '';

export async function supabaseRequest<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string,
): Promise<T> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  }
  const headers = new Headers(options.headers);
  headers.set('apikey', SUPABASE_PUBLISHABLE_KEY);
  headers.set('Authorization', 'Bearer ' + (accessToken || SUPABASE_PUBLISHABLE_KEY));
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(SUPABASE_URL + path, { ...options, headers });
  const raw = await response.text();
  let payload: any = raw;
  try { payload = raw ? JSON.parse(raw) : null; } catch { /* keep text response */ }
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && (payload.msg || payload.message || payload.error_description || payload.error);
    throw new Error(typeof message === 'string' ? message : 'Supabase request failed (' + response.status + ').');
  }
  return payload as T;
}

export const supabaseAuth = {
  signUp(email: string, password: string, redirectTo?: string) {
    const query = redirectTo ? '?redirect_to=' + encodeURIComponent(redirectTo) : '';
    return supabaseRequest<any>('/auth/v1/signup' + query, {
      method: 'POST', body: JSON.stringify({ email, password }),
    });
  },
  signIn(email: string, password: string) {
    return supabaseRequest<any>('/auth/v1/token?grant_type=password', {
      method: 'POST', body: JSON.stringify({ email, password }),
    });
  },
  signOut(accessToken: string) {
    return supabaseRequest<void>('/auth/v1/logout', { method: 'POST' }, accessToken);
  },
  getUser(accessToken: string) {
    return supabaseRequest<any>('/auth/v1/user', { method: 'GET' }, accessToken);
  },
  resetPassword(email: string, redirectTo?: string) {
    const query = redirectTo ? '?redirect_to=' + encodeURIComponent(redirectTo) : '';
    return supabaseRequest<void>('/auth/v1/recover' + query, {
      method: 'POST', body: JSON.stringify({ email }),
    });
  },
};

export async function uploadToSupabaseStorage(
  accessToken: string,
  userId: string,
  file: File,
): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-150) || 'upload';
  const objectPath = userId + '/' + crypto.randomUUID() + '-' + safeName;
  await supabaseRequest(
    '/storage/v1/object/nexoris-user-files/' + objectPath.split('/').map(encodeURIComponent).join('/'),
    { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' }, body: file },
    accessToken,
  );
  return objectPath;
}
