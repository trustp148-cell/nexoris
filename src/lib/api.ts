import { auth } from './firebase';

export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: string }).error)
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function uploadUserFile(file: File): Promise<{
  fileName: string;
  storedName: string;
  mimeType: string;
  byteSize: number;
  filePath: string;
}> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch('/api/files/upload', {
    method: 'POST',
    body: form,
  });
}

export async function fetchAuthenticatedBlobUrl(filePath: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const token = await user.getIdToken();
  const res = await fetch(filePath, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Unable to load protected file.');
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
