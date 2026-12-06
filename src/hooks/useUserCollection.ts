import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from '../lib/firestore';
import { useAuth } from '../contexts/AuthContext';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';

const APPEND_ONLY_COLLECTIONS = new Set([
  'goalProgressAudits',
  'taskActivity',
  'transfers',
  'savingsContributions',
  'tradingCashflows',
  'studySessions',
  'bodyMeasurements',
  'notifications',
  'activityLogs',
  'syncLogs',
  'aiMessages',
  'aiActionLogs',
]);

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function newRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function recordActivityLog(
  userId: string,
  module: string,
  entityId: string,
  action: string,
  summary: string,
): Promise<void> {
  const id = newRecordId();
  const path = `users/${userId}/activityLogs/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'activityLogs', id), {
      userId,
      module: module.slice(0, 64),
      entityId: entityId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
      action: action.slice(0, 64),
      summary: summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log skipped:', path, err);
  }
}

export function useUserCollection<T extends { id: string }>(
  collectionName: string,
  maxDocs: number = 500,
) {
  const { user } = useAuth();
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setItems([]);
      setLoading(false);
      return;
    }

    setItems([]);
    setLoading(true);
    setError(null);
    const colPath = `users/${user.uid}/${collectionName}`;
    const q = query(
      collection(db, 'users', user.uid, collectionName),
      orderBy('createdAt', 'desc'),
      limit(maxDocs),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d: any) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id }) as T);
        setItems(rows);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setLoading(false);
        setError(err instanceof Error ? err.message : String(err));
        handleFirestoreError(err, OperationType.LIST, colPath);
      },
    );

    return unsub;
  }, [user, collectionName, maxDocs]);

  const createItem = useCallback(
    async (
      payload: Omit<T, 'id' | 'userId'> & { id?: string },
      activitySummary?: { module?: string; action?: string; summary: string },
    ): Promise<string> => {
      if (!user) throw new Error('Authentication required');
      const id = (payload.id || newRecordId()).replace(/[^a-zA-Z0-9_-]/g, '_');
      const path = `users/${user.uid}/${collectionName}/${id}`;
      const clean = stripUndefined(payload as Record<string, unknown>);
      delete clean.id;

      const docData: Record<string, unknown> = {
        ...clean,
        userId: user.uid,
        createdAt: serverTimestamp(),
      };
      if (!APPEND_ONLY_COLLECTIONS.has(collectionName)) {
        docData.updatedAt = serverTimestamp();
      }

      try {
        await setDoc(doc(db, 'users', user.uid, collectionName, id), docData);
        if (activitySummary) {
          await recordActivityLog(
            user.uid,
            activitySummary.module || collectionName,
            id,
            activitySummary.action || 'created',
            activitySummary.summary,
          );
        }
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, collectionName],
  );

  const updateItem = useCallback(
    async (
      id: string,
      patch: Partial<Omit<T, 'id' | 'userId'>>,
      activitySummary?: { module?: string; action?: string; summary: string },
    ): Promise<void> => {
      if (!user) throw new Error('Authentication required');
      const path = `users/${user.uid}/${collectionName}/${id}`;
      const clean = stripUndefined(patch as Record<string, unknown>);
      delete clean.id;
      delete clean.userId;
      delete clean.createdAt;

      const updatePayload: Record<string, unknown> = { ...clean };
      if (!APPEND_ONLY_COLLECTIONS.has(collectionName)) {
        updatePayload.updatedAt = serverTimestamp();
      }

      try {
        await updateDoc(doc(db, 'users', user.uid, collectionName, id), updatePayload);
        if (activitySummary) {
          await recordActivityLog(
            user.uid,
            activitySummary.module || collectionName,
            id,
            activitySummary.action || 'updated',
            activitySummary.summary,
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, collectionName],
  );

  const removeItem = useCallback(
    async (
      id: string,
      activitySummary?: { module?: string; action?: string; summary: string },
    ): Promise<void> => {
      if (!user) throw new Error('Authentication required');
      const path = `users/${user.uid}/${collectionName}/${id}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, collectionName, id));
        if (activitySummary) {
          await recordActivityLog(
            user.uid,
            activitySummary.module || collectionName,
            id,
            activitySummary.action || 'deleted',
            activitySummary.summary,
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, collectionName],
  );

  return {
    items,
    loading,
    error,
    createItem,
    updateItem,
    removeItem,
  };
}
