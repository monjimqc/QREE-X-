export type QreeLayerId =
  | 'core'
  | 'fabrics'
  | 'orchestration'
  | 'agents'
  | 'verification'
  | 'security'
  | 'deployment';

export type QreeOsLayerCode =
  | 'L0'
  | 'L1'
  | 'L2'
  | 'L3'
  | 'L4'
  | 'L5'
  | 'L6'
  | 'L7'
  | 'L8'
  | 'L9'
  | 'L10'
  | 'L11';

export type LayerReadinessStatus = 'LIVE' | 'FOUNDATION' | 'PLANNED';

export interface QreeOsLayerSpec {
  code: QreeOsLayerCode;
  name: string;
  responsibility: string;
  status: LayerReadinessStatus;
  modules: string[];
}

export type RiskTier = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type EvidenceClass = 'FACT' | 'TRADITION' | 'HYPOTHESIS' | 'VERIFIED_CODE';
export type ExecutionMode =
  | 'Deterministic'
  | 'Workflow'
  | 'Single Agent'
  | 'Multi-Agent'
  | 'Verification Swarm';

export type ActorRole = 'viewer' | 'operator' | 'auditor' | 'admin';

export type AegisCapability =
  | 'run:execute'
  | 'run:read'
  | 'hitl:approve'
  | 'memory:read'
  | 'memory:write'
  | 'tool:google_search'
  | 'tool:url_context'
  | 'tool:vm_sandbox'
  | 'tool:memory_recall'
  | 'tool:synthesis'
  | 'eval:execute'
  | 'audit:read'
  | 'aegis:emergency_stop'
  | 'reality_gate:verify';

export interface IdentityContext {
  tenantId: string;
  actorId: string;
  sessionId: string;
  role: ActorRole;
  capabilities: AegisCapability[];
  authenticated: boolean;
  authMethod: 'bearer' | 'local-session';
  issuedAt: string;
}

export interface AegisPolicyDecision {
  allowed: boolean;
  policyVersion: string;
  action: string;
  requiredCapability?: AegisCapability;
  riskTier: RiskTier;
  reason: string;
  injectionSignals: string[];
  evaluatedAt: string;
}

export interface AegisAuditEntry {
  id: string;
  timestamp: string;
  policyVersion: string;
  tenantId: string;
  actorId: string;
  sessionId: string;
  action: string;
  allowed: boolean;
  riskTier: RiskTier;
  reason: string;
  resourceId?: string;
  metadata?: Record<string, string | number | boolean>;
  entryHash: string;
  prevHash: string;
}

export type RealityGateStatus =
  | 'PROVEN'
  | 'PARTIALLY_PROVEN'
  | 'NOT_PROVEN'
  | 'FAILED_VERIFICATION';

export interface RealityGateCheck {
  id: string;
  label: string;
  required: boolean;
  passed: boolean;
  detail: string;
  evidenceHash?: string;
}

export interface RealityGateReport {
  status: RealityGateStatus;
  evaluatedAt: string;
  score: number;
  requiredPassed: number;
  requiredTotal: number;
  summary: string;
  blockingReasons: string[];
  checks: RealityGateCheck[];
  reportSha256: string;
}

export type EvidenceNodeKind =
  | 'GOAL'
  | 'DECISION'
  | 'SOURCE'
  | 'TOOL_EXECUTION'
  | 'CLAIM'
  | 'VERIFICATION'
  | 'POLICY_DECISION'
  | 'ARTIFACT';

export type EvidenceEdgeRelation =
  | 'DECOMPOSES_TO'
  | 'DERIVED_FROM'
  | 'SUPPORTED_BY'
  | 'CONTRADICTED_BY'
  | 'EXECUTED_BY'
  | 'AUDITED_BY'
  | 'GATED_BY'
  | 'PRODUCED';

export interface EvidenceNode {
  id: string;
  kind: EvidenceNodeKind;
  label: string;
  createdAt: string;
  contentHash: string;
  epistemicClass?: EvidenceClass;
  confidence?: number;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface EvidenceEdge {
  id: string;
  from: string;
  to: string;
  relation: EvidenceEdgeRelation;
  createdAt: string;
}

export interface EvidenceGraphSnapshot {
  runId: string;
  tenantId: string;
  createdAt: string;
  updatedAt: string;
  nodes: EvidenceNode[];
  edges: EvidenceEdge[];
  graphSha256: string;
}

export interface EvidenceGraphSummary {
  nodeCount: number;
  edgeCount: number;
  sourceCount: number;
  claimCount: number;
  toolExecutionCount: number;
  graphSha256: string;
}

export type AgentGenomeId =
  | 'research-agent'
  | 'reasoning-agent'
  | 'spatial-agent'
  | 'coding-agent'
  | 'data-agent'
  | 'memory-agent'
  | 'security-agent'
  | 'testing-agent'
  | 'sre-agent'
  | 'optimization-agent'
  | 'verifier-agent'
  | 'documentation-agent';

export interface AgentGenomeSpec {
  id: AgentGenomeId;
  code: string;
  name: string;
  version: string;
  layer: QreeOsLayerCode;
  cluster: 'research-agents' | 'coding-agents' | 'analysis-agents' | 'verification-swarm' | 'policy-gate';
  role: string;
  skills: string[];
  allowedTools: string[];
  requiredCapabilities: AegisCapability[];
  maxRiskTier: RiskTier;
  canSpawnSubAgents: false;
  budget: {
    maxTokensPerRun: number;
    maxLatencyMs: number;
    maxToolCalls: number;
  };
  evaluationMetrics: string[];
  genomeSha256: string;
}

export interface ToolDescriptor {
  id: string;
  name: string;
  version: string;
  protocol: 'native' | 'gemini-tool' | 'mcp-ready';
  description: string;
  riskTier: RiskTier;
  requiredCapability: AegisCapability;
  networkAccess: boolean;
  filesystemAccess: boolean;
  timeoutMs: number;
  deterministic: boolean;
  inputContract: Record<string, string>;
}

export interface CognitiveReplayEvent {
  seq: number;
  eventId: string;
  runId: string;
  tenantId: string;
  timestamp: string;
  topic: string;
  stageNumber?: number;
  actor: string;
  summary: string;
  payloadHash: string;
  payload?: Record<string, unknown>;
}

export interface CognitiveReplayBundle {
  runId: string;
  tenantId: string;
  goal: string;
  status: QreeRunStatus;
  startedAt: string;
  completedAt?: string;
  eventCount: number;
  checkpoints: string[];
  events: CognitiveReplayEvent[];
  realityGate?: RealityGateReport;
  evidenceGraph?: EvidenceGraphSnapshot;
  bundleSha256: string;
}

export interface QualityRubricItem {
  dimension: string;
  weight: number;
  score: number;
  basis: 'measured' | 'architectural';
  evidence: string;
}

export interface QualityScorecard {
  computedAt: string;
  totalScore: number;
  maxScore: 100;
  items: QualityRubricItem[];
  recommendedPolicy: AdaptiveQualityPolicy;
}

export interface AdaptiveQualityPolicy {
  policyLevel: 'STANDARD' | 'ELEVATED' | 'STRICT';
  requireHitlOnMedium: boolean;
  requireSandboxProofForCode: boolean;
  extraVerificationProbes: number;
  recentFailureCount: number;
  rationale: string;
}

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
  artifactHash?: string;
  engine?: string;
  timedOut?: boolean;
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
  realityGate?: RealityGateReport;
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
  tenantId?: string;
  actorId?: string;
  goal: string;
  status: QreeRunStatus;
  startedAt: string;
  completedAt?: string;
  totalLatencyMs: number;
  totalTokens: number;
  riskTier: RiskTier;
  policyVersion?: string;
  hitlReason?: string;
  hitlDecisionNote?: string;
  reproducibilityHash?: string;
  stages: QreeStageSnapshot[];
  groundingSources: GroundingSource[];
  sandboxExecution?: SandboxExecutionResult;
  verificationReport?: VerificationReport;
  realityGate?: RealityGateReport;
  evidenceGraphSummary?: EvidenceGraphSummary;
  finalDeliverable?: string;
  errorMessage?: string;
}

export type QreeMemoryKind =
  | 'WORKING'
  | 'EPISODIC'
  | 'SEMANTIC'
  | 'PROCEDURAL'
  | 'SPATIAL'
  | 'PROJECT'
  | 'EVIDENCE'
  | 'FAILURE';

export interface QreeMemoryRecord {
  id: string;
  kind: QreeMemoryKind;
  runId: string;
  tenantId?: string;
  summary: string;
  tags: string[];
  createdAt: string;
  embeddingDim: number;
  similarity?: number;
  confidence?: number;
  source?: string;
  epistemicClass?: EvidenceClass;
  contentHash?: string;
  version?: number;
  expiresAt?: string;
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
  mode?: 'live' | 'deterministic';
  executedAt: string;
  modelUsed: string;
  totalLatencyMs: number;
  overallPassRate: number;
  cases: QreeEvalCaseResult[];
  scorecard?: QualityScorecard;
}

export interface QreeHealthStatus {
  online: boolean;
  version?: string;
  phase?: string;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  sandboxEngine: string;
  policyVersion?: string;
  emergencyStopActive?: boolean;
  layersCount?: number;
  agentsRegistered?: number;
  toolsRegistered?: number;
  memoryVectorsCount: number;
  totalRunsCount: number;
  persistedRunsCount?: number;
  activeHitlCount: number;
}

export type QreeSseEvent =
  | {type: 'run_started'; run: QreeLiveRunSummary}
  | {type: 'stage'; run: QreeLiveRunSummary; stage: QreeStageSnapshot}
  | {type: 'awaiting_hitl'; run: QreeLiveRunSummary}
  | {type: 'completed'; run: QreeLiveRunSummary}
  | {type: 'rejected'; run: QreeLiveRunSummary}
  | {type: 'error'; runId?: string; message: string; code?: string};
