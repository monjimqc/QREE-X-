import type {
  EvidenceClass,
  EvidenceEdge,
  EvidenceEdgeRelation,
  EvidenceGraphSnapshot,
  EvidenceGraphSummary,
  EvidenceNode,
  EvidenceNodeKind,
} from '../../shared/qreeTypes.ts';
import {sha256Hex} from './cryptoUtil.ts';

/**
 * QREE Evidence Graph.
 * Records a cryptographically hashed directed graph linking goals, decisions,
 * sources, tool executions, tagged claims, independent audits, policy checks,
 * and final output artifacts.
 */
export class QreeEvidenceGraph {
  readonly runId: string;
  readonly tenantId: string;
  readonly createdAt: string;
  private updatedAt: string;
  private readonly nodes: EvidenceNode[] = [];
  private readonly nodeIds = new Set<string>();
  private readonly edges: EvidenceEdge[] = [];
  private edgeSeq = 0;

  constructor(runId: string, tenantId = 'default') {
    this.runId = runId;
    this.tenantId = tenantId;
    const now = new Date().toISOString();
    this.createdAt = now;
    this.updatedAt = now;
  }

  addNode(params: {
    id?: string;
    kind: EvidenceNodeKind;
    label: string;
    content: unknown;
    epistemicClass?: EvidenceClass;
    confidence?: number;
    metadata?: Record<string, string | number | boolean | null>;
  }): EvidenceNode {
    const id =
      params.id ??
      `${params.kind.toLowerCase()}-${this.nodes.length + 1}`;
    if (this.nodeIds.has(id)) {
      throw new Error(`Duplicate evidence graph node id: "${id}".`);
    }
    const now = new Date().toISOString();
    const node: EvidenceNode = {
      id,
      kind: params.kind,
      label: params.label,
      createdAt: now,
      contentHash: sha256Hex(params.content),
      ...(params.epistemicClass ? {epistemicClass: params.epistemicClass} : {}),
      ...(typeof params.confidence === 'number'
        ? {confidence: Math.max(0, Math.min(1, params.confidence))}
        : {}),
      ...(params.metadata ? {metadata: params.metadata} : {}),
    };
    this.nodes.push(node);
    this.nodeIds.add(id);
    this.updatedAt = now;
    return node;
  }

  addEdge(
    from: string,
    to: string,
    relation: EvidenceEdgeRelation
  ): EvidenceEdge {
    if (!this.nodeIds.has(from)) {
      throw new Error(`Evidence graph edge source node not found: "${from}".`);
    }
    if (!this.nodeIds.has(to)) {
      throw new Error(`Evidence graph edge target node not found: "${to}".`);
    }
    const now = new Date().toISOString();
    this.edgeSeq += 1;
    const edge: EvidenceEdge = {
      id: `e-${this.edgeSeq}`,
      from,
      to,
      relation,
      createdAt: now,
    };
    this.edges.push(edge);
    this.updatedAt = now;
    return edge;
  }

  toSnapshot(): EvidenceGraphSnapshot {
    const core = {
      runId: this.runId,
      tenantId: this.tenantId,
      createdAt: this.createdAt,
      nodes: this.nodes,
      edges: this.edges,
    };
    return {
      ...core,
      updatedAt: this.updatedAt,
      nodes: [...this.nodes],
      edges: [...this.edges],
      graphSha256: sha256Hex(core),
    };
  }

  toSummary(): EvidenceGraphSummary {
    const snap = this.toSnapshot();
    return {
      nodeCount: snap.nodes.length,
      edgeCount: snap.edges.length,
      sourceCount: snap.nodes.filter((n) => n.kind === 'SOURCE').length,
      claimCount: snap.nodes.filter((n) => n.kind === 'CLAIM').length,
      toolExecutionCount: snap.nodes.filter((n) => n.kind === 'TOOL_EXECUTION')
        .length,
      graphSha256: snap.graphSha256,
    };
  }
}

export function verifyEvidenceGraphSnapshot(
  snapshot: EvidenceGraphSnapshot
): {valid: boolean; reason?: string} {
  const nodeIds = new Set(snapshot.nodes.map((n) => n.id));
  for (const edge of snapshot.edges) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      return {
        valid: false,
        reason: `Dangling edge ${edge.id}: ${edge.from} -> ${edge.to}`,
      };
    }
  }
  const recomputed = sha256Hex({
    runId: snapshot.runId,
    tenantId: snapshot.tenantId,
    createdAt: snapshot.createdAt,
    nodes: snapshot.nodes,
    edges: snapshot.edges,
  });
  if (recomputed !== snapshot.graphSha256) {
    return {
      valid: false,
      reason: 'Evidence graph SHA-256 mismatch (tampered or corrupted).',
    };
  }
  return {valid: true};
}
