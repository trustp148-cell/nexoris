import crypto from 'node:crypto';

function getMasterKey(): Buffer {
  const raw = process.env.ENCRYPTION_MASTER_KEY?.trim();
  if (!raw) {
    throw new Error('ENCRYPTION_MASTER_KEY must be configured before encrypted credentials can be used.');
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  const decoded = Buffer.from(raw, 'base64');
  if (decoded.length === 32) return decoded;
  if (Buffer.byteLength(raw, 'utf8') < 32) {
    throw new Error('ENCRYPTION_MASTER_KEY must be 32 bytes (hex/base64) or at least 32 characters.');
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptSecretPayload(payload: Record<string, string>, ownerUid: string): string {
  if (!ownerUid.trim()) throw new Error('Credential owner is required.');
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`nexoris:exchange:v1:${ownerUid}`, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  });
}

export function decryptSecretPayload<T extends Record<string, string>>(
  ciphertext: string,
  ownerUid: string,
): T {
  if (!ownerUid.trim()) throw new Error('Credential owner is required.');
  const parsed = JSON.parse(ciphertext) as { v: number; iv: string; tag: string; data: string };
  if (!parsed || parsed.v !== 1 || !parsed.iv || !parsed.tag || !parsed.data) {
    throw new Error('Unsupported encrypted payload format.');
  }
  const iv = Buffer.from(parsed.iv, 'base64');
  const tag = Buffer.from(parsed.tag, 'base64');
  const data = Buffer.from(parsed.data, 'base64');
  if (iv.length !== 12 || tag.length !== 16 || data.length === 0) {
    throw new Error('Invalid encrypted payload.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', getMasterKey(), iv);
  decipher.setAAD(Buffer.from(`nexoris:exchange:v1:${ownerUid}`, 'utf8'));
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}
