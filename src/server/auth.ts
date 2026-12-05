import type { NextFunction, Request, Response } from 'express';
import { recordServerError } from './health.ts';

export interface AuthenticatedUser {
  uid: string;
  sub: string;
  email?: string;
  email_verified: boolean;
  role?: string;
}
export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

async function verifySupabaseAccessToken(token: string): Promise<AuthenticatedUser> {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    throw new Error('Supabase server configuration is missing.');
  }
  const response = await fetch(supabaseUrl.replace(/\/$/, '') + '/auth/v1/user', {
    headers: { apikey: publishableKey, Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Supabase session is invalid or expired.');
  const data = await response.json() as any;
  if (!data?.id) throw new Error('Supabase returned an invalid user.');
  return {
    uid: String(data.id),
    sub: String(data.id),
    email: typeof data.email === 'string' ? data.email : undefined,
    email_verified: Boolean(data.email_confirmed_at || data.confirmed_at),
    role: 'authenticated',
  };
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
    const user = await verifySupabaseAccessToken(token);
    if (!user.email_verified) {
      res.status(403).json({ error: 'Verified email required.' });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    recordServerError('auth', err);
    res.status(401).json({ error: 'Session expired or invalid token.' });
  }
}

export function createRateLimiter(limit: number, windowMs: number) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const key = (req.user?.uid ?? req.ip) + ':' + req.path;
    const now = Date.now();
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
    const current = rateBuckets.get(key);
    if (!current || now >= current.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    current.count += 1;
    if (current.count > limit) {
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    next();
  };
}
