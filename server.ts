import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { db } from './server/config/db.ts';
import { env } from './server/config/env.ts';
import { errorHandler } from './server/middleware/errorHandler.ts';
import {
  auditRouter,
  healthRouter,
  permissionRouter,
  reportRouter,
  userRouter,
} from './server/routes/adminRoutes.ts';
import authRoutes from './server/routes/authRoutes.ts';
import transactionRoutes from './server/routes/transactionRoutes.ts';
import { intentRouter, workflowRouter } from './server/routes/workflowRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin requests (no Origin header) and explicitly listed origins
        if (!origin) {
          callback(null, true);
          return;
        }
        const isAllowed =
          env.allowedOrigins.includes(origin) ||
          origin.endsWith('.run.app') ||
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:');
        if (isAllowed) {
          callback(null, true);
        } else {
          callback(new Error('CORS origin not allowed'));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(morgan(env.isProduction ? 'combined' : 'dev'));

  // REST API Routes
  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRoutes);
  app.use('/api/intent', intentRouter);
  app.use('/api/workflows', workflowRouter);
  app.use('/api/transactions', transactionRoutes);
  app.use('/api/audit', auditRouter);
  app.use('/api/users', userRouter);
  app.use('/api/permissions', permissionRouter);
  app.use('/api/reports', reportRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(errorHandler);
  return app;
}

async function startServer() {
  await db.init();
  const dbStatus = db.getStatus();
  console.log(`[FlowPilot] Database initialized: ${dbStatus.persistenceLabel}`);

  const app = createApp();

  if (!env.isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`[FlowPilot] WebIntentOS listening on http://localhost:${env.port}`);
    console.log(`[FlowPilot] Ollama target: ${env.ollamaUrl} (model: ${env.ollamaModel})`);
  });
}

// Only auto-start when run directly (allows importing createApp() in tests)
const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error('[FlowPilot] Fatal startup error:', err);
    process.exit(1);
  });
}
