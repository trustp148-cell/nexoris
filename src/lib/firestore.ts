import { supabaseAuthClient, supabaseRequest } from './supabase';

type PathRef = { kind: 'collection' | 'document'; uid: string; collectionName?: string; recordId?: string; special?: 'workspace' | 'private' };
type Constraint = { kind: 'orderBy' | 'limit' | 'where'; field?: string; direction?: 'asc' | 'desc'; count?: number; operator?: string; value?: unknown };
const DELETE_FIELD = '__NEXORIS_DELETE_FIELD__';
const listeners = new Set<() => void>();
let pollHandle: ReturnType<typeof setInterval> | null = null;

async function accessToken() {
  const user = supabaseAuthClient.currentUser;
  if (!user) throw new Error('Authentication required.');
  return user.getIdToken();
}
function makeRef(kind: 'collection' | 'document', parts: string[]): PathRef {
  if (parts[0] !== 'users' || !parts[1]) throw new Error('Unsupported NEXORIS data path.');
  if (parts.length === 2) return { kind, uid: parts[1], special: 'workspace' };
  if (parts[2] === 'private' && parts[3] === 'profile') return { kind, uid: parts[1], special: 'private' };
  return { kind, uid: parts[1], collectionName: parts[2], ...(parts[3] ? { recordId: parts[3] } : {}) };
}
export function doc(_db: unknown, ...parts: string[]) { return makeRef('document', parts); }
export function collection(_db: unknown, ...parts: string[]) { return makeRef('collection', parts); }
export function orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): Constraint { return { kind: 'orderBy', field, direction }; }
export function limit(count: number): Constraint { return { kind: 'limit', count }; }
export function where(field: string, operator: string, value: unknown): Constraint { return { kind: 'where', field, operator, value }; }
export function query(ref: PathRef, ...constraints: Constraint[]) { return { ...ref, constraints }; }
export function serverTimestamp() { return new Date().toISOString(); }
export function deleteField() { return { [DELETE_FIELD]: true }; }

function clean(value: any): any {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(clean);
  if (!value || typeof value !== 'object') return value;
  if (value[DELETE_FIELD] === true) return value;
  const out: Record<string, any> = {};
  for (const [key, child] of Object.entries(value)) {
    if (child && typeof child === 'object' && (child as any)[DELETE_FIELD] === true) continue;
    out[key] = clean(child);
  }
  return out;
}
function tableFor(ref: PathRef) {
  if (ref.special === 'workspace') return 'user_workspaces';
  if (ref.special === 'private') return 'user_private_profiles';
  return 'user_records';
}
async function fetchDocument(ref: PathRef): Promise<any | null> {
  const token = await accessToken();
  if (ref.special) {
    const rows = await supabaseRequest<any[]>('/rest/v1/' + tableFor(ref) + '?user_id=eq.' + encodeURIComponent(ref.uid) + '&select=*', {}, token);
    return rows?.[0] ?? null;
  }
  const path = '/rest/v1/user_records?user_id=eq.' + encodeURIComponent(ref.uid) +
    '&collection_name=eq.' + encodeURIComponent(ref.collectionName || '') +
    '&record_id=eq.' + encodeURIComponent(ref.recordId || '') + '&select=*';
  const rows = await supabaseRequest<any[]>(path, {}, token);
  return rows?.[0] ?? null;
}
async function listCollection(ref: PathRef): Promise<any[]> {
  if (ref.kind !== 'collection' || !ref.collectionName) throw new Error('A collection reference is required.');
  const path = '/rest/v1/user_records?user_id=eq.' + encodeURIComponent(ref.uid) +
    '&collection_name=eq.' + encodeURIComponent(ref.collectionName) + '&select=*';
  const rows = await supabaseRequest<any[]>(path, {}, await accessToken());
  return (rows || []).map((row) => ({ id: row.record_id, ...(row.data || {}), ref: doc(null, 'users', ref.uid, ref.collectionName!, row.record_id) }));
}
function snapshotFor(ref: PathRef, row: any) {
  const data = ref.special ? row?.data : row?.data;
  return {
    id: ref.special === 'workspace' ? ref.uid : (ref.special === 'private' ? 'profile' : ref.recordId),
    exists: () => Boolean(row),
    data: () => data ?? {},
    ref,
  };
}
export async function getDoc(ref: PathRef) {
  return snapshotFor(ref, await fetchDocument(ref));
}
export async function getDocFromServer(ref: PathRef) { return getDoc(ref); }
export async function getDocs(ref: PathRef & { constraints?: Constraint[] }) {
  let rows = await listCollection(ref);
  for (const constraint of ref.constraints || []) {
    if (constraint.kind === 'where' && constraint.field) {
      rows = rows.filter((row) => {
        const actual = constraint.field!.split('.').reduce((v: any, k) => v?.[k], row);
        switch (constraint.operator) {
          case '==': return actual === constraint.value;
          case '!=': return actual !== constraint.value;
          case '>': return (actual as any) > (constraint.value as any);
          case '>=': return (actual as any) >= (constraint.value as any);
          case '<': return (actual as any) < (constraint.value as any);
          case '<=': return (actual as any) <= (constraint.value as any);
          case 'in': return Array.isArray(constraint.value) && constraint.value.includes(actual);
          default: return false;
        }
      });
    }
    if (constraint.kind === 'orderBy' && constraint.field) {
      const field = constraint.field;
      rows.sort((a, b) => {
        const av = field.split('.').reduce((v: any, k) => v?.[k], a);
        const bv = field.split('.').reduce((v: any, k) => v?.[k], b);
        const cmp = av == null ? (bv == null ? 0 : -1) : bv == null ? 1 : av < bv ? -1 : av > bv ? 1 : 0;
        return constraint.direction === 'desc' ? -cmp : cmp;
      });
    }
    if (constraint.kind === 'limit') rows = rows.slice(0, Math.max(0, constraint.count || 0));
  }
  const docs = rows.map((row) => ({
    id: row.id,
    ref: doc(null, 'users', ref.uid, ref.collectionName!, row.id),
    data: () => { const { id, ref: _ref, ...data } = row; return data; },
    exists: () => true,
  }));
  return { docs, size: docs.length, empty: docs.length === 0, forEach: (callback: (value: any) => void) => docs.forEach(callback) };
}
async function write(ref: PathRef, input: Record<string, any>, merge = false) {
  const token = await accessToken();
  const existing = merge || ref.special ? await fetchDocument(ref) : null;
  const base = existing?.data || {};
  const data = clean({ ...(merge ? base : {}), ...input });
  if (ref.special) {
    await supabaseRequest('/rest/v1/' + tableFor(ref), {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: ref.uid, data, updated_at: new Date().toISOString() }),
    }, token);
  } else {
    await supabaseRequest('/rest/v1/user_records?on_conflict=user_id,collection_name,record_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        user_id: ref.uid, collection_name: ref.collectionName, record_id: ref.recordId,
        data, updated_at: new Date().toISOString(),
      }),
    }, token);
  }
  notifyListeners();
}
export async function setDoc(ref: PathRef, data: Record<string, any>, options?: { merge?: boolean }) {
  return write(ref, data, Boolean(options?.merge));
}
export async function updateDoc(ref: PathRef, patch: Record<string, any>) {
  const current = await fetchDocument(ref);
  if (!current) throw new Error('Record not found.');
  return write(ref, patch, true);
}
export async function deleteDoc(ref: PathRef) {
  const token = await accessToken();
  const table = tableFor(ref);
  const query = ref.special
    ? '?user_id=eq.' + encodeURIComponent(ref.uid)
    : '?user_id=eq.' + encodeURIComponent(ref.uid) + '&collection_name=eq.' + encodeURIComponent(ref.collectionName || '') + '&record_id=eq.' + encodeURIComponent(ref.recordId || '');
  await supabaseRequest('/rest/v1/' + table + query, { method: 'DELETE' }, token);
  notifyListeners();
}
export function onSnapshot(ref: PathRef & { constraints?: Constraint[] }, next: (snapshot: any) => void, error?: (error: unknown) => void) {
  let stopped = false;
  let last = '';
  const refresh = async () => {
    try {
      const result: any = ref.kind === 'collection' ? await getDocs(ref) : await getDoc(ref);
      const signature = JSON.stringify(ref.kind === 'collection' ? result.docs.map((d: any) => ({ id: d.id, data: d.data() })) : (result.exists() ? result.data() : null));
      if (!stopped && signature !== last) { last = signature; next(result); }
    } catch (err) { if (!stopped) error?.(err); }
  };
  void refresh();
  const listener = () => { void refresh(); };
  listeners.add(listener);
  if (!pollHandle) pollHandle = setInterval(() => listeners.forEach((fn) => fn()), 5000);
  return () => {
    stopped = true;
    listeners.delete(listener);
    if (listeners.size === 0 && pollHandle) { clearInterval(pollHandle); pollHandle = null; }
  };
}
function notifyListeners() { listeners.forEach((fn) => fn()); }

export function writeBatch(_db: unknown) {
  const operations: Array<{ kind: 'set' | 'update' | 'delete'; ref: PathRef; data?: Record<string, any>; merge?: boolean }> = [];
  return {
    set(ref: PathRef, data: Record<string, any>, options?: { merge?: boolean }) {
      operations.push({ kind: 'set', ref, data, merge: Boolean(options?.merge) });
    },
    update(ref: PathRef, data: Record<string, any>) {
      operations.push({ kind: 'update', ref, data });
    },
    delete(ref: PathRef) {
      operations.push({ kind: 'delete', ref });
    },
    async commit() {
      const token = await accessToken();
      const payload: Array<Record<string, unknown>> = [];
      for (const operation of operations) {
        const { ref } = operation;
        if (ref.special || !ref.collectionName || !ref.recordId) {
          throw new Error('Atomic batches support user collection records only.');
        }
        if (operation.kind === 'delete') {
          payload.push({ kind: 'delete', collectionName: ref.collectionName, recordId: ref.recordId });
          continue;
        }
        let data = clean(operation.data || {});
        let merge = Boolean(operation.merge);
        if (operation.kind === 'update' || merge) {
          const existing = await fetchDocument(ref);
          if (!existing) throw new Error('Record not found.');
          data = clean({ ...(existing.data || {}), ...(operation.data || {}) });
          merge = false;
        }
        payload.push({ kind: 'set', collectionName: ref.collectionName, recordId: ref.recordId, data, merge });
      }
      if (payload.length === 0) return;
      await supabaseRequest('/rest/v1/rpc/apply_user_record_batch', {
        method: 'POST',
        body: JSON.stringify({ p_operations: payload }),
      }, token);
      notifyListeners();
    },
  };
}
