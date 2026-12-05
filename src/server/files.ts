import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import type { Express, Response } from 'express';
import { requireAuth, type AuthRequest } from './auth.ts';
import { recordServerError } from './health.ts';

export const UPLOAD_ROOT = path.resolve(process.cwd(), 'storage', 'uploads');

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const ALLOWED_MIME_PREFIXES = [
  'image/',
  'video/',
  'audio/',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/vnd.openxmlformats-officedocument.',
  'application/msword',
];

function isAllowedMime(mime: string): boolean {
  return ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));
}

function safeUserDir(uid: string): string {
  if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(uid)) {
    throw new Error('Invalid user identifier.');
  }
  const dir = path.resolve(UPLOAD_ROOT, uid);
  if (!dir.startsWith(UPLOAD_ROOT + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  ensureDir(dir);
  return dir;
}

function safeFilePath(uid: string, fileName: string): string {
  const userDir = safeUserDir(uid);
  const cleanName = path.basename(fileName);
  if (!/^[a-zA-Z0-9._\-]{1,200}$/.test(cleanName)) {
    throw new Error('Invalid file name.');
  }
  const target = path.resolve(userDir, cleanName);
  if (!target.startsWith(userDir + path.sep)) {
    throw new Error('Path traversal blocked.');
  }
  return target;
}

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    try {
      const authReq = req as AuthRequest;
      if (!authReq.user?.uid) {
        cb(new Error('Unauthorized'), '');
        return;
      }
      cb(null, safeUserDir(authReq.user.uid));
    } catch (err) {
      cb(err instanceof Error ? err : new Error('Storage error'), '');
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    const stem = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .slice(0, 60);
    // Unique UUID prefix guarantees existing files are never overwritten
    const stored = `${crypto.randomUUID()}-${stem || 'file'}${ext}`;
    cb(null, stored);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedMime(file.mimetype)) {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
});

export function registerFileRoutes(app: Express): void {
  ensureDir(UPLOAD_ROOT);

  app.post('/api/files/upload', requireAuth, (req: AuthRequest, res: Response) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        recordServerError('files.upload', err);
        res.status(400).json({ error: err.message || 'File upload failed.' });
        return;
      }
      if (!req.file || !req.user?.uid) {
        res.status(400).json({ error: 'No file provided.' });
        return;
      }
      const url = `/api/files/${encodeURIComponent(req.user.uid)}/${encodeURIComponent(req.file.filename)}`;
      res.json({
        fileName: req.file.originalname,
        storedName: req.file.filename,
        mimeType: req.file.mimetype,
        byteSize: req.file.size,
        filePath: url,
      });
    });
  });

  app.get('/api/files/:uid/:fileName', requireAuth, (req: AuthRequest, res: Response) => {
    try {
      const uid = String(req.params.uid || '');
      const fileName = String(req.params.fileName || '');
      if (req.user?.uid !== uid) {
        res.status(403).json({ error: 'Access denied to file.' });
        return;
      }
      const target = safeFilePath(uid, fileName);
      if (!fs.existsSync(target)) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      if (req.query.download === '1') {
        res.download(target, fileName);
        return;
      }
      res.sendFile(target);
    } catch (err) {
      recordServerError('files.read', err);
      res.status(400).json({ error: 'Invalid file request.' });
    }
  });

  app.delete('/api/files', requireAuth, (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const userDir = path.resolve(UPLOAD_ROOT, uid);
      if (!userDir.startsWith(UPLOAD_ROOT + path.sep)) {
        res.status(400).json({ error: 'Invalid storage path.' });
        return;
      }
      fs.rmSync(userDir, { recursive: true, force: true });
      res.json({ deleted: true });
    } catch (err) {
      recordServerError('files.deleteAll', err);
      res.status(500).json({ error: 'Unable to delete uploaded files.' });
    }
  });

  app.delete('/api/files/:uid/:fileName', requireAuth, (req: AuthRequest, res: Response) => {
    try {
      const uid = String(req.params.uid || '');
      const fileName = String(req.params.fileName || '');
      if (req.user?.uid !== uid) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const target = safeFilePath(uid, fileName);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
      res.json({ deleted: true });
    } catch (err) {
      recordServerError('files.delete', err);
      res.status(400).json({ error: 'Failed to delete file.' });
    }
  });
}
