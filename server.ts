import fs from 'node:fs';
import path from 'node:path';
import express, {type Request, type Response} from 'express';

import {runLiveEvalSuite} from './src/server/evalRunner.ts';
import {
  formatApiError,
  isGeminiConfigured,
  isOpenAIConfigured,
} from './src/server/geminiClients.ts';
import {memoryStore} from './src/server/memoryStore.ts';
import {
  executeQreePipeline,
  getActiveHitlCount,
  listRuns,
  resolveHitlDecision,
} from './src/server/qreeKernel.ts';
import type {QreeHealthStatus, QreeSseEvent} from './src/shared/qreeTypes.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({limit: '512kb'}));

  app.get('/api/qree/health', async (_req: Request, res: Response) => {
    try {
      const memoryVectorsCount = await memoryStore.count();
      const status: QreeHealthStatus = {
        online: true,
        geminiConfigured: isGeminiConfigured(),
        openaiConfigured: isOpenAIConfigured(),
        sandboxEngine: 'node:vm (isolated zero-network)',
        memoryVectorsCount,
        totalRunsCount: listRuns().length,
        activeHitlCount: getActiveHitlCount(),
      };
      res.json(status);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.statusCode).json(formatted);
    }
  });

  app.get('/api/qree/memory', async (_req: Request, res: Response) => {
    try {
      const records = await memoryStore.listRecent(24);
      res.json({records});
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.statusCode).json(formatted);
    }
  });

  app.get('/api/qree/runs', (_req: Request, res: Response) => {
    res.json({runs: listRuns()});
  });

  app.post('/api/qree/runs/:runId/hitl', (req: Request, res: Response) => {
    const rawRunId = req.params.runId;
    const runId = Array.isArray(rawRunId) ? rawRunId[0] : rawRunId;
    const body = req.body as {approved?: unknown; note?: unknown};
    if (typeof runId !== 'string' || !runId.trim()) {
      res.status(400).json({message: 'Invalid runId.'});
      return;
    }
    if (typeof body?.approved !== 'boolean') {
      res.status(400).json({message: 'Boolean "approved" field is required.'});
      return;
    }
    const note = typeof body.note === 'string' ? body.note.slice(0, 400) : undefined;
    const result = resolveHitlDecision(runId.trim(), body.approved, note);
    if (!result.found) {
      res.status(404).json({message: result.message});
      return;
    }
    res.json(result);
  });

  app.post('/api/qree/eval/regression', async (_req: Request, res: Response) => {
    try {
      const result = await runLiveEvalSuite();
      res.json(result);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.statusCode).json(formatted);
    }
  });

  app.post('/api/qree/run', async (req: Request, res: Response) => {
    const body = req.body as {
      goal?: unknown;
      routerBias?: unknown;
      strictHitl?: unknown;
    };
    const goal = typeof body?.goal === 'string' ? body.goal.trim() : '';
    if (!goal || goal.length > 2000) {
      res.status(400).json({
        code: 'INVALID_GOAL',
        message: 'A mission goal between 1 and 2000 characters is required.',
      });
      return;
    }

    const routerBias =
      typeof body.routerBias === 'number' && Number.isFinite(body.routerBias)
        ? body.routerBias
        : 0.7;
    const strictHitl = body.strictHitl === true;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
    res.on('close', () => {
      closed = true;
      if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
      }
    });

    res.write(': connected\n\n');
    keepAliveTimer = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 15_000);

    const emit = (event: QreeSseEvent) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      await executeQreePipeline({
        goal,
        routerBias,
        strictHitl,
        emit,
      });
    } catch (error) {
      const formatted = formatApiError(error);
      emit({
        type: 'error',
        code: formatted.code,
        message: formatted.message,
      });
    } finally {
      if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
      }
      if (!closed && !res.writableEnded) {
        res.end();
      }
    }
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.resolve(distDir, 'index.html');
  const useDevVite =
    process.env.NODE_ENV === 'development' || !fs.existsSync(distIndex);

  if (useDevVite) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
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
    console.log(`QREE-X ∞ Operational Server listening on http://${HOST}:${PORT}`);
  });
}

void startServer();
