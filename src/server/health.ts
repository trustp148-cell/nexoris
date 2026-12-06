import fs from 'node:fs';
import path from 'node:path';

export interface ServerErrorEntry {
  id: string;
  service: string;
  message: string;
  timestamp: string;
}

const MAX_ERRORS = 50;
const errorRing: ServerErrorEntry[] = [];
const serverStartedAt = new Date().toISOString();

export function recordServerError(service: string, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  errorRing.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    service,
    message: message.slice(0, 400),
    timestamp: new Date().toISOString(),
  });
  if (errorRing.length > MAX_ERRORS) {
    errorRing.length = MAX_ERRORS;
  }
}

export function getDirectoryStats(dirPath: string): { fileCount: number; totalBytes: number } {
  if (!fs.existsSync(dirPath)) return { fileCount: 0, totalBytes: 0 };
  let fileCount = 0;
  let totalBytes = 0;

  function walk(curr: string) {
    const entries = fs.readdirSync(curr, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(curr, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        fileCount += 1;
        totalBytes += fs.statSync(full).size;
      }
    }
  }
  walk(dirPath);
  return { fileCount, totalBytes };
}

export function getHealthSnapshot(uploadRoot: string) {
  const storage = getDirectoryStats(uploadRoot);
  return {
    status: 'healthy',
    startedAt: serverStartedAt,
    uptimeSeconds: Math.floor(process.uptime()),
    memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    aiConfigured: Boolean(process.env.OPENAI_API_KEY),
    waafiConfigured: Boolean(
      process.env.WAAFIPAY_MERCHANT_UID &&
        process.env.WAAFIPAY_API_USER_ID &&
        process.env.WAAFIPAY_API_KEY,
    ),
    encryptionKeyPersistent: Boolean(process.env.ENCRYPTION_MASTER_KEY),
    storageFileCount: storage.fileCount,
    storageTotalBytes: storage.totalBytes,
    recentErrors: errorRing.slice(0, 20),
  };
}
