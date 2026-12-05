import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { recordServerError } from './health.ts';

if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

export const adminAuth = getAuth();

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token, true);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email required.' });
      return;
    }
    req.user = decoded;
    next();
  } catch (err) {
    recordServerError('auth', err);
    res.status(401).json({ error: 'Session expired or invalid token.' });
  }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(limit: number, windowMs: number) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const key = `${req.user?.uid ?? req.ip}:${req.path}`;
    const now = Date.now();

    // Bound memory use on long-lived instances and discard expired buckets.
    if (rateBuckets.size > 5000) {
      for (const [bucketKey, bucket] of rateBuckets) {
        if (now >= bucket.resetAt) rateBuckets.delete(bucketKey);
      }
      while (rateBuckets.size > 8000) {
        const oldestKey = rateBuckets.keys().next().value;
        if (!oldestKey) break;
        rateBuckets.delete(oldestKey);
      }
    }

    const curr = rateBuckets.get(key);
    if (!curr || now >= curr.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (curr.count >= limit) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment and try again.' });
      return;
    }
    curr.count += 1;
    next();
  };
}
