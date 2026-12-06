import type {Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import {sha256Hex} from '../src/server/core/cryptoUtil.ts';
import {createQreeApiApp} from '../src/server/createApp.ts';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = createQreeApiApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

describe('QREE-X HTTP API Integration', () => {
  it('returns enriched health status and iframe-safe security headers', async () => {
    const res = await fetch(`${baseUrl}/api/qree/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBeNull();
    expect(res.headers.get('x-powered-by')).toBeNull();

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.online).toBe(true);
    expect(body.layersCount).toBe(12);
    expect(body.agentsRegistered).toBe(12);
    expect(body.toolsRegistered).toBe(5);
    expect(String(body.sandboxEngine)).toContain('isolated-child-node-permission');
  });

  it('serves 12-layer architecture, 12 Agent Genomes, and Tool Registry descriptors', async () => {
    const res = await fetch(`${baseUrl}/api/qree/architecture`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      layers: unknown[];
      agentGenomes: unknown[];
      tools: unknown[];
    };
    expect(body.layers).toHaveLength(12);
    expect(body.agentGenomes).toHaveLength(12);
    expect(body.tools).toHaveLength(5);
  });

  it('verifies Reality Gate claims and validates SHA-256 input with Zod', async () => {
    const bad = await fetch(`${baseUrl}/api/qree/reality-gate/verify`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        claim: 'bad hash',
        claimType: 'code_change',
        evidence: {artifactSha256: 'not-a-sha256'},
      }),
    });
    expect(bad.status).toBe(400);

    const notProvenRes = await fetch(`${baseUrl}/api/qree/reality-gate/verify`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        claim: 'I fixed the file.',
        claimType: 'code_change',
        evidence: {},
      }),
    });
    expect(notProvenRes.status).toBe(200);
    const notProven = (await notProvenRes.json()) as {status: string};
    expect(notProven.status).toBe('NOT_PROVEN');

    const provenRes = await fetch(`${baseUrl}/api/qree/reality-gate/verify`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        claim: 'Verified patch applied.',
        claimType: 'code_change',
        evidence: {
          fileChanged: true,
          diffRecorded: true,
          testsExecuted: true,
          testsPassed: true,
          independentVerification: true,
          artifactSha256: sha256Hex('verified-patch'),
        },
      }),
    });
    expect(provenRes.status).toBe(200);
    const proven = (await provenRes.json()) as {status: string; score: number};
    expect(proven.status).toBe('PROVEN');
    expect(proven.score).toBe(100);
  });

  it('runs the 11-probe deterministic security & verification suite at 100% pass rate', async () => {
    const res = await fetch(`${baseUrl}/api/qree/eval/deterministic`, {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      mode: string;
      overallPassRate: number;
      cases: Array<{id: string; passed: boolean}>;
      scorecard: {totalScore: number; maxScore: number};
    };
    expect(body.mode).toBe('deterministic');
    expect(body.cases.length).toBe(11);
    expect(body.overallPassRate).toBe(100);
    expect(body.scorecard.maxScore).toBe(100);
    expect(body.scorecard.totalScore).toBeGreaterThan(50);
  });

  it('enforces least-privilege role capabilities and rejects invalid inputs', async () => {
    const viewerRun = await fetch(`${baseUrl}/api/qree/run`, {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-qree-role': 'viewer'},
      body: JSON.stringify({goal: 'hello'}),
    });
    expect(viewerRun.status).toBe(403);

    const viewerAudit = await fetch(`${baseUrl}/api/qree/audit`, {
      headers: {'x-qree-role': 'viewer'},
    });
    expect(viewerAudit.status).toBe(403);

    const invalidGoal = await fetch(`${baseUrl}/api/qree/run`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({goal: '   '}),
    });
    expect(invalidGoal.status).toBe(400);

    const badRunId = await fetch(`${baseUrl}/api/qree/runs/bad.id!/replay`);
    expect(badRunId.status).toBe(400);

    const missingRun = await fetch(`${baseUrl}/api/qree/runs/QREE-MISSING-1/replay`);
    expect(missingRun.status).toBe(404);
  });

  it('activates and clears AEGIS Emergency Stop and preserves audit chain integrity', async () => {
    const nonAdmin = await fetch(`${baseUrl}/api/qree/aegis/emergency-stop`, {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-qree-role': 'operator'},
      body: JSON.stringify({active: true, reason: 'should fail'}),
    });
    expect(nonAdmin.status).toBe(403);

    const enable = await fetch(`${baseUrl}/api/qree/aegis/emergency-stop`, {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-qree-role': 'admin'},
      body: JSON.stringify({active: true, reason: 'integration test halt'}),
    });
    expect(enable.status).toBe(200);

    const blockedRun = await fetch(`${baseUrl}/api/qree/run`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({goal: 'Should halt'}),
    });
    expect(blockedRun.status).toBe(503);
    const blockedBody = (await blockedRun.json()) as {code: string};
    expect(blockedBody.code).toBe('AEGIS_EMERGENCY_STOP');

    const disable = await fetch(`${baseUrl}/api/qree/aegis/emergency-stop`, {
      method: 'POST',
      headers: {'content-type': 'application/json', 'x-qree-role': 'admin'},
      body: JSON.stringify({active: false, reason: 'integration test clear'}),
    });
    expect(disable.status).toBe(200);

    const auditRes = await fetch(`${baseUrl}/api/qree/audit`, {
      headers: {'x-qree-role': 'admin'},
    });
    expect(auditRes.status).toBe(200);
    const audit = (await auditRes.json()) as {
      chainIntegrity: {valid: boolean; checkedCount: number};
    };
    expect(audit.chainIntegrity.valid).toBe(true);
    expect(audit.chainIntegrity.checkedCount).toBeGreaterThan(0);
  });

  it('enforces Bearer token auth when QREE_AUTH_TOKEN is configured', async () => {
    const prev = process.env.QREE_AUTH_TOKEN;
    process.env.QREE_AUTH_TOKEN = 'test-bearer-secret-999';
    try {
      const unauth = await fetch(`${baseUrl}/api/qree/architecture`);
      expect(unauth.status).toBe(401);

      const badAuth = await fetch(`${baseUrl}/api/qree/architecture`, {
        headers: {authorization: 'Bearer nope'},
      });
      expect(badAuth.status).toBe(403);

      const okAuth = await fetch(`${baseUrl}/api/qree/architecture`, {
        headers: {authorization: 'Bearer test-bearer-secret-999'},
      });
      expect(okAuth.status).toBe(200);

      // Health endpoint stays probeable
      const health = await fetch(`${baseUrl}/api/qree/health`);
      expect(health.status).toBe(200);
    } finally {
      if (prev === undefined) delete process.env.QREE_AUTH_TOKEN;
      else process.env.QREE_AUTH_TOKEN = prev;
    }
  });
});
