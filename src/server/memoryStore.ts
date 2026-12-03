import fs from 'node:fs/promises';
import path from 'node:path';

import type {QreeMemoryRecord} from '../shared/qreeTypes.ts';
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

const RUNTIME_DIR = path.resolve(process.cwd(), '.qree-runtime');
const MEMORY_FILE = path.resolve(RUNTIME_DIR, 'qree-memory.json');
const MAX_STORED_ENTRIES = 120;

function assertConfinedMemoryPath(targetPath: string): void {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(RUNTIME_DIR + path.sep)) {
    throw new Error('Memory store path violates directory confinement.');
  }
}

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

class QreeVectorMemoryStore {
  private entries: StoredMemoryEntry[] = [];
  private loaded = false;

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    assertConfinedMemoryPath(MEMORY_FILE);
    try {
      const raw = await fs.readFile(MEMORY_FILE, 'utf8');
      const parsed = JSON.parse(raw) as PersistedMemoryFile;
      if (Array.isArray(parsed.entries)) {
        this.entries = parsed.entries;
      }
    } catch {
      this.entries = [];
    }
    this.loaded = true;
  }

  private async persist(): Promise<void> {
    assertConfinedMemoryPath(MEMORY_FILE);
    await fs.mkdir(RUNTIME_DIR, {recursive: true});
    const payload: PersistedMemoryFile = {
      version: 1,
      entries: this.entries.slice(-MAX_STORED_ENTRIES),
    };
    await fs.writeFile(MEMORY_FILE, JSON.stringify(payload, null, 2), 'utf8');
  }

  async embedText(text: string): Promise<number[]> {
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
    limit = 4
  ): Promise<{recalled: QreeMemoryRecord[]; queryEmbeddingDim: number}> {
    await this.ensureLoaded();
    if (this.entries.length === 0) {
      const queryVec = await this.embedText(query);
      return {recalled: [], queryEmbeddingDim: queryVec.length};
    }

    const queryVec = await this.embedText(query);
    if (queryVec.length === 0) {
      return {
        recalled: this.entries
          .slice(-limit)
          .reverse()
          .map(({embedding: _emb, ...rest}) => rest),
        queryEmbeddingDim: 0,
      };
    }

    const scored = this.entries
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

  async record(params: {
    kind: QreeMemoryRecord['kind'];
    runId: string;
    summary: string;
    tags: string[];
  }): Promise<QreeMemoryRecord> {
    await this.ensureLoaded();
    const embedding = await this.embedText(
      `[${params.kind}] ${params.tags.join(', ')}: ${params.summary}`
    );
    const record: StoredMemoryEntry = {
      id: `mem-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 6)}`,
      kind: params.kind,
      runId: params.runId,
      summary: params.summary,
      tags: params.tags,
      createdAt: new Date().toISOString(),
      embeddingDim: embedding.length,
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

  async listRecent(limit = 20): Promise<QreeMemoryRecord[]> {
    await this.ensureLoaded();
    return this.entries
      .slice(-limit)
      .reverse()
      .map(({embedding: _emb, ...rest}) => rest);
  }

  async count(): Promise<number> {
    await this.ensureLoaded();
    return this.entries.length;
  }
}

export const memoryStore = new QreeVectorMemoryStore();
