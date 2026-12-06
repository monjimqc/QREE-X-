import crypto from 'node:crypto';

export interface QreeBusEvent<TPayload = Record<string, unknown>> {
  id: string;
  topic: string;
  timestamp: string;
  runId?: string;
  tenantId: string;
  actor: string;
  payload: TPayload;
}

export type QreeBusListener = (event: QreeBusEvent) => void;

const MAX_RECENT_EVENTS = 250;

/**
 * In-process typed Event Bus connecting Kernel, AEGIS, Evidence Graph,
 * Replay Store, and Observability listeners with error isolation.
 */
export class QreeEventBus {
  private readonly listeners = new Map<string, Set<QreeBusListener>>();
  private readonly recent: QreeBusEvent[] = [];

  on(topic: string, listener: QreeBusListener): () => void {
    let bucket = this.listeners.get(topic);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(topic, bucket);
    }
    bucket.add(listener);
    return () => {
      bucket?.delete(listener);
      if (bucket && bucket.size === 0) {
        this.listeners.delete(topic);
      }
    };
  }

  emit<TPayload extends Record<string, unknown>>(params: {
    topic: string;
    tenantId: string;
    actor: string;
    runId?: string;
    payload: TPayload;
  }): QreeBusEvent<TPayload> {
    const event: QreeBusEvent<TPayload> = {
      id: `evt-${crypto.randomUUID().slice(0, 12)}`,
      topic: params.topic,
      timestamp: new Date().toISOString(),
      runId: params.runId,
      tenantId: params.tenantId,
      actor: params.actor,
      payload: params.payload,
    };

    this.recent.push(event);
    if (this.recent.length > MAX_RECENT_EVENTS) {
      this.recent.shift();
    }

    const targets = [
      ...(this.listeners.get(params.topic) ?? []),
      ...(this.listeners.get('*') ?? []),
    ];
    for (const listener of targets) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber failures so telemetry never crashes execution
      }
    }
    return event;
  }

  getRecent(limit = 50, tenantId?: string): QreeBusEvent[] {
    const filtered = tenantId
      ? this.recent.filter((e) => e.tenantId === tenantId)
      : this.recent;
    return filtered.slice(-limit).reverse();
  }

  clear(): void {
    this.recent.length = 0;
  }
}

export const qreeEventBus = new QreeEventBus();
