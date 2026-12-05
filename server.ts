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
import {
  getCachedModelHealth,
  getStartupGeminiVerificationStatus,
  handleIntelligenceChatStream,
  handleIntelligenceOverview,
  isGeminiConfigured,
  logIntelligenceEvent,
  resolveGeminiModelConfig,
  runStartupGeminiVerification,
  sanitizeChatHistory,
} from './src/lib/serverIntelligence.ts';
import {
  sanitizeUserErrorMessage,
  type IntelligencePeriod,
} from './src/lib/intelligenceMath.ts';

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

  app.get('/api/health', async (req, res) => {
    const modelConfig = resolveGeminiModelConfig();
    const checkModel = req.query.checkModel === 'true';
    if (!checkModel) {
      res.json({
        ok: true,
        emailConfigured: isEmailProviderConfigured(),
        aiConfigured: isGeminiConfigured(),
        aiModel: modelConfig.primaryModel,
        aiFallbackConfigured: Boolean(
          modelConfig.fallbackModel && modelConfig.fallbackCompatible
        ),
      });
      return;
    }

    try {
      const modelHealth = await getCachedModelHealth();
      const startupVerification =
        req.query.probe === 'true'
          ? await runStartupGeminiVerification()
          : getStartupGeminiVerificationStatus();
      res.json({
        ok: true,
        emailConfigured: isEmailProviderConfigured(),
        aiConfigured: isGeminiConfigured(),
        modelHealth,
        startupVerification,
      });
    } catch (err) {
      const errInfo = sanitizeUserErrorMessage(err);
      res.json({
        ok: true,
        emailConfigured: isEmailProviderConfigured(),
        aiConfigured: isGeminiConfigured(),
        modelHealth: {
          configured: isGeminiConfigured(),
          primaryModel: modelConfig.primaryModel,
          primaryAvailable: false,
          statusCode: errInfo.statusCode,
        },
        startupVerification: getStartupGeminiVerificationStatus(),
      });
    }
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

  const ALLOWED_PERIODS: readonly IntelligencePeriod[] = [
    'today',
    'this_week',
    'this_month',
    'last_month',
    'this_year',
  ];

  app.get('/api/intelligence/overview', async (req, res) => {
    const caller = await requireAuth(req, res);
    if (!caller) return;

    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId.trim() : '';
    const rawPeriod = typeof req.query.period === 'string' ? req.query.period.trim() : 'this_month';
    const period: IntelligencePeriod = (ALLOWED_PERIODS as readonly string[]).includes(rawPeriod)
      ? (rawPeriod as IntelligencePeriod)
      : 'this_month';

    if (!businessId) {
      res.status(400).json({
        error: 'Business selection is required to view Bizora Intelligence.',
        code: 'invalid_request',
        retryable: false,
      });
      return;
    }

    try {
      const result = await handleIntelligenceOverview({caller, businessId, period});
      res.status(result.status).json(result.body);
    } catch (err) {
      const status = (err as Error & {statusCode?: number}).statusCode ?? 500;
      const errInfo = sanitizeUserErrorMessage(err, status);
      logIntelligenceEvent('error', 'Overview snapshot error', {
        statusCode: status,
        code: errInfo.code,
        rawError: err instanceof Error ? err.message : String(err),
      });
      res.status(status).json({
        error: errInfo.userMessage,
        code: errInfo.code,
        retryable: errInfo.retryable,
      });
    }
  });

  app.post('/api/intelligence/chat', async (req, res) => {
    const caller = await requireAuth(req, res);
    if (!caller) return;

    const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId.trim() : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
    const rawPeriod = typeof req.body?.period === 'string' ? req.body.period.trim() : 'this_month';
    const period: IntelligencePeriod = (ALLOWED_PERIODS as readonly string[]).includes(rawPeriod)
      ? (rawPeriod as IntelligencePeriod)
      : 'this_month';

    if (!businessId || !prompt.trim()) {
      res.status(400).json({
        error: 'Please enter a question for the selected business.',
        code: 'invalid_request',
        retryable: false,
      });
      return;
    }

    const history = sanitizeChatHistory(req.body?.history);

    try {
      await handleIntelligenceChatStream({
        caller,
        businessId,
        prompt,
        period,
        history,
        res,
      });
    } catch (err) {
      const status = (err as Error & {statusCode?: number}).statusCode ?? 500;
      const errInfo = sanitizeUserErrorMessage(err, status);
      logIntelligenceEvent('error', 'Unhandled intelligence chat route error', {
        statusCode: status,
        code: errInfo.code,
        rawError: err instanceof Error ? err.message : String(err),
      });
      if (!res.headersSent) {
        res.status(status).json({
          error: errInfo.userMessage,
          code: errInfo.code,
          retryable: errInfo.retryable,
        });
      } else {
        res.end();
      }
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
