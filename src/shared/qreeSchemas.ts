import {z} from 'zod';

export const RiskTierSchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

export const EvidenceClassSchema = z.enum([
  'FACT',
  'TRADITION',
  'HYPOTHESIS',
  'VERIFIED_CODE',
]);

export const ExecutionModeSchema = z.enum([
  'Deterministic',
  'Workflow',
  'Single Agent',
  'Multi-Agent',
  'Verification Swarm',
]);

export const ActorRoleSchema = z.enum(['viewer', 'operator', 'auditor', 'admin']);

export const MemoryKindSchema = z.enum([
  'WORKING',
  'EPISODIC',
  'SEMANTIC',
  'PROCEDURAL',
  'SPATIAL',
  'PROJECT',
  'EVIDENCE',
  'FAILURE',
]);

export const RunRequestSchema = z.object({
  goal: z
    .string()
    .trim()
    .min(1, 'A mission goal between 1 and 2000 characters is required.')
    .max(2000, 'A mission goal between 1 and 2000 characters is required.'),
  routerBias: z.number().finite().min(0).max(1).optional().default(0.7),
  strictHitl: z.boolean().optional().default(false),
});

export const HitlDecisionRequestSchema = z.object({
  approved: z.boolean(),
  note: z.string().trim().max(400).optional(),
});

export const EmergencyStopRequestSchema = z.object({
  active: z.boolean(),
  reason: z.string().trim().min(3).max(300),
});

export const RunIdParamSchema = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid runId format.');

export const RealityGateVerifyRequestSchema = z.object({
  claim: z.string().trim().min(1).max(2000),
  claimType: z
    .enum(['code_change', 'computation', 'factual_research', 'operational'])
    .default('operational'),
  evidence: z.object({
    fileChanged: z.boolean().optional(),
    diffRecorded: z.boolean().optional(),
    testsExecuted: z.boolean().optional(),
    testsPassed: z.boolean().optional(),
    independentVerification: z.boolean().optional(),
    artifactSha256: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .optional(),
    groundingUrls: z.array(z.string().url()).max(50).optional(),
    sandboxExitOk: z.boolean().optional(),
    contradictionsCount: z.number().int().min(0).optional(),
    simulatedOnly: z.boolean().optional(),
  }),
});

export const TriageResultSchema = z.object({
  executionMode: ExecutionModeSchema,
  riskTier: RiskTierSchema,
  evidenceFocus: EvidenceClassSchema,
  needsWebSearch: z.boolean(),
  needsCodeSandbox: z.boolean(),
  hitlRecommended: z.boolean(),
  hitlReason: z.string(),
  weights: z.object({
    reasoning: z.number().finite(),
    citation: z.number().finite(),
    longContext: z.number().finite(),
    costWeight: z.number().finite(),
    latencyWeight: z.number().finite(),
  }),
  rationale: z.string(),
});

export const CompiledGraphRawSchema = z.object({
  nodes: z
    .array(
      z.object({
        id: z.string().min(1),
        role: z.string().min(1),
        agentCluster: z.enum([
          'research-agents',
          'coding-agents',
          'analysis-agents',
        ]),
        tool: z.enum(['google_search', 'vm_sandbox', 'memory_recall', 'synthesis']),
      })
    )
    .min(1)
    .max(12),
  edges: z.array(z.tuple([z.string().min(1), z.string().min(1)])).max(24),
});

export const SandboxCodegenSchema = z.object({
  code: z.string().min(1),
  purpose: z.string().optional().default(''),
});

export const JudgeAuditSchema = z.object({
  verdict: z.enum(['VERIFIED', 'CONFLICT_DETECTED', 'NEEDS_EVIDENCE']),
  evidenceScore: z.number().finite(),
  reasoningScore: z.number().finite(),
  freshnessScore: z.number().finite(),
  reproducibilityScore: z.number().finite(),
  contradictions: z.array(z.string()).default([]),
  adversaryChallenges: z.array(z.string()).default([]),
  claims: z
    .array(
      z.object({
        text: z.string(),
        classification: EvidenceClassSchema,
        citation: z.string().optional(),
      })
    )
    .default([]),
});

export type TriageResultDto = z.infer<typeof TriageResultSchema>;
export type JudgeAuditDto = z.infer<typeof JudgeAuditSchema>;
