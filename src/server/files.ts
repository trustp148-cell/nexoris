import crypto from 'node:crypto';
import multer from 'multer';
import type { Express, Response } from 'express';
import { requireAuth, type AuthRequest } from './auth.ts';
import { recordServerError } from './health.ts';

const BUCKET = 'nexoris-user-files';
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = [
  'image/', 'video/', 'audio/', 'application/pdf', 'text/plain', 'text/csv',
  'text/markdown', 'application/json', 'application/vnd.openxmlformats-officedocument.',
  'application/msword',
];

function storageConfig() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase Storage server configuration is missing.');
  return { url: url.replace(/\/$/, ''), key };
}

function safeName(name: string) {
  const ext = name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'bin';
  const stem = name.replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50) || 'file';
  return crypto.randomUUID() + '-' + stem + '.' + ext;
}

function authHeaders(req: AuthRequest) {
  const { key } = storageConfig();
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) throw new Error('Authentication required.');
  return { apikey: key, Authorization: authorization };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_PREFIXES.some((prefix) => file.mimetype.startsWith(prefix)) || file.mimetype === 'image/svg+xml') {
      cb(new Error('Unsupported file type: ' + file.mimetype));
      return;
    }
    cb(null, true);
  },
});

export function registerFileRoutes(app: Express): void {
  app.post('/api/files/upload', requireAuth, (req: AuthRequest, res: Response) => {
    upload.single('file')(req, res, async (err) => {
      if (err) {
        recordServerError('files.upload', err);
        res.status(400).json({ error: err.message || 'File upload failed.' });
        return;
      }
      if (!req.file || !req.user?.uid) {
        res.status(400).json({ error: 'No file provided.' });
        return;
      }
      try {
        const { url } = storageConfig();
        const storedName = safeName(req.file.originalname);
        const objectPath = req.user.uid + '/' + storedName;
        const response = await fetch(url + '/storage/v1/object/' + BUCKET + '/' + objectPath.split('/').map(encodeURIComponent).join('/'), {
          method: 'POST',
          headers: { ...authHeaders(req), 'Content-Type': req.file.mimetype, 'x-upsert': 'false' },
          body: req.file.buffer as unknown as BodyInit,
          signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) throw new Error('Supabase Storage upload failed (' + response.status + '): ' + (await response.text()).slice(0, 300));
        res.json({
          fileName: req.file.originalname,
          storedName,
          mimeType: req.file.mimetype,
          byteSize: req.file.size,
          filePath: '/api/files/' + encodeURIComponent(req.user.uid) + '/' + encodeURIComponent(storedName),
        });
      } catch (error) {
        recordServerError('files.upload', error);
        res.status(502).json({ error: error instanceof Error ? error.message : 'File upload failed.' });
      }
    });
  });

  app.get('/api/files/:uid/:fileName', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = String(req.params.uid || '');
      const fileName = String(req.params.fileName || '');
      if (!req.user?.uid || req.user.uid !== uid || !/^[a-zA-Z0-9._-]{1,200}$/.test(fileName)) {
        res.status(403).json({ error: 'Access denied to file.' });
        return;
      }
      const { url } = storageConfig();
      const objectPath = uid + '/' + fileName;
      const response = await fetch(url + '/storage/v1/object/authenticated/' + BUCKET + '/' + objectPath.split('/').map(encodeURIComponent).join('/'), {
        headers: authHeaders(req), signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        res.status(response.status === 404 ? 404 : 502).json({ error: 'Unable to retrieve file.' });
        return;
      }
      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      const bytes = Buffer.from(await response.arrayBuffer());
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (req.query.download === '1' || !contentType.startsWith('image/')) {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', 'attachment; filename="' + fileName.replace(/["\\\\]/g, '_') + '"');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      } else {
        res.setHeader('Content-Type', contentType);
      }
      res.send(bytes);
    } catch (error) {
      recordServerError('files.read', error);
      res.status(502).json({ error: 'Unable to retrieve file.' });
    }
  });

  app.delete('/api/files', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (!req.user?.uid) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const { url } = storageConfig();
      const response = await fetch(url + '/storage/v1/object/' + BUCKET, {
        method: 'DELETE',
        headers: { ...authHeaders(req), 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [req.user.uid + '/'] }),
      });
      if (!response.ok) throw new Error('Supabase Storage deletion failed.');
      res.json({ deleted: true });
    } catch (error) {
      recordServerError('files.deleteAll', error);
      res.status(502).json({ error: 'Unable to delete uploaded files.' });
    }
  });

  app.delete('/api/files/:uid/:fileName', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = String(req.params.uid || '');
      const fileName = String(req.params.fileName || '');
      if (!req.user?.uid || req.user.uid !== uid || !/^[a-zA-Z0-9._-]{1,200}$/.test(fileName)) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const { url } = storageConfig();
      const response = await fetch(url + '/storage/v1/object/' + BUCKET, {
        method: 'DELETE',
        headers: { ...authHeaders(req), 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [uid + '/' + fileName] }),
      });
      if (!response.ok) throw new Error('Supabase Storage deletion failed.');
      res.json({ deleted: true });
    } catch (error) {
      recordServerError('files.delete', error);
      res.status(502).json({ error: 'Failed to delete file.' });
    }
  });
}
