import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import type {
  CognitiveReplayBundle,
  CognitiveReplayEvent,
  EvidenceGraphSnapshot,
  QreeLiveRunSummary,
  RealityGateReport,
} from '../../shared/qreeTypes.ts';
import {
  atomicWriteFile,
  DEFAULT_RUNTIME_DIR,
  resolveConfinedPath,
  sha256Hex,
} from './cryptoUtil.ts';

interface PersistedRunArtifact {
  schemaVersion: 1;
  summary: QreeLiveRunSummary;
  checkpoints: string[];
  events: CognitiveReplayEvent[];
  evidenceGraph?: EvidenceGraphSnapshot;
  realityGate?: RealityGateReport;
  bundleSha256: string;
}

const SAFE_RUN_ID = /^[A-Za-z0-9_-]{3,64}$/;
const MAX_PERSISTED_RUNS = 50;

/**
 * QREE Cognitive Replay & Durable Run Store.
 * Atomically persists run summaries, ordered cognitive events, checkpoints,
 * Evidence Graph snapshots, and Reality Gate reports under `.qree-runtime/runs/`.
 */
export class QreeReplayStore {
  private readonly runtimeDir: string;
  private readonly runsDir: string;
  private readonly cache = new Map<string, PersistedRunArtifact>();
  private loaded = false;

  constructor(runtimeDir = DEFAULT_RUNTIME_DIR) {
    this.runtimeDir = path.resolve(runtimeDir);
    this.runsDir = resolveConfinedPath(this.runtimeDir, 'runs');
  }

  private runFilePath(runId: string): string {
    if (!SAFE_RUN_ID.test(runId)) {
      throw new Error(`Invalid runId for replay store: "${runId}".`);
    }
    return resolveConfinedPath(this.runsDir, `${runId}.json`);
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    try {
      const files = await fs.readdir(this.runsDir);
      const jsonFiles = files.filter((f) => f.endsWith('.json'));
      for (const file of jsonFiles.slice(-MAX_PERSISTED_RUNS)) {
        try {
          const full = resolveConfinedPath(this.runsDir, file);
          const raw = await fs.readFile(full, 'utf8');
          const parsed = JSON.parse(raw) as PersistedRunArtifact;
          if (parsed?.summary?.runId && SAFE_RUN_ID.test(parsed.summary.runId)) {
            this.cache.set(parsed.summary.runId, parsed);
          }
        } catch {
          // Ignore corrupted artifact files without crashing startup
        }
      }
    } catch {
      // Directory does not exist yet
    }
    this.loaded = true;
  }

  initRun(summary: QreeLiveRunSummary): void {
    const tenantId = summary.tenantId ?? 'default';
    const artifact: PersistedRunArtifact = {
      schemaVersion: 1,
      summary: {...summary, tenantId},
      checkpoints: [],
      events: [],
      bundleSha256: '',
    };
    artifact.bundleSha256 = this.computeBundleHash(artifact);
    this.cache.set(summary.runId, artifact);
  }

  appendEvent(params: {
    runId: string;
    tenantId: string;
    topic: string;
    actor: string;
    summary: string;
    stageNumber?: number;
    checkpointId?: string;
    payload?: Record<string, unknown>;
  }): CognitiveReplayEvent {
    let artifact = this.cache.get(params.runId);
    if (!artifact) {
      artifact = {
        schemaVersion: 1,
        summary: {
          runId: params.runId,
          tenantId: params.tenantId,
          goal: '',
          status: 'running',
          startedAt: new Date().toISOString(),
          totalLatencyMs: 0,
          totalTokens: 0,
          riskTier: 'LOW',
          stages: [],
          groundingSources: [],
        },
        checkpoints: [],
        events: [],
        bundleSha256: '',
      };
      this.cache.set(params.runId, artifact);
    }

    const event: CognitiveReplayEvent = {
      seq: artifact.events.length + 1,
      eventId: `rep-${crypto.randomUUID().slice(0, 12)}`,
      runId: params.runId,
      tenantId: params.tenantId,
      timestamp: new Date().toISOString(),
      topic: params.topic,
      ...(typeof params.stageNumber === 'number'
        ? {stageNumber: params.stageNumber}
        : {}),
      actor: params.actor,
      summary: params.summary,
      payloadHash: sha256Hex(params.payload ?? {summary: params.summary}),
      ...(params.payload ? {payload: params.payload} : {}),
    };
    artifact.events.push(event);
    if (
      params.checkpointId &&
      !artifact.checkpoints.includes(params.checkpointId)
    ) {
      artifact.checkpoints.push(params.checkpointId);
    }
    artifact.bundleSha256 = this.computeBundleHash(artifact);
    return event;
  }

  async saveSnapshot(params: {
    summary: QreeLiveRunSummary;
    evidenceGraph?: EvidenceGraphSnapshot;
    realityGate?: RealityGateReport;
  }): Promise<void> {
    await this.ensureLoaded();
    const existing = this.cache.get(params.summary.runId);
    const artifact: PersistedRunArtifact = {
      schemaVersion: 1,
      summary: params.summary,
      checkpoints: existing?.checkpoints ?? [],
      events: existing?.events ?? [],
      ...(params.evidenceGraph
        ? {evidenceGraph: params.evidenceGraph}
        : existing?.evidenceGraph
          ? {evidenceGraph: existing.evidenceGraph}
          : {}),
      ...(params.realityGate
        ? {realityGate: params.realityGate}
        : existing?.realityGate
          ? {realityGate: existing.realityGate}
          : {}),
      bundleSha256: '',
    };
    artifact.bundleSha256 = this.computeBundleHash(artifact);
    this.cache.set(params.summary.runId, artifact);

    const filePath = this.runFilePath(params.summary.runId);
    await atomicWriteFile(
      this.runtimeDir,
      filePath,
      JSON.stringify(artifact, null, 2)
    );
  }

  async listSummaries(tenantId?: string, limit = 25): Promise<QreeLiveRunSummary[]> {
    await this.ensureLoaded();
    const list = [...this.cache.values()]
      .map((a) => a.summary)
      .filter((s) => !tenantId || (s.tenantId ?? 'default') === tenantId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return list.slice(0, limit);
  }

  async getReplayBundle(
    runId: string,
    tenantId?: string
  ): Promise<CognitiveReplayBundle | null> {
    await this.ensureLoaded();
    const artifact = this.cache.get(runId);
    if (!artifact) return null;
    if (tenantId && (artifact.summary.tenantId ?? 'default') !== tenantId) {
      return null;
    }
    return {
      runId: artifact.summary.runId,
      tenantId: artifact.summary.tenantId ?? 'default',
      goal: artifact.summary.goal,
      status: artifact.summary.status,
      startedAt: artifact.summary.startedAt,
      completedAt: artifact.summary.completedAt,
      eventCount: artifact.events.length,
      checkpoints: [...artifact.checkpoints],
      events: [...artifact.events],
      realityGate: artifact.realityGate,
      evidenceGraph: artifact.evidenceGraph,
      bundleSha256: artifact.bundleSha256,
    };
  }

  async getEvidenceSnapshot(
    runId: string,
    tenantId?: string
  ): Promise<{
    runId: string;
    evidenceGraph?: EvidenceGraphSnapshot;
    realityGate?: RealityGateReport;
    reproducibilityHash?: string;
  } | null> {
    const bundle = await this.getReplayBundle(runId, tenantId);
    if (!bundle) return null;
    const artifact = this.cache.get(runId);
    return {
      runId: bundle.runId,
      evidenceGraph: bundle.evidenceGraph,
      realityGate: bundle.realityGate,
      reproducibilityHash: artifact?.summary.reproducibilityHash,
    };
  }

  async count(tenantId?: string): Promise<number> {
    await this.ensureLoaded();
    if (!tenantId) return this.cache.size;
    let total = 0;
    for (const a of this.cache.values()) {
      if ((a.summary.tenantId ?? 'default') === tenantId) total += 1;
    }
    return total;
  }

  private computeBundleHash(artifact: PersistedRunArtifact): string {
    return sha256Hex({
      schemaVersion: artifact.schemaVersion,
      runId: artifact.summary.runId,
      status: artifact.summary.status,
      checkpoints: artifact.checkpoints,
      events: artifact.events.map((e) => ({
        seq: e.seq,
        topic: e.topic,
        payloadHash: e.payloadHash,
      })),
      evidenceGraphSha256: artifact.evidenceGraph?.graphSha256 ?? null,
      realityGateSha256: artifact.realityGate?.reportSha256 ?? null,
    });
  }
}

export const replayStore = new QreeReplayStore();
