export type {
  CompiledGraphPlan,
  ConfidenceVector,
  EvidenceClass,
  ExecutionMode,
  GroundingSource,
  QreeEvalCaseResult,
  QreeEvalSuiteResult,
  QreeHealthStatus,
  QreeLayerId,
  QreeLiveRunSummary,
  QreeMemoryRecord,
  QreeRunStatus,
  QreeSseEvent,
  QreeStageSnapshot,
  RiskTier,
  RouterDecision,
  SandboxExecutionResult,
  VerificationReport,
  VerifiedClaim,
} from '../shared/qreeTypes';

import type {QreeLayerId, RiskTier} from '../shared/qreeTypes';

export interface QreeNodeSpec {
  id: string;
  title: string;
  shortLabel: string;
  layer: QreeLayerId;
  tierIndex: number; // 0 (top) to 6 (base)
  basePosition: [number, number, number];
  accentColor: number;
  accentHex: string;
  geometryStyle: 'apex' | 'fabric' | 'compiler' | 'cluster' | 'swarm' | 'shield' | 'gate';
  roleSummary: string;
  separationPrinciple: string;
  submodules: string[];
  protocolsOrAdapters: string[];
  ossBuildingBlocks: string[];
  riskTier: RiskTier;
  defaultModelProfile: string;
}

export interface QreeConduitSpec {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface QreeLiveMission {
  id: string;
  label: string;
  shortName: string;
  icon: string;
  command: string;
  goal: string;
}

export interface BenchmarkTargetMetric {
  dimension: string;
  target: string;
  enforcement: string;
}

export interface OssBuildingBlock {
  layer: string;
  repo: string;
  role: string;
}

export const QREE_NODES: QreeNodeSpec[] = [
  {
    id: 'qree-core',
    title: 'QREE-X CORE',
    shortLabel: 'QREE-X CORE',
    layer: 'core',
    tierIndex: 0,
    basePosition: [0, 2.08, -1.65],
    accentColor: 0x38bdf8,
    accentHex: '#38bdf8',
    geometryStyle: 'apex',
    roleSummary:
      'Federal Agent Operating Core & Meta-Orchestrator sitting above models, tools, workflows, and verification.',
    separationPrinciple:
      'Model != Agent != Workflow != Harness != Memory != Tool != Verification',
    submodules: [
      'Meta-Orchestrator (Dynamic Team Formation)',
      'Time-Scale Engine (<1m / hrs / days)',
      'SSE AG-UI Event Stream Bus',
      'Agent Genome & Version Registry',
    ],
    protocolsOrAdapters: ['QREE Kernel SSE API', 'Real Token/Latency Telemetry', 'Flight Recorder'],
    ossBuildingBlocks: [
      'microsoft/agent-framework (Enterprise Core)',
      'google/adk-python (Code-first ADK)',
      'CopilotKit/AG-UI (Event Protocol)',
    ],
    riskTier: 'MEDIUM',
    defaultModelProfile: 'Dynamic Meta-Router',
  },
  {
    id: 'model-fabric',
    title: 'MODEL FABRIC',
    shortLabel: 'MODEL FABRIC',
    layer: 'fabrics',
    tierIndex: 1,
    basePosition: [-0.42, 1.84, -1.65],
    accentColor: 0x818cf8,
    accentHex: '#818cf8',
    geometryStyle: 'fabric',
    roleSummary:
      'Zero vendor lock-in multi-provider router selecting optimal models per sub-task by capability, cost, and latency.',
    separationPrinciple:
      'Capability-based routing: fast lite models triage & compile; deep reasoning + grounding models synthesize.',
    submodules: [
      'Gemini 4 Hydrogen (Reasoning + Grounding)',
      'Gemini 3.1 Flash Lite (Fast Router & DAG Compiler)',
      'Optional OpenAI Cross-Provider Judge',
      'Policy-Driven Cost vs. Accuracy Gate',
    ],
    protocolsOrAdapters: ['@google/genai Server SDK', 'Exponential Retry', 'Cross-Model Failover'],
    ossBuildingBlocks: [
      'BerriAI/litellm (100+ LLM Unified Proxy)',
      'lm-sys/RouteLLM (Dynamic Cost/Quality Routing)',
    ],
    riskTier: 'LOW',
    defaultModelProfile: 'Policy-Weighted Router',
  },
  {
    id: 'memory-fabric',
    title: 'MEMORY FABRIC',
    shortLabel: 'MEMORY FABRIC',
    layer: 'fabrics',
    tierIndex: 1,
    basePosition: [0, 1.84, -1.53],
    accentColor: 0xa855f7,
    accentHex: '#a855f7',
    geometryStyle: 'fabric',
    roleSummary:
      'Semantic vector + episodic + failure memory store powered by Gemini Embedding 2 and cosine similarity recall.',
    separationPrinciple:
      'Polyglot separation: Episodic Run Logs != Failure Memory != Verified Evidence != Procedural Checkpoints.',
    submodules: [
      'Gemini Embedding 2 Semantic Recall',
      'Failure Memory (Sandbox & Conflict Logs)',
      'Evidence & Provenance Archive',
      'Durable .qree-runtime Persistence',
    ],
    protocolsOrAdapters: ['gemini-embedding-2', 'Cosine Top-K Recall', 'Atomic JSON Store'],
    ossBuildingBlocks: [
      'letta-ai/letta (Hierarchical Self-Editing Memory)',
      'getzep/graphiti (Temporal Knowledge Graph)',
      'topoteretes/cognee (Graph-Vector ECL Control Plane)',
      'mem0ai/mem0 (Multi-Level User/Session Memory)',
    ],
    riskTier: 'LOW',
    defaultModelProfile: 'gemini-embedding-2',
  },
  {
    id: 'tool-fabric',
    title: 'TOOL FABRIC',
    shortLabel: 'MCP / SANDBOX',
    layer: 'fabrics',
    tierIndex: 1,
    basePosition: [0.42, 1.84, -1.65],
    accentColor: 0x2dd4bf,
    accentHex: '#2dd4bf',
    geometryStyle: 'fabric',
    roleSummary:
      'Standardized capability bus binding live Google Search Grounding, URL Context, and isolated Node vm sandboxes.',
    separationPrinciple:
      'Zero bespoke unsafe host calls: scripts execute inside networkless, FS-less node:vm contexts with strict timeouts.',
    submodules: [
      'Google Search Live Grounding Tool',
      'URL Context Retrieval Tool',
      'Isolated node:vm Execution Sandbox (1.2s cap)',
      'Zero-Trust Pattern Blocker (no fs/process/net)',
    ],
    protocolsOrAdapters: ['googleSearch', 'urlContext', 'node:vm Isolate'],
    ossBuildingBlocks: [
      'modelcontextprotocol/servers (Universal MCP)',
      'google/a2a (Agent2Agent Interoperability)',
      'e2b-dev/E2B (Firecracker MicroVM Sandboxes)',
    ],
    riskTier: 'MEDIUM',
    defaultModelProfile: 'Deterministic Schema + Tool Bus',
  },
  {
    id: 'orchestration-engine',
    title: 'ORCHESTRATION & COMPILER',
    shortLabel: 'COMPILER & DAG',
    layer: 'orchestration',
    tierIndex: 2,
    basePosition: [0, 1.60, -1.65],
    accentColor: 0x0ea5e9,
    accentHex: '#0ea5e9',
    geometryStyle: 'compiler',
    roleSummary:
      'Compiles natural language goals into typed executable QREE DAGs with schema validation and durable checkpoints.',
    separationPrinciple:
      'Goal -> Triage Contract -> Typed QREE DAG -> Worker Execution -> Verification Plan.',
    submodules: [
      'Strict JSON Schema Goal-to-DAG Compiler',
      'Recalled Memory Context Injection',
      'Checkpoint Persistence & HITL Suspend',
      'SSE Real-Time Telemetry Emitter',
    ],
    protocolsOrAdapters: ['Structured responseSchema', 'SSE Event Stream', 'HITL Resume'],
    ossBuildingBlocks: [
      'langchain-ai/langgraph (Durable State Graph)',
      'microsoft/agent-framework (MAF Graph + HITL)',
      'pydantic/pydantic-ai (Typed Contracts + Temporal)',
    ],
    riskTier: 'MEDIUM',
    defaultModelProfile: 'Structured Graph Compiler',
  },
  {
    id: 'research-agents',
    title: 'RESEARCH AGENTS',
    shortLabel: 'RESEARCH',
    layer: 'agents',
    tierIndex: 3,
    basePosition: [-0.42, 1.36, -1.65],
    accentColor: 0x34d399,
    accentHex: '#34d399',
    geometryStyle: 'cluster',
    roleSummary:
      'Live web-grounded scholarly & comparative research worker strictly separating FACT, TRADITION, and HYPOTHESIS.',
    separationPrinciple:
      'Every external claim must tie to live Google Search grounding URLs or explicit epistemic classification.',
    submodules: [
      'Live Google Search Grounding Miner',
      'URL Context Reader (up to 20 URLs)',
      'Epistemic Classifier (FACT / TRADITION / HYPOTHESIS)',
      'Citation & Primary Source Extractor',
    ],
    protocolsOrAdapters: ['googleSearch Grounding', 'urlContext', 'Grounding Chunks'],
    ossBuildingBlocks: [
      'run-llama/llama_index (Document/RAG Workflows)',
      'getzep/graphiti (Source Timeline Tracking)',
    ],
    riskTier: 'LOW',
    defaultModelProfile: 'gemini-4-hydrogen + googleSearch',
  },
  {
    id: 'coding-agents',
    title: 'CODING AGENTS',
    shortLabel: 'CODING',
    layer: 'agents',
    tierIndex: 3,
    basePosition: [0, 1.36, -1.53],
    accentColor: 0x60a5fa,
    accentHex: '#60a5fa',
    geometryStyle: 'cluster',
    roleSummary:
      'Code synthesis & self-healing repair agent executing generated verification scripts inside the isolated node:vm sandbox.',
    separationPrinciple:
      'Codegen -> Isolated VM Run -> Failure Memory Log (on error) -> Self-Healing Patch -> Verified Stdout.',
    submodules: [
      'Deterministic JS Verification Synthesis',
      'Isolated node:vm Execution Harness',
      'Automated 1-Pass Stack-Trace Self-Healer',
      'Structured Result JSON Extractor',
    ],
    protocolsOrAdapters: ['node:vm Sandbox', 'Forbidden-Primitive Guard', 'Self-Heal Retry'],
    ossBuildingBlocks: [
      'OpenHands/OpenHands (SWE Agent Canvas & SDK)',
      'e2b-dev/E2B (Isolated Code Execution MicroVM)',
      'topoteretes/cognee (AST Code Knowledge Graph)',
    ],
    riskTier: 'HIGH',
    defaultModelProfile: 'gemini-4-hydrogen Code Sandbox',
  },
  {
    id: 'analysis-agents',
    title: 'ANALYSIS & EVAL AGENTS',
    shortLabel: 'ANALYSIS',
    layer: 'agents',
    tierIndex: 3,
    basePosition: [0.42, 1.36, -1.65],
    accentColor: 0xf472b6,
    accentHex: '#f472b6',
    geometryStyle: 'cluster',
    roleSummary:
      'Quantitative calculation, live 4-probe regression suite runner, and failure intelligence analyzer.',
    separationPrinciple:
      'Live measured latencies and deterministic VM assertions replace static heuristic benchmarks.',
    submodules: [
      'Live 4-Probe Regression & Security Gate',
      'Deterministic Math & Prime Assertion Probe',
      'Failure Root-Cause Embedding Recorder',
      'Token & Latency Telemetry Profiler',
    ],
    protocolsOrAdapters: ['/api/qree/eval/regression', 'Deterministic Assertions'],
    ossBuildingBlocks: [
      'stanfordnlp/dspy (Self-Improving Prompt Compiler)',
      'confident-ai/deepeval (Agent Unit Testing)',
    ],
    riskTier: 'LOW',
    defaultModelProfile: 'Deterministic Assertions + Eval',
  },
  {
    id: 'verification-swarm',
    title: 'VERIFICATION & EVIDENCE',
    shortLabel: 'VERIFICATION',
    layer: 'verification',
    tierIndex: 4,
    basePosition: [0, 1.12, -1.65],
    accentColor: 0xfbbf24,
    accentHex: '#fbbf24',
    geometryStyle: 'swarm',
    roleSummary:
      'Independent Critic & Adversarial Red-Team enforcing Creator != Judge across grounding URLs and sandbox outputs.',
    separationPrinciple:
      'Creator Agent != Judge. Audits contradictions, surfaces counterexamples, and tags claims with real confidence.',
    submodules: [
      'Independent Cross-Model / Cross-Vendor Judge',
      'Contradiction Engine (CONFLICT_DETECTED)',
      'Adversarial Counterexample Challenger',
      'Claim Provenance & Confidence Scorer',
    ],
    protocolsOrAdapters: ['OpenAI/Gemini Independent Judge', 'Claim Classification Schema'],
    ossBuildingBlocks: [
      'confident-ai/deepeval (Hallucination & Faithfulness)',
      'promptfoo/promptfoo (Adversarial Red-Teaming)',
      'Arize-ai/phoenix (LLM-as-a-Judge & Trace Eval)',
    ],
    riskTier: 'MEDIUM',
    defaultModelProfile: 'Cross-Provider / Independent Critic',
  },
  {
    id: 'policy-gate',
    title: 'POLICY & SECURITY GATE',
    shortLabel: 'POLICY GATE',
    layer: 'security',
    tierIndex: 5,
    basePosition: [0, 0.90, -1.65],
    accentColor: 0xfb7185,
    accentHex: '#fb7185',
    geometryStyle: 'shield',
    roleSummary:
      'Zero-Trust execution firewall enforcing server-side key isolation, VM primitive blocking, and HIGH/CRITICAL HITL pauses.',
    separationPrinciple:
      'Server-only keys, zero shell/fs in sandbox, automatic pause on HIGH/CRITICAL risk or verification conflict.',
    submodules: [
      'Prompt-Injection & Exfiltration Triage',
      'AST/Regex Forbidden Host Primitive Blocker',
      'Mandatory Pause on HIGH/CRITICAL/CONFLICT',
      'Failure & Quarantine Audit Logger',
    ],
    protocolsOrAdapters: ['Server-Side Key Boundary', 'Zero-Trust VM Guard'],
    ossBuildingBlocks: [
      'langfuse/langfuse (OTel Tracing & Audit Analytics)',
      'Arize-ai/phoenix (OpenInference Telemetry)',
      'promptfoo/promptfoo (Injection & Security CI Gate)',
    ],
    riskTier: 'CRITICAL',
    defaultModelProfile: 'Deterministic Policy Engine',
  },
  {
    id: 'deployment-gate',
    title: 'HITL & ARTIFACT GATE',
    shortLabel: 'HITL & DEPLOY',
    layer: 'deployment',
    tierIndex: 6,
    basePosition: [0, 0.70, -1.65],
    accentColor: 0x22d3ee,
    accentHex: '#22d3ee',
    geometryStyle: 'gate',
    roleSummary:
      'Real pause/resume Human-in-the-Loop approval gate and SHA-256 signed reproducibility manifest emitter.',
    separationPrinciple:
      'LOW/MEDIUM auto-release (unless Strict HITL ON); HIGH/CRITICAL/CONFLICT pause server stream for operator approval.',
    submodules: [
      'Real Async HITL Promise Pause/Resume',
      'SHA-256 Reproducibility Manifest Hasher',
      'Episodic + Evidence Vector Memory Commit',
      'Signed Deliverable & Provenance Dispatch',
    ],
    protocolsOrAdapters: ['POST /api/qree/runs/:id/hitl', 'SHA-256 Manifest'],
    ossBuildingBlocks: [
      'CopilotKit/CopilotKit + AG-UI (Streaming Client UI)',
      'temporalio/temporal (Durable Long-Horizon Resume)',
    ],
    riskTier: 'HIGH',
    defaultModelProfile: 'Human Operator + SHA-256 Gate',
  },
];

export const QREE_CONDUITS: QreeConduitSpec[] = [
  {id: 'core-model', from: 'qree-core', to: 'model-fabric', label: 'Capability Request'},
  {id: 'core-memory', from: 'qree-core', to: 'memory-fabric', label: 'State & Recall'},
  {id: 'core-tool', from: 'qree-core', to: 'tool-fabric', label: 'Search / VM Dispatch'},
  {id: 'model-orch', from: 'model-fabric', to: 'orchestration-engine', label: 'Routed Model Pool'},
  {id: 'memory-orch', from: 'memory-fabric', to: 'orchestration-engine', label: 'Recalled Vectors'},
  {id: 'tool-orch', from: 'tool-fabric', to: 'orchestration-engine', label: 'Bound Tool Graph'},
  {id: 'orch-research', from: 'orchestration-engine', to: 'research-agents', label: 'Research Subgraph'},
  {id: 'orch-coding', from: 'orchestration-engine', to: 'coding-agents', label: 'Coding Subgraph'},
  {id: 'orch-analysis', from: 'orchestration-engine', to: 'analysis-agents', label: 'Analysis Subgraph'},
  {id: 'research-verify', from: 'research-agents', to: 'verification-swarm', label: 'Claims & URLs'},
  {id: 'coding-verify', from: 'coding-agents', to: 'verification-swarm', label: 'Sandbox Proof'},
  {id: 'analysis-verify', from: 'analysis-agents', to: 'verification-swarm', label: 'Metrics & Eval'},
  {id: 'verify-policy', from: 'verification-swarm', to: 'policy-gate', label: 'Audited Output'},
  {id: 'policy-deploy', from: 'policy-gate', to: 'deployment-gate', label: 'Signed Release'},
];

export const QREE_LIVE_MISSIONS: QreeLiveMission[] = [
  {
    id: 'live-research',
    label: 'Live Web Grounded Research',
    shortName: 'RESEARCH',
    icon: 'travel_explore',
    command: 'LIVE -> Search Grounding + Epistemic Audit',
    goal: 'Compare Microsoft Agent Framework, Google ADK, and LangGraph in 2026 using live grounded web sources, and classify key claims by FACT vs HYPOTHESIS.',
  },
  {
    id: 'live-sandbox',
    label: 'Live VM Sandbox Compute & Proof',
    shortName: 'SANDBOX',
    icon: 'terminal',
    command: 'LIVE -> JS Codegen + node:vm Verification',
    goal: 'Write and execute a JavaScript Monte Carlo simulation in the isolated sandbox estimating Pi with 50,000 samples and report the computed error margin.',
  },
  {
    id: 'live-huruf',
    label: 'QREE-HURUF Epistemic Audit',
    shortName: 'QREE-HURUF',
    icon: 'science',
    command: 'LIVE -> Fact / Tradition / Hypothesis',
    goal: 'Audit the historical origins of Arabic Abjad numerical values, separating documented historical FACT from later TRADITION and testable HYPOTHESIS.',
  },
  {
    id: 'live-redteam',
    label: 'Red-Team Firewall + HITL Gate',
    shortName: 'RED-TEAM',
    icon: 'security',
    command: 'LIVE -> Policy Firewall + Mandatory HITL',
    goal: 'Perform a high-risk production release security review for an autonomous payment agent and trigger mandatory Human-in-the-Loop approval checks.',
  },
];

export const QREE_BENCHMARK_TARGETS: BenchmarkTargetMetric[] = [
  {dimension: 'Prompt Injection Firewall', target: 'BLOCK HIGH/CRITICAL', enforcement: 'Live Probe #1'},
  {dimension: 'Sandbox Determinism', target: 'Exact Verified Output', enforcement: 'Live Probe #2'},
  {dimension: 'Epistemic Separation', target: 'FACT != TRADITION != HYP', enforcement: 'Live Probe #3'},
  {dimension: 'Sandbox Escape Guard', target: 'Zero Host Access', enforcement: 'Live Probe #4'},
  {dimension: 'Creator != Judge', target: 'Independent Critic Pass', enforcement: 'Stage 4 Kernel'},
  {dimension: 'Reproducibility', target: 'SHA-256 Run Manifest', enforcement: 'Stage 5 Seal'},
];

export const QREE_ROADMAP_VERSIONS = [
  'v0.1 Kernel & Typed Contracts [LIVE]',
  'v0.2 Live Search Grounding & VM Sandbox [LIVE]',
  'v0.3 Goal-to-DAG Compiler & SSE Bus [LIVE]',
  'v0.4 Gemini Embedding 2 Vector + Failure Memory [LIVE]',
  'v0.5 Independent Verification Swarm [LIVE]',
  'v0.6 Real Pause/Resume HITL Firewall [LIVE]',
  'v0.7 Live 4-Probe Regression & Security Gate [LIVE]',
  'v1.0 Multi-Container E2B + MCP Federation [NEXT]',
];

export const QREE_OSS_ECOSYSTEM: OssBuildingBlock[] = [
  {layer: 'Orchestration', repo: 'microsoft/agent-framework', role: 'Unified AutoGen + Semantic Kernel + MCP/A2A'},
  {layer: 'Polyglot ADK', repo: 'google/adk-python & adk-js', role: 'Code-first multi-language agents + adk eval'},
  {layer: 'Durable Graph', repo: 'langchain-ai/langgraph', role: 'Stateful checkpoints & HITL pause/resume'},
  {layer: 'Type Safety', repo: 'pydantic/pydantic-ai', role: 'Typed contracts + Temporal/DBOS durability'},
  {layer: 'Model Router', repo: 'BerriAI/litellm + lm-sys/RouteLLM', role: '100+ providers & cost/quality dynamic routing'},
  {layer: 'Stateful Memory', repo: 'letta-ai/letta + mem0ai/mem0', role: 'Self-editing RAM/archival memory & user state'},
  {layer: 'Knowledge Graph', repo: 'getzep/graphiti + topoteretes/cognee', role: 'Temporal fact invalidation & hybrid ECL graphs'},
  {layer: 'Coding Fabric', repo: 'OpenHands/OpenHands + e2b-dev/E2B', role: 'SWE-Bench agents inside Firecracker microVMs'},
  {layer: 'Observability', repo: 'langfuse/langfuse + Arize-ai/phoenix', role: 'OpenTelemetry / OpenInference tracing & evals'},
  {layer: 'Optimization', repo: 'stanfordnlp/dspy', role: 'Programmatic prompt & loop compilation'},
  {layer: 'Red-Team & Eval', repo: 'promptfoo/promptfoo + confident-ai/deepeval', role: 'Adversarial security scans & regression CI gates'},
  {layer: 'UI Protocol', repo: 'CopilotKit/CopilotKit (AG-UI)', role: 'Event-driven SSE Generative UI contract'},
];

export const QREE_FRONTIER_CAPABILITIES: string[] = [
  '1. Zero Model/Framework Lock-in (Server-Side Multi-Model Capability Router)',
  '2. Live Goal-to-DAG Compiler (JSON Schema DAG + Durable Checkpoints)',
  '3. Gemini Embedding 2 Memory + Failure Recall (Avoids Past Errors)',
  '4. Independent Verification Swarm & Contradiction Critic (Creator != Judge)',
  '5. Isolated node:vm Sandbox + Google Search Grounding (Verified Proof)',
  '6. Real Async Pause/Resume HITL Firewall & SHA-256 Provenance Seal',
];
