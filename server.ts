import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createRateLimiter, requireAuth, type AuthRequest } from './src/server/auth.ts';
import { aiChatSchema, runAICoachTurn } from './src/server/aiCoach.ts';
import { registerFileRoutes } from './src/server/files.ts';
import { recordServerError } from './src/server/health.ts';
import {
  exchangeSyncSchema,
  exchangeVerifySchema,
  getLocalProviderCapabilities,
  queryEvmWalletBalances,
  syncEncryptedExchange,
  verifyAndEncryptExchange,
} from './src/server/integrations.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const aiRateLimit = createRateLimiter(25, 60_000);
  const integrationRateLimit = createRateLimiter(20, 60_000);

  // Public basic ping
  app.get('/api/ping', (_req, res) => {
    res.json({ ok: true, service: 'NEXORIS' });
  });

  // Authenticated AI Life & Fitness Coach endpoint
  app.post('/api/ai/coach', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
    const parsed = aiChatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI request payload.', issues: parsed.error.issues });
      return;
    }

    try {
      const result = await runAICoachTurn(parsed.data);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI service failed.';
      res.status(502).json({ error: msg });
    }
  });

  // External Connections Hub API
  app.get('/api/integrations/local-providers', requireAuth, (_req, res) => {
    res.json(getLocalProviderCapabilities());
  });

  app.post(
    '/api/integrations/exchange/verify',
    requireAuth,
    integrationRateLimit,
    async (req: AuthRequest, res) => {
      const parsed = exchangeVerifySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid exchange credentials payload.' });
        return;
      }
      try {
        const result = await verifyAndEncryptExchange(parsed.data, req.user!.uid);
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Exchange verification failed.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/integrations/exchange/sync',
    requireAuth,
    integrationRateLimit,
    async (req: AuthRequest, res) => {
      const parsed = exchangeSyncSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid sync payload.' });
        return;
      }
      try {
        const result = await syncEncryptedExchange(parsed.data, req.user!.uid);
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Exchange sync failed.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/integrations/wallet/balances',
    requireAuth,
    integrationRateLimit,
    async (req: AuthRequest, res) => {
      const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
      const chainIds: number[] = [];
      const requestedChainIds: unknown = req.body?.chainIds;
      if (Array.isArray(requestedChainIds)) {
        for (const raw of requestedChainIds.slice(0, 10) as unknown[]) {
          const parsed = Number(raw);
          if (Number.isInteger(parsed)) chainIds.push(parsed);
        }
      } else {
        chainIds.push(1, 8453, 137, 56);
      }

      try {
        const balances = await queryEvmWalletBalances(address, chainIds);
        res.json({ address, balances });
      } catch (err) {
        recordServerError('wallet.balances', err);
        const msg = err instanceof Error ? err.message : 'Failed to fetch wallet balances.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // Path-confined user file vault
  registerFileRoutes(app);

  // Vite middleware in development, static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`NEXORIS server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
