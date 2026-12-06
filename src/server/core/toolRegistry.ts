import type {
  AegisPolicyDecision,
  IdentityContext,
  ToolDescriptor,
} from '../../shared/qreeTypes.ts';
import {aegisPolicy, type AegisPolicyGateway} from './aegisPolicy.ts';

const BUILTIN_TOOLS: readonly ToolDescriptor[] = [
  {
    id: 'google_search',
    name: 'Google Search Grounding',
    version: '1.0.0',
    protocol: 'gemini-tool',
    description:
      'Live web search grounding returning attributed URL chunks for factual verification.',
    riskTier: 'LOW',
    requiredCapability: 'tool:google_search',
    networkAccess: true,
    filesystemAccess: false,
    timeoutMs: 25_000,
    deterministic: false,
    inputContract: {query: 'string (derived from mission goal)'},
  },
  {
    id: 'url_context',
    name: 'URL Context Retrieval',
    version: '1.0.0',
    protocol: 'gemini-tool',
    description:
      'Fetches explicit user-referenced HTTP(S) URLs for primary-source inspection.',
    riskTier: 'MEDIUM',
    requiredCapability: 'tool:url_context',
    networkAccess: true,
    filesystemAccess: false,
    timeoutMs: 25_000,
    deterministic: false,
    inputContract: {urls: 'string[] (explicit URLs extracted from goal)'},
  },
  {
    id: 'vm_sandbox',
    name: 'Isolated Node Permission Sandbox',
    version: '2.0.0',
    protocol: 'native',
    description:
      'Executes pure deterministic JavaScript in an ephemeral child Node process with --permission, --disallow-code-generation-from-strings, empty env, zero host intrinsics, and SIGKILL timeout.',
    riskTier: 'HIGH',
    requiredCapability: 'tool:vm_sandbox',
    networkAccess: false,
    filesystemAccess: false,
    timeoutMs: 1_500,
    deterministic: true,
    inputContract: {code: 'string (pure JS <= 32768 chars)'},
  },
  {
    id: 'memory_recall',
    name: 'Semantic & Failure Memory Recall',
    version: '1.1.0',
    protocol: 'native',
    description:
      'Top-K cosine recall over tenant-scoped episodic, semantic, evidence, procedural, spatial, project, working, and failure memory.',
    riskTier: 'LOW',
    requiredCapability: 'tool:memory_recall',
    networkAccess: false,
    filesystemAccess: false,
    timeoutMs: 5_000,
    deterministic: false,
    inputContract: {query: 'string', limit: 'number (1..20)'},
  },
  {
    id: 'synthesis',
    name: 'Epistemic Synthesis Engine',
    version: '1.0.0',
    protocol: 'mcp-ready',
    description:
      'Synthesizes deliverables tagging FACT, TRADITION, HYPOTHESIS, and VERIFIED_CODE claims.',
    riskTier: 'LOW',
    requiredCapability: 'tool:synthesis',
    networkAccess: false,
    filesystemAccess: false,
    timeoutMs: 45_000,
    deterministic: false,
    inputContract: {goal: 'string', evidenceContext: 'string'},
  },
];

/**
 * L7 Tool Fabric Registry.
 * Holds versioned capability-gated tool descriptors ready for Phase 2 MCP SDK binding.
 */
export class QreeToolRegistry {
  private readonly tools = new Map<string, ToolDescriptor>();
  private readonly policy: AegisPolicyGateway;

  constructor(policy = aegisPolicy, initial: readonly ToolDescriptor[] = BUILTIN_TOOLS) {
    this.policy = policy;
    for (const tool of initial) {
      this.tools.set(tool.id, tool);
    }
  }

  register(descriptor: ToolDescriptor): void {
    this.tools.set(descriptor.id, descriptor);
  }

  get(toolId: string): ToolDescriptor | undefined {
    return this.tools.get(toolId);
  }

  list(): ToolDescriptor[] {
    return [...this.tools.values()];
  }

  count(): number {
    return this.tools.size;
  }

  authorizeInvocation(params: {
    toolId: string;
    identity: IdentityContext;
    runId?: string;
    untrustedInput?: string;
  }): {tool?: ToolDescriptor; decision: AegisPolicyDecision} {
    const tool = this.tools.get(params.toolId);
    if (!tool) {
      const decision: AegisPolicyDecision = {
        allowed: false,
        policyVersion: this.policy.policyVersion,
        action: `tool:invoke:${params.toolId}`,
        riskTier: 'HIGH',
        reason: `Tool "${params.toolId}" is not registered in L7 Tool Fabric.`,
        injectionSignals: [],
        evaluatedAt: new Date().toISOString(),
      };
      this.policy.recordAudit({
        identity: params.identity,
        action: decision.action,
        allowed: false,
        riskTier: 'HIGH',
        reason: decision.reason,
        resourceId: params.runId,
      });
      return {decision};
    }

    const decision = this.policy.authorize({
      identity: params.identity,
      action: `tool:invoke:${tool.id}`,
      requiredCapability: tool.requiredCapability,
      riskTier: tool.riskTier,
      resourceId: params.runId,
      untrustedInput: params.untrustedInput,
      blockOnEmergencyStop: true,
    });
    return {tool, decision};
  }
}

export const toolRegistry = new QreeToolRegistry();
