import fs from 'node:fs';
import path from 'node:path';
import express, {type Request, type Response} from 'express';

import {
  createQreeApiApp,
  QREE_APP_PHASE,
  QREE_APP_VERSION,
} from './src/server/createApp.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

async function startServer(): Promise<void> {
  const app = createQreeApiApp();

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.resolve(distDir, 'index.html');
  const useDevVite =
    process.env.NODE_ENV === 'development' || !fs.existsSync(distIndex);

  if (useDevVite) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true, allowedHosts: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.sendFile(distIndex);
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(
      `QREE-X ∞ Spatial Agent OS v${QREE_APP_VERSION} (${QREE_APP_PHASE}) listening on http://${HOST}:${PORT}`
    );
  });
}

void startServer();
