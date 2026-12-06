import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import type {
  EvidenceClass,
  QreeMemoryKind,
  QreeMemoryRecord,
} from '../shared/qreeTypes.ts';
import {
  atomicWriteFile,
  DEFAULT_RUNTIME_DIR,
  resolveConfinedPath,
  sha256Hex,
} from './core/cryptoUtil.ts';
import {
  getGeminiClient,
  isGeminiConfigured,
  QREE_MODELS,
  withExponentialRetry,
} from './geminiClients.ts';

interface StoredMemoryEntry extends QreeMemoryRecord {
  embedding: number[];
}

interface PersistedMemoryFile {
  version: number;
  entries: StoredMemoryEntry[];
}

const MAX_STORED_ENTRIES = 500;
const FACTUAL_PERMANENT_KINDS = new Set<QreeMemoryKind>(['EVIDENCE', 'SEMANTIC']);
const MIN_FACTUAL_CONFIDENCE = 0.6;
const DEFAULT_WORKING_TTL_MS = 60 * 60 * 1000; // 1 hour

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function isExpired(entry: StoredMemoryEntry, nowMs: number): boolean {
  if (!entry.expiresAt) return false;
  const ts = Date.parse(entry.expiresAt);
  return Number.isFinite(ts) && ts <= nowMs;
}

export interface RecordMemoryInput {
  kind: QreeMemoryKind;
  runId: string;
  tenantId?: string;
  summary: string;
  tags: string[];
  confidence?: number;
  source?: string;
  epistemicClass?: EvidenceClass;
  ttlMs?: number;
}

/**
 * L5 Memory Fabric (Phase 1 Foundation).
 * Supports all 7 memory categories (WORKING, EPISODIC, SEMANTIC, PROCEDURAL,
 * SPATIAL, PROJECT, EVIDENCE) plus FAILURE telemetry, with:
 * - Atomic `.tmp -> rename` disk writes + serialized write queue
 * - Tenant isolation
 * - SHA-256 content deduplication & version increments
 * - TTL expiration pruning
 * - Anti-hallucination guard: speculative hypotheses / low-confidence claims
 *   cannot be stored as permanent EVIDENCE or SEMANTIC facts.
 */
export class QreeVectorMemoryStore {
  private readonly runtimeDir: string;
  private readonly memoryFile: string;
  private readonly embedFn?: (text: string) => Promise<number[]>;
  private entries: StoredMemoryEntry[] = [];
  private loaded = false;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    runtimeDir = DEFAULT_RUNTIME_DIR,
    embedFn?: (text: string) => Promise<number[]>
  ) {
    this.runtimeDir = path.resolve(runtimeDir);
    this.memoryFile = resolveConfinedPath(this.runtimeDir, 'qree-memory.json');
    this.embedFn = embedFn;
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    try {
      const raw = await fs.readFile(this.memoryFile, 'utf8');
      const parsed = JSON.parse(raw) as PersistedMemoryFile;
      if (Array.isArray(parsed.entries)) {
        this.entries = parsed.entries;
      }
    } catch {
      this.entries = [];
    }
    this.pruneExpiredInPlace();
    this.loaded = true;
  }

  private pruneExpiredInPlace(): boolean {
    const now = Date.now();
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => !isExpired(e, now));
    return this.entries.length !== before;
  }

  private persist(): Promise<void> {
    const snapshot: PersistedMemoryFile = {
      version: 2,
      entries: this.entries.slice(-MAX_STORED_ENTRIES),
    };
    const serialized = JSON.stringify(snapshot, null, 2);
    this.writeChain = this.writeChain.then(() =>
      atomicWriteFile(this.runtimeDir, this.memoryFile, serialized)
    );
    return this.writeChain;
  }

  async embedText(text: string): Promise<number[]> {
    if (this.embedFn) {
      return this.embedFn(text);
    }
    if (!isGeminiConfigured()) return [];
    const ai = getGeminiClient();
    const response = await withExponentialRetry(() =>
      ai.models.embedContent({
        model: QREE_MODELS.EMBEDDING,
        contents: text.slice(0, 4000),
      })
    );
    const values = response.embeddings?.[0]?.values;
    return Array.isArray(values) ? values : [];
  }

  async recall(
    query: string,
    limit = 4,
    options?: {tenantId?: string; kinds?: QreeMemoryKind[]}
  ): Promise<{recalled: QreeMemoryRecord[]; queryEmbeddingDim: number}> {
    await this.ensureLoaded();
    this.pruneExpiredInPlace();

    const tenantId = options?.tenantId;
    const kinds = options?.kinds ? new Set(options.kinds) : null;
    const candidates = this.entries.filter((entry) => {
      if (tenantId && (entry.tenantId ?? 'default') !== tenantId) return false;
      if (kinds && !kinds.has(entry.kind)) return false;
      return true;
    });

    const queryVec = await this.embedText(query);
    if (candidates.length === 0) {
      return {recalled: [], queryEmbeddingDim: queryVec.length};
    }

    if (queryVec.length === 0) {
      return {
        recalled: candidates
          .slice(-limit)
          .reverse()
          .map(({embedding: _emb, ...rest}) => rest),
        queryEmbeddingDim: 0,
      };
    }

    const scored = candidates
      .map((entry) => ({
        entry,
        similarity: cosineSimilarity(queryVec, entry.embedding),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit)
      .map(({entry, similarity}) => {
        const {embedding: _emb, ...rest} = entry;
        return {
          ...rest,
          similarity: Math.round(similarity * 1000) / 1000,
        };
      });

    return {
      recalled: scored,
      queryEmbeddingDim: queryVec.length,
    };
  }

  async record(params: RecordMemoryInput): Promise<QreeMemoryRecord> {
    await this.ensureLoaded();
    this.pruneExpiredInPlace();

    const tenantId = params.tenantId ?? 'default';
    const confidence =
      typeof params.confidence === 'number' && Number.isFinite(params.confidence)
        ? Math.max(0, Math.min(1, params.confidence))
        : params.kind === 'FAILURE'
          ? 0.95
          : 0.8;

    // Anti-hallucination invariant: speculative / low-confidence data MUST NOT
    // be stored as permanent factual EVIDENCE or SEMANTIC memory.
    if (FACTUAL_PERMANENT_KINDS.has(params.kind)) {
      if (params.epistemicClass === 'HYPOTHESIS') {
        throw new Error(
          `Memory policy violation: cannot persist HYPOTHESIS as permanent ${params.kind} memory. Store as WORKING memory with a TTL instead.`
        );
      }
      if (confidence < MIN_FACTUAL_CONFIDENCE) {
        throw new Error(
          `Memory policy violation: confidence ${confidence.toFixed(2)} is below ${MIN_FACTUAL_CONFIDENCE} required for permanent ${params.kind} memory.`
        );
      }
    }

    const normalizedSummary = params.summary.trim();
    const contentHash = sha256Hex({
      tenantId,
      kind: params.kind,
      summary: normalizedSummary.toLowerCase(),
    });

    const ttlMs =
      typeof params.ttlMs === 'number' && params.ttlMs > 0
        ? params.ttlMs
        : params.kind === 'WORKING'
          ? DEFAULT_WORKING_TTL_MS
          : undefined;
    const expiresAt = ttlMs
      ? new Date(Date.now() + ttlMs).toISOString()
      : undefined;

    // Deduplicate identical active entries per (tenantId, kind, normalized summary)
    const existingIdx = this.entries.findIndex(
      (e) => e.contentHash === contentHash
    );
    if (existingIdx >= 0) {
      const existing = this.entries[existingIdx];
      const mergedTags = Array.from(new Set([...existing.tags, ...params.tags]));
      const updated: StoredMemoryEntry = {
        ...existing,
        runId: params.runId,
        tags: mergedTags,
        confidence: Math.max(existing.confidence ?? 0, confidence),
        source: params.source ?? existing.source,
        version: (existing.version ?? 1) + 1,
        createdAt: new Date().toISOString(),
        ...(expiresAt ? {expiresAt} : {}),
      };
      this.entries[existingIdx] = updated;
      await this.persist();
      const {embedding: _emb, ...publicRecord} = updated;
      return publicRecord;
    }

    const embedding = await this.embedText(
      `[${params.kind}] ${params.tags.join(', ')}: ${normalizedSummary}`
    );
    const record: StoredMemoryEntry = {
      id: `mem-${crypto.randomUUID().slice(0, 12)}`,
      kind: params.kind,
      runId: params.runId,
      tenantId,
      summary: normalizedSummary,
      tags: Array.from(new Set(params.tags)),
      createdAt: new Date().toISOString(),
      embeddingDim: embedding.length,
      confidence,
      source: params.source ?? `run:${params.runId}`,
      ...(params.epistemicClass ? {epistemicClass: params.epistemicClass} : {}),
      contentHash,
      version: 1,
      ...(expiresAt ? {expiresAt} : {}),
      embedding,
    };

    this.entries.push(record);
    if (this.entries.length > MAX_STORED_ENTRIES) {
      this.entries = this.entries.slice(-MAX_STORED_ENTRIES);
    }
    await this.persist();
    const {embedding: _emb, ...publicRecord} = record;
    return publicRecord;
  }

  async listRecent(
    limit = 20,
    options?: {tenantId?: string; kind?: QreeMemoryKind}
  ): Promise<QreeMemoryRecord[]> {
    await this.ensureLoaded();
    this.pruneExpiredInPlace();
    return this.entries
      .filter((entry) => {
        if (options?.tenantId && (entry.tenantId ?? 'default') !== options.tenantId) {
          return false;
        }
        if (options?.kind && entry.kind !== options.kind) return false;
        return true;
      })
      .slice(-limit)
      .reverse()
      .map(({embedding: _emb, ...rest}) => rest);
  }

  async count(options?: {tenantId?: string; kind?: QreeMemoryKind}): Promise<number> {
    await this.ensureLoaded();
    this.pruneExpiredInPlace();
    if (!options?.tenantId && !options?.kind) {
      return this.entries.length;
    }
    return this.entries.filter((entry) => {
      if (options?.tenantId && (entry.tenantId ?? 'default') !== options.tenantId) {
        return false;
      }
      if (options?.kind && entry.kind !== options.kind) return false;
      return true;
    }).length;
  }
}

export const memoryStore = new QreeVectorMemoryStore();
