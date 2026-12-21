import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { initDatabase } from './server/db';
import { ensureStorageDirectories } from './server/storage';
import { createApiRouter } from './server/routes';

export async function createAppServer() {
  ensureStorageDirectories();
  await initDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Serve public assets and public uploaded covers (never private production storage!)
  app.use(express.static(path.resolve(process.cwd(), 'public')));

  // Mount API routes
  app.use('/api', createApiRouter());

  // Production static serving vs Development Vite middleware (skip Vite in automated API tests)
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else if (process.env.NODE_ENV !== 'test') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) return next();
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  return app;
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isDirectExecution) {
  const port = Number(process.env.PORT || 3000);
  createAppServer()
    .then((app) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`[prod.dil0] Server running on http://localhost:${port}`);
      });
    })
    .catch((err) => {
      console.error('[prod.dil0] Failed to start server:', err);
      process.exit(1);
    });
}
