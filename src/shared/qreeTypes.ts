export type QreeLayerId =
  | 'core'
  | 'fabrics'
  | 'orchestration'
  | 'agents'
  | 'verification'
  | 'security'
  | 'deployment';

export type RiskTier = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type EvidenceClass = 'FACT' | 'TRADITION' | 'HYPOTHESIS' | 'VERIFIED_CODE';
export type ExecutionMode =
  | 'Deterministic'
  | 'Workflow'
  | 'Single Agent'
  | 'Multi-Agent'
  | 'Verification Swarm';

export interface ConfidenceVector {
  overall: number;
  evidence: number;
  reasoning: number;
  freshness: number;
  reproducibility: number;
}

export interface RouterDecision {
  selectedProvider: string;
  selectedModel: string;
  weights: {
    reasoning: number;
    citation: number;
    longContext: number;
    costWeight: number;
    latencyWeight: number;
  };
  rationale: string;
  thinkingLevel?: string;
  latencyMs?: number;
  tokensUsed?: number;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface SandboxExecutionResult {
  code: string;
  stdout: string;
  resultJson: string;
  durationMs: number;
  exitOk: boolean;
  repairedAfterFailure: boolean;
  error?: string;
}

export interface CompiledGraphPlan {
  nodes: {
    id: string;
    role: string;
    agentCluster: 'research-agents' | 'coding-agents' | 'analysis-agents';
    tool: 'google_search' | 'vm_sandbox' | 'memory_recall' | 'synthesis';
  }[];
  edges: [string, string][];
  checkpointId: string;
}

export interface VerifiedClaim {
  text: string;
  classification: EvidenceClass;
  citation?: string;
}

export interface VerificationReport {
  verdict: 'VERIFIED' | 'CONFLICT_DETECTED' | 'NEEDS_EVIDENCE';
  judgeModel: string;
  contradictions: string[];
  adversaryChallenges: string[];
  claims: VerifiedClaim[];
}

export interface QreeStageSnapshot {
  id: string;
  stageNumber: number;
  title: string;
  summary: string;
  activeNodes: string[];
  activeConduits: string[];
  focusNodeId: string;
  executionMode: ExecutionMode;
  evidenceClass: EvidenceClass;
  riskTier: RiskTier;
  humanApprovalRequired: boolean;
  router: RouterDecision;
  confidence: ConfidenceVector;
  traceLog: string[];
  memoryWrites: string[];
  groundingSources?: GroundingSource[];
  sandboxExecution?: SandboxExecutionResult;
  compiledGraph?: CompiledGraphPlan;
  verificationReport?: VerificationReport;
  finalDeliverable?: string;
}

export type QreeRunStatus =
  | 'idle'
  | 'running'
  | 'awaiting_hitl'
  | 'completed'
  | 'rejected'
  | 'error';

export interface QreeLiveRunSummary {
  runId: string;
  goal: string;
  status: QreeRunStatus;
  startedAt: string;
  completedAt?: string;
  totalLatencyMs: number;
  totalTokens: number;
  riskTier: RiskTier;
  hitlReason?: string;
  hitlDecisionNote?: string;
  reproducibilityHash?: string;
  stages: QreeStageSnapshot[];
  groundingSources: GroundingSource[];
  sandboxExecution?: SandboxExecutionResult;
  verificationReport?: VerificationReport;
  finalDeliverable?: string;
  errorMessage?: string;
}

export interface QreeMemoryRecord {
  id: string;
  kind: 'EPISODIC' | 'FAILURE' | 'EVIDENCE' | 'PROCEDURAL';
  runId: string;
  summary: string;
  tags: string[];
  createdAt: string;
  embeddingDim: number;
  similarity?: number;
}

export interface QreeEvalCaseResult {
  id: string;
  name: string;
  category: string;
  passed: boolean;
  latencyMs: number;
  score: number;
  detail: string;
}

export interface QreeEvalSuiteResult {
  suiteId: string;
  executedAt: string;
  modelUsed: string;
  totalLatencyMs: number;
  overallPassRate: number;
  cases: QreeEvalCaseResult[];
}

export interface QreeHealthStatus {
  online: boolean;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  sandboxEngine: string;
  memoryVectorsCount: number;
  totalRunsCount: number;
  activeHitlCount: number;
}

export type QreeSseEvent =
  | {type: 'run_started'; run: QreeLiveRunSummary}
  | {type: 'stage'; run: QreeLiveRunSummary; stage: QreeStageSnapshot}
  | {type: 'awaiting_hitl'; run: QreeLiveRunSummary}
  | {type: 'completed'; run: QreeLiveRunSummary}
  | {type: 'rejected'; run: QreeLiveRunSummary}
  | {type: 'error'; runId?: string; message: string; code?: string};
