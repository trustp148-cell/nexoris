import test from 'node:test';
import assert from 'node:assert/strict';
import { decryptSecretPayload, encryptSecretPayload } from '../server/cryptoVault';

test('encrypted exchange credentials are bound to their owner', () => {
  process.env.ENCRYPTION_MASTER_KEY = 'a'.repeat(64);
  const encrypted = encryptSecretPayload({ apiKey: 'test-api-key', apiSecret: 'test-api-secret' }, 'user-a');

  const decrypted = decryptSecretPayload<{ apiKey: string; apiSecret: string }>(encrypted, 'user-a');
  assert.equal(decrypted.apiKey, 'test-api-key');
  assert.equal(decrypted.apiSecret, 'test-api-secret');
  assert.throws(() => decryptSecretPayload(encrypted, 'user-b'));
});

test('credential encryption fails when the master key is missing', () => {
  const original = process.env.ENCRYPTION_MASTER_KEY;
  delete process.env.ENCRYPTION_MASTER_KEY;
  try {
    assert.throws(() => encryptSecretPayload({ apiKey: 'test' }, 'user-a'), /ENCRYPTION_MASTER_KEY/);
  } finally {
    if (original) process.env.ENCRYPTION_MASTER_KEY = original;
  }
});
