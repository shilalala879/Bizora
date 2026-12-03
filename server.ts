import express, {type Request, type Response} from 'express';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import {
  handleConfirmVerificationCode,
  handleDispatchStockNotification,
  handleSendTestNotification,
  handleSendVerificationCode,
  isEmailProviderConfigured,
  resolveAppBaseUrl,
  verifyFirebaseIdToken,
  type VerifiedFirebaseCaller,
} from './src/lib/serverNotifications.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

async function requireAuth(req: Request, res: Response): Promise<VerifiedFirebaseCaller | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({error: 'Missing Bearer authentication token.'});
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({error: 'Empty authentication token.'});
    return null;
  }

  try {
    return await verifyFirebaseIdToken(token);
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Invalid authentication session.',
    });
    return null;
  }
}

export async function createApp() {
  const app = express();
  app.use(express.json({limit: '256kb'}));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      emailConfigured: isEmailProviderConfigured(),
    });
  });

  app.post('/api/notifications/send-verification', async (req, res) => {
    const caller = await requireAuth(req, res);
    if (!caller) return;

    const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    if (!businessId || !email) {
      res.status(400).json({error: 'businessId and email are required.'});
      return;
    }

    try {
      const result = await handleSendVerificationCode({caller, businessId, email});
      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to send verification code.',
      });
    }
  });

  app.post('/api/notifications/confirm-verification', async (req, res) => {
    const caller = await requireAuth(req, res);
    if (!caller) return;

    const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const challengeToken =
      typeof req.body?.challengeToken === 'string' ? req.body.challengeToken.trim() : '';

    if (!businessId || !email || !code || !challengeToken) {
      res.status(400).json({error: 'businessId, email, code, and challengeToken are required.'});
      return;
    }

    try {
      const result = await handleConfirmVerificationCode({
        caller,
        businessId,
        email,
        code,
        challengeToken,
      });
      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to confirm verification code.',
      });
    }
  });

  app.post('/api/notifications/test', async (req, res) => {
    const caller = await requireAuth(req, res);
    if (!caller) return;

    const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId.trim() : '';
    if (!businessId) {
      res.status(400).json({error: 'businessId is required.'});
      return;
    }

    try {
      const result = await handleSendTestNotification({
        caller,
        businessId,
        appBaseUrl: resolveAppBaseUrl(req.headers.origin),
      });
      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to send test email.',
      });
    }
  });

  app.post('/api/notifications/dispatch', async (req, res) => {
    const caller = await requireAuth(req, res);
    if (!caller) return;

    const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId.trim() : '';
    const notificationId =
      typeof req.body?.notificationId === 'string' ? req.body.notificationId.trim() : '';

    if (!businessId || !notificationId) {
      res.status(400).json({error: 'businessId and notificationId are required.'});
      return;
    }

    try {
      const result = await handleDispatchStockNotification({
        caller,
        businessId,
        notificationId,
        appBaseUrl: resolveAppBaseUrl(req.headers.origin),
      });
      res.status(result.status).json(result.body);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to dispatch notification.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__dirname, 'server.ts');

if (isEntrypoint) {
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Bizora server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start Bizora server:', err);
      process.exit(1);
    });
}
