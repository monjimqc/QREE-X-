import express, {type NextFunction, type Request, type Response} from 'express';

import {
  EmergencyStopRequestSchema,
  HitlDecisionRequestSchema,
  MemoryKindSchema,
  RealityGateVerifyRequestSchema,
  RunIdParamSchema,
  RunRequestSchema,
} from '../shared/qreeSchemas.ts';
import type {
  IdentityContext,
  QreeHealthStatus,
  QreeSseEvent,
} from '../shared/qreeTypes.ts';
import {
  aegisPolicy,
  AEGIS_POLICY_VERSION,
} from './core/aegisPolicy.ts';
import {listAgentGenomes, QREE_OS_LAYERS} from './core/agentGenome.ts';
import {qreeEventBus} from './core/eventBus.ts';
import {
  hasCapability,
  resolveIdentityFromHeaders,
} from './core/identityCore.ts';
import {evaluateClaimRealityGate} from './core/realityGate.ts';
import {replayStore} from './core/replayStore.ts';
import {toolRegistry} from './core/toolRegistry.ts';
import {
  runDeterministicEvalSuite,
  runLiveEvalSuite,
} from './evalRunner.ts';
import {
  formatApiError,
  isGeminiConfigured,
  isOpenAIConfigured,
} from './geminiClients.ts';
import {memoryStore} from './memoryStore.ts';
import {
  executeQreePipeline,
  getActiveHitlCount,
  listDurableRuns,
  listRuns,
  resolveHitlDecision,
} from './qreeKernel.ts';
import {SANDBOX_ENGINE_LABEL} from './sandboxRunner.ts';

export const QREE_APP_VERSION = '0.8.0';
export const QREE_APP_PHASE = 'Phase 1 — Core Foundation';

interface QreeRequest extends Request {
  qreeIdentity?: IdentityContext;
}

function readSingleHeader(req: Request, name: string): string | undefined {
  const val = req.headers[name];
  if (Array.isArray(val)) return val[0];
  return typeof val === 'string' ? val : undefined;
}

function readSingleParam(raw: string | string[] | undefined): string {
  if (Array.isArray(raw)) return raw[0] ?? '';
  return typeof raw === 'string' ? raw : '';
}

function formatZodError(error: {issues: Array<{path: PropertyKey[]; message: string}>}): string {
  return error.issues
    .slice(0, 4)
    .map((issue) => {
      const pathStr = issue.path.map(String).join('.');
      return pathStr ? `${pathStr}: ${issue.message}` : issue.message;
    })
    .join('; ');
}

export function createQreeApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '512kb'}));

  // Baseline security headers compatible with embedded live preview iframes
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    next();
  });

  // L0 Identity Core middleware for all /api/qree/* routes
  app.use('/api/qree', (req: QreeRequest, res: Response, next: NextFunction) => {
    if (req.method === 'GET' && req.path === '/health') {
      next();
      return;
    }
    const resolved = resolveIdentityFromHeaders({
      authorization: readSingleHeader(req, 'authorization'),
      'x-qree-tenant': readSingleHeader(req, 'x-qree-tenant'),
      'x-qree-actor': readSingleHeader(req, 'x-qree-actor'),
      'x-qree-session': readSingleHeader(req, 'x-qree-session'),
      'x-qree-role': readSingleHeader(req, 'x-qree-role'),
    });
    if (!resolved.ok) {
      res.status(resolved.statusCode).json({
        code: resolved.code,
        message: resolved.message,
      });
      return;
    }
    req.qreeIdentity = resolved.identity;
    res.setHeader('X-QREE-Session', resolved.identity.sessionId);
    res.setHeader('X-QREE-Policy-Version', AEGIS_POLICY_VERSION);
    next();
  });

  app.get('/api/qree/health', async (_req: Request, res: Response) => {
    try {
      const [memoryVectorsCount, persistedRunsCount] = await Promise.all([
        memoryStore.count(),
        replayStore.count(),
      ]);
      const status: QreeHealthStatus = {
        online: true,
        version: QREE_APP_VERSION,
        phase: QREE_APP_PHASE,
        geminiConfigured: isGeminiConfigured(),
        openaiConfigured: isOpenAIConfigured(),
        sandboxEngine: SANDBOX_ENGINE_LABEL,
        policyVersion: AEGIS_POLICY_VERSION,
        emergencyStopActive: aegisPolicy.isEmergencyStopActive(),
        layersCount: QREE_OS_LAYERS.length,
        agentsRegistered: listAgentGenomes().length,
        toolsRegistered: toolRegistry.count(),
        memoryVectorsCount,
        totalRunsCount: Math.max(listRuns().length, persistedRunsCount),
        persistedRunsCount,
        activeHitlCount: getActiveHitlCount(),
      };
      res.json(status);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.statusCode).json(formatted);
    }
  });

  app.get('/api/qree/architecture', (_req: Request, res: Response) => {
    res.json({
      name: 'QREE-X ∞ — Spatial Agent OS',
      version: QREE_APP_VERSION,
      phase: QREE_APP_PHASE,
      policyVersion: AEGIS_POLICY_VERSION,
      emergencyStop: aegisPolicy.getEmergencyStopState(),
      layers: QREE_OS_LAYERS,
      agentGenomes: listAgentGenomes(),
      tools: toolRegistry.list(),
    });
  });

  app.get('/api/qree/memory', async (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    if (!hasCapability(identity, 'memory:read')) {
      res.status(403).json({
        code: 'AEGIS_FORBIDDEN',
        message: 'Missing required capability "memory:read".',
      });
      return;
    }
    try {
      const rawKind = typeof req.query.kind === 'string' ? req.query.kind.toUpperCase() : undefined;
      const parsedKind = rawKind ? MemoryKindSchema.safeParse(rawKind) : undefined;
      if (parsedKind && !parsedKind.success) {
        res.status(400).json({
          code: 'INVALID_MEMORY_KIND',
          message: `Invalid memory kind "${rawKind}".`,
        });
        return;
      }
      const rawLimit = Number(req.query.limit ?? 24);
      const limit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(100, Math.floor(rawLimit)))
        : 24;
      const records = await memoryStore.listRecent(limit, {
        tenantId: identity.role === 'admin' ? undefined : identity.tenantId,
        kind: parsedKind?.success ? parsedKind.data : undefined,
      });
      res.json({records});
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.statusCode).json(formatted);
    }
  });

  app.get('/api/qree/runs', async (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    if (!hasCapability(identity, 'run:read')) {
      res.status(403).json({
        code: 'AEGIS_FORBIDDEN',
        message: 'Missing required capability "run:read".',
      });
      return;
    }
    try {
      const runs = await listDurableRuns(
        identity.role === 'admin' ? undefined : identity.tenantId,
        25
      );
      res.json({runs});
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.statusCode).json(formatted);
    }
  });

  app.get(
    '/api/qree/runs/:runId/evidence',
    async (req: QreeRequest, res: Response) => {
      const identity = req.qreeIdentity!;
      if (!hasCapability(identity, 'run:read')) {
        res.status(403).json({
          code: 'AEGIS_FORBIDDEN',
          message: 'Missing required capability "run:read".',
        });
        return;
      }
      const parsedId = RunIdParamSchema.safeParse(readSingleParam(req.params.runId));
      if (!parsedId.success) {
        res.status(400).json({code: 'INVALID_RUN_ID', message: 'Invalid runId.'});
        return;
      }
      const snapshot = await replayStore.getEvidenceSnapshot(
        parsedId.data,
        identity.role === 'admin' ? undefined : identity.tenantId
      );
      if (!snapshot) {
        res.status(404).json({
          code: 'RUN_NOT_FOUND',
          message: `No persisted evidence bundle found for run ${parsedId.data}.`,
        });
        return;
      }
      res.json(snapshot);
    }
  );

  app.get(
    '/api/qree/runs/:runId/replay',
    async (req: QreeRequest, res: Response) => {
      const identity = req.qreeIdentity!;
      if (!hasCapability(identity, 'run:read')) {
        res.status(403).json({
          code: 'AEGIS_FORBIDDEN',
          message: 'Missing required capability "run:read".',
        });
        return;
      }
      const parsedId = RunIdParamSchema.safeParse(readSingleParam(req.params.runId));
      if (!parsedId.success) {
        res.status(400).json({code: 'INVALID_RUN_ID', message: 'Invalid runId.'});
        return;
      }
      const bundle = await replayStore.getReplayBundle(
        parsedId.data,
        identity.role === 'admin' ? undefined : identity.tenantId
      );
      if (!bundle) {
        res.status(404).json({
          code: 'RUN_NOT_FOUND',
          message: `No cognitive replay bundle found for run ${parsedId.data}.`,
        });
        return;
      }
      res.json(bundle);
    }
  );

  app.post('/api/qree/runs/:runId/hitl', (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    if (!hasCapability(identity, 'hitl:approve')) {
      aegisPolicy.recordAudit({
        identity,
        action: 'hitl:decision',
        allowed: false,
        riskTier: 'HIGH',
        reason: `Role "${identity.role}" lacks "hitl:approve" capability.`,
      });
      res.status(403).json({
        code: 'AEGIS_FORBIDDEN',
        message: 'Missing required capability "hitl:approve".',
      });
      return;
    }

    const parsedId = RunIdParamSchema.safeParse(readSingleParam(req.params.runId));
    if (!parsedId.success) {
      res.status(400).json({code: 'INVALID_RUN_ID', message: 'Invalid runId.'});
      return;
    }
    const parsedBody = HitlDecisionRequestSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        code: 'INVALID_HITL_PAYLOAD',
        message: 'Boolean "approved" field is required.',
      });
      return;
    }

    const result = resolveHitlDecision(
      parsedId.data,
      parsedBody.data.approved,
      parsedBody.data.note,
      identity
    );
    if (result.forbidden) {
      res.status(403).json({code: 'AEGIS_FORBIDDEN', message: result.message});
      return;
    }
    if (!result.found) {
      res.status(404).json({code: 'HITL_NOT_FOUND', message: result.message});
      return;
    }
    res.json(result);
  });

  app.get('/api/qree/audit', async (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    if (!hasCapability(identity, 'audit:read')) {
      res.status(403).json({
        code: 'AEGIS_FORBIDDEN',
        message: 'Missing required capability "audit:read".',
      });
      return;
    }
    const rawLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(200, Math.floor(rawLimit)))
      : 50;
    const entries = await aegisPolicy.listAudit(
      limit,
      identity.role === 'admin' ? undefined : identity.tenantId
    );
    res.json({
      policyVersion: AEGIS_POLICY_VERSION,
      emergencyStop: aegisPolicy.getEmergencyStopState(),
      chainIntegrity: aegisPolicy.verifyAuditChainIntegrity(),
      entries,
    });
  });

  app.get('/api/qree/events', (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    if (!hasCapability(identity, 'audit:read')) {
      res.status(403).json({
        code: 'AEGIS_FORBIDDEN',
        message: 'Missing required capability "audit:read".',
      });
      return;
    }
    const events = qreeEventBus.getRecent(
      50,
      identity.role === 'admin' ? undefined : identity.tenantId
    );
    res.json({events});
  });

  app.post('/api/qree/aegis/emergency-stop', (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    const parsed = EmergencyStopRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_PAYLOAD',
        message: formatZodError(parsed.error),
      });
      return;
    }
    const decision = aegisPolicy.setEmergencyStop(
      identity,
      parsed.data.active,
      parsed.data.reason
    );
    if (!decision.allowed) {
      res.status(403).json({
        code: 'AEGIS_FORBIDDEN',
        message: decision.reason,
        decision,
      });
      return;
    }
    qreeEventBus.emit({
      topic: 'aegis.emergency_stop',
      tenantId: identity.tenantId,
      actor: identity.actorId,
      payload: {active: parsed.data.active, reason: parsed.data.reason},
    });
    res.json({
      decision,
      emergencyStop: aegisPolicy.getEmergencyStopState(),
    });
  });

  app.post('/api/qree/reality-gate/verify', (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    if (!hasCapability(identity, 'reality_gate:verify')) {
      res.status(403).json({
        code: 'AEGIS_FORBIDDEN',
        message: 'Missing required capability "reality_gate:verify".',
      });
      return;
    }
    const parsed = RealityGateVerifyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_CLAIM_PAYLOAD',
        message: formatZodError(parsed.error),
      });
      return;
    }
    const report = evaluateClaimRealityGate(parsed.data);
    aegisPolicy.recordAudit({
      identity,
      action: 'reality_gate:verify',
      allowed: true,
      riskTier: report.status === 'FAILED_VERIFICATION' ? 'HIGH' : 'LOW',
      reason: `Claim evaluated as ${report.status} (${report.requiredPassed}/${report.requiredTotal}).`,
    });
    res.json(report);
  });

  app.post('/api/qree/eval/deterministic', async (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    const decision = aegisPolicy.authorize({
      identity,
      action: 'eval:deterministic',
      requiredCapability: 'eval:execute',
      riskTier: 'LOW',
    });
    if (!decision.allowed) {
      res.status(403).json({code: 'AEGIS_FORBIDDEN', message: decision.reason});
      return;
    }
    const rl = aegisPolicy.checkRateLimit(`eval:${identity.tenantId}:${identity.actorId}`, 12, 12);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Evaluation rate limit exceeded. Retry in ${rl.retryAfterSec}s.`,
      });
      return;
    }
    try {
      const result = await runDeterministicEvalSuite();
      res.json(result);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.statusCode).json(formatted);
    }
  });

  app.post('/api/qree/eval/regression', async (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    const decision = aegisPolicy.authorize({
      identity,
      action: 'eval:regression',
      requiredCapability: 'eval:execute',
      riskTier: 'MEDIUM',
      blockOnEmergencyStop: true,
    });
    if (!decision.allowed) {
      res.status(aegisPolicy.isEmergencyStopActive() ? 503 : 403).json({
        code: aegisPolicy.isEmergencyStopActive()
          ? 'AEGIS_EMERGENCY_STOP'
          : 'AEGIS_FORBIDDEN',
        message: decision.reason,
      });
      return;
    }
    const rl = aegisPolicy.checkRateLimit(`eval:${identity.tenantId}:${identity.actorId}`, 12, 12);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Evaluation rate limit exceeded. Retry in ${rl.retryAfterSec}s.`,
      });
      return;
    }
    try {
      const mode = typeof req.query.mode === 'string' ? req.query.mode : 'live';
      const result =
        mode === 'deterministic'
          ? await runDeterministicEvalSuite()
          : await runLiveEvalSuite();
      res.json(result);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.statusCode).json(formatted);
    }
  });

  app.post('/api/qree/run', async (req: QreeRequest, res: Response) => {
    const identity = req.qreeIdentity!;
    if (aegisPolicy.isEmergencyStopActive()) {
      const stopState = aegisPolicy.getEmergencyStopState();
      res.status(503).json({
        code: 'AEGIS_EMERGENCY_STOP',
        message: `Execution halted by AEGIS Emergency Stop: ${stopState.reason || 'active kill-switch'}`,
      });
      return;
    }
    if (!hasCapability(identity, 'run:execute')) {
      aegisPolicy.recordAudit({
        identity,
        action: 'run:execute',
        allowed: false,
        riskTier: 'MEDIUM',
        reason: `Role "${identity.role}" lacks capability "run:execute".`,
      });
      res.status(403).json({
        code: 'AEGIS_FORBIDDEN',
        message: 'Missing required capability "run:execute".',
      });
      return;
    }

    const parsed = RunRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_GOAL',
        message: formatZodError(parsed.error),
      });
      return;
    }

    const rl = aegisPolicy.checkRateLimit(`run:${identity.tenantId}:${identity.actorId}`, 15, 15);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Mission rate limit exceeded. Retry in ${rl.retryAfterSec}s.`,
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    let closed = false;
    let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
    res.on('close', () => {
      closed = true;
      abortController.abort();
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
        goal: parsed.data.goal,
        routerBias: parsed.data.routerBias,
        strictHitl: parsed.data.strictHitl,
        identity,
        signal: abortController.signal,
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

  return app;
}
